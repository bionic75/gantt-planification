// RIDA, tableau avancé : journal de commentaires et mentions, duplication, ordre, règles de mise en forme, vues
// enregistrées, page « par porteur »
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let admin: Client;
let idAutre = 0;
let autre: Client;
let ridaId: number;

const lignes = async () => (await admin.get(`/api/rida/${ridaId}/lignes`)).data as any[];
const ajouter = async (corps: object) => (await admin.post(`/api/rida/${ridaId}/lignes`, corps)).data;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    const user = await createUser(admin, { is_user: 1 });
    autre = await loginAs(server, user, 'user');
    idAutre = user.id;
    await accesRida(admin, true, idAutre);
    ridaId = (await admin.post('/api/rida', { nom: 'TAB_Test' })).data.id;
});
afterAll(() => server?.stop());

describe('commentaires et mentions', () => {
    it('ajout (date du jour par défaut), mentions, tri du plus récent au plus ancien, compteurs', async () => {
        const l = await ajouter({ description: 'Ligne A', porteur: 'ES/ANS' });
        const base = `/api/rida/${ridaId}/lignes/${l.id}/commentaires`;
        const vide = await admin.post(base, { texte: '   ' });
        expect(vide.status).toBe(400);
        expect((await admin.post(base, { texte: 'ancien', date: '2026-01-05' })).status).toBe(200);
        expect((await admin.post(base, { texte: 'À voir avec @ES et @Philippe', date: '2026-03-01' })).status).toBe(
            200
        );
        expect((await admin.post(base, { texte: 'date fausse', date: '2026-02-31' })).status).toBe(400);
        const sansDate = await admin.post(base, { texte: 'du jour' });
        expect(sansDate.status).toBe(200);

        const liste = (await admin.get(base)).data;
        expect(liste.map((c: any) => c.texte)).toEqual(['du jour', 'À voir avec @ES et @Philippe', 'ancien']);
        expect(liste[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(liste[0].auteur_nom).toBeTruthy();
        expect(liste[1].mentions.map((m: any) => m.mention).sort()).toEqual(['ES', 'Philippe']);

        const ligne = (await lignes()).find(x => x.id === l.id);
        expect(ligne).toMatchObject({ nb_commentaires: 3, nb_mentions: 2 });
    });

    it('modification : les mentions suivent le texte, une mention traitée le reste', async () => {
        const l = await ajouter({ description: 'Ligne B' });
        const base = `/api/rida/${ridaId}/lignes/${l.id}/commentaires`;
        const { id } = (await admin.post(base, { texte: '@ES et @ANS' })).data;
        const avant = (await admin.get(base)).data[0].mentions;
        const es = avant.find((m: any) => m.mention === 'ES');
        expect((await admin.put(`/api/rida/mentions/${es.id}`, { traitee: true })).status).toBe(200);

        expect((await admin.put(`${base}/${id}`, { texte: '@ES seulement', date: '2026-04-01' })).status).toBe(200);
        const apres = (await admin.get(base)).data[0];
        expect(apres).toMatchObject({ texte: '@ES seulement', date: '2026-04-01' });
        expect(apres.mentions.map((m: any) => [m.mention, m.traitee])).toEqual([['ES', 1]]);

        expect((await admin.delete(`${base}/${id}`)).status).toBe(200);
        expect((await admin.get(base)).data).toEqual([]);
        expect((await admin.put(`${base}/999999`, { texte: 'x' })).status).toBe(404);
    });

    it("un commentaire n'est pas accessible par la ligne d'un autre RIDA ; suppression de ligne purge le journal", async () => {
        const l = await ajouter({ description: 'Ligne C' });
        await admin.post(`/api/rida/${ridaId}/lignes/${l.id}/commentaires`, { texte: 'pour @Zoé' });
        const autreRida = (await admin.post('/api/rida', { nom: 'TAB_Autre' })).data.id;
        expect((await admin.get(`/api/rida/${autreRida}/lignes/${l.id}/commentaires`)).status).toBe(404);

        const avant = (await admin.get('/api/rida/par-porteur')).data.find((g: any) => g.porteur === 'Zoé');
        expect(avant.mentions).toHaveLength(1);
        await admin.delete(`/api/rida/${ridaId}/lignes/${l.id}`);
        const apres = (await admin.get('/api/rida/par-porteur')).data.find((g: any) => g.porteur === 'Zoé');
        expect(apres).toBeUndefined();
    });
});

describe('duplication et ordre', () => {
    it("duplique la ligne juste après l'originale, numéro neuf, sans commentaires ni clôture", async () => {
        const a = await ajouter({
            description: 'Dup source',
            statut: 'Clos',
            date_cloture: '2026-05-01',
            priorite: 'Haute'
        });
        const b = await ajouter({ description: 'Dup suivante' });
        await admin.post(`/api/rida/${ridaId}/lignes/${a.id}/commentaires`, { texte: 'reste sur la source' });
        const copie = (await admin.post(`/api/rida/${ridaId}/lignes/${a.id}/dupliquer`)).data;
        expect(copie.numero).toBeGreaterThan(b.numero);
        expect(copie).toMatchObject({
            description: 'Dup source',
            priorite: 'Haute',
            statut: 'En cours',
            date_cloture: null
        });
        const ordre = (await lignes()).map(l => l.id);
        expect(ordre.indexOf(copie.id)).toBe(ordre.indexOf(a.id) + 1);
        expect(ordre.indexOf(b.id)).toBe(ordre.indexOf(copie.id) + 1);
        expect((await admin.get(`/api/rida/${ridaId}/lignes/${copie.id}/commentaires`)).data).toEqual([]);
    });

    it('réordonne ; refuse une liste incomplète, répétée ou étrangère', async () => {
        const ids = (await lignes()).map(l => l.id);
        const inverse = [...ids].reverse();
        expect((await admin.put(`/api/rida/${ridaId}/ordre`, { ids: inverse })).status).toBe(200);
        expect((await lignes()).map(l => l.id)).toEqual(inverse);
        expect((await admin.put(`/api/rida/${ridaId}/ordre`, { ids: ids.slice(1) })).status).toBe(400);
        expect((await admin.put(`/api/rida/${ridaId}/ordre`, { ids: [ids[0], ...ids.slice(0, -1)] })).status).toBe(400);
        expect((await admin.put(`/api/rida/${ridaId}/ordre`, { ids: 'x' })).status).toBe(400);
    });
});

describe('règles de mise en forme', () => {
    it("règles d'origine lisibles par tous ; écriture réservée à l'administrateur ; validation", async () => {
        const r = (await autre.get('/api/rida/regles')).data as any[];
        expect(r.find(x => x.nom === 'Décision')).toMatchObject({ champ: 'type', valeur: 'Décision', cible: 'ligne' });
        expect(r.find(x => x.nom === 'Statut Clos').couleur_fond).toBe('#00B050');
        expect(r.find(x => x.nom === 'Date cible en retard')).toMatchObject({ champ: 'en_retard', operateur: 'vrai' });

        expect((await autre.post('/api/rida/regles', { champ: 'statut', valeur: 'X' })).status).toBe(403);
        expect((await admin.post('/api/rida/regles', { champ: 'inconnu' })).status).toBe(400);
        expect(
            (await admin.post('/api/rida/regles', { champ: 'statut', valeur: 'X', couleur_fond: 'rouge' })).status
        ).toBe(400);

        const { id } = (
            await admin.post('/api/rida/regles', {
                nom: 'Test',
                champ: 'porteur',
                operateur: 'contient',
                valeur: 'ANS',
                couleur_fond: '#FFAA00'
            })
        ).data;
        expect((await admin.put(`/api/rida/regles/${id}`, { actif: 0, gras: 1 })).status).toBe(200);
        const apres = ((await admin.get('/api/rida/regles')).data as any[]).find(x => x.id === id);
        expect(apres).toMatchObject({ actif: 0, gras: 1, couleur_fond: '#FFAA00' });
        expect((await admin.delete(`/api/rida/regles/${id}`)).status).toBe(200);
        expect((await admin.delete(`/api/rida/regles/${id}`)).status).toBe(404);
    });

    it("supprimer toutes les règles d'origine ne les recrée pas", async () => {
        for (const r of (await admin.get('/api/rida/regles')).data) await admin.delete(`/api/rida/regles/${r.id}`);
        expect((await admin.get('/api/rida/regles')).data).toEqual([]);
    });
});

describe('vues enregistrées', () => {
    const config = { recherche: 'dns', filtres: { statut: ['En cours'] }, tri: [{ champ: 'date_cible', sens: 'asc' }] };

    it("vue privée invisible des autres, partagée visible ; modification réservée à l'auteur et à l'administrateur", async () => {
        const privee = (await autre.post('/api/rida/vues', { nom: 'Ma vue', rida_id: ridaId, config })).data.id;
        const partagee = (await autre.post('/api/rida/vues', { nom: 'Vue commune', config, partagee: true })).data.id;

        const vuesAdmin = (await admin.get(`/api/rida/vues?rida=${ridaId}`)).data as any[];
        expect(vuesAdmin.map(v => v.nom)).toEqual(['Vue commune']);
        expect(vuesAdmin[0]).toMatchObject({ mienne: false, config });
        const vuesAutre = (await autre.get(`/api/rida/vues?rida=${ridaId}`)).data as any[];
        expect(vuesAutre.map(v => v.nom).sort()).toEqual(['Ma vue', 'Vue commune']);

        expect((await admin.get(`/api/rida/vues?rida=${ridaId + 999}`)).data).toHaveLength(1);
        expect((await autre.get(`/api/rida/vues?rida=${ridaId + 999}`)).data.map((v: any) => v.nom)).toEqual([
            'Vue commune'
        ]);

        const seconde = await loginAs(server, await createUser(admin, { is_user: 1 }), 'user');
        expect((await seconde.put(`/api/rida/vues/${partagee}`, { nom: 'Volée' })).status).toBe(403);
        expect((await seconde.delete(`/api/rida/vues/${partagee}`)).status).toBe(403);
        expect((await admin.put(`/api/rida/vues/${partagee}`, { nom: 'Vue commune 2' })).status).toBe(200);
        expect((await autre.put(`/api/rida/vues/${privee}`, { partagee: true })).status).toBe(200);
        expect((await autre.delete(`/api/rida/vues/${privee}`)).status).toBe(200);
        expect((await autre.delete(`/api/rida/vues/${privee}`)).status).toBe(404);
    });

    it('nom et configuration validés', async () => {
        expect((await admin.post('/api/rida/vues', { nom: '', config })).status).toBe(400);
        expect((await admin.post('/api/rida/vues', { nom: 'x', config: [1] })).status).toBe(400);
        expect((await admin.post('/api/rida/vues', { nom: 'x', config: 'pas du json' })).status).toBe(400);
        expect((await admin.post('/api/rida/vues', { nom: 'x', config: { a: 'y'.repeat(25000) } })).status).toBe(400);
    });
});

describe('par porteur / mentionné', () => {
    it('actions ouvertes par porteur (multi-porteurs), retard, historiques exclus', async () => {
        const rida = (await admin.post('/api/rida', { nom: 'TAB_Porteurs' })).data.id;
        const nouveau = (corps: object) => admin.post(`/api/rida/${rida}/lignes`, corps);
        await nouveau({ description: 'Retard', porteur: 'OBS/ANS', date_cible: '2020-01-01' });
        await nouveau({ description: 'Fermée', porteur: 'OBS', statut: 'Clos' });
        await nouveau({ description: 'Sans porteur' });
        const histo = (await admin.post('/api/rida', { nom: 'TAB_Histo', statut: 'historique' })).data.id;
        await admin.post(`/api/rida/${histo}/lignes`, { description: 'Archivée', porteur: 'OBS' });

        const groupes = (await admin.get('/api/rida/par-porteur')).data as any[];
        const obs = groupes.find(g => g.porteur === 'OBS');
        expect(obs.actions.filter((a: any) => a.rida === 'TAB_Porteurs').map((a: any) => a.description)).toEqual([
            'Retard'
        ]);
        expect(obs.actions.some((a: any) => a.rida === 'TAB_Histo')).toBe(false);
        expect(obs.nb_en_retard).toBeGreaterThanOrEqual(1);
        expect(groupes.find(g => g.porteur === 'ANS').actions.some((a: any) => a.description === 'Retard')).toBe(true);
        expect(
            groupes.find(g => g.porteur === '(sans porteur)').actions.some((a: any) => a.description === 'Sans porteur')
        ).toBe(true);
    });

    it('une mention traitée disparaît de la page', async () => {
        const l = await ajouter({ description: 'Pour mention' });
        await admin.post(`/api/rida/${ridaId}/lignes/${l.id}/commentaires`, { texte: 'merci @Camille' });
        const g = (await admin.get('/api/rida/par-porteur')).data.find((x: any) => x.porteur === 'Camille');
        expect(g.mentions[0]).toMatchObject({ mention: 'Camille', rida: 'TAB_Test', numero: l.numero });
        await admin.put(`/api/rida/mentions/${g.mentions[0].id}`, { traitee: true });
        expect(
            (await admin.get('/api/rida/par-porteur')).data.find((x: any) => x.porteur === 'Camille')
        ).toBeUndefined();
        expect((await admin.put('/api/rida/mentions/999999', { traitee: true })).status).toBe(404);
    });

    it("l'application désactivée refuse tout (403)", async () => {
        await accesRida(admin, false, idAutre);
        for (const url of ['/api/rida/regles', '/api/rida/vues', '/api/rida/par-porteur'])
            expect((await autre.get(url)).status, url).toBe(403);
        await accesRida(admin, true, idAutre);
    });
});
