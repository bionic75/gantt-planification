// Guide d'utilisation (/guide/) : page et PDF réservés aux utilisateurs connectés
import { afterAll, beforeAll, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

it('page du guide avec le lien de téléchargement du PDF', async () => {
    const page = await admin.get('/guide/');
    expect(page.status).toBe(200);
    expect(page.data).toContain('href="guide-utilisation.pdf"');
    expect((await admin.get('/guide/guide-utilisation.pdf')).status).toBe(200);
});

it('refusé sans connexion', async () => {
    const r = await fetch(`${server.baseUrl}/guide/`, { redirect: 'manual' });
    expect(r.status).toBe(401);
});
