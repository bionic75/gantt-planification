// Formations présentielles : lien SAMU sans compte, inscriptions, historique, effacement, émargement
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, BROWSER_PATH, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { createClient, type Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';

let server: TestServer;
let admin: Client;
let anonyme: Client;
let token = '';

const base = '/api/affectation/formations';
const parametres = {
    lundi: '2030-01-07',
    effectifs: { arm: 20, mru: 4, mrl: 0, osnp: 12, divers: 0 },
    dureeAmu: 180,
    dureeAutres: 90,
    ratio: 2,
    relaisAmu: null,
    relaisAutres: null,
    salles: [{ nom: 'Salle 1', positions: 4 }],
    experts: ['Jade BENJAMIN']
};
const gestion = async () => (await admin.get(`${base}/inscriptions?samu=SAMU%2025`)).data;
const page = async () => anonyme.get(`/api/inscriptions-publiques/${token}`);
const apprenant = { nom: 'Durand', prenom: 'Alice', profil: 'ARM', email: '', saisi_par: 'Cadre SAMU' };
const sequence = async () => (await page()).data.sequences.find((s: any) => s.population === 'AMU');
const inscrire = (reference: string, autres: object = {}) =>
    anonyme.post(`/api/inscriptions-publiques/${token}/apprenants`, { ...apprenant, reference, ...autres });

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    anonyme = createClient(server.client().baseUrl);
    await admin.post('/api/affectation/projects', {
        samu_name: 'SAMU 25',
        date_debut: '2030-01-07',
        date_fin: '2030-06-30'
    });
    await admin.put(base, { samu_name: 'SAMU 25', parametres, variante: 'court' });
    await admin.post(`${base}/versions`, { samu_name: 'SAMU 25' });
});
afterAll(() => server?.stop());

describe('lien SAMU', () => {
    it('exige un planning validé', async () => {
        expect((await admin.post(`${base}/lien`, { samu_name: 'SAMU 25' })).status).toBe(400);
        const [ligne] = (await admin.get(base)).data.plans;
        await admin.put(`${base}/versions/${ligne.id}`, { valide: true });
        const r = await admin.post(`${base}/lien`, { samu_name: 'SAMU 25' });
        expect(r.status).toBe(200);
        token = r.data.token;
        expect(token.length).toBeGreaterThanOrEqual(32);
        expect((await gestion()).lien.token).toBe(token);
    });

    it('page sans compte ; la gestion reste réservée aux comptes', async () => {
        const r = await page();
        expect(r.status).toBe(200);
        expect(r.data.samu).toBe('SAMU 25');
        expect(r.data.sequences[0]).toMatchObject({ inscrits: [], salle: 'Salle 1' });
        expect((await anonyme.get(`${base}/inscriptions?samu=SAMU%2025`)).status).toBe(401);
        expect((await anonyme.get('/api/inscriptions-publiques/inconnu')).status).toBe(404);
    });
});

describe('inscriptions', () => {
    it('saisie contrôlée', async () => {
        const { reference } = await sequence();
        expect((await inscrire(reference, { nom: ' ' })).status).toBe(400);
        expect((await inscrire(reference, { profil: 'X' })).status).toBe(400);
        expect((await inscrire(reference, { email: 'faux' })).status).toBe(400);
        expect((await inscrire(reference, { saisi_par: '' })).status).toBe(400);
        expect((await inscrire('F-00000000')).status).toBe(404);
    });

    it('capacité non dépassable, même en parallèle', async () => {
        const { reference, capacite } = await sequence();
        const envois = Array.from({ length: capacite + 3 }, (_, i) => inscrire(reference, { prenom: `P${i}` }));
        const statuts = (await Promise.all(envois)).map(r => r.status);
        expect(statuts.filter(s => s === 200)).toHaveLength(capacite);
        expect((await sequence()).inscrits).toHaveLength(capacite);
    });

    it('modifier et retirer sont inscrits à l’historique', async () => {
        const [a] = (await sequence()).inscrits;
        const url = `/api/inscriptions-publiques/${token}/apprenants/${a.id}`;
        expect((await anonyme.put(url, { ...a, nom: 'Martin', saisi_par: 'Cadre' })).status).toBe(200);
        expect((await anonyme.delete(url, { saisi_par: 'Cadre' })).status).toBe(200);
        const actions = (await gestion()).historique.filter((h: any) => h.inscription_id === a.id);
        expect(actions.map((h: any) => h.action).sort()).toEqual(['ajout', 'modification', 'retrait']);
        expect(JSON.stringify(actions)).toContain('Martin');
        // La page SAMU ne montre pas l'historique
        expect((await page()).data.historique).toBeUndefined();
    });

    it('un expert saisit aussi depuis la plateforme', async () => {
        const { reference } = await sequence();
        const r = await admin.post(`${base}/inscriptions`, { ...apprenant, samu_name: 'SAMU 25', reference });
        expect(r.status).toBe(200);
    });

    it('régénérer le planning est refusé tant que des apprenants sont inscrits', async () => {
        const r = await admin.put(base, { samu_name: 'SAMU 25', parametres, variante: 'court' });
        expect(r.status).toBe(400);
    });

    it('séquence déplacée dans le planning validé : signalée', async () => {
        const s = (await admin.get(`${base}/plan?samu=SAMU%2025`)).data.plan.sequences.find(
            (x: any) => x.population === 'AMU'
        );
        await admin.put(`${base}/sequences/${s.id}`, { ...s, date: '2030-02-04' });
        const [ligne] = (await admin.get(base)).data.plans;
        await admin.put(`${base}/versions/${ligne.id}/contenu`);
        const deplacee = (await page()).data.sequences.find((x: any) => x.reference === s.reference);
        expect(deplacee.inscrits[0].avant).toContain(s.date.split('-').reverse().join('/'));
    });

    it.skipIf(!BROWSER_PATH)(
        'feuilles d’émargement en PDF',
        async () => {
            const r = await admin.get(`${base}/emargement?samu=SAMU%2025`);
            expect(r.status).toBe(200);
            expect(String(r.data).startsWith('%PDF')).toBe(true);
        },
        60000
    );
});

