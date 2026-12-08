// Planning (clés "<resourceId>_<type>_<date>_<AM|PM>")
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

const schedule = async () => (await admin.get('/api/schedule')).data;
const key = (resourceId: any, type: any, date: string, period = 'AM') => `${resourceId}_${type}_${date}_${period}`;

describe('POST /api/schedule', () => {
    it("l'admin modifie n'importe quelle ressource", async () => {
        const res = await createResource(admin);
        const data = {
            [key(res.id, 'available', '2025-06-02')]: '2',
            [key(res.id, 'activity', '2025-06-02')]: '5',
            [key(res.id, 'localisation', '2025-06-02')]: 'PSC'
        };
        const r = await admin.post('/api/schedule', data);
        expect(r.data).toEqual({ success: true, saved: 3 });
        expect(await schedule()).toMatchObject(data);
    });

    it('une nouvelle valeur remplace la précédente', async () => {
        const res = await createResource(admin);
        await admin.post('/api/schedule', { [key(res.id, 'activity', '2025-06-03')]: '5' });
        await admin.post('/api/schedule', { [key(res.id, 'activity', '2025-06-03')]: '7' });
        expect((await schedule())[key(res.id, 'activity', '2025-06-03')]).toBe('7');
    });

    it("l'expert ne modifie que sa propre ressource (les autres clés sont ignorées)", async () => {
        const { user, resource } = await createExpert(admin);
        const other = await createResource(admin);
        const expert = await loginAs(server, user, 'expert');
        const r = await expert.post('/api/schedule', {
            [key(resource.id, 'available', '2025-06-04')]: '2',
            [key(other.id, 'available', '2025-06-04')]: '2'
        });
        expect(r.data.success).toBe(true);
        const data = await schedule();
        expect(data[key(resource.id, 'available', '2025-06-04')]).toBe('2');
        expect(data).not.toHaveProperty(key(other.id, 'available', '2025-06-04'));
    });
});

describe('profil utilisateur : affectations des experts disponibles', () => {
    const compte = async () => loginAs(server, await createUser(admin, { is_user: 1 }), 'user');

    it.each(['/api/schedule', '/api/schedule/save'])(
        '%s : affectation et localisation sur une demi-journée disponible seulement',
        async url => {
            const res = await createResource(admin);
            const dispo = (d: string) => key(res.id, 'available', d);
            await admin.post('/api/schedule', {
                [dispo('2025-06-05')]: '2',
                [key(res.id, 'activity', '2025-06-05')]: '2',
                [dispo('2025-06-06')]: '1',
                [dispo('2025-06-09')]: '3'
            });
            const client = await compte();
            const r = await client.post(url, {
                [key(res.id, 'activity', '2025-06-05')]: '5',
                [key(res.id, 'localisation', '2025-06-05')]: 'PSC',
                [key(res.id, 'author', '2025-06-05')]: 'Jean.Dupont',
                [key(res.id, 'activity', '2025-06-06')]: '5',
                [key(res.id, 'activity', '2025-06-09')]: '5',
                [key(res.id, 'activity', '2025-06-10')]: '5',
                [dispo('2025-06-05')]: '1'
            });
            expect(r.status, JSON.stringify(r.data)).toBe(200);
            const data = await schedule();
            expect(data[key(res.id, 'activity', '2025-06-05')]).toBe('5');
            expect(data[key(res.id, 'localisation', '2025-06-05')]).toBe('PSC');
            // Disponibilité intouchable ; indisponible, congés et non renseigné : aucune affectation
            expect(data[dispo('2025-06-05')]).toBe('2');
            for (const d of ['2025-06-06', '2025-06-09', '2025-06-10'])
                expect(data, d).not.toHaveProperty(key(res.id, 'activity', d));
        }
    );

    it('suppression : la localisation seulement ; remise à zéro du mois refusée', async () => {
        const res = await createResource(admin);
        const cle = (type: string) => key(res.id, type, '2025-06-11');
        await admin.post('/api/schedule', {
            [cle('available')]: '2',
            [cle('activity')]: '5',
            [cle('localisation')]: 'PSC'
        });
        const client = await compte();
        await client.post('/api/schedule/save', {
            updates: ['available', 'activity', 'localisation'].map(t => ({ key: cle(t), value: null }))
        });
        const data = await schedule();
        expect(data).toMatchObject({ [cle('available')]: '2', [cle('activity')]: '5' });
        expect(data).not.toHaveProperty(cle('localisation'));
        const raz = await client.post('/api/schedule/reset-month', { resourceId: res.id, year: 2025, month: 5 });
        expect(raz.status).toBe(403);
    });
});

