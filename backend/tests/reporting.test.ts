// Reporting et exports : disponibilités, astreintes / HNO, carte des événements, exports CSV
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createExpert, createResource, createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

const key = (resourceId: any, type: any, date: string, period: any) =>
    `${resourceId}_${type}_${date}${period ? `_${period}` : ''}`;

// Audit de sécurité, lot 4 : rapport de l'onglet Reporting, mêmes droits que les autres rapports
it('rapport astreintes / HNO réservé aux profils ayant accès au reporting', async () => {
    const user = await createUser(admin, { is_user: 1 });
    const client = await loginAs(server, user, 'user');
    const corps = { startMonth: 0, startYear: 2027, endMonth: 0, endYear: 2027, expertIds: [] };
    expect((await client.post('/api/reporting/hno-astreintes', corps)).status).toBe(403);
    expect((await admin.post('/api/reporting/hno-astreintes', corps)).status).not.toBe(403);
});

describe('disponibilités et affectations', () => {
    it('demi-journées comptées par mois, anciennes clés sans demi-journée incluses', async () => {
        const res = await createResource(admin, { taux: 80 });
        await admin.post('/api/schedule', {
            [key(res.id, 'available', '2027-03-01', 'AM')]: '2',
            [key(res.id, 'available', '2027-03-01', 'PM')]: '2',
            [key(res.id, 'activity', '2027-03-01', 'AM')]: '5',
            [key(res.id, 'available', '2027-03-02', 'AM')]: '3',
            [key(res.id, 'available', '2027-04-05', 'PM')]: '2',
            [key(res.id, 'activity', '2027-04-05', 'PM')]: '8'
        });
        const r = await admin.post('/api/reporting/availability', {
            startMonth: 2,
            startYear: 2027,
            endMonth: 3,
            endYear: 2027,
            expertIds: [res.id]
        });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data.months).toEqual([
            { year: 2027, month: 2 },
            { year: 2027, month: 3 }
        ]);
        expect(r.data.experts).toEqual([
            {
                id: res.id,
                name: `${res.prenom} ${res.nom}`,
                tauxMad: 80,
                avgWorkingDaysPerMonth: 22.5,
                monthlyStats: {
                    '2027-03': { workingDays: 23, available: 1, assigned: 0.5, leave: 0.5, rate: 50 },
                    '2027-04': { workingDays: 22, available: 0.5, assigned: 0.5, leave: 0, rate: 100 }
                }
            }
        ]);
        const diag = await admin.get(`/api/reporting/diagnose/${res.id}/2027/3`);
        expect(diag.data).toMatchObject({
            success: true,
            monthKey: '2027-03',
            totalRows: 4,
            summary: { availableSlots: 2, assignedSlots: 1, leaveSlots: 1, availableDays: 1 }
        });
        expect(diag.data.rawData[0]).toEqual({ date_key: '2027-03-01_AM', type: 'activity', value: '5' });
    });

    it('experts et période obligatoires', async () => {
        const body = { startMonth: 0, startYear: 2027, endMonth: 0, endYear: 2027 };
        expect((await admin.post('/api/reporting/availability', { ...body, expertIds: [] })).status).toBe(400);
        const res = await createResource(admin);
        const inverted = { ...body, startYear: 2028, expertIds: [res.id] };
        expect((await admin.post('/api/reporting/availability', inverted)).data.error).toBe('Période invalide');
    });
});

describe('astreintes / HNO', () => {
    it('une période à cheval sur deux mois est comptée une fois, au mois de son début', async () => {
        const { user, resource } = await createExpert(admin);
        const line = (type: any, date_debut: any, date_fin: any) => ({
            user_id: user.id,
            type,
            date_debut,
            date_fin,
            heure_debut: '18:00',
            heure_fin: '08:00',
            samu: 'SAMU 75',
            objet: 'x'
        });
        await admin.post('/api/astreintes', line('astreinte', '2027-05-30', '2027-06-02'));
        await admin.post('/api/astreintes', line('hno', '2027-06-10', '2027-06-10'));
        const orphan = await createResource(admin);
        const r = await admin.post('/api/reporting/hno-astreintes', {
            startMonth: 4,
            startYear: 2027,
            endMonth: 5,
            endYear: 2027,
            expertIds: [resource.id, orphan.id]
        });
        const byResource = Object.fromEntries(r.data.experts.map((e: any) => [e.resource_id, e.monthlyData]));
        expect(byResource[resource.id]).toEqual({
            '2027-4': { hno: 0, astreintes: 1 },
            '2027-5': { hno: 1, astreintes: 0 }
        });
        expect(byResource[orphan.id]).toEqual({
            '2027-4': { hno: 0, astreintes: 0 },
            '2027-5': { hno: 0, astreintes: 0 }
        });
    });
});

