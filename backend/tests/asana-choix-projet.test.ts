// Asana : choix du projet d'un déploiement quand plusieurs projets portent le numéro de son SAMU. Le dernier projet
// choisi remplace le lien précédent. L'API Asana est simulée.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

const PROJETS: Record<string, string> = {
    '333': '[SAMU 92] SF3 - OTN IP',
    '555': '[SAMU 92] SF4 - Déploiement'
};
let asana: http.Server;
let server: TestServer;
let admin: Client;
let id: number;

beforeAll(async () => {
    asana = http.createServer((req, res) => {
        const url = new URL(req.url as string, 'http://x');
        const json = (body: any) => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(body));
        };
        if (/\/teams\/[^/]+\/projects/.test(url.pathname))
            return json({ data: Object.entries(PROJETS).map(([gid, name]) => ({ gid, name })) });
        const m = /^\/projects\/(\d+)(\/tasks)?$/.exec(url.pathname);
        if (m && PROJETS[m[1]!])
            return json({
                data: m[2]
                    ? [{ gid: `${m[1]}1`, name: 'Mise en service du bandeau', due_on: '2027-04-01' }]
                    : { name: PROJETS[m[1]!] }
            });
        res.statusCode = 404;
        json({ errors: [{ message: 'inconnu' }] });
    });
    await new Promise<void>(r => asana.listen(0, '127.0.0.1', r));
    process.env.TEST_ASANA_API_BASE = `http://127.0.0.1:${(asana.address() as AddressInfo).port}`;
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await admin.put('/api/affectation/asana/config', { token: 'jeton-de-test', teamGid: '9', teamName: 'Équipe' });
    // Déploiement créé à la main, sans import
    const r = await admin.post('/api/affectation/projects', {
        samu_name: 'SAMU 92',
        date_debut: '2027-01-04',
        date_mise_en_service: null,
        date_mise_en_production: null,
        periods: {}
    });
    expect(r.status, JSON.stringify(r.data)).toBeLessThan(300);
    id = (await admin.get('/api/affectation/projects')).data.projects.find((p: any) => p.samu_name === 'SAMU 92').id;
});
afterAll(async () => {
    delete process.env.TEST_ASANA_API_BASE;
    await server?.stop();
    await new Promise(r => asana?.close(r));
});

const taches = async () => (await admin.get(`/api/affectation/projects/${id}/asana-tasks`)).data;
const relier = (gid: string, deploymentId: number) => admin.put('/api/affectation/asana/links', { gid, deploymentId });
const relies = async () =>
    (await admin.get('/api/affectation/asana/projects')).data.projects
        .filter((p: any) => p.manual)
        .map((p: any) => p.gid);

describe('projet Asana d’un déploiement créé à la main', () => {
    it('sans lien : premier projet du même numéro, les deux proposés', async () => {
        const d = await taches();
        expect(d.gid).toBe('333');
        expect(d.candidates.map((c: any) => c.gid)).toEqual(['333', '555']);
    });

    it('le dernier projet choisi remplace le lien précédent', async () => {
        await relier('333', id);
        await relier('555', id);
        expect(await relies()).toEqual(['555']);
        const d = await taches();
        expect(d.gid).toBe('555');
        expect(d.candidates.map((c: any) => c.gid)).toEqual(['555', '333']);
        // Retour au premier
        await relier('333', id);
        expect((await taches()).gid).toBe('333');
    });

    it('un projet importé remplace aussi le lien précédent', async () => {
        const r = await admin.post('/api/affectation/asana/apply', { gid: '555', apply: 'auto' });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(await relies()).toEqual(['555']);
    });

    it('projet ignoré : proposé avec son état, et reliable', async () => {
        await relier('333', -1);
        const d = await taches();
        expect(d.candidates).toContainEqual({ gid: '333', name: PROJETS['333'], etat: 'ignore' });
        await relier('333', id);
        expect((await taches()).gid).toBe('333');
    });
});
