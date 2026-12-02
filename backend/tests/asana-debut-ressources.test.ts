// Début du projet repris de la règle « Cadrage (début) » : réunion de lancement stratégique, visite OB et visite métier
// peuvent le précéder. Ressources par défaut à l'import Asana. L'API Asana est simulée.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sanitizeAffProject } from '../src/modules/affectation/affectation.service.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import { loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

const jour = (d: string) => ({ start: d, end: d });

describe('dates avant le début du projet', () => {
    const projet = (periods: Record<string, unknown[]>) =>
        sanitizeAffProject({ samu_name: 'SAMU 31', date_debut: '2027-03-01', periods });

    it('réunion de lancement, visite OB et visite métier acceptées', () => {
        const r = projet({
            reunion_lancement: [jour('2027-01-10')],
            visite_ob: [jour('2027-02-10')],
            visite_metier: [{ start: '2027-02-15', end: '2027-02-16', needed: 1 }]
        });
        expect(r.error).toBeUndefined();
    });

    it('autres dates toujours refusées', () => {
        expect(projet({ vft: [{ start: '2027-02-01', end: '2027-02-02', needed: 1 }] }).error).toContain('VFT');
        expect(projet({ cadrage: [{ start: '2027-02-01', end: '2027-04-02' }] }).error).toContain('Cadrage');
    });
});

const tache = (gid: string, name: string, start_on: string | null, due_on: string) => ({ gid, name, start_on, due_on });
const PROJETS: Record<string, { name: string; tasks: unknown[] }> = {
    '710': {
        name: '[SAMU 71] SF4',
        tasks: [
            tache('1', "Démarrage projet auprès de l'ES", null, '2027-03-01'),
            tache('2', '2.9 Fin du cadrage', '2027-03-20', '2027-04-30'),
            tache('3', 'Réunion de lancement stratégique', null, '2027-01-15'),
            tache('4', '5.1 Visite de site expert métier ANS', '2027-02-10', '2027-02-11'),
            tache('5', '5.9 VFT ANS', '2027-07-05', '2027-07-09'),
            tache('6', '6.3 Formation au bandeau de communication', '2027-07-12', '2027-07-16'),
            tache('7', '6.6 Accompagnement post démarrage', '2027-08-02', '2027-08-06')
        ]
    },
    '720': { name: '[SAMU 72] SF4', tasks: [tache('8', 'Réunion de lancement stratégique', null, '2027-01-15')] }
};

describe('import Asana', () => {
    let asana: http.Server;
    let server: TestServer;
    let admin: Client;

    beforeAll(async () => {
        asana = http.createServer((req, res) => {
            const url = new URL(req.url as string, 'http://x');
            const json = (body: unknown) => {
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(body));
            };
            if (/\/teams\/[^/]+\/projects/.test(url.pathname))
                return json({ data: Object.entries(PROJETS).map(([gid, p]) => ({ gid, name: p.name })) });
            const m = /^\/projects\/(\d+)(\/tasks)?$/.exec(url.pathname);
            const p = m && PROJETS[m[1]!];
            if (p) return json({ data: m![2] ? p.tasks : { name: p.name } });
            res.statusCode = 404;
            json({ errors: [{ message: 'inconnu' }] });
        });
        await new Promise<void>(r => asana.listen(0, '127.0.0.1', r));
        process.env.TEST_ASANA_API_BASE = `http://127.0.0.1:${(asana.address() as AddressInfo).port}`;
        server = await startServer();
        admin = await loginAs(server, ADMIN, 'admin');
        await admin.put('/api/affectation/asana/config', { token: 'jeton-de-test', teamGid: '9', teamName: 'Équipe' });
    });
    afterAll(async () => {
        delete process.env.TEST_ASANA_API_BASE;
        await server?.stop();
        await new Promise(r => asana?.close(r));
    });

    const importer = async (gid: string) => {
        const r = await admin.post('/api/affectation/asana/apply', { gid, apply: 'auto' });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const p = (await admin.get('/api/affectation/projects')).data.projects.find((x: any) => x.id === r.data.id);
        return { r: r.data, p };
    };

    it('début = démarrage, jalon et visite antérieurs conservés, 3 ressources pour VFT, formation, accompagnement', async () => {
        const { r, p } = await importer('710');
        expect(p.date_debut).toBe('2027-03-01');
        expect(r.debutAjuste).toBe(false);
        expect(p.periods.cadrage[0].start).toBe('2027-03-01');
        expect(p.periods.reunion_lancement[0].start).toBe('2027-01-15');
        expect(p.periods.visite_metier[0]).toMatchObject({ start: '2027-02-10', needed: 1 });
        for (const k of ['vft', 'formation_utilisateurs', 'accompagnement']) expect(p.periods[k][0].needed, k).toBe(3);
    });

    it('réimport : une valeur déjà enregistrée est conservée', async () => {
        const { p } = await importer('710');
        const periods = { ...p.periods, vft: [{ ...p.periods.vft[0], needed: 1 }] };
        const maj = await admin.put(`/api/affectation/projects/${p.id}`, { ...p, periods });
        expect(maj.status, JSON.stringify(maj.data)).toBe(200);
        PROJETS['710']!.tasks[4] = tache('5', '5.9 VFT ANS', '2027-07-06', '2027-07-09');
        const apres = (await importer('710')).p;
        expect(apres.periods.vft[0]).toMatchObject({ start: '2027-07-06', needed: 1 });
    });

    it('projet réduit à un jalon : importé, le début en est repris', async () => {
        const { p } = await importer('720');
        expect(p.date_debut).toBe('2027-01-15');
    });
});
