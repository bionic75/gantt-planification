// Planning des déploiements : un expert n'est affectable que disponible (2-2) ou déjà posé sur ce SAMU (2-3, 2-4), et
// toute affectation s'inscrit aussitôt dans la planification, quel que soit le profil de son auteur
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createExpert, createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;
let simple: Client;
let numero = 10;

const ETAPE = 'formation_utilisateurs';
const JOUR = '2030-02-11';

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    const compte = await createUser(admin, { is_user: 1 });
    await admin.post('/api/app-access/affectation/users', { userId: compte.id });
    simple = await loginAs(server, compte, 'user');
});
afterAll(() => server?.stop());

async function projet() {
    const samu = `SAMU ${++numero}`;
    const periods = { [ETAPE]: [{ start: JOUR, end: '2030-02-15', needed: 3 }] };
    const r = await admin.post('/api/affectation/projects', { samu_name: samu, date_debut: '2030-01-07', periods });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    return { id: r.data.id as number, no: String(numero) };
}

/** Expert dont les deux demi-journées du jour valent « disponibilité - activité » */
async function expert(disponibilite = '2', activite = '2') {
    const { resource } = await createExpert(admin);
    const cellules: Record<string, string> = {};
    for (const h of ['AM', 'PM']) {
        if (disponibilite) cellules[`${resource.id}_available_${JOUR}_${h}`] = disponibilite;
        if (activite) cellules[`${resource.id}_activity_${JOUR}_${h}`] = activite;
    }
    if (disponibilite || activite) await admin.post('/api/schedule', cellules);
    return resource.id as number;
}

const affecter = (client: Client, id: number, experts: number[]) =>
    client.put(`/api/affectation/projects/${id}/assignment-days/${ETAPE}`, {
        days: experts.length ? { [JOUR]: experts } : {}
    });

const cellule = async (rid: number, type: string) =>
    (await admin.get('/api/schedule')).data[`${rid}_${type}_${JOUR}_AM`];

describe('affectation et planification', () => {
    it('inscrit l’affectation d’un non-administrateur et refuse ensuite un autre SAMU', async () => {
        const [a, b] = [await projet(), await projet()];
        const rid = await expert();
        expect((await affecter(simple, a.id, [rid])).status).toBe(200);
        expect(await cellule(rid, 'activity')).toBe('3');
        expect(await cellule(rid, 'localisation')).toContain(`SAMU ${a.no}`);
        const refus = await affecter(simple, b.id, [rid]);
        expect(refus.status).toBe(409);
        expect(refus.data.error).toContain(`SAMU ${a.no}`);
        expect((await affecter(admin, b.id, [rid])).status).toBe(409);
    });

    it('remet l’expert disponible quand il est retiré, même par un non-administrateur', async () => {
        const [a, b] = [await projet(), await projet()];
        const rid = await expert();
        await affecter(simple, a.id, [rid]);
        expect((await affecter(simple, a.id, [])).status).toBe(200);
        expect(await cellule(rid, 'activity')).toBe('2');
        expect(await cellule(rid, 'localisation')).toBeUndefined();
        expect((await affecter(simple, b.id, [rid])).status).toBe(200);
    });

    it('refuse congés, indisponibilité et case non renseignée, à tous', async () => {
        const p = await projet();
        for (const [disponibilite, activite] of [
            ['3', ''],
            ['1', '1'],
            ['', '']
        ]) {
            const rid = await expert(disponibilite, activite);
            expect((await affecter(simple, p.id, [rid])).status).toBe(409);
            expect((await affecter(admin, p.id, [rid])).status).toBe(409);
        }
    });

    it('réserve à l’administrateur le dépassement d’une activité ANS', async () => {
        const p = await projet();
        const rid = await expert('2', '5');
        expect((await affecter(simple, p.id, [rid])).status).toBe(409);
        expect((await affecter(admin, p.id, [rid])).status).toBe(200);
        expect(await cellule(rid, 'activity')).toBe('3');
    });

    it('signale comme pris l’expert coché ailleurs sans avoir été reporté (affectations antérieures)', async () => {
        const [a, b] = [await projet(), await projet()];
        const rid = await expert();
        await affecter(admin, a.id, [rid]);
        // État laissé par les versions précédentes : coché dans la grille, case restée « disponible »
        await admin.post('/api/schedule', {
            [`${rid}_activity_${JOUR}_AM`]: '2',
            [`${rid}_activity_${JOUR}_PM`]: '2',
            [`${rid}_localisation_${JOUR}_AM`]: '',
            [`${rid}_localisation_${JOUR}_PM`]: ''
        });
        const av = (await admin.get(`/api/affectation/projects/${b.id}/availability/${ETAPE}`)).data;
        expect(av.availability[rid].byDay[JOUR]).toBe('other');
        expect((await affecter(admin, b.id, [rid])).status).toBe(409);
    });
});

describe('liste des doubles affectations (administration)', () => {
    const liste = async () => (await admin.get('/api/affectation/doublons')).data.doublons;

    it('est réservée à l’administrateur', async () => {
        expect((await simple.get('/api/affectation/doublons')).status).toBe(403);
    });

    it('signale un expert dont la planification contredit la grille', async () => {
        const a = await projet();
        const rid = await expert();
        await affecter(admin, a.id, [rid]);
        expect((await liste()).filter((d: any) => d.resource_id === rid)).toEqual([]);
        await admin.post('/api/schedule', { [`${rid}_localisation_${JOUR}_PM`]: '🚨 SAMU 99' });
        expect((await liste()).filter((d: any) => d.resource_id === rid)).toEqual([
            expect.objectContaining({ date: JOUR, grille: [`SAMU ${a.no}`], planification: [a.no, '99'].sort() })
        ]);
    });

    it('signale un expert coché sur deux SAMU', async () => {
        const [a, b] = [await projet(), await projet()];
        const rid = await expert();
        // Deux déploiements du même SAMU, dont le second change ensuite de SAMU : état hérité des anciennes versions
        const renommer = (samu_name: string) =>
            admin.put(`/api/affectation/projects/${b.id}`, {
                samu_name,
                date_debut: '2030-01-07',
                periods: { [ETAPE]: [{ start: JOUR, end: '2030-02-15', needed: 3 }] }
            });
        await renommer(`SAMU ${a.no}`);
        await affecter(admin, a.id, [rid]);
        expect((await affecter(admin, b.id, [rid])).status).toBe(200);
        await renommer(`SAMU ${b.no}`);
        const [ligne] = (await liste()).filter((d: any) => d.resource_id === rid);
        expect(ligne.grille).toEqual([`SAMU ${a.no}`, `SAMU ${b.no}`]);
        expect(ligne.nom).toBeTruthy();
    });
});
