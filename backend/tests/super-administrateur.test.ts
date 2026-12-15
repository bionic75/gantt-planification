// Super administrateur : onglets Administration de l'application principale et de « Suivi des déplacements »
// réservés ; un administrateur simple garde le reste (paramétrage RIDA, administration de l'Aide à l'affectation)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;
let simple: Client;
let simpleId: number;
let compte: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    compte = await createUser(admin, { is_admin: 1 });
    simpleId = compte.id;
    simple = await loginAs(server, compte, 'admin');
});
afterAll(async () => {
    await server?.stop();
});

describe('super administrateur', () => {
    it('le compte administrateur initial est super administrateur ; un nouvel administrateur ne l’est pas', async () => {
        expect((await admin.get('/api/check-session')).data.is_super_admin).toBe(true);
        expect((await simple.get('/api/check-session')).data.is_super_admin).toBe(false);
    });

    it('administrateur simple : routes de l’Administration refusées, lecture des comptes conservée', async () => {
        for (const [methode, chemin] of [
            ['post', '/api/users'],
            ['get', '/api/app-access'],
            ['put', '/api/tab-access'],
            ['get', '/api/automation/config/1'],
            ['post', '/api/bons-commande']
        ] as const) {
            const r = await simple[methode](chemin, {});
            expect(r.status, `${methode} ${chemin}`).toBe(403);
        }
        expect((await simple.get('/api/users')).status).toBe(200);
        expect((await admin.get('/api/app-access')).status).toBe(200);
    });

    it('désigner un super administrateur : effet immédiat, refusé au dernier retrait', async () => {
        const maj = (id: number, champs: Record<string, unknown>) =>
            admin.put(`/api/users/${id}`, { nom: 'N', prenom: 'P', email: 'n@example.test', is_admin: 1, ...champs });
        expect((await maj(simpleId, { is_super_admin: 1 })).status).toBe(200);
        // Droits modifiés : sessions ouvertes fermées, nouvelle connexion avec le nouvel indicateur
        expect((await simple.get('/api/check-session')).status).toBe(401);
        simple = await loginAs(server, compte, 'admin');
        expect((await simple.get('/api/app-access')).status).toBe(200);
        // Champ absent : inchangé
        expect((await maj(simpleId, {})).status).toBe(200);
        expect((await simple.get('/api/app-access')).status).toBe(200);
        // Retrait au compte initial puis à l'autre : il doit en rester un
        const liste = (await admin.get('/api/users')).data as Array<{ id: number; username: string }>;
        const initial = liste.find(u => u.username === ADMIN.username)!;
        expect((await maj(initial.id, { is_super_admin: 0 })).status).toBe(200);
        const dernier = await simple.put(`/api/users/${simpleId}`, {
            nom: 'N',
            prenom: 'P',
            email: 'n@example.test',
            is_admin: 1,
            is_super_admin: 0
        });
        expect(dernier.status).toBe(400);
        expect((await simple.delete(`/api/users/${simpleId}`)).status).toBe(400);
    });
});