describe('formation des relais', () => {
    const relais = async () => (await gestion()).sequences.filter((s: any) => s.population === 'RELAIS');
    const inscrireRelais = (reference: string, prenom: string) =>
        admin.post(`${base}/inscriptions`, { ...apprenant, samu_name: 'SAMU 25', reference, prenom });

    it('séances relais absentes du lien public', async () => {
        expect((await relais()).length).toBe(3);
        expect((await page()).data.sequences.some((s: any) => s.population === 'RELAIS')).toBe(false);
        const [r] = await relais();
        expect((await inscrire(r.reference)).status).toBe(404);
    });

    it('un relais saisi une fois figure sur les trois séances', async () => {
        const [, deuxieme] = await relais();
        expect((await inscrireRelais(deuxieme.reference, 'Relais')).status).toBe(200);
        const seances = await relais();
        for (const s of seances) expect(s.inscrits.map((i: any) => i.prenom)).toEqual(['Relais']);
        expect(new Set(seances.map((s: any) => s.inscrits[0].id)).size).toBe(1);
    });

    it('places comptées pour la formation entière', async () => {
        const seances = await relais();
        const libres = seances[0].capacite - seances[0].inscrits.length;
        for (let i = 0; i < libres; i++)
            expect((await inscrireRelais(seances[i % 3].reference, `R${i}`)).status).toBe(200);
        expect((await inscrireRelais(seances[2].reference, 'Trop')).status).toBe(409);
    });

    it.skipIf(!BROWSER_PATH)(
        'émargement d’une séance relais : les trois feuilles',
        async () => {
            const [s] = await relais();
            const r = await admin.get(`${base}/emargement?samu=SAMU%2025&reference=${s.reference}`);
            expect(r.status).toBe(200);
            expect(String(r.data).match(/\/Type\s*\/Page\b/g)).toHaveLength(3);
        },
        60000
    );

    it('le lien public ne modifie ni ne retire un relais', async () => {
        const [s] = await relais();
        const url = `/api/inscriptions-publiques/${token}/apprenants/${s.inscrits[0].id}`;
        expect((await anonyme.put(url, { ...apprenant, saisi_par: 'Cadre' })).status).toBe(404);
        expect((await anonyme.delete(url, { saisi_par: 'Cadre' })).status).toBe(404);
    });
});

describe('effacement et révocation', () => {
    it('seul un administrateur efface, noms retirés de l’historique', async () => {
        const user = await createUser(admin, { is_user: 1 });
        const simple = await loginAs(server, user, 'user');
        expect((await simple.delete(`${base}/inscriptions?samu=SAMU%2025`)).status).toBe(403);
        expect((await admin.delete(`${base}/inscriptions?samu=SAMU%2025`)).status).toBe(200);
        const apres = await gestion();
        expect(apres.sequences.flatMap((s: any) => s.inscrits)).toEqual([]);
        expect(apres.historique).toEqual([]);
    });

    it('un seul apprenant effacé, avec son historique', async () => {
        const { reference } = await sequence();
        const a = (await inscrire(reference)).data;
        const b = (await inscrire(reference, { prenom: 'Bruno' })).data;
        expect((await admin.delete(`${base}/apprenants/${a.id}?samu=SAMU%2025`)).status).toBe(200);
        const apres = await gestion();
        expect(apres.sequences.flatMap((s: any) => s.inscrits).map((i: any) => i.id)).toEqual([b.id]);
        expect(apres.historique.map((h: any) => h.inscription_id)).toEqual([b.id]);
    });

    it('lien renouvelé puis révoqué : l’ancien ne répond plus', async () => {
        const ancien = token;
        token = (await admin.post(`${base}/lien`, { samu_name: 'SAMU 25' })).data.token;
        expect(token).not.toBe(ancien);
        expect((await anonyme.get(`/api/inscriptions-publiques/${ancien}`)).status).toBe(404);
        await admin.delete(`${base}/lien?samu=SAMU%2025`);
        expect((await page()).status).toBe(404);
    });
});
