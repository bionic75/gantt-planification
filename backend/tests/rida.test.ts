// RIDA : interrupteur d'administration, accès, RIDA, lignes, référentiels
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let admin: Client;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

let seq = 0;
const nouveauRida = async (extra = {}) => {
    const r = await admin.post('/api/rida', { nom: `49_Angers_${Date.now().toString(36)}_${++seq}`, ...extra });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    return r.data.id as number;
};

describe("accès à l'application", () => {
    it('sans accès attribué : routes refusées (403) et absente des applications disponibles', async () => {
        expect((await admin.get('/api/rida')).status).toBe(403);
        const user = await createUser(admin, { is_user: 1 });
        const client = await loginAs(server, user, 'user');
        expect((await client.get('/api/rida')).status).toBe(403);
        expect((await client.get('/api/check-session')).data.availableApps ?? []).not.toContain('rida');
    });

    it("l'accès s'attribue par compte dans l'administration (réservé à l'administrateur), puis se retire", async () => {
        const user = await createUser(admin, { is_user: 1 });
        const autre = await createUser(admin, { is_user: 1 });
        const client = await loginAs(server, user, 'user');
        expect((await client.post('/api/app-access/rida/users', { userId: user.id })).status).toBe(403);
        expect((await admin.get('/api/app-access')).data.rida.label).toBe('RIDA');

        await accesRida(admin, true, user.id);
        expect((await client.get('/api/rida')).status).toBe(200);
        expect((await client.get('/api/check-session')).data.availableApps ?? []).toContain('rida');
        // un autre compte n'est pas concerné
        expect((await loginAs(server, autre, 'user').then(c => c.get('/api/rida'))).status).toBe(403);
        expect((await admin.get('/api/app-access')).data.rida.users.map((u: { id: number }) => u.id)).toContain(
            user.id
        );

        await accesRida(admin, false, user.id);
        expect((await client.get('/api/rida')).status).toBe(403);
        await accesRida(admin, true); // l'administrateur garde l'accès pour la suite
    });
});

describe('RIDA et chef de projet', () => {
    it("création réservée à l'administrateur, nom unique, chef de projet modifiable par tous", async () => {
        const user = await createUser(admin, { is_user: 1 });
        await accesRida(admin, true, user.id);
        const client = await loginAs(server, user, 'user');
        expect((await client.post('/api/rida', { nom: 'X' })).status).toBe(403);

        const id = await nouveauRida();
        const nom = (await admin.get(`/api/rida/${id}`)).data.nom;
        expect((await admin.post('/api/rida', { nom })).status).toBe(400);

        expect((await client.put(`/api/rida/${id}`, { chef_projet_id: user.id })).status).toBe(200);
        const detail = (await client.get(`/api/rida/${id}`)).data;
        expect(detail.chef_projet_id).toBe(user.id);
        expect(detail.chef_projet_nom).toBeTruthy();
        expect((await client.put(`/api/rida/${id}`, { chef_projet_id: 999999 })).status).toBe(400);
    });

    it("suppression réservée à l'administrateur", async () => {
        const user = await createUser(admin, { is_user: 1 });
        await accesRida(admin, true, user.id);
        const client = await loginAs(server, user, 'user');
        const id = await nouveauRida();
        expect((await client.delete(`/api/rida/${id}`)).status).toBe(403);
        expect((await admin.delete(`/api/rida/${id}`)).status).toBe(200);
        expect((await admin.get(`/api/rida/${id}`)).status).toBe(404);
    });
});

