// Asana : changement de dates d'une activité avec experts affectés (désaffectation totale ou partielle), règles
// « Cadrage (fin) » de la correspondance. L'API Asana est simulée.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createResource, loginAs, rendreDisponible } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let asana: http.Server;
let asanaPort: number;
let server: TestServer;
let admin: Client;
/** Tâches du projet Asana simulé : modifiables par les tests */
const tasks = new Map();
const setTask = (name: any, start: any, due: any) =>
    tasks.set(name, { gid: String(100 + tasks.size), name, start_on: start, due_on: due });

beforeAll(async () => {
    asana = http.createServer((req, res) => {
        const url = new URL(req.url as string, 'http://x');
        const json = (body: any) => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(body));
        };
        if (/\/teams\/[^/]+\/projects/.test(url.pathname))
            return json({
                data: [{ gid: '555', name: '[SAMU 91] SF4 - Déploiement', permalink_url: 'https://asana.test/p/555' }]
            });
        if (url.pathname === '/projects/555') return json({ data: { name: '[SAMU 91] SF4 - Déploiement' } });
        if (url.pathname === '/projects/555/tasks') return json({ data: [...tasks.values()] });
        // Sous-tâches (projet type) : deux niveaux sous « 5.9 VFT ANS »
        if (url.pathname === '/tasks/900/subtasks')
            return json({
                data: [
                    { gid: '901', name: '7.1.1. Tests des positions de travail', num_subtasks: 0 },
                    { gid: '902', name: '7.1.2. VFT en distanciel', num_subtasks: 1 }
                ]
            });
        // Tâche datée portant des sous-tâches datées (règle de la correspondance désignant une sous-tâche)
        if (url.pathname === '/tasks/910/subtasks')
            return json({
                data: [
                    { gid: '911', name: '8.1.1. Sous-tâche datée', num_subtasks: 0, start_on: '', due_on: '2027-06-02' }
                ]
            });
        if (url.pathname === '/tasks/902/subtasks')
            return json({ data: [{ gid: '903', name: '7.1.2.1. Détail distanciel', num_subtasks: 0 }] });
        res.statusCode = 404;
        json({ errors: [{ message: 'inconnu' }] });
    });
    await new Promise<void>(r => asana.listen(0, '127.0.0.1', r));
    asanaPort = (asana.address() as AddressInfo).port;
    process.env.TEST_ASANA_API_BASE = `http://127.0.0.1:${asanaPort}`;
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    setTask("Démarrage projet auprès de l'ES", '', '2027-01-04');
    setTask('2.9 Fin du cadrage', '', '2027-02-05');
    setTask('Mise en service du bandeau', '', '2027-04-01');
    setTask('Mise en production du bandeau', '', '2027-05-03');
    setTask('Réunion de lancement stratégique', '2027-01-20', '2027-01-20');
    setTask('5.9 VFT sur site', '2027-03-08', '2027-03-12');
    tasks.set('7.1 Parent type', {
        gid: '900',
        name: '7.1 Parent type',
        start_on: '2027-03-01',
        due_on: '2027-03-05',
        num_subtasks: 2
    });
    setTask('2.10 Autre fin de cadrage', '', '2027-02-12');
    expect(
        (await admin.put('/api/affectation/asana/config', { token: 'jeton-de-test', teamGid: '9', teamName: 'Équipe' }))
            .status
    ).toBe(200);
});
afterAll(async () => {
    delete process.env.TEST_ASANA_API_BASE;
    await server?.stop();
    await new Promise(r => asana?.close(r));
});

const byName = async () =>
    (await admin.get('/api/affectation/projects')).data.projects.find((p: any) => p.samu_name === 'SAMU 91');

