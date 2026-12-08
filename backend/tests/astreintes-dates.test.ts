// Dates des astreintes/HNO : saisie contrôlée ; une ligne déjà faussée reste visible dans le CRA de son mois
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createExpert, loginAs } from './helpers/fixtures.ts';
import { ADMIN, createWorkDir, startServer } from './helpers/server.ts';
import { isSqlite } from './helpers/test-db.ts';
import type { TestServer } from './helpers/server.ts';

const workDir = createWorkDir();
let server: TestServer;
let admin: ReturnType<TestServer['client']>;

beforeAll(async () => {
    server = await startServer({ workDir });
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

const ligne = {
    type: 'astreinte',
    date_debut: '2033-11-23',
    date_fin: '2033-11-24',
    heure_debut: '20:00',
    heure_fin: '07:00',
    objet: 'Astreinte post démarrage',
    samu: 'SAMU 44'
};
const MAUVAISES = [{ date_fin: '0002-11-24' }, { date_fin: '2033-11-22' }, { date_debut: '23/11/2033' }];

async function expertAvecCra() {
    const { user } = await createExpert(admin);
    const client = await loginAs(server, user, 'expert');
    const { data } = await client.get(`/api/cra/find-or-create?user_id=${user.id}&mois=11&annee=2033`);
    return { user, client, craId: data.id as number };
}

describe('dates des astreintes', () => {
    it('date de fin avant le début, année aberrante ou format faux : refusés partout', async () => {
        const { client, craId } = await expertAvecCra();
        const r = await client.post('/api/astreintes', ligne);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const { id } = r.data;
        for (const faux of MAUVAISES) {
            const mauvaise = { ...ligne, ...faux };
            expect((await client.post('/api/astreintes', mauvaise)).status, JSON.stringify(faux)).toBe(400);
            expect((await client.put(`/api/astreintes/${id}`, mauvaise)).status).toBe(400);
            expect((await client.post(`/api/cra/${craId}/astreintes`, { lignes: [mauvaise] })).status).toBe(400);
        }
        expect((await client.get(`/api/cra/${craId}`)).data.astreintes_hno).toHaveLength(1);
    });

    it.skipIf(!isSqlite)('ligne faussée déjà en base : affichée dans le CRA, comme dans son PDF', async () => {
        const { user, client, craId } = await expertAvecCra();
        await client.post('/api/astreintes', ligne);
        const db = new Database(path.join(workDir, 'data', 'data.db'));
        db.prepare("UPDATE astreintes_hno SET date_fin = '0002-11-24' WHERE user_id = ?").run(user.id);
        db.close();
        const lignes = (await client.get(`/api/cra/${craId}`)).data.astreintes_hno;
        expect(lignes.map((l: any) => l.date_fin)).toEqual(['0002-11-24']);
    });
});