describe('astreintes / HNO alignés sur la planification et le CRA', () => {
    const rapport = async (user: any, resource: any, lignes: Array<[string, string, string, string?]>) => {
        for (const [type, date_debut, date_fin, heure_fin] of lignes) {
            const cree = await admin.post('/api/astreintes', {
                user_id: user.id,
                type,
                date_debut,
                date_fin,
                heure_debut: '18:00',
                heure_fin: heure_fin ?? '23:00',
                samu: 'SAMU 75',
                objet: 'x'
            });
            expect(cree.status, JSON.stringify(cree.data)).toBe(200);
        }
        const r = await admin.post('/api/reporting/hno-astreintes', {
            startMonth: 9,
            startYear: 2028,
            endMonth: 10,
            endYear: 2028,
            expertIds: [resource.id]
        });
        return r.data.experts;
    };

    it('compte une période du dernier jour du mois, et une seule pour quatre jours d’affilée', async () => {
        const { user, resource } = await createExpert(admin);
        const [e] = await rapport(user, resource, [
            ['hno', '2028-11-30', '2028-11-30'],
            ['astreinte', '2028-10-28', '2028-10-31']
        ]);
        expect(e.monthlyData).toEqual({
            '2028-9': { hno: 0, astreintes: 1 },
            '2028-10': { hno: 1, astreintes: 0 }
        });
    });

    it('deux interventions HNO le même jour : un seul jour ; fin à 00:00 : une astreinte', async () => {
        const { user, resource } = await createExpert(admin);
        const [e] = await rapport(user, resource, [
            ['hno', '2028-10-05', '2028-10-05'],
            ['hno', '2028-10-05', '2028-10-05'],
            ['astreinte', '2028-10-10', '2028-10-11', '00:00']
        ]);
        expect(e.monthlyData['2028-9']).toEqual({ hno: 1, astreintes: 1 });
    });
});

describe('astreintes continues', () => {
    const compter = async (lignes: Array<[string, string, string, string, string]>) => {
        const { user, resource } = await createExpert(admin);
        for (const [type, date_debut, heure_debut, date_fin, heure_fin] of lignes) {
            const corps = { user_id: user.id, type, date_debut, date_fin, heure_debut, heure_fin };
            const cree = await admin.post('/api/astreintes', { ...corps, samu: 'SAMU 75', objet: 'x' });
            expect(cree.status, JSON.stringify(cree.data)).toBe(200);
        }
        const r = await admin.post('/api/reporting/hno-astreintes', {
            startMonth: 9,
            startYear: 2029,
            endMonth: 10,
            endYear: 2029,
            expertIds: [resource.id]
        });
        return r.data.experts[0].monthlyData;
    };

    it('une nuit de 20h à 7h le lendemain compte pour une astreinte', async () => {
        const mois = await compter([
            ['astreinte', '2029-10-13', '20:00', '2029-10-14', '07:00'],
            ['astreinte', '2029-10-15', '20:00', '2029-10-16', '07:00']
        ]);
        expect(mois['2029-9'].astreintes).toBe(2);
    });

    it('une nuit saisie en deux lignes, même d’un mois sur l’autre, reste une seule astreinte', async () => {
        const mois = await compter([
            ['astreinte', '2029-10-31', '18:00', '2029-10-31', '23:59'],
            ['astreinte', '2029-11-01', '00:00', '2029-11-01', '08:00']
        ]);
        expect([mois['2029-9'].astreintes, mois['2029-10'].astreintes]).toEqual([1, 0]);
    });

    it('une intervention HNO qui passe minuit compte un jour', async () => {
        const mois = await compter([['hno', '2029-10-05', '23:00', '2029-10-06', '03:30']]);
        expect(mois['2029-9'].hno).toBe(1);
    });
});