describe('POST /api/schedule/save', () => {
    it('accepte le format { updates: [...] }', async () => {
        const res = await createResource(admin);
        const r = await admin.post('/api/schedule/save', {
            updates: [{ key: key(res.id, 'activity', '2025-07-01', 'PM'), value: '6' }]
        });
        expect(r.data).toEqual({ success: true, saved: 1 });
        expect((await schedule())[key(res.id, 'activity', '2025-07-01', 'PM')]).toBe('6');
    });

    it('une valeur null supprime la cellule (localisation vidée dans la grille)', async () => {
        const res = await createResource(admin);
        const loc = key(res.id, 'localisation', '2025-07-03');
        const act = key(res.id, 'activity', '2025-07-03');
        await admin.post('/api/schedule/save', { [loc]: '🏖️', [act]: '1' });
        const r = await admin.post('/api/schedule/save', {
            updates: [
                { key: loc, value: null },
                { key: act, value: '2' }
            ]
        });
        expect(r.data).toEqual({ success: true, saved: 2 });
        const data = await schedule();
        expect(data).not.toHaveProperty(loc);
        expect(data[act]).toBe('2');
        // Cellule absente : sans effet
        expect((await admin.post('/api/schedule/save', { updates: [{ key: loc, value: null }] })).data.success).toBe(
            true
        );
    });

    it("l'expert ne supprime que les cellules de sa ressource", async () => {
        const { user, resource } = await createExpert(admin);
        const other = await createResource(admin);
        const mienne = key(resource.id, 'localisation', '2025-07-04');
        const autre = key(other.id, 'localisation', '2025-07-04');
        await admin.post('/api/schedule/save', { [mienne]: 'PSC', [autre]: 'PSC' });
        const expert = await loginAs(server, user, 'expert');
        await expert.post('/api/schedule/save', {
            updates: [
                { key: mienne, value: null },
                { key: autre, value: null }
            ]
        });
        const data = await schedule();
        expect(data).not.toHaveProperty(mienne);
        expect(data[autre]).toBe('PSC');
    });

    it("filtre les ressources d'un autre expert", async () => {
        const { user, resource } = await createExpert(admin);
        const other = await createResource(admin);
        const expert = await loginAs(server, user, 'expert');
        const r = await expert.post('/api/schedule/save', {
            [key(resource.id, 'activity', '2025-07-02')]: '3',
            [key(other.id, 'activity', '2025-07-02')]: '3'
        });
        expect(r.data).toEqual({ success: true, saved: 1 });
        expect(await schedule()).not.toHaveProperty(key(other.id, 'activity', '2025-07-02'));
    });
});