describe('dates modifiées dans Asana pour une activité avec experts affectés', () => {
    let expert: Awaited<ReturnType<typeof createResource>>;
    it('import puis affectation d’un expert sur la VFT', async () => {
        const r = await admin.post('/api/affectation/asana/apply', { gid: '555', apply: 'auto' });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expert = await createResource(admin);
        await rendreDisponible(admin, expert.id, '2027-01-04', '2027-06-30');
        const p = await byName();
        expect(p.periods.vft[0]).toMatchObject({ start: '2027-03-08', end: '2027-03-12' });
        await admin.put(`/api/affectation/projects/${p.id}`, {
            samu_name: p.samu_name,
            date_debut: p.date_debut,
            date_mise_en_service: p.date_mise_en_service,
            date_mise_en_production: p.date_mise_en_production,
            periods: { ...p.periods, vft: [{ ...p.periods.vft[0], needed: 1 }] }
        });
        await admin.put(`/api/affectation/projects/${p.id}/assignments/vft`, { resource_ids: [expert.id] });
        expect((await byName()).assignments.vft).toEqual([expert.id]);
    });

    it('bornes en recouvrement : l’expert reste affecté, les journées hors recouvrement sont retirées', async () => {
        const p = await byName();
        await admin.put(`/api/affectation/projects/${p.id}/assignment-days/vft`, {
            resource_ids: [expert.id],
            dates: ['2027-03-08', '2027-03-09', '2027-03-11']
        });
        setTask('5.9 VFT sur site', '2027-03-10', '2027-03-16');
        const r = await admin.post(`/api/affectation/projects/${p.id}/asana-refresh`);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data.desaffectations).toEqual([expect.objectContaining({ key: 'vft', total: false, experts: 1 })]);
        const after = await byName();
        expect(after.periods.vft[0]).toMatchObject({ start: '2027-03-10', end: '2027-03-16' });
        expect(after.assignments.vft).toEqual([expert.id]);
        expect(Object.keys(after.assignment_days.vft || {}).filter(d => d < '2027-03-10')).toEqual([]);
    });

    it('bornes totalement différentes : l’expert est désaffecté', async () => {
        const p = await byName();
        setTask('5.9 VFT sur site', '2027-05-10', '2027-05-14');
        const r = await admin.post(`/api/affectation/projects/${p.id}/asana-refresh`);
        expect(r.data.desaffectations).toEqual([expect.objectContaining({ key: 'vft', total: true, experts: 1 })]);
        const after = await byName();
        expect(after.periods.vft[0]).toMatchObject({ start: '2027-05-10', end: '2027-05-14' });
        expect(after.assignments.vft || []).toEqual([]);
    });
});

describe('correspondance : règles de début / fin du cadrage et du déploiement', () => {
    it('la liste comprend les nouvelles lignes, sans type pour les bornes', async () => {
        const st = (await admin.get('/api/affectation/stage-event-types')).data;
        expect(st.stages.map((s: any) => s.key).slice(0, 5)).toEqual([
            'cadrage_debut',
            'cadrage_fin',
            'deploiement_debut',
            'deploiement_fin',
            'mise_en_service'
        ]);
        expect(st.stages.find((s: any) => s.key === 'cadrage_fin')).toMatchObject({
            typed: false,
            label: 'Cadrage (fin)'
        });
    });

    it('« Cadrage (fin) » choisi : la fin du cadrage suit la tâche désignée', async () => {
        const put = await admin.put('/api/affectation/stage-event-types', {
            mapping: {},
            asanaRules: { cadrage_fin: '2.10' }
        });
        expect(put.data.asanaRules.cadrage_fin).toBe('2.10');
        const p = await byName();
        await admin.post(`/api/affectation/projects/${p.id}/asana-refresh`);
        expect((await byName()).periods.cadrage[0].end).toBe('2027-02-12');
        await admin.put('/api/affectation/stage-event-types', { mapping: {}, asanaRules: {} });
    });
});

describe('règle désignant une sous-tâche d’une tâche datée', () => {
    it('les sous-tâches de la tâche parente datée sont lues et donnent la période', async () => {
        tasks.set('8.1 Parent daté', {
            gid: '910',
            name: '8.1 Parent daté',
            start_on: '2027-06-01',
            due_on: '2027-06-10',
            num_subtasks: 1
        });
        await admin.put('/api/affectation/stage-event-types', { mapping: {}, asanaRules: { test_prerequis: '8.1.1' } });
        const p = await byName();
        const r = await admin.post(`/api/affectation/projects/${p.id}/asana-refresh`);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect((await byName()).periods.test_prerequis[0]).toMatchObject({ start: '2027-06-02', end: '2027-06-02' });
        tasks.delete('8.1 Parent daté');
        await admin.put('/api/affectation/stage-event-types', { mapping: {}, asanaRules: {} });
    });
});