describe('exports CSV', () => {
    it('planning du mois : disponibilité / activité / lieu par demi-journée', async () => {
        const res = await createResource(admin, { nom: 'AAAEXPORT' });
        await admin.post('/api/schedule', {
            [key(res.id, 'available', '2027-02-03', 'AM')]: '2',
            [key(res.id, 'activity', '2027-02-03', 'AM')]: '3',
            [key(res.id, 'localisation', '2027-02-03', 'AM')]: 'SAMU 75',
            [key(res.id, 'available', '2027-02-03', 'PM')]: '1'
        });
        const r = await admin.get('/api/export/gantt?year=2027&month=1');
        expect(r.status).toBe(200);
        expect(r.headers.get('content-disposition')).toBe('attachment; filename="planning_Février_2027.csv"');
        const lines = r.data.split('\n');
        expect(lines[0]).toBe('Planning - Février 2027'); // BOM retiré par fetch().text()
        expect(lines[2].split(',').slice(0, 7)).toEqual([
            'Ressource',
            'Trigramme',
            'SAMU',
            'Lun 1 AM',
            'Lun 1 PM',
            'Mar 2 AM',
            'Mar 2 PM'
        ]);
        const row = lines.find((l: any) => l.startsWith(`"AAAEXPORT ${res.prenom}"`));
        expect(row).toContain('"Dispo / SAMU Dép. / SAMU 75","Indispo / - / -"');
        expect((await admin.get('/api/export/gantt?year=2027')).status).toBe(400);
    });

    it('planning du mois : nom de fichier proposé par la page filtré', async () => {
        const nom = (await admin.get('/api/export/gantt?year=2027&month=1&filename=Expert_Planning_202702.csv'))
            .headers;
        expect(nom.get('content-disposition')).toBe('attachment; filename="Expert_Planning_202702.csv"');
        const r = await admin.get(`/api/export/gantt?year=2027&month=1&filename=${encodeURIComponent('a"; x=1.csv')}`);
        expect(r.headers.get('content-disposition')).toBe('attachment; filename="a___x_1.csv"');
    });

    it('ressources', async () => {
        const res = await createResource(admin);
        const r = await admin.get('/api/export/resources');
        expect(r.headers.get('content-type')).toMatch(/text\/csv/);
        expect(r.data).toContain(`${res.id},"${res.nom}","${res.prenom}","${res.trigramme}"`);
    });

    // Audit de sécurité, lot 2 : une valeur saisie ne devient pas une formule dans le tableur
    it('formules neutralisées (apostrophe), année et mois du planning contrôlés', async () => {
        const res = await createResource(admin, { prenom: '=1+2' });
        expect(res.prenom.startsWith('=')).toBe(true);
        const r = await admin.get('/api/export/resources');
        expect(r.data).toContain(`${res.id},"${res.nom}","'${res.prenom}"`);
        const g = await admin.get('/api/export/gantt?year=2027&month=1');
        expect(g.data).toContain(`"${res.nom} ${res.prenom}"`); // nom en tête : pas de formule possible
        expect((await admin.get('/api/export/gantt?year=2027%0Ax&month=1')).status).toBe(400);
        expect((await admin.get('/api/export/gantt?year=2027&month=12')).status).toBe(400);
        expect((await admin.get('/api/export/gantt?year=2027&month=-1')).status).toBe(400);
    });
});

describe('carte des événements', () => {
    it('seuls les événements dont le lieu est géolocalisé', async () => {
        const loc = await admin.post('/api/locations', {
            libelle_long: `Lieu carte ${Date.now()}`,
            libelle_court: 'LC',
            latitude: 48.85,
            longitude: 2.35
        });
        const noCoords = await admin.post('/api/locations', {
            libelle_long: `Sans coord ${Date.now()}`,
            libelle_court: 'SC'
        });
        const { user } = await createExpert(admin);
        const located = await admin.post('/api/custom-events', {
            startDate: '2027-09-01',
            label: 'Carte',
            location_id: loc.data.id,
            participants: [user.id],
            external_participants: [{ nom: 'Externe', prenom: 'Invité', email: 'invite.carte@example.invalid' }]
        });
        await admin.post('/api/custom-events', {
            startDate: '2027-09-02',
            label: 'Hors carte',
            location_id: noCoords.data.id
        });
        const r = await admin.get('/api/reporting/events-map?startDate=2027-08-01&endDate=2027-09-30');
        expect(r.data.events).toEqual([
            expect.objectContaining({
                id: located.data.eventId,
                label: 'Carte',
                latitude: 48.85,
                longitude: 2.35,
                libelle_court: 'LC',
                creator_prenom: 'Système',
                type_short: '',
                participants: [`${user.prenom} ${user.nom.toUpperCase()}`],
                // Filtre « Participants » de la carte : identifiants des participants et invités externes
                participant_ids: [user.id],
                external_participants: [{ nom: 'Externe', prenom: 'Invité', email: 'invite.carte@example.invalid' }]
            })
        ]);
    });
});
