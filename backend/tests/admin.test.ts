// Administration : lieux, journaux, clés d'API et API publique, paramètres, accès aux onglets, thème, aide
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

let seq = 0;
const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${++seq}`;

describe('lieux', () => {
    it('création en majuscules, unicité, modification, usage et suppression', async () => {
        const label = unique('Lieu');
        const r = await admin.post('/api/locations', {
            libelle_long: label,
            libelle_court: 'abc',
            adresse: '1 rue x',
            latitude: '48.5'
        });
        expect(r.data.success).toBe(true);
        const loc = (await admin.get('/api/locations')).data.locations.find((l: any) => l.id === r.data.id);
        expect(loc).toMatchObject({
            libelle_long: label.toUpperCase(),
            libelle_court: 'ABC',
            adresse: '1 RUE X',
            latitude: 48.5,
            longitude: null
        });

        expect((await admin.post('/api/locations', { libelle_long: label, libelle_court: 'x' })).status).toBe(409);
        expect((await admin.post('/api/locations', { libelle_long: 'x' })).status).toBe(400);
        expect((await admin.put('/api/locations/999999', { libelle_long: 'x', libelle_court: 'y' })).status).toBe(404);
        await admin.put(`/api/locations/${r.data.id}`, { libelle_long: label, libelle_court: 'def' });
        expect(
            (await admin.get('/api/locations')).data.locations.find((l: any) => l.id === r.data.id).libelle_court
        ).toBe('DEF');

        const ev = await admin.post('/api/custom-events', {
            startDate: '2027-01-05',
            label: 'Usage',
            location_id: r.data.id
        });
        const usage = (await admin.get(`/api/locations/${r.data.id}/usage`)).data;
        expect(usage).toEqual({
            count: 1,
            events: [{ id: ev.data.eventId, label: 'Usage', start_date: '2027-01-05', end_date: '2027-01-05' }]
        });
        await admin.delete(`/api/locations/${r.data.id}`);
        expect((await admin.get('/api/locations')).data.locations.some((l: any) => l.id === r.data.id)).toBe(false);
    });

    it('import CSV : conflits signalés puis résolus', async () => {
        const existing = unique('Import');
        await admin.post('/api/locations', { libelle_long: existing, libelle_court: 'E' });
        const fresh = unique('Nouveau');
        const r = await admin.post('/api/locations/import', {
            rows: [
                { libelle_long: existing, libelle_court: 'E' },
                { libelle_long: fresh, libelle_court: 'n', latitude: '1.5', longitude: 'x' },
                { libelle_long: '', libelle_court: 'ignorée' }
            ]
        });
        expect(r.data).toMatchObject({ success: true, inserted: 1 });
        expect(r.data.conflicts).toHaveLength(1);
        expect(r.data.conflicts[0]).toMatchObject({
            identical: true,
            incoming: { libelle_long: existing.toUpperCase() }
        });
        const created = (await admin.get('/api/locations')).data.locations.find(
            (l: any) => l.libelle_long === fresh.toUpperCase()
        );
        expect(created).toMatchObject({ libelle_court: 'N', latitude: 1.5, longitude: null, adresse: null });

        const resolved = await admin.post('/api/locations/import/resolve', {
            resolutions: [
                { action: 'overwrite', libelle_long: existing.toUpperCase(), libelle_court: 'z', adresse: 'ici' },
                { action: 'skip', libelle_long: fresh.toUpperCase() }
            ]
        });
        expect(resolved.data).toEqual({ success: true, updated: 1 });
        const updated = (await admin.get('/api/locations')).data.locations.find(
            (l: any) => l.libelle_long === existing.toUpperCase()
        );
        expect(updated).toMatchObject({ libelle_court: 'Z', adresse: 'ICI' });
        expect((await admin.post('/api/locations/import', { rows: [] })).status).toBe(400);
    });
});

describe('journaux', () => {
    it('connexions par utilisateur, actions, sessions actives, remise à zéro', async () => {
        const user = await createUser(admin, { is_user: 1 });
        const client = await loginAs(server, user, 'user');
        await loginAs(server, user, 'user');
        await client.post('/api/logs/add-modification', { modification: 'Test' });

        const today = new Date().toISOString().slice(0, 10);
        const report = await admin.get(
            `/api/reporting/connections?dateStart=${today}&dateEnd=${today}&userIds=${user.id}`
        );
        // 3 connexions : celle du changement de mot de passe imposé à la création (createUser), puis les deux ci-dessus
        expect(report.data.rows).toEqual([
            expect.objectContaining({ username: user.username, profile: 'user', nb_connexions: 3 })
        ]);
        expect((await admin.get('/api/reporting/connections?dateStart=2000-01-01')).status).toBe(400);

        // Audit de sécurité, lot 4 : identifiant de connexion des connectés réservé à l'administrateur
        const active = (await client.get('/api/active-sessions')).data.activeUsers;
        const vu = active.find((a: any) => a.userId === user.id);
        expect(vu).toMatchObject({ nom: user.nom });
        expect(vu).not.toHaveProperty('username');
        const parAdmin = (await admin.get('/api/active-sessions')).data.activeUsers;
        expect(parAdmin.find((a: any) => a.userId === user.id)).toMatchObject({ username: user.username });

        // Journal des actions : modifications du planning
        const res = await admin.post('/api/resources', {
            nom: 'LOG',
            prenom: 'x',
            trigramme: unique('T'),
            taux: 50,
            samu: 'SAMU 75'
        });
        await admin.post('/api/schedule/save', { [`${res.data.id}_activity_2027-01-04_AM`]: '5' });
        // Journal écrit après la réponse
        // (le journal contient aussi le changement de mot de passe de l'administrateur initial au démarrage)
        const planningAction = (logs: any) => logs.find((a: any) => a.action_type === 'planning_modification');
        let actions = [];
        for (let i = 0; i < 40 && !planningAction(actions); i++) {
            await new Promise(r => setTimeout(r, 100));
            actions = (await admin.get('/api/logs/actions?userId=1')).data.logs;
        }
        expect(planningAction(actions)).toMatchObject({ user_id: 1, action_type: 'planning_modification' });
        expect((await admin.get('/api/logs/actions')).status).toBe(400);
        // Export complet : connexions et actions catégorisées (journal des sessions et journal des actions)
        const exportComplet = (await admin.get('/api/logs/user-export?userId=1')).data;
        expect(Array.isArray(exportComplet.connexions)).toBe(true);
        expect(exportComplet.connexions[0]).toHaveProperty('login_time');
        expect(exportComplet.actions.find((a: any) => a.action === 'Modification du planning')).toMatchObject({
            categorie: 'Planification'
        });
        expect((await admin.get('/api/logs/user-export')).status).toBe(400);
        expect((await client.get('/api/logs/user-export?userId=1')).status).toBe(403);
        expect((await admin.get('/api/logs/planning-debug')).data).toHaveProperty('stats');

        const raz = await admin.delete('/api/logs/raz', { type: 'connexions', userId: user.id });
        expect(raz.data).toMatchObject({ success: true, deleted: 3 });
        expect((await admin.delete('/api/logs/raz', { type: 'autre', userId: user.id })).status).toBe(400);
        expect((await admin.delete('/api/logs/raz', { type: 'connexions', userId: 999999 })).status).toBe(404);
        expect((await admin.delete('/api/logs/purge-all', { table: 'users' })).status).toBe(400);
        expect((await client.get('/api/logs/actions?userId=1')).status).toBe(403);
    });
});

describe("clés d'API et API publique", () => {
    it('création, utilisation et révocation', async () => {
        const created = await admin.post('/api/admin/api-keys', { label: 'Partenaire' });
        expect(created.data).toMatchObject({ success: true, label: 'Partenaire' });
        expect(created.data.key).toMatch(/^ans_[0-9a-f]{48}$/);
        const listed = (await admin.get('/api/admin/api-keys')).data.find((k: any) => k.id === created.data.id);
        expect(listed).toMatchObject({ key_prefix: created.data.prefix, revoked: 0, creator_prenom: 'Système' });
        expect(listed).not.toHaveProperty('key_hash');

        const user = await createUser(admin);
        const ev = await admin.post('/api/custom-events', {
            startDate: '2028-02-01',
            label: 'Publique',
            period: 'AM',
            participants: [user.id]
        });
        const pub = server.client();
        const r = await pub.get('/api/public/events?from=2028-01-01&to=2028-12-31', { 'X-API-Key': created.data.key });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data.events.find((e: any) => e.id === ev.data.eventId)).toMatchObject({
            objet: 'Publique',
            horaire: 'Matin',
            grist: 0,
            type_short: '',
            participants: [{ nom: user.nom, prenom: user.prenom, trigramme: null }]
        });
        expect(r.data.count).toBe(r.data.events.length);

        await admin.delete(`/api/admin/api-keys/${created.data.id}`);
        expect((await pub.get('/api/public/events', { 'X-API-Key': created.data.key })).status).toBe(401);
        expect((await admin.post('/api/admin/api-keys', {})).status).toBe(400);
    });

    it('suppression définitive : clé retirée de la liste et refusée', async () => {
        const created = await admin.post('/api/admin/api-keys', { label: 'Temporaire' });
        const supprimee = await admin.delete(`/api/admin/api-keys/${created.data.id}/permanent`);
        expect(supprimee.status, JSON.stringify(supprimee.data)).toBe(200);
        expect((await admin.get('/api/admin/api-keys')).data.some((k: any) => k.id === created.data.id)).toBe(false);
        const pub = server.client();
        expect((await pub.get('/api/public/events', { 'X-API-Key': created.data.key })).status).toBe(401);
        expect((await admin.delete(`/api/admin/api-keys/${created.data.id}/permanent`)).status).toBe(404);
    });
});

describe('configuration email', () => {
    it('mot de passe jamais renvoyé, conservé si non ressaisi', async () => {
        const smtp = { host: 'smtp.example.test', port: 2525, secure: false, user: 'robot@example.test' };
        expect((await admin.get('/api/email-config')).data).toMatchObject({ passwordSet: false });
        expect((await admin.post('/api/email-config', smtp)).status).toBe(400);

        expect((await admin.post('/api/email-config', { ...smtp, password: 'secret-smtp' })).status).toBe(200);
        const saved = (await admin.get('/api/email-config')).data;
        expect(saved).toMatchObject({
            host: 'smtp.example.test',
            port: 2525,
            user: 'robot@example.test',
            passwordSet: true
        });
        expect(saved).not.toHaveProperty('password');
        expect(JSON.stringify(saved)).not.toContain('secret-smtp');

        // Modification sans ressaisie : mot de passe conservé
        expect((await admin.post('/api/email-config', { ...smtp, port: 2526, password: '' })).status).toBe(200);
        expect((await admin.get('/api/email-config')).data).toMatchObject({ port: 2526, passwordSet: true });
    });
});

describe('paramètres et configuration', () => {
    // Audit de sécurité, lot 2 : paramètres de l'administration (configurations, jeton chiffré) lus par tout compte
    it('lecture des paramètres : liste réduite hors administration, secrets jamais renvoyés', async () => {
        const key = unique('test_param');
        await admin.post('/api/settings', { key, value: 'interne' });
        // Jeton Asana enregistré par sa propre route (chiffré)
        expect((await admin.put('/api/affectation/asana/config', { token: 'jeton-de-test' })).status).toBe(200);
        const all = (await admin.get('/api/settings')).data;
        expect(all[key]).toBe('interne');
        expect(all).not.toHaveProperty('asana_token_enc');

        const user = await createUser(admin, { is_user: 1 });
        const client = await loginAs(server, user, 'user');
        const visible = (await client.get('/api/settings')).data;
        expect(visible).toMatchObject({ favicon: expect.any(String), inactivity_timeout: expect.any(String) });
        expect(visible).not.toHaveProperty(key);
        expect(visible).not.toHaveProperty('asana_token_enc');
    });

    // Audit de sécurité, lot 4 : la route générique n'écrit que les paramètres des écrans de l'administration
    it('écriture des paramètres : clés de l’administration seulement', async () => {
        for (const key of ['asana_token_enc', 'app_affectation_seeded', 'tab_access_config', 'automation_3_config']) {
            const r = await admin.post('/api/settings', { key, value: 'x' });
            expect(r.status, key).toBe(400);
        }
        expect((await admin.put('/api/settings', { key: 'favicon', value: 'calendrier' })).status).toBe(200);
    });

    it('paramètres, accès aux onglets, thème, version', async () => {
        const key = unique('test_param');
        expect((await admin.post('/api/settings', { key, value: 'x' })).data).toEqual({
            success: true,
            key,
            value: 'x'
        });
        await admin.put('/api/settings', { key, value: 'y' });
        expect((await admin.get('/api/settings')).data[key]).toBe('y');

        const tab = await admin.put('/api/tab-access', { config: { user: { cra: true }, admin: { admin: false } } });
        expect(tab.data.config.user.cra).toBe(true);
        expect(tab.data.config.admin.admin).toBe(true); // jamais retiré à l'administrateur
        expect((await admin.get('/api/tab-access')).data).toMatchObject({
            config: { user: { cra: true } },
            profiles: ['admin', 'user', 'chef_projet', 'rh', 'expert']
        });
        expect((await admin.put('/api/tab-access', {})).status).toBe(400);

        const theme = await admin.put('/api/theme', { mode: 'forced', forced: 'paques', intensity: 'bizarre' });
        expect(theme.data).toMatchObject({ mode: 'forced', forced: 'paques', intensity: 'sobre' });
        expect((await server.client().get('/api/theme')).data.mode).toBe('forced');

        await admin.post('/api/system/version', { version: '9.9.9' });
        expect((await server.client().get('/api/system/version')).data).toEqual({ version: '9.9.9' });
        expect((await server.client().get('/api/version')).data.version).toBeTruthy();
    });

    it('aide personnalisée', async () => {
        expect((await admin.post('/api/help/upload', { content: 'pas du html' })).status).toBe(400);
        // Aide faite à partir d'une ancienne aide livrée : balises de public/js et public/css retirées (lot 6.5)
        await admin.post('/api/help/upload', {
            content:
                '<!DOCTYPE html><html><head><link rel="stylesheet" href="/css/aide.css"></head>' +
                '<body>Aide maison<script src="/js/ui-icons.js?v=1.16.27" defer></script></body></html>'
        });
        const info = (await admin.get('/api/help/info')).data;
        expect(info.exists).toBe(true);
        const page = await server.client().get('/aide.html');
        expect(page.data).toContain('Aide maison');
        expect(page.data).not.toContain('/js/ui-icons.js');
        expect(page.data).not.toContain('/css/aide.css');
        await admin.delete('/api/help/upload');
        expect((await admin.get('/api/help/info')).data).toEqual({ exists: false, updatedAt: null });
    });

    it('politique de contenu : ni script ni style en ligne, sauf les styles de l’aide en ligne', async () => {
        const csp = async (adresse: string) =>
            (await server.client().get(adresse)).headers.get('content-security-policy') || '';
        const page = await csp('/');
        expect(page).toMatch(/script-src 'self';/);
        expect(page).toMatch(/script-src-attr 'none'/);
        expect(page).toMatch(/style-src 'self';/);
        const aide = await csp('/aide.html');
        expect(aide).toMatch(/style-src 'self' 'unsafe-inline'/);
        expect(aide).toMatch(/script-src 'self';/);
    });

    it('anciennes adresses des images : redirection vers /img', async () => {
        for (const [from, to] of [
            ['/favicon-grille.svg?t=1', '/img/favicon-grille.svg?t=1'],
            ['/asana-logo.png', '/img/asana-logo.png']
        ]) {
            const r = await server.client().get(from);
            expect(r.status, from).toBe(301);
            expect(r.headers.get('location'), from).toBe(to);
            expect((await server.client().get(to)).status, to).toBe(200);
        }
    });
});
