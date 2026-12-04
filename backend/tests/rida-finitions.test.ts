// RIDA, finitions : relance d'un porteur (même moteur que le mail), état ASANA et compteurs de la liste, volume
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let admin: Client;
let ridaA: number;
let ridaB: number;
let ridaH: number;

const ligne = (rida: number, corps: object) => admin.post(`/api/rida/${rida}/lignes`, corps);

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await accesRida(admin);
    ridaA = (await admin.post('/api/rida', { nom: '49_Angers' })).data.id;
    ridaB = (await admin.post('/api/rida', { nom: '44_Nantes' })).data.id;
    ridaH = (await admin.post('/api/rida', { nom: '35_Rennes' })).data.id;
    await admin.put(`/api/rida/${ridaH}`, { statut: 'historique' });
    await ligne(ridaA, {
        description: 'Retard ES',
        porteur: 'ES',
        date_cible: '2020-01-01',
        notes_internes_ans: 'SECRET'
    });
    await ligne(ridaA, { description: 'Ouverte ES <b>', porteur: 'es', date_cible: '2099-01-01' });
    await ligne(ridaA, { description: 'Close ES', porteur: 'ES', statut: 'Clos' });
    await ligne(ridaB, { description: 'Partagée ANS/ES', porteur: 'ANS/ES' });
    await ligne(ridaA, { description: 'Autre porteur', porteur: 'OBS' });
    await ligne(ridaB, { description: 'Nantes ES', porteur: 'ES' });
    await ligne(ridaH, { description: 'Historique ES', porteur: 'ES' });
});
afterAll(() => server?.stop());

describe('relance d’un porteur', () => {
    it('une seule relance : lignes ouvertes du porteur dans les RIDA non historiques, sans tenir compte de la casse', async () => {
        const r = await admin.post('/api/rida/relance', { porteur: 'ES' });
        expect(r.status).toBe(200);
        expect(r.data.mails).toHaveLength(1);
        const m = r.data.mails[0];
        expect(m.nb_lignes).toBe(4);
        expect(m.html).toContain('Partagée ANS/ES');
        expect(m.rida_noms.sort()).toEqual(['44_Nantes', '49_Angers']);
        expect(m.objet).toMatch(/4 action\(s\) ouverte\(s\)/);
        expect(m.intro).toMatch(/Bonjour ES/);
        expect(m.html).toContain('Retard ES');
        expect(m.html).toContain('Ouverte ES &lt;b&gt;');
        expect(m.html).not.toContain('Close ES');
        expect(m.html).not.toContain('Autre porteur');
        expect(m.html).not.toContain('Historique ES');
        expect(m.destinataire).toBe('');
        expect(JSON.stringify(m)).not.toContain('SECRET');
    });

    it('seulement les lignes en retard', async () => {
        const m = (await admin.post('/api/rida/relance', { porteur: 'ES', seulement_retard: true })).data.mails[0];
        expect(m.nb_lignes).toBe(1);
        expect(m.html).toContain('Retard ES');
    });

    it('destinataire, objet et introduction modifiables ; .eml sur demande', async () => {
        const r = await admin.post('/api/rida/relance', {
            porteur: 'ES',
            destinataire: 'es@exemple.fr',
            objet: 'Point {porteur}',
            intro: 'Salut {porteur}',
            eml: true
        });
        const m = r.data.mails[0];
        expect(m).toMatchObject({ destinataire: 'es@exemple.fr', objet: 'Point ES', intro: 'Salut ES' });
        const eml = Buffer.from(m.eml, 'base64').toString();
        expect(eml).toContain('To: es@exemple.fr');
        expect(eml).toContain('X-Unsent: 1');
    });

    it('porteur sans ligne ouverte : aucun mail ; porteur manquant ou adresse invalide : 400', async () => {
        expect((await admin.post('/api/rida/relance', { porteur: 'PERSONNE' })).data.mails).toEqual([]);
        expect((await admin.post('/api/rida/relance', {})).status).toBe(400);
        expect((await admin.post('/api/rida/relance', { porteur: 'ES', destinataire: 'pas une adresse' })).status).toBe(
            400
        );
    });
});

describe('liste : état ASANA', () => {
    it('jamais synchronisé : toutes les lignes sont à envoyer', async () => {
        const a = (await admin.get('/api/rida')).data.find((r: any) => r.id === ridaA);
        expect(a).toMatchObject({ asana_derniere_synchro: null, asana_erreurs: 0, asana_a_envoyer: 4 });
    });
});

describe('volume', () => {
    it('5 000 lignes : liste et relance restent rapides', async () => {
        const gros = (await admin.post('/api/rida', { nom: 'GROS' })).data.id;
        for (let i = 0; i < 5000; i += 100)
            await Promise.all(
                Array.from({ length: 100 }, (_, k) =>
                    ligne(gros, {
                        description: `Ligne ${i + k + 1}`,
                        porteur: (i + k) % 2 ? 'ES' : 'OBS',
                        date_cible: (i + k) % 3 ? '2099-01-01' : '2020-01-01'
                    })
                )
            );
        // Plus de lots de 500 lignes commentées : compteurs, par porteur, relance et export doivent suivre
        const premieres = (await admin.get(`/api/rida/${gros}/lignes`)).data.slice(0, 700);
        for (let i = 0; i < premieres.length; i += 100)
            await Promise.all(
                premieres.slice(i, i + 100).map((l: any) =>
                    admin.post(`/api/rida/${gros}/lignes/${l.id}/commentaires`, {
                        texte: 'Point @ES',
                        date: '2026-01-05'
                    })
                )
            );
        const t0 = Date.now();
        const lignes = (await admin.get(`/api/rida/${gros}/lignes`)).data;
        const liste = (await admin.get('/api/rida')).data.find((r: any) => r.id === gros);
        expect(lignes).toHaveLength(5000);
        expect(liste.nb_lignes).toBe(5000);
        expect(lignes.filter((l: any) => l.nb_commentaires === 1)).toHaveLength(700);
        expect(lignes.reduce((n: number, l: any) => n + l.nb_mentions, 0)).toBe(700);
        expect((await admin.get('/api/rida/par-porteur')).status).toBe(200);
        const r = await admin.post('/api/rida/relance', { porteur: 'ES', rida_ids: [gros] });
        expect(r.status, server.logs.slice(-1500)).toBe(200);
        const relance = r.data.mails[0];
        expect(relance.nb_lignes).toBe(2500);
        expect(Date.now() - t0).toBeLessThan(5000);
    }, 120000);
});