describe('journal des modifications du planning', () => {
    it(
        'planning complet (milliers de cellules) : toutes les affectations suivies journalisées, sans dépasser la limite de paramètres de la base',
        { timeout: 60000 },
        async () => {
            const res = await createResource(admin);
            const cells: Record<string, string> = {};
            const day = (i: any) => new Date(Date.UTC(2028, 0, 1) + i * 86400000).toISOString().slice(0, 10);
            // 2 × 730 demi-journées, chacune avec affectation suivie (5) et localisation : 2 920 cellules
            for (let i = 0; i < 730; i++) {
                for (const period of ['AM', 'PM']) {
                    cells[key(res.id, 'activity', day(i), period)] = '5';
                    cells[key(res.id, 'localisation', day(i), period)] = 'PSC';
                }
            }
            // Entrées « planning_modification » de l'administrateur (user_id 1)
            const planningLogs = async () =>
                (await admin.get('/api/logs/planning-debug')).data.stats.find((s: any) => s.user_id === 1)?.count || 0;
            const before = await planningLogs();
            const r = await admin.post('/api/schedule/save', cells);
            expect(r.data).toEqual({ success: true, saved: 2920 });

            // Journal écrit après la réponse : une entrée par affectation et une par localisation d'une affectation suivie
            const expected = before + 2920;
            let count = before;
            for (let i = 0; i < 100 && count < expected; i++) {
                await new Promise(done => setTimeout(done, 200));
                count = await planningLogs();
            }
            expect(count).toBe(expected);
            expect(server.logs).not.toMatch(/Erreur log planning/);

            // Même planning renvoyé (enregistrement suivant du navigateur) : rien n'a changé, rien n'est journalisé
            expect((await admin.post('/api/schedule/save', cells)).data).toEqual({ success: true, saved: 2920 });
            // Une seule cellule modifiée : une seule entrée, avec la nouvelle localisation
            const changedKey = key(res.id, 'localisation', day(10), 'PM');
            const r2 = await admin.post('/api/schedule/save', { ...cells, [changedKey]: 'SAMU' });
            expect(r2.data).toEqual({ success: true, saved: 2920 });
            expect((await schedule())[changedKey]).toBe('SAMU');
            for (let i = 0; i < 25 && count < expected + 1; i++) {
                await new Promise(done => setTimeout(done, 200));
                count = await planningLogs();
            }
            await new Promise(done => setTimeout(done, 500));
            expect(await planningLogs()).toBe(expected + 1);
            const last = (await admin.get('/api/logs/actions?userId=1')).data.logs.find(
                (l: any) => l.action_type === 'planning_modification'
            );
            expect(JSON.parse(last.details)).toMatchObject({
                resourceId: res.id,
                date: day(10),
                period: 'Après-midi',
                location: 'SAMU'
            });
        }
    );

    it("chaque changement d'affectation est journalisé, une valeur renvoyée à l'identique ne l'est pas", async () => {
        const res = await createResource(admin);
        const cell = key(res.id, 'activity', '2029-03-05');
        const planningLogs = async () =>
            (await admin.get('/api/logs/planning-debug')).data.stats.find((s: any) => s.user_id === 1)?.count || 0;
        const waitFor = async (n: any) => {
            for (let i = 0; i < 25 && (await planningLogs()) < n; i++) await new Promise(d => setTimeout(d, 200));
            return planningLogs();
        };
        const start = await planningLogs();
        await admin.post('/api/schedule/save', { [cell]: '5' });
        expect(await waitFor(start + 1)).toBe(start + 1);
        await admin.post('/api/schedule/save', { [cell]: '7' });
        expect(await waitFor(start + 2)).toBe(start + 2);
        await admin.post('/api/schedule/save', { [cell]: '7' });
        await new Promise(d => setTimeout(d, 500));
        expect(await planningLogs()).toBe(start + 2);
    });
});

describe('POST /api/schedule/cleanup-old-format', () => {
    it("supprime les clés de l'ancien format (sans demi-journée)", async () => {
        const res = await createResource(admin);
        await admin.post('/api/schedule', {
            [`${res.id}_activity_2024-01-15`]: '5',
            [key(res.id, 'activity', '2024-01-15')]: '5'
        });
        const r = await admin.post('/api/schedule/cleanup-old-format');
        expect(r.data.success).toBe(true);
        expect(r.data.deleted).toBeGreaterThanOrEqual(1);
        const data = await schedule();
        expect(data).not.toHaveProperty(`${res.id}_activity_2024-01-15`);
        expect(data[key(res.id, 'activity', '2024-01-15')]).toBe('5');
    });
});

