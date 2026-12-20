// Roadmap sauvegardée : PDF et PowerPoint rangés sur le serveur, ligne en base (nom, horodatage, auteur)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, BROWSER_PATH, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';

let server: TestServer;
let admin: Client;
let sansAcces: Client;

const page = { html: '<!doctype html><html><body><div class="pg">Roadmap</div></body></html>', wMm: 297, hMm: 210 };

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    const u = await createUser(admin, { is_user: 1 });
    sansAcces = await loginAs(server, u, 'user');
});
afterAll(async () => {
    await server?.stop();
});

describe('Roadmap sauvegardée : accès', () => {
    it('anonyme : 401 ; compte sans accès à l’Aide à l’affectation : 403', async () => {
        expect((await server.client().get('/api/affectation/roadmaps')).status).toBe(401);
        expect((await sansAcces.get('/api/affectation/roadmaps')).status).toBe(403);
        expect((await sansAcces.post('/api/affectation/roadmaps', page)).status).toBe(403);
        expect((await sansAcces.delete('/api/affectation/roadmaps/1')).status).toBe(403);
    });

    it('paramètres invalides : 400, rien n’est enregistré', async () => {
        expect((await admin.post('/api/affectation/roadmaps', { html: '' })).status).toBe(400);
        expect((await admin.get('/api/affectation/roadmaps')).data.roadmaps).toEqual([]);
    });
});

describe.skipIf(!BROWSER_PATH)('Roadmap sauvegardée : génération (Chromium)', () => {
    it('sauvegarde, liste, fichiers PDF et PowerPoint, doublon de nom, suppression', async () => {
        const nom = 'SI-SAMU_Planning_Déploiement_20261220_1530';
        const r = await admin.post('/api/affectation/roadmaps', { ...page, fileName: `../${nom}` });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        // Nom nettoyé (pas de séparateur de chemin), accents conservés
        expect(r.data.nom_fichier).toBe(`.._${nom}`.replace(/^\.+_?/, ''));
        expect(r.data.auteur).toBeTruthy();
        expect(Number.isNaN(Date.parse(r.data.generated_at))).toBe(false);

        const liste = (await admin.get('/api/affectation/roadmaps')).data.roadmaps;
        expect(liste).toEqual([expect.objectContaining({ id: r.data.id, nom_fichier: nom })]);

        const pdf = await admin.get(`/api/affectation/roadmaps/${r.data.id}/pdf`);
        expect(pdf.status).toBe(200);
        expect(pdf.headers.get('content-type')).toContain('application/pdf');
        expect(pdf.headers.get('content-disposition')).toMatch(/^inline/);
        expect(String(pdf.data).startsWith('%PDF')).toBe(true);
        const pptx = await admin.get(`/api/affectation/roadmaps/${r.data.id}/pptx`);
        expect(pptx.status).toBe(200);
        expect(pptx.headers.get('content-disposition')).toMatch(/^attachment/);
        expect(String(pptx.data).startsWith('PK')).toBe(true);
        expect((await admin.get(`/api/affectation/roadmaps/${r.data.id}/exe`)).status).toBe(404);

        // Même nom demandé : suffixe, aucun fichier écrasé
        const bis = await admin.post('/api/affectation/roadmaps', { ...page, fileName: nom });
        expect(bis.data.nom_fichier).toBe(`${nom}_2`);

        // Suppression réservée à l’administrateur ; ligne et fichiers disparaissent
        expect((await admin.delete(`/api/affectation/roadmaps/${r.data.id}`)).status).toBe(200);
        expect((await admin.get(`/api/affectation/roadmaps/${r.data.id}/pdf`)).status).toBe(404);
        expect((await admin.delete(`/api/affectation/roadmaps/${r.data.id}`)).status).toBe(404);
        expect((await admin.get('/api/affectation/roadmaps')).data.roadmaps.map((l: any) => l.id)).toEqual([
            bis.data.id
        ]);
        expect((await admin.delete(`/api/affectation/roadmaps/${bis.data.id}`)).status).toBe(200);
    }, 120000);
});
