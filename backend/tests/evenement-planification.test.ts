// Événement ordinaire (onglet Événements / Cartographie) : les experts participants doivent être en « 2 - 2 » sur la
// période ; leurs demi-journées passent à l'activité « 9 - Événement », verrouillée tant que l'événement existe.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createExpert, createUser, loginAs, rendreDisponible } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;
let expert: { user: { id: number }; resource: { id: number } };
let libre: { user: { id: number }; resource: { id: number } };

const cle = (res: number, type: string, jour: string, h: string) => `${res}_${type}_${jour}_${h}`;
const planning = async () => (await admin.get('/api/schedule')).data as Record<string, string>;
const evenement = (extra: Record<string, unknown> = {}) => ({
    startDate: '2027-05-10',
    endDate: '2027-05-11',
    label: 'Congrès SFMU',
    participants: [expert.user.id],
    ...extra
});

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    expert = await createExpert(admin);
    libre = await createExpert(admin);
    await rendreDisponible(admin, expert.resource.id, '2027-05-10', '2027-05-12');
    await rendreDisponible(admin, libre.resource.id, '2027-05-10', '2027-05-12');
});
afterAll(() => server?.stop());

describe('événement ordinaire et planification des experts', () => {
    it('refuse un expert qui n’est pas en 2 - 2 sur toute la période', async () => {
        const indispo = await createExpert(admin); // aucune cellule : indisponible
        const r = await admin.post('/api/my-custom-events', evenement({ participants: [indispo.user.id] }));
        expect(r.status).toBe(400);
        expect(r.data.error).toMatch(/non disponible/);
    });

    let eventId: number;
    it('création : demi-journées en « 2 / 9 » pour l’expert, personne d’autre touchée', async () => {
        const r = await admin.post('/api/my-custom-events', evenement());
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        eventId = r.data.eventId;
        const p = await planning();
        for (const jour of ['2027-05-10', '2027-05-11'])
            for (const h of ['AM', 'PM']) {
                expect(p[cle(expert.resource.id, 'available', jour, h)]).toBe('2');
                expect(p[cle(expert.resource.id, 'activity', jour, h)]).toBe('9');
            }
        expect(p[cle(expert.resource.id, 'activity', '2027-05-12', 'AM')]).toBe('2');
        expect(p[cle(libre.resource.id, 'activity', '2027-05-10', 'AM')]).toBe('2');
    });

    it('les dates particulières donnent les comptes participants (lien avec la planification)', async () => {
        const dates = (await admin.get('/api/ics-files/special-dates/all')).data;
        const liste = Array.isArray(dates) ? dates : (dates.dates ?? dates.events ?? []);
        const evt = liste.find((d: any) => d.config?.eventId === eventId);
        expect(evt?.config.participantIds).toEqual([expert.user.id]);
    });

    it('les cellules liées ne se modifient plus depuis la planification (409), les autres si', async () => {
        const refuse = await admin.post('/api/schedule', {
            [cle(expert.resource.id, 'activity', '2027-05-10', 'AM')]: '5'
        });
        expect(refuse.status).toBe(409);
        expect(refuse.data.error).toMatch(/liée à un événement/);
        const refuse2 = await admin.post('/api/schedule/save', {
            updates: [{ key: cle(expert.resource.id, 'available', '2027-05-11', 'PM'), value: '1' }]
        });
        expect([409, 404]).toContain(refuse2.status);
        const ok = await admin.post('/api/schedule', {
            [cle(expert.resource.id, 'activity', '2027-05-12', 'AM')]: '5'
        });
        expect(ok.status).toBe(200);
        // cellule liée inchangée dans une sauvegarde complète : acceptée
        const inchange = await admin.post('/api/schedule', {
            [cle(expert.resource.id, 'activity', '2027-05-10', 'AM')]: '9'
        });
        expect(inchange.status).toBe(200);
    });

    it('modification : période réduite, demi-journées libérées ; période occupée refusée, état conservé', async () => {
        const r = await admin.put(`/api/my-custom-events/${eventId}`, evenement({ endDate: '2027-05-10' }));
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        let p = await planning();
        expect(p[cle(expert.resource.id, 'activity', '2027-05-10', 'PM')]).toBe('9');
        expect(p[cle(expert.resource.id, 'activity', '2027-05-11', 'AM')]).toBe('2');
        // 12/05 AM est en « 5 » (posé plus haut) : l'événement ne peut pas s'y étendre
        const refus = await admin.put(`/api/my-custom-events/${eventId}`, evenement({ endDate: '2027-05-12' }));
        expect(refus.status).toBe(400);
        p = await planning();
        expect(p[cle(expert.resource.id, 'activity', '2027-05-10', 'AM')]).toBe('9');
        expect(p[cle(expert.resource.id, 'activity', '2027-05-11', 'AM')]).toBe('2');
        expect(p[cle(expert.resource.id, 'activity', '2027-05-12', 'AM')]).toBe('5');
    });

    it('suppression : demi-journées rendues à « 2 - En attente d’affectation »', async () => {
        const r = await admin.delete(`/api/my-custom-events/${eventId}`);
        expect(r.status).toBe(200);
        const p = await planning();
        for (const h of ['AM', 'PM']) expect(p[cle(expert.resource.id, 'activity', '2027-05-10', h)]).toBe('2');
    });

    it('« Me retirer » libère les demi-journées de l’expert', async () => {
        const e2 = await createUser(admin, { is_expert: 1, resource_id: libre.resource.id });
        await rendreDisponible(admin, libre.resource.id, '2027-06-01', '2027-06-01');
        const c = await admin.post('/api/my-custom-events', {
            startDate: '2027-06-01',
            label: 'Webinaire',
            participants: [e2.id],
            period: 'AM'
        });
        expect(c.status, JSON.stringify(c.data)).toBe(200);
        expect((await planning())[cle(libre.resource.id, 'activity', '2027-06-01', 'AM')]).toBe('9');
        expect((await planning())[cle(libre.resource.id, 'activity', '2027-06-01', 'PM')]).toBe('2');
        const client = await loginAs(server, e2, 'expert');
        const l = await client.delete(`/api/my-custom-events/${c.data.eventId}/join`);
        expect(l.status, JSON.stringify(l.data)).toBe(200);
        expect((await planning())[cle(libre.resource.id, 'activity', '2027-06-01', 'AM')]).toBe('2');
    });
});