describe('lignes', () => {
    it('numéros séquentiels jamais réutilisés, valeurs par défaut, tracabilité', async () => {
        const id = await nouveauRida();
        const a = (await admin.post(`/api/rida/${id}/lignes`, { description: 'Première' })).data;
        const b = (await admin.post(`/api/rida/${id}/lignes`, { description: 'Seconde' })).data;
        expect([a.numero, b.numero]).toEqual([1, 2]);
        expect(a).toMatchObject({ type: 'Action', statut: 'En cours', diffusable: 0 });
        expect(a.created_by).toBeTruthy();

        await admin.delete(`/api/rida/${id}/lignes/${b.id}`);
        const c = (await admin.post(`/api/rida/${id}/lignes`, { description: 'Troisième' })).data;
        expect(c.numero).toBe(3);
    });

    it('modification partielle, validation des dates et du référentiel', async () => {
        const id = await nouveauRida();
        const l = (await admin.post(`/api/rida/${id}/lignes`, { description: 'x' })).data;
        const url = `/api/rida/${id}/lignes/${l.id}`;
        const ok = await admin.put(url, {
            statut: 'Clos',
            date_cible: '2027-02-03',
            porteur: 'ANS/ES',
            diffusable: true
        });
        expect(ok.status).toBe(200);
        expect(ok.data).toMatchObject({
            statut: 'Clos',
            date_cible: '2027-02-03',
            porteur: 'ANS/ES',
            diffusable: 1,
            description: 'x'
        });

        expect((await admin.put(url, { date_cible: '03/02/2027' })).status).toBe(400);
        expect((await admin.put(url, { date_cible: '2027-02-30' })).status).toBe(400);
        expect((await admin.put(url, { statut: 'Inconnu' })).status).toBe(400);
        expect((await admin.put(url, { type: '' })).status).toBe(400);
        expect((await admin.put(`/api/rida/${id}/lignes/999999`, { porteur: 'a' })).status).toBe(404);
    });

    it('en retard : date cible passée et statut ni Clos ni Annulé', async () => {
        const id = await nouveauRida();
        const mk = (statut: string, date_cible: string | null) =>
            admin.post(`/api/rida/${id}/lignes`, { description: 'x', statut, date_cible });
        await mk('En cours', '2020-01-01');
        await mk('Clos', '2020-01-01');
        await mk('Annulé', '2020-01-01');
        await mk('En attente', '2999-01-01');
        await mk('En cours', null);
        const lignes = (await admin.get(`/api/rida/${id}/lignes`)).data;
        expect(lignes.map((l: any) => l.en_retard)).toEqual([true, false, false, false, false]);
        const synthese = (await admin.get(`/api/rida/${id}`)).data;
        expect(synthese).toMatchObject({ nb_lignes: 5, nb_ouvertes: 3, nb_en_retard: 1 });
    });

    it('une ligne ne se modifie pas via un autre RIDA', async () => {
        const a = await nouveauRida();
        const b = await nouveauRida();
        const l = (await admin.post(`/api/rida/${a}/lignes`, { description: 'x' })).data;
        expect((await admin.put(`/api/rida/${b}/lignes/${l.id}`, { porteur: 'p' })).status).toBe(404);
    });
});

describe('référentiels', () => {
    it("valeurs initiales, ajout et désactivation réservés à l'administrateur", async () => {
        const user = await createUser(admin, { is_user: 1 });
        await accesRida(admin, true, user.id);
        const client = await loginAs(server, user, 'user');
        const ref = (await client.get('/api/rida/referentiels')).data;
        expect(ref.type.map((v: any) => v.valeur)).toEqual(['Information', 'Décision', 'Action']);
        expect(ref.statut.map((v: any) => v.valeur)).toContain('A lancer');
        expect((await client.post('/api/rida/referentiels', { nature: 'type', valeur: 'Pilotage' })).status).toBe(403);

        const ajout = await admin.post('/api/rida/referentiels', { nature: 'type', valeur: 'Pilotage' });
        expect(ajout.status).toBe(200);
        expect((await admin.post('/api/rida/referentiels', { nature: 'type', valeur: 'Pilotage' })).status).toBe(400);
        expect((await admin.post('/api/rida/referentiels', { nature: 'zzz', valeur: 'x' })).status).toBe(400);

        const id = await nouveauRida();
        expect((await admin.post(`/api/rida/${id}/lignes`, { type: 'Pilotage', description: 'x' })).status).toBe(200);
        await admin.put(`/api/rida/referentiels/${ajout.data.id}`, { actif: false });
        expect((await admin.post(`/api/rida/${id}/lignes`, { type: 'Pilotage', description: 'x' })).status).toBe(400);
    });
});