describe('projet type', () => {
    it('toutes les tâches, sous-tâches comprises, sont proposées', async () => {
        const r = await admin.put('/api/affectation/asana/template', { gid: '555' });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const valeurs = r.data.template.tasks.map((t: any) => t.value);
        expect(valeurs).toEqual(expect.arrayContaining(['7.1', '7.1.1', '7.1.2', '7.1.2.1']));
        // Ordre d'Asana : chaque tâche suivie de ses sous-tâches
        const i = valeurs.indexOf('7.1');
        expect(valeurs.slice(i, i + 4)).toEqual(['7.1', '7.1.1', '7.1.2', '7.1.2.1']);
    });
});

describe('fenêtre des tâches du projet Asana', () => {
    it('toutes les tâches dans l’ordre d’Asana, règle issue de la correspondance', async () => {
        await admin.put('/api/affectation/stage-event-types', { mapping: {}, asanaRules: { cadrage_fin: '2.10' } });
        const p = await byName();
        const r = await admin.get(`/api/affectation/projects/${p.id}/asana-tasks`);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const noms = r.data.tasks.map((t: any) => t.name);
        const i = noms.indexOf('7.1 Parent type');
        expect(noms.slice(i, i + 4)).toEqual([
            '7.1 Parent type',
            '7.1.1. Tests des positions de travail',
            '7.1.2. VFT en distanciel',
            '7.1.2.1. Détail distanciel'
        ]);
        const cadrage = r.data.rubriques.find((x: any) => x.key === 'cadrage');
        expect(cadrage.rule).toContain('Fin : 2.10 Autre fin de cadrage');
        await admin.put('/api/affectation/stage-event-types', { mapping: {}, asanaRules: {} });
    });
});

describe('phases : jamais début = fin', () => {
    it('fin de cadrage non postérieure au début : la période n’est pas reprise', async () => {
        const noms = [...tasks.keys()];
        expect(noms).toContain('2.9 Fin du cadrage');
        // 2.9 daté avant le démarrage : aucune période de cadrage (début = fin refusé)
        tasks.set('2.9 Fin du cadrage', { gid: '777', name: '2.9 Fin du cadrage', start_on: '', due_on: '2027-01-04' });
        const p = await byName();
        const r = await admin.get(`/api/affectation/projects/${p.id}/asana-tasks`);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const cadrage = r.data.rubriques.find((x: any) => x.key === 'cadrage');
        expect(cadrage.auto).toBeNull();
        // Fin choisie dans « Remplacer par la tâche… » : la période est reprise avec un début différent de la fin
        const fin = r.data.tasks.find((t: any) => t.name === '2.10 Autre fin de cadrage');
        const ap = await admin.put(`/api/affectation/projects/${p.id}/asana-overrides`, {
            overrides: { cadrage: { end: fin.gid } }
        });
        expect(ap.status, JSON.stringify(ap.data)).toBe(200);
        const c = (await byName()).periods.cadrage[0];
        expect(c.start < c.end).toBe(true);
        tasks.set('2.9 Fin du cadrage', { gid: '778', name: '2.9 Fin du cadrage', start_on: '', due_on: '2027-02-05' });
    });
});

describe('fenêtre des tâches : ouverture sans interroger Asana', () => {
    it('?asana=0 : contenu de l’application seulement', async () => {
        const p = await byName();
        const r = await admin.get(`/api/affectation/projects/${p.id}/asana-tasks?asana=0`);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data).toMatchObject({ interroge: false, samu: 'SAMU 91' });
        const vft = r.data.rubriques.find((x: any) => x.key === 'vft');
        expect(vft.current).toMatchObject({ start: expect.any(String), end: expect.any(String) });
    });

    it('après une lecture d’Asana, la réouverture reprend les tâches et valeurs de la dernière lecture', async () => {
        const p = await byName();
        const live = await admin.get(`/api/affectation/projects/${p.id}/asana-tasks`);
        expect(live.data.interroge).toBe(true);
        const local = (await admin.get(`/api/affectation/projects/${p.id}/asana-tasks?asana=0`)).data;
        expect(local.interroge).toBe(false);
        expect(local.cache).toBeTruthy();
        expect(local.tasks.length).toBe(live.data.tasks.length);
        const vft = (r: any, k: any) => r.rubriques.find((x: any) => x.key === k);
        expect(vft(local, 'vft').auto).toEqual(vft(live.data, 'vft').auto);
        expect(vft(local, 'vft').sources).toEqual(vft(live.data, 'vft').sources);
    });
});
