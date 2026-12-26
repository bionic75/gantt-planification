// Profil « Chef de projet » : comme Utilisateur, planification et événements en lecture seule ; ressources nécessaires et
// rafraîchissement Asana de ses déploiements dans l'Aide à l'affectation. Types d'événements réservés à l'Aide à
// l'affectation : création refusée dans l'application principale.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;
let chef: Client;
let autreChef: Client;
let utilisateur: Client;
let chefId: number;
let projetId: number;

const TYPES_RESERVES = [
    'mes',
    'mep',
    'reunionLancement',
    'visiteMetier',
    'visiteOb',
    'verifPrereq',
    'vftSite',
    'formation',
    'apd'
];

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    const compte = await createUser(admin, { is_chef_projet: 1 });
    chefId = compte.id;
    chef = await loginAs(server, compte, 'chef_projet');
    const autre = await createUser(admin, { is_chef_projet: 1 });
    autreChef = await loginAs(server, autre, 'chef_projet');
    utilisateur = await loginAs(server, await createUser(admin, { is_user: 1 }), 'user');
    for (const id of [chefId, autre.id])
        expect((await admin.post('/api/app-access/affectation/users', { userId: id })).status).toBe(200);
    const projet = await admin.post('/api/affectation/projects', {
        samu_name: `SAMU CP ${Date.now()}`,
        chef_projet_id: chefId,
        date_debut: '2027-01-04',
        date_mise_en_service: '2027-04-01',
        periods: { vft: [{ start: '2027-03-01', end: '2027-03-03', needed: 2 }] }
    });
    expect(projet.status, JSON.stringify(projet.data)).toBe(200);
    projetId = projet.data.id;
});
afterAll(() => server?.stop());

describe('profil Chef de projet', () => {
    it('session : profil actif et indicateur du compte', async () => {
        const s = (await chef.get('/api/check-session')).data;
        expect(s).toMatchObject({ activeProfile: 'chef_projet', is_chef_projet: true, is_user: false });
    });

    it('accès aux onglets : identique à Utilisateur', async () => {
        const { config } = (await chef.get('/api/tab-access')).data;
        expect(config.chef_projet).toEqual(config.user);
    });

    it('planification et événements en lecture seule', async () => {
        expect((await chef.get('/api/schedule')).status).toBe(200);
        expect((await chef.get('/api/my-custom-events')).status).toBe(200);
        for (const [methode, chemin] of [
            ['post', '/api/schedule'],
            ['post', '/api/schedule/save'],
            ['post', '/api/schedule/reset-month'],
            ['post', '/api/my-custom-events'],
            ['put', '/api/my-custom-events/1'],
            ['post', '/api/my-custom-events/1/join'],
            ['delete', '/api/my-custom-events/1/join']
        ] as const) {
            const r = await chef[methode](chemin, { startDate: '2027-01-04', label: 'X' });
            expect(r.status, `${methode} ${chemin}`).toBe(403);
        }
    });

    it('lecture des déploiements comme l’Utilisateur', async () => {
        expect((await chef.get('/api/affectation/projects')).status).toBe(200);
        expect((await chef.get('/api/affectation/config')).status).toBe(200);
    });
});

describe('événements de ses déploiements', () => {
    const base = () => `/api/affectation/projects/${projetId}`;

    it('le chef de projet du déploiement consulte, relie et crée un événement', async () => {
        const c = await chef.get(`${base()}/events-candidates`);
        expect(c.status, JSON.stringify(c.data)).toBe(200);
        expect(c.data.candidates.vft).toBeDefined();
        expect((await chef.put(`${base()}/event-link`, { key: 'vft', eventIds: [] })).status).toBe(200);
        // sans localisation du SAMU : refus métier (400), pas un refus d'accès
        const cree = await chef.post(`${base()}/event-create`, { key: 'vft', start: '2027-03-01', end: '2027-03-03' });
        expect(cree.status).not.toBe(403);
    });

    it('avec la localisation du SAMU, le chef de projet crée l’événement aux dates de l’activité et il est proposé', async () => {
        const loc = await admin.post('/api/locations', {
            libelle_long: `SAMU CP loc ${Date.now()}`,
            libelle_court: `SAMU CP ${projetId}`,
            adresse: '1 rue du Test, Paris'
        });
        expect(loc.status, JSON.stringify(loc.data)).toBeLessThan(300);
        const locId = loc.data.id ?? loc.data.location?.id;
        const projet = await admin.post('/api/affectation/projects', {
            samu_name: `SAMU CP ${projetId}`,
            location_id: locId,
            chef_projet_id: chefId,
            date_debut: '2027-01-04',
            periods: { vft: [{ start: '2027-03-01', end: '2027-03-03', needed: 2 }] }
        });
        expect(projet.status, JSON.stringify(projet.data)).toBe(200);
        const avecLoc = `/api/affectation/projects/${projet.data.id}`;
        const cree = await chef.post(`${avecLoc}/event-create`, { key: 'vft', start: '2027-03-01', end: '2027-03-03' });
        expect(cree.status, JSON.stringify(cree.data)).toBe(200);
        const c = (await chef.get(`${avecLoc}/events-candidates`)).data.candidates.vft;
        expect(c.linkedIds.length + (c.linked ? 1 : 0)).toBeGreaterThan(0);
    });

    it('refusé : autre chef de projet et utilisateur', async () => {
        for (const client of [autreChef, utilisateur]) {
            expect((await client.get(`${base()}/events-candidates`)).status).toBe(403);
            expect((await client.put(`${base()}/event-link`, { key: 'vft', eventIds: [] })).status).toBe(403);
            expect((await client.post(`${base()}/event-create`, { key: 'vft', start: '2027-03-01' })).status).toBe(403);
        }
    });
});