describe('remise à zéro mensuelle', () => {
    it('aperçu puis suppression du mois (month : 0 = janvier)', async () => {
        const res = await createResource(admin);
        await admin.post('/api/schedule', {
            [key(res.id, 'available', '2025-09-10')]: '2',
            [key(res.id, 'activity', '2025-09-10')]: '5',
            [key(res.id, 'activity', '2025-10-01')]: '5'
        });
        const preview = await admin.post('/api/schedule/preview-reset-month', {
            resourceId: res.id,
            year: 2025,
            month: 8
        });
        expect(preview.data).toMatchObject({ success: true, count: 1 });
        expect(preview.data.entries[0]).toMatchObject({ date_key: '2025-09-10_AM', available: '2', activity: '5' });

        const reset = await admin.post('/api/schedule/reset-month', { resourceId: res.id, year: 2025, month: 8 });
        expect(reset.data).toEqual({ success: true, deleted: 2 });
        const data = await schedule();
        expect(data).not.toHaveProperty(key(res.id, 'activity', '2025-09-10'));
        expect(data[key(res.id, 'activity', '2025-10-01')]).toBe('5');
    });

    it('paramètres obligatoires', async () => {
        expect((await admin.post('/api/schedule/reset-month', { year: 2025, month: 1 })).status).toBe(400);
    });

    it('refusée à un expert sur une autre ressource', async () => {
        const { user } = await createExpert(admin);
        const other = await createResource(admin);
        const expert = await loginAs(server, user, 'expert');
        const r = await expert.post('/api/schedule/reset-month', { resourceId: other.id, year: 2025, month: 1 });
        expect(r.status).toBe(403);
    });
});

// Audit de sécurité, lot 1 (E1) : un identifiant de ressource mal formé (« 5e1 » vaut 50 en notation scientifique) ne
// doit pas faire passer le contrôle « sa propre ligne » (lu « 5 ») puis viser une autre ressource à l'écriture
describe('expert : identifiant de ressource mal formé', () => {
    it('écriture, suppression et remise à zéro refusées sur la ressource visée par la notation scientifique', async () => {
        const { user, resource } = await createExpert(admin);
        const cible = resource.id * 10;
        const date = '2027-02-01';
        await admin.post('/api/schedule', { [key(cible, 'activity', date)]: '5' });
        const expert = await loginAs(server, user, 'expert');

        await expert.post('/api/schedule', { [key(`${resource.id}e1`, 'localisation', date)]: 'PIRATE' });
        await expert.post('/api/schedule/save', {
            updates: [
                { key: key(`${resource.id}e1`, 'activity', date), value: null },
                { key: key(`${resource.id}e1`, 'available', date), value: '2' }
            ]
        });
        const data = await schedule();
        expect(data[key(cible, 'activity', date)]).toBe('5');
        expect(data).not.toHaveProperty(key(cible, 'localisation', date));
        expect(data).not.toHaveProperty(key(cible, 'available', date));

        const raz = await expert.post('/api/schedule/reset-month', {
            resourceId: `${resource.id}e1`,
            year: 2027,
            month: 1
        });
        expect(raz.status).toBe(403);
        expect((await schedule())[key(cible, 'activity', date)]).toBe('5');
    });

    it('sa propre ligne reste modifiable (identifiant écrit en chiffres)', async () => {
        const { user, resource } = await createExpert(admin);
        const expert = await loginAs(server, user, 'expert');
        await expert.post('/api/schedule/save', {
            updates: [{ key: key(resource.id, 'available', '2027-02-02'), value: '2' }]
        });
        expect((await schedule())[key(resource.id, 'available', '2027-02-02')]).toBe('2');
    });
});