describe('ressources nécessaires et Asana de ses déploiements', () => {
    const needed = (client: Client, id: number, corps: unknown) =>
        client.put(`/api/affectation/projects/${id}/needed`, corps);
    const lire = async () =>
        (await admin.get('/api/affectation/projects')).data.projects.find((p: any) => p.id === projetId);

    it('le chef de projet du déploiement modifie le nombre de ressources d’une activité', async () => {
        const r = await needed(chef, projetId, { needed: { vft: 4 } });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect((await lire()).periods.vft[0]).toMatchObject({ start: '2027-03-01', end: '2027-03-03', needed: 4 });
    });

    it('refusé : autre chef de projet, utilisateur, valeur invalide ou activité sans ressources', async () => {
        expect((await needed(autreChef, projetId, { needed: { vft: 3 } })).status).toBe(403);
        expect((await needed(utilisateur, projetId, { needed: { vft: 3 } })).status).toBe(403);
        expect((await needed(chef, projetId, { needed: { vft: 0 } })).status).toBe(400);
        expect((await needed(chef, projetId, { needed: { vft: 11 } })).status).toBe(400);
        expect((await needed(chef, projetId, { needed: { cadrage: 2 } })).status).toBe(400);
        expect((await needed(chef, projetId, {})).status).toBe(400);
        expect((await lire()).periods.vft[0].needed).toBe(4);
    });

    it('l’administrateur garde la main', async () => {
        expect((await needed(admin, projetId, { needed: { vft: 1 } })).status).toBe(200);
        expect((await lire()).periods.vft[0].needed).toBe(1);
    });

    it('rafraîchissement Asana : autorisé pour son déploiement, refusé pour les autres', async () => {
        const propre = await chef.post(`/api/affectation/projects/${projetId}/asana-refresh`, {});
        expect(propre.status, JSON.stringify(propre.data)).not.toBe(403);
        expect((await autreChef.post(`/api/affectation/projects/${projetId}/asana-refresh`, {})).status).toBe(403);
        expect((await utilisateur.post(`/api/affectation/projects/${projetId}/asana-refresh`, {})).status).toBe(403);
        expect((await chef.post('/api/affectation/asana/refresh-all', {})).status).toBe(403);
    });

    it('le chef de projet ne modifie pas les dates du déploiement', async () => {
        expect((await chef.put(`/api/affectation/projects/${projetId}`, { samu_name: 'X' })).status).toBe(403);
    });
});

describe('types d’événements réservés à l’Aide à l’affectation', () => {
    it('signalés dans la liste des types, jamais « Autre(s) »', async () => {
        const types = (await admin.get('/api/event-types')).data.types;
        const reserves = types.filter((t: any) => t.reserve_affectation).map((t: any) => t.code);
        expect(reserves.sort()).toEqual([...TYPES_RESERVES].sort());
        expect(types.find((t: any) => t.code === 'autre').reserve_affectation).toBe(false);
    });

    it('création refusée depuis l’application principale, même par un administrateur', async () => {
        const types = (await admin.get('/api/event-types')).data.types;
        const reserve = types.find((t: any) => t.code === 'vftSite');
        const libre = types.find((t: any) => t.code === 'congres');
        const corps = (type: any) => ({ startDate: '2027-02-01', label: 'Test type réservé', type_id: type.id });
        expect((await utilisateur.post('/api/my-custom-events', corps(reserve))).status).toBe(400);
        expect((await admin.post('/api/my-custom-events', corps(reserve))).status).toBe(400);
        expect((await utilisateur.post('/api/my-custom-events', corps(libre))).status).toBe(200);
        expect((await admin.post('/api/my-custom-events', corps(libre))).status).toBe(200);
    });
});
