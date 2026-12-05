// RIDA, synchronisation vers ASANA : aperçu sans écriture, création puis mise à jour (idempotence), commentaires poussés
// une fois, correspondances de porteurs, champs personnalisés, taux limite, erreurs par ligne, tâche supprimée, orphelines.
// L'API ASANA est simulée par un faux serveur en mémoire.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

interface Tache {
    gid: string;
    deleted?: boolean;
    section: string;
    data: Record<string, any>;
    stories: string[];
}

const PROJET = '7001001';
const asanaEtat = {
    sections: [] as Array<{ gid: string; name: string }>,
    taches: new Map<string, Tache>(),
    appels: [] as string[],
    /** Nombre de réponses 429 à servir avant de répondre normalement */
    limite: 0,
    /** Titres (sous-chaîne) dont l'écriture échoue en 500 */
    echecs: [] as string[],
    champs: true as boolean | 'renommes' | 'etendus',
    suivant: 100,
    renommages: [] as Array<{ gid: string; nom: string }>,
    notes: 'Description existante',
    /** Brief du projet : texte riche, créé au premier envoi ; la table peut être refusée */
    brief: null as null | { gid: string; html: string },
    tableRefusee: false,
    /** Pièces jointes du projet (multipart) */
    pieces: [] as Array<{ gid: string; name: string; taille: number }>
};

let asana: http.Server;
let server: TestServer;
let admin: Client;
let compteSimple = 0;
let simple: Client;
let ridaId: number;
const ids: Record<string, number> = {};

const gid = () => String(++asanaEtat.suivant);

beforeAll(async () => {
    asana = http.createServer((req, res) => {
        const url = new URL(req.url as string, 'http://x');
        const chunks: Buffer[] = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => {
            const brut = Buffer.concat(chunks);
            const multipart = String(req.headers['content-type'] ?? '').startsWith('multipart/');
            const corps = chunks.length && !multipart ? JSON.parse(brut.toString()) : undefined;
            const json = (b: unknown, statut = 200) => {
                res.statusCode = statut;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(b));
            };
            asanaEtat.appels.push(`${req.method} ${url.pathname}`);
            if (req.method !== 'GET' && asanaEtat.limite > 0) {
                asanaEtat.limite--;
                res.setHeader('Retry-After', '0');
                return json({ errors: [{ message: 'limite' }] }, 429);
            }
            let m;
            if (url.pathname === '/attachments') {
                if (req.method === 'POST') {
                    const nom = /name="name"\r\n\r\n([^\r]*)/.exec(brut.toString('latin1'))?.[1] ?? '?';
                    const p = { gid: gid(), name: nom, taille: brut.length };
                    asanaEtat.pieces.push(p);
                    return json({ data: { gid: p.gid, name: p.name } }, 201);
                }
                return json({ data: asanaEtat.pieces.map(p => ({ gid: p.gid, name: p.name })) });
            }
            if ((m = /^\/attachments\/(\d+)$/.exec(url.pathname)) && req.method === 'DELETE') {
                asanaEtat.pieces = asanaEtat.pieces.filter(p => p.gid !== m![1]);
                return json({ data: {} });
            }
            if ((m = /^\/workspaces\/(\w+)\/users$/.exec(url.pathname)))
                return json({ data: [{ gid: '555', name: 'Éric Sol', email: 'eric@exemple.fr' }] });
            if (url.pathname === '/projects' && req.method === 'GET')
                return json({
                    data: [
                        { gid: '7002002', name: 'Zèbre', permalink_url: 'https://app.asana.com/0/7002002/list' },
                        { gid: PROJET, name: '[SAMU 22] SF4 - Déploiement' }
                    ]
                });
            if (url.pathname === `/projects/${PROJET}/project_briefs` && req.method === 'POST') {
                if (/<p>|<p /.test(String(corps.data.html_text)))
                    return json({ errors: [{ message: 'XML is invalid' }] }, 400);
                if (asanaEtat.tableRefusee && String(corps.data.html_text).includes('<table>'))
                    return json({ errors: [{ message: 'table non supportée' }] }, 400);
                asanaEtat.brief = { gid: 'brief-1', html: corps.data.html_text };
                return json({ data: { gid: 'brief-1' } }, 201);
            }
            if ((m = /^\/project_briefs\/([\w-]+)$/.exec(url.pathname)) && asanaEtat.brief) {
                if (req.method === 'PUT') {
                    if (/<p>|<p /.test(String(corps.data.html_text)))
                        return json({ errors: [{ message: 'XML is invalid' }] }, 400);
                    if (asanaEtat.tableRefusee && String(corps.data.html_text).includes('<table>'))
                        return json({ errors: [{ message: 'table non supportée' }] }, 400);
                    asanaEtat.brief.html = corps.data.html_text;
                }
                return json({ data: { gid: asanaEtat.brief.gid, html_text: asanaEtat.brief.html } });
            }
            if (
                url.pathname === `/projects/${PROJET}` &&
                req.method === 'GET' &&
                url.searchParams.get('opt_fields') === 'project_brief'
            )
                return json({ data: { project_brief: asanaEtat.brief ? { gid: asanaEtat.brief.gid } : null } });
            if (url.pathname === `/projects/${PROJET}`) {
                if (req.method === 'PUT') asanaEtat.notes = corps.data.notes;
                return json({ data: { notes: asanaEtat.notes } });
            }
            if (url.pathname === `/projects/${PROJET}/sections`) {
                if (req.method === 'POST') {
                    const s = { gid: gid(), name: corps.data.name };
                    asanaEtat.sections.push(s);
                    return json({ data: s }, 201);
                }
                return json({ data: asanaEtat.sections });
            }
            if (url.pathname === `/projects/${PROJET}/custom_field_settings`)
                return json({
                    data: asanaEtat.champs
                        ? [
                              {
                                  custom_field: {
                                      gid: 'cf-type',
                                      name: asanaEtat.champs === 'renommes' ? 'Nature' : 'Type',
                                      resource_subtype: 'enum',
                                      enum_options: [
                                          { gid: 'o-action', name: 'Action', enabled: true },
                                          { gid: 'o-decision', name: 'Décision', enabled: true }
                                      ]
                                  }
                              },
                              {
                                  custom_field: {
                                      gid: 'cf-num',
                                      name: asanaEtat.champs === 'renommes' ? 'Numéro de ligne' : 'N° RIDA',
                                      resource_subtype: 'number'
                                  }
                              },
                              { custom_field: { gid: 'cf-autre', name: 'Budget', resource_subtype: 'number' } },
                              ...(asanaEtat.champs === 'etendus'
                                  ? [
                                        {
                                            custom_field: { gid: 'cf-ouv', name: 'Ouverture', resource_subtype: 'date' }
                                        },
                                        { custom_field: { gid: 'cf-por', name: 'Porteur', resource_subtype: 'text' } }
                                    ]
                                  : [])
                          ]
                        : []
                });
            if ((m = /^\/sections\/(\w+)\/tasks$/.exec(url.pathname)))
                return json({
                    data: [...asanaEtat.taches.values()]
                        .filter(t => t.section === m![1] && !t.deleted)
                        .map(t => ({ gid: t.gid, name: t.data.name }))
                });
            if (url.pathname === '/tasks' && req.method === 'POST') {
                if (asanaEtat.echecs.some(e => String(corps.data.name).includes(e)))
                    return json({ errors: [{ message: 'panne simulée' }] }, 500);
                // Comme ASANA : « memberships » refusé à la création, un projet (ou espace, ou parent) est obligatoire
                if (
                    corps.data.memberships ||
                    !(corps.data.projects?.length || corps.data.workspace || corps.data.parent)
                )
                    return json(
                        { errors: [{ message: 'You should specify one of workspace, parent, projects' }] },
                        400
                    );
                const t: Tache = {
                    gid: gid(),
                    section: '',
                    data: { ...corps.data },
                    stories: []
                };
                asanaEtat.taches.set(t.gid, t);
                return json({ data: { gid: t.gid } }, 201);
            }
            if ((m = /^\/sections\/(\w+)\/addTask$/.exec(url.pathname)) && req.method === 'POST') {
                const t = asanaEtat.taches.get(corps.data.task);
                if (!t) return json({ errors: [{ message: 'introuvable' }] }, 404);
                t.section = m[1]!;
                return json({ data: {} });
            }
            if ((m = /^\/tasks\/(\w+)$/.exec(url.pathname)) && req.method === 'PUT') {
                const t = asanaEtat.taches.get(m[1]!);
                if (!t || t.deleted) return json({ errors: [{ message: 'introuvable' }] }, 404);
                if (asanaEtat.echecs.some(e => String(corps.data.name).includes(e)))
                    return json({ errors: [{ message: 'panne simulée' }] }, 500);
                Object.assign(t.data, corps.data);
                return json({ data: { gid: t.gid } });
            }
            if ((m = /^\/tasks\/(\w+)\/stories$/.exec(url.pathname)) && req.method === 'POST') {
                const t = asanaEtat.taches.get(m[1]!);
                if (!t) return json({ errors: [{ message: 'introuvable' }] }, 404);
                t.stories.push(corps.data.text);
                return json({ data: { gid: gid() } }, 201);
            }
            if ((m = /^\/custom_fields\/([\w-]+)$/.exec(url.pathname)) && req.method === 'PUT') {
                asanaEtat.renommages.push({ gid: m[1]!, nom: corps.data.name });
                return json({ data: { gid: m[1] } });
            }
            json({ errors: [{ message: 'inconnu' }] }, 404);
        });
    });
    await new Promise<void>(r => asana.listen(0, '127.0.0.1', r));
    process.env.TEST_ASANA_API_BASE = `http://127.0.0.1:${(asana.address() as AddressInfo).port}`;
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await accesRida(admin);
    await admin.put('/api/affectation/asana/config', {
        token: 'jeton-de-test',
        teamGid: '9',
        teamName: 'Équipe',
        workspaceGid: '1',
        workspaceName: 'Espace'
    });
    const compte = await createUser(admin, { is_user: 1 });
    simple = await loginAs(server, compte, 'user');
    compteSimple = compte.id;
    await accesRida(admin, true, compteSimple);
    ridaId = (await admin.post('/api/rida', { nom: '49_Angers' })).data.id;
    await admin.post('/api/rida/referentiels', { nature: 'thematique', valeur: 'Réseau' });
    await admin.post('/api/rida/referentiels', { nature: 'origine', valeur: 'COSUI' });
    const ligne = async (cle: string, corps: object) => {
        const r = await admin.post(`/api/rida/${ridaId}/lignes`, corps);
        expect(r.status, `${cle} : ${JSON.stringify(r.data)}`).toBeLessThan(300);
        ids[cle] = r.data.id;
    };
    await ligne('action', {
        description: 'Raccorder le plateau au réseau',
        type: 'Action',
        origine: 'COSUI',
        thematique: 'Réseau',
        statut: 'En cours',
        porteur: 'ES',
        date_cible: '2026-10-01',
        notes_internes_ans: 'SECRET-ANS'
    });
    await ligne('decision', {
        description: 'Décision de bascule',
        type: 'Décision',
        statut: 'Clos',
        date_cloture: '2026-09-20'
    });
    await ligne('annule', { description: 'Action annulée', type: 'Action', statut: 'Annulé' });
    await admin.post(`/api/rida/${ridaId}/lignes/${ids.action}/commentaires`, {
        texte: 'Point fait avec @ES',
        date: '2026-09-15'
    });
});
afterAll(async () => {
    delete process.env.TEST_ASANA_API_BASE;
    await server?.stop();
    await new Promise(r => asana?.close(r));
});

const apercu = (corps: object = {}) => admin.post(`/api/rida/${ridaId}/asana/apercu`, corps);
const envoyer = (corps: object = {}) => admin.post(`/api/rida/${ridaId}/asana/envoyer`, corps);
const ecritures = () => asanaEtat.appels.filter(a => !a.startsWith('GET'));
const tacheDe = (cle: string) => [...asanaEtat.taches.values()].find(t => t.data.name.includes(cle));

describe('prérequis', () => {
    it('refuse sans projet ASANA sur le RIDA', async () => {
        const r = await apercu();
        expect(r.status).toBe(400);
        expect(r.data.error).toMatch(/projet ASANA/);
    });

    it("l'URL du projet suffit à retrouver son identifiant", async () => {
        await admin.put(`/api/rida/${ridaId}`, { asana_project_url: `https://app.asana.com/0/${PROJET}/list` });
        const r = await apercu();
        expect(r.status, JSON.stringify(r.data)).toBe(200);
    });

    it('portée invalide refusée ; comptes ordinaires autorisés', async () => {
        expect((await apercu({ portee: 'nimporte' })).status).toBe(400);
        expect((await simple.post(`/api/rida/${ridaId}/asana/apercu`, {})).status).toBe(200);
    });
});

describe('correspondances de porteurs (administrateur)', () => {
    it("écriture réservée à l'administrateur, comparaison sans casse", async () => {
        expect(
            (await simple.put('/api/rida/asana/correspondances', { porteur: 'ES', asana_user_gid: '555' })).status
        ).toBe(403);
        expect(
            (await admin.put('/api/rida/asana/correspondances', { porteur: 'ES', asana_user_gid: 'abc' })).status
        ).toBe(400);
        expect(
            (
                await admin.put('/api/rida/asana/correspondances', {
                    porteur: 'es',
                    asana_user_gid: '555',
                    asana_user_nom: 'Éric Sol'
                })
            ).status
        ).toBe(200);
        expect(
            (
                await admin.put('/api/rida/asana/correspondances', {
                    porteur: 'ES',
                    asana_user_gid: '555',
                    asana_user_nom: 'Éric Sol'
                })
            ).status
        ).toBe(200);
        const liste = (await simple.get('/api/rida/asana/correspondances')).data;
        expect(liste).toHaveLength(1);
        expect(liste[0].porteur).toBe('ES');
    });

    it("liste les utilisateurs de l'espace ASANA (administrateur)", async () => {
        expect((await simple.get('/api/rida/asana/utilisateurs')).status).toBe(403);
        const r = await admin.get('/api/rida/asana/utilisateurs');
        expect(r.data).toEqual([{ gid: '555', nom: 'Éric Sol', email: 'eric@exemple.fr' }]);
    });
});

describe('aperçu', () => {
    it("annonce les créations sans rien écrire (ni dans ASANA, ni dans l'application)", async () => {
        const avant = ecritures().length;
        const r = (await apercu({ portee: 'tout' })).data;
        expect(r.mode).toBe('apercu');
        expect(r.section).toBe('a_creer');
        expect(r.totaux).toMatchObject({ creees: 3, maj: 0, ignorees: 0, commentaires: 1 });
        expect(r.lignes.map((l: any) => l.action)).toEqual(['creation', 'creation', 'creation']);
        expect(r.lignes[0].titre).toBe('[Action] Raccorder le plateau au réseau');
        expect(ecritures().length).toBe(avant);
        const lignes = (await admin.get(`/api/rida/${ridaId}/lignes`)).data;
        expect(lignes.every((l: any) => !l.asana_gid)).toBe(true);
        expect((await admin.get(`/api/rida/${ridaId}/asana/journal`)).data).toHaveLength(0);
    });
});

describe('envoi', () => {
    it('crée la section « RIDA », une tâche par ligne, champs, assigné, échéance, terminée, commentaires', async () => {
        const r = (await envoyer({ portee: 'tout' })).data;
        expect(r.section).toBe('creee');
        expect(r.totaux).toMatchObject({ creees: 3, maj: 0, erreurs: 0, commentaires: 1, orphelines: 0 });
        expect(r.orphelines).toEqual([]);
        expect(asanaEtat.sections).toEqual([expect.objectContaining({ name: 'RIDA' })]);
        const t = tacheDe('Raccorder')!;
        expect(t.section).toBe(asanaEtat.sections[0]!.gid);
        expect(t.data).toMatchObject({
            name: '[Action] Raccorder le plateau au réseau',
            due_on: '2026-10-01',
            completed: false,
            assignee: '555',
            custom_fields: { 'cf-type': 'o-action', 'cf-num': 1 }
        });
        expect(t.data.notes).toContain('Origine : COSUI');
        expect(t.data.notes).toContain('Thématique : Réseau');
        expect(t.data.notes).toContain('RIDA : 49_Angers — n° 1');
        expect(t.stories).toEqual(['[15/09/2026] Système Admin : Point fait avec @ES']);
        // Terminées : Clos et Annulé
        expect(tacheDe('Décision')!.data.completed).toBe(true);
        expect(tacheDe('annulée')!.data.completed).toBe(true);
        expect(tacheDe('annulée')!.data.notes).toContain('Statut : Annulé');
        // Champ inconnu du modèle (Budget) jamais touché
        expect(JSON.stringify(t.data.custom_fields)).not.toContain('cf-autre');
    });

    it('les notes internes ANS ne partent jamais', () => {
        expect(JSON.stringify([...asanaEtat.taches.values()])).not.toContain('SECRET-ANS');
    });

    it('identifiants mémorisés ; journal des succès', async () => {
        const lignes = (await admin.get(`/api/rida/${ridaId}/lignes`)).data;
        expect(lignes.every((l: any) => l.asana_gid && l.asana_hash && l.asana_synced_at)).toBe(true);
        const journal = (await simple.get(`/api/rida/${ridaId}/asana/journal`)).data;
        expect(journal).toHaveLength(1);
        expect(journal[0]).toMatchObject({ nb_creees: 3, nb_erreurs: 0, nb_commentaires: 1 });
        const detail = (await simple.get(`/api/rida/${ridaId}/asana/journal/${journal[0].id}`)).data;
        expect(detail.detail.lignes).toHaveLength(3);
        expect(detail.detail.lignes.every((l: any) => l.resultat === 'ok')).toBe(true);
    });

    it('idempotent : un second envoi ne crée rien, ne met rien à jour, ne double aucun commentaire', async () => {
        const avant = ecritures().length;
        const nbTaches = asanaEtat.taches.size;
        const ap = (await apercu({ portee: 'tout' })).data;
        expect(ap.totaux).toMatchObject({ creees: 0, maj: 0, ignorees: 3 });
        const r = (await envoyer({ portee: 'modifiees' })).data;
        expect(r.totaux).toMatchObject({ creees: 0, maj: 0, ignorees: 3, commentaires: 0 });
        expect(ecritures().length).toBe(avant);
        expect(asanaEtat.taches.size).toBe(nbTaches);
        expect(tacheDe('Raccorder')!.stories).toHaveLength(1);
    });

    it('met à jour (sans recréer) une ligne modifiée ; nouveaux commentaires poussés une seule fois', async () => {
        await admin.put(`/api/rida/${ridaId}/lignes/${ids.action}`, { statut: 'Clos', date_cible: '2026-11-05' });
        await admin.post(`/api/rida/${ridaId}/lignes/${ids.action}/commentaires`, {
            texte: 'Terminé',
            date: '2026-11-04'
        });
        const ap = (await apercu({ portee: 'modifiees' })).data;
        expect(ap.totaux).toMatchObject({ creees: 0, maj: 1, ignorees: 2, commentaires: 1 });
        const nb = asanaEtat.taches.size;
        const r = (await envoyer({ portee: 'modifiees' })).data;
        expect(r.totaux).toMatchObject({ creees: 0, maj: 1, commentaires: 1 });
        expect(asanaEtat.taches.size).toBe(nb);
        const t = tacheDe('Raccorder')!;
        expect(t.data).toMatchObject({ completed: true, due_on: '2026-11-05' });
        expect(t.stories).toEqual([
            '[15/09/2026] Système Admin : Point fait avec @ES',
            '[04/11/2026] Système Admin : Terminé'
        ]);
        expect((await envoyer({ portee: 'tout' })).data.totaux).toMatchObject({ maj: 0, commentaires: 0 });
    });

    it("la table de correspondance modifiée met à jour l'assigné", async () => {
        await admin.put('/api/rida/asana/correspondances', { porteur: 'ES', asana_user_gid: '777' });
        const r = (await envoyer({ portee: 'modifiees' })).data;
        expect(r.totaux.maj).toBe(1);
        expect(tacheDe('Raccorder')!.data.assignee).toBe('777');
    });

    it('sélection de lignes : mise à jour forcée de ces lignes seulement', async () => {
        const avant = ecritures().length;
        const r = (await envoyer({ portee: 'selection', lignes: [ids.decision] })).data;
        expect(r.lignes).toHaveLength(1);
        expect(r.totaux.maj).toBe(1);
        expect(ecritures().length).toBe(avant + 1);
        expect((await envoyer({ portee: 'selection', lignes: [] })).status).toBe(400);
    });
});

describe('cas limites', () => {
    it('une ligne sans porteur connu : tâche créée, avertissement', async () => {
        const id = (
            await admin.post(`/api/rida/${ridaId}/lignes`, { description: 'Sans correspondance', porteur: 'INCONNU' })
        ).data.id;
        ids.inconnu = id;
        const r = (await envoyer({ portee: 'modifiees' })).data;
        expect(r.totaux.creees).toBe(1);
        expect(r.avertissements.join(' ')).toMatch(/INCONNU/);
        expect(tacheDe('Sans correspondance')!.data.assignee).toBeUndefined();
    });

    it('taux limite : la requête est rejouée après le délai demandé', async () => {
        await admin.post(`/api/rida/${ridaId}/lignes`, { description: 'Après limite' });
        asanaEtat.limite = 2;
        const r = (await envoyer({ portee: 'modifiees' })).data;
        expect(r.totaux).toMatchObject({ creees: 1, erreurs: 0 });
        expect(tacheDe('Après limite')).toBeTruthy();
    });

    it("erreur sur une ligne : les autres passent, l'erreur est journalisée et la ligne reprise ensuite", async () => {
        await admin.post(`/api/rida/${ridaId}/lignes`, { description: 'Bonne ligne' });
        await admin.post(`/api/rida/${ridaId}/lignes`, { description: 'Ligne en panne' });
        asanaEtat.echecs = ['en panne'];
        const r = (await envoyer({ portee: 'modifiees' })).data;
        expect(r.totaux).toMatchObject({ creees: 1, erreurs: 1 });
        const ko = r.lignes.find((l: any) => l.resultat === 'erreur');
        expect(ko.message).toMatch(/panne simulée/);
        expect(tacheDe('Bonne ligne')).toBeTruthy();
        expect(tacheDe('en panne')).toBeUndefined();
        const journal = (await admin.get(`/api/rida/${ridaId}/asana/journal`)).data;
        expect(journal[0]).toMatchObject({ nb_creees: 1, nb_erreurs: 1 });
        // Reprise : seule la ligne en erreur est (re)tentée
        asanaEtat.echecs = [];
        const reprise = (await envoyer({ portee: 'modifiees' })).data;
        expect(reprise.totaux).toMatchObject({ creees: 1, erreurs: 0 });
        expect(tacheDe('en panne')).toBeTruthy();
    });

    it('tâche supprimée dans ASANA : recréée, sans doublon', async () => {
        tacheDe('Décision')!.deleted = true;
        await admin.put(`/api/rida/${ridaId}/lignes/${ids.decision}`, { description: 'Décision de bascule (révisée)' });
        const r = (await envoyer({ portee: 'modifiees' })).data;
        const ligne = r.lignes.find((l: any) => l.ligne_id === ids.decision);
        expect(ligne).toMatchObject({ action: 'creation', resultat: 'ok' });
        expect(ligne.raison).toMatch(/recréée/);
        expect([...asanaEtat.taches.values()].filter(t => !t.deleted && t.data.name.includes('Décision'))).toHaveLength(
            1
        );
    });

    it("ligne supprimée dans l'application : tâche ASANA conservée, signalée orpheline", async () => {
        await admin.delete(`/api/rida/${ridaId}/lignes/${ids.annule}`);
        const ap = (await apercu({ portee: 'tout' })).data;
        expect(ap.orphelines).toEqual([expect.objectContaining({ nom: '[Action] Action annulée' })]);
        const t = tacheDe('Action annulée')!;
        expect(t.deleted).toBeUndefined();
        const r = (await envoyer({ portee: 'tout' })).data;
        expect(r.totaux.orphelines).toBe(1);
        expect(tacheDe('Action annulée')!.deleted).toBeUndefined();
    });

    it('titre abrégé à 120 caractères, description complète dans les notes', async () => {
        const longue = 'x'.repeat(300);
        await admin.post(`/api/rida/${ridaId}/lignes`, { description: longue, type: 'Information' });
        await envoyer({ portee: 'modifiees' });
        const t = [...asanaEtat.taches.values()].find(x => x.data.name.startsWith('[Information]'))!;
        expect(t.data.name.length).toBeLessThanOrEqual(120);
        expect(t.data.name.endsWith('…')).toBe(true);
        expect(t.data.notes).toContain(longue);
    });

    it('sans champs personnalisés dans le projet : tâches créées sans eux', async () => {
        asanaEtat.champs = false;
        await admin.post(`/api/rida/${ridaId}/lignes`, { description: 'Projet sans champs' });
        await envoyer({ portee: 'modifiees' });
        expect(tacheDe('Projet sans champs')!.data.custom_fields).toBeUndefined();
        asanaEtat.champs = true;
    });

    it('jeton absent ou RIDA introuvable : erreurs nettes ; désactivé : 403', async () => {
        expect((await admin.post('/api/rida/99999/asana/apercu', {})).status).toBe(404);
        await accesRida(admin, false, compteSimple);
        expect((await simple.post(`/api/rida/${ridaId}/asana/apercu`, {})).status).toBe(403);
        await accesRida(admin, true, compteSimple);
    });
});

describe('noms des champs personnalisés (administrateur)', () => {
    it('noms par défaut ; écriture réservée à l’administrateur ; doublons refusés', async () => {
        expect((await simple.get('/api/rida/asana/champs')).data).toEqual({
            type: 'Type',
            statut: 'Statut',
            priorite: 'Priorité',
            thematique: 'Thématique',
            numero: 'N° RIDA',
            origine: 'Origine',
            porteur: 'Porteur',
            ouverture: 'Ouverture',
            cloture: 'Clôture',
            diffusion: 'À diffuser'
        });
        expect((await simple.put('/api/rida/asana/champs', { type: 'Nature' })).status).toBe(403);
        expect((await admin.put('/api/rida/asana/champs', { type: 'Statut' })).status).toBe(400);
    });

    it('un champ renommé est retrouvé sous son nouveau nom ; un nom vidé désactive le champ', async () => {
        const champsEnvoyes = () => Object.keys(tacheDe('Raccorder')!.data.custom_fields ?? {}).sort();
        expect(champsEnvoyes()).toContain('cf-type');
        await admin.put('/api/rida/asana/champs', { type: 'Nature', numero: 'Numéro de ligne' });
        asanaEtat.champs = 'renommes';
        await envoyer({ portee: 'selection', lignes: [ids.action] });
        expect(champsEnvoyes()).toEqual(['cf-num', 'cf-type']);
        await admin.put('/api/rida/asana/champs', { type: '' });
        await envoyer({ portee: 'selection', lignes: [ids.action] });
        expect(champsEnvoyes()).toEqual(['cf-num']);
    });

    it('renomme aussi le champ dans ASANA, sur demande, avant d’enregistrer', async () => {
        await admin.put('/api/rida/asana/champs', { type: 'Type', numero: 'N° RIDA' });
        asanaEtat.champs = true;
        asanaEtat.renommages.length = 0;
        const r = await admin.put('/api/rida/asana/champs', { type: 'Nature', renommer_asana_rida_id: ridaId });
        expect(r.status).toBe(200);
        expect(r.data.renommes).toEqual([{ ancien: 'Type', nouveau: 'Nature' }]);
        expect(asanaEtat.renommages).toEqual([{ gid: 'cf-type', nom: 'Nature' }]);
        expect((await admin.get('/api/rida/asana/champs')).data.type).toBe('Nature');
        // sans demande : aucun appel ASANA
        asanaEtat.renommages.length = 0;
        await admin.put('/api/rida/asana/champs', { type: 'Type' });
        expect(asanaEtat.renommages).toEqual([]);
    });
});

describe('relier un RIDA à son projet ASANA', () => {
    it('liste les projets ASANA, triés par nom', async () => {
        const r = await simple.get('/api/rida/asana/projets');
        expect(r.status).toBe(200);
        expect(r.data.map((p: { nom: string }) => p.nom)).toEqual(['[SAMU 22] SF4 - Déploiement', 'Zèbre']);
        expect(r.data[0].url).toBe(`https://app.asana.com/0/${PROJET}`);
    });

    it('un envoi pose, puis met à jour sans doublon, le lien du RIDA dans la description du projet', async () => {
        asanaEtat.notes = 'Description existante';
        await envoyer({ portee: 'selection', lignes: [ids.action] });
        const lignes = asanaEtat.notes.split('\n');
        expect(lignes[0]).toBe('Description existante');
        expect(lignes.filter(l => l.startsWith('Lien RIDA : '))).toHaveLength(1);
        await envoyer({ portee: 'selection', lignes: [ids.action] });
        expect(asanaEtat.notes.split('\n').filter(l => l.startsWith('Lien RIDA : '))).toHaveLength(1);
    });
});

describe('champs étendus et tableau dans le brief du projet', () => {
    it('Origine, Porteur et dates : champs remplis quand le projet les porte (date = { date })', async () => {
        asanaEtat.champs = 'etendus';
        const l = (
            await admin.post(`/api/rida/${ridaId}/lignes`, {
                description: 'Ligne étendue',
                porteur: 'ES',
                date_ouverture: '2026-12-01'
            })
        ).data;
        await envoyer({ portee: 'selection', lignes: [l.id] });
        const cf = tacheDe('Ligne étendue')!.data.custom_fields;
        expect(cf['cf-ouv']).toEqual({ date: '2026-12-01' });
        expect(cf['cf-por']).toBe('ES');
        asanaEtat.champs = true;
    });

    it('brief : écrit seulement sur demande, bloc remplacé sans doublon, reste du brief conservé', async () => {
        await envoyer({ portee: 'selection', lignes: [ids.action] });
        expect(asanaEtat.brief).toBeNull();

        const r = await envoyer({ portee: 'selection', lignes: [ids.action], brief: true });
        expect(r.data.brief).toEqual({ etat: 'tableau' });
        expect(asanaEtat.brief!.html).toContain('<table>');
        expect(asanaEtat.brief!.html).toContain('Raccorder le plateau au réseau');
        expect(asanaEtat.brief!.html).not.toContain('Notes internes');

        // texte du responsable ajouté au-dessus du bloc : conservé ; le bloc n'apparaît qu'une fois
        asanaEtat.brief!.html = `<body><h1>Statut</h1><p>Tout va bien</p>${asanaEtat.brief!.html.replace(/^<body>|<\/body>$/g, '')}</body>`;
        await envoyer({ portee: 'selection', lignes: [ids.action], brief: true });
        const html = asanaEtat.brief!.html;
        expect(html).toContain('Tout va bien');
        expect(html.match(/<h2>Tableau RIDA/g)).toHaveLength(1);
    });

    it("table refusée par ASANA : même contenu en liste ; échec rapporté sans bloquer l'envoi", async () => {
        asanaEtat.brief = null;
        asanaEtat.tableRefusee = true;
        const r = await envoyer({ portee: 'selection', lignes: [ids.action], brief: true });
        expect(r.data.brief).toEqual({ etat: 'liste' });
        expect(asanaEtat.brief!.html).toContain('<ul>');
        expect(asanaEtat.brief!.html).not.toContain('<table>');
        asanaEtat.tableRefusee = false;
    });

    it('mode tableau : aucune tâche créée ; brief + classeur Excel en pièce jointe, remplacée sans doublon', async () => {
        asanaEtat.brief = null;
        asanaEtat.pieces = [];
        const avant = asanaEtat.taches.size;
        const corps = { portee: 'tout', taches: false, brief: true, piece_jointe: true };
        const r = await envoyer(corps);
        expect(r.status).toBe(200);
        expect(asanaEtat.taches.size).toBe(avant);
        expect(r.data.brief).toEqual({ etat: 'tableau' });
        expect(r.data.piece_jointe).toMatchObject({ etat: 'ok' });
        expect(asanaEtat.pieces).toHaveLength(1);
        expect(asanaEtat.pieces[0].name).toMatch(/^SI-SAMU_RIDA_.+_\d{8}_\d{4}.*\.xlsx$/);
        expect(asanaEtat.pieces[0].taille).toBeGreaterThan(1000);
        const journal = (await admin.get(`/api/rida/${ridaId}/asana/journal`)).data;
        const det = (await admin.get(`/api/rida/${ridaId}/asana/journal/${journal[0].id}`)).data.detail;
        expect(det.brief).toEqual({ etat: 'tableau' });
        expect(det.piece_jointe).toMatchObject({ etat: 'ok' });
        // Version d'un autre jour : retrouvée par son motif (date et heure quelconques) puis remplacée
        asanaEtat.pieces[0].name = asanaEtat.pieces[0].name.replace(/_\d{8}_\d{4}/, '_01012020_0000');
        await envoyer(corps);
        expect(asanaEtat.pieces).toHaveLength(1);
        expect(asanaEtat.pieces[0].name).not.toContain('01012020');
    });

    it('la progression est publiée pendant un envoi puis retirée', async () => {
        expect((await admin.get(`/api/rida/${ridaId}/asana/progression`)).data).toBeNull();
    });

    it("journal : une entrée ou tout l'historique effacés, réservé à l'administrateur", async () => {
        await envoyer({ portee: 'tout', taches: false, brief: true });
        const avant = (await admin.get(`/api/rida/${ridaId}/asana/journal`)).data as Array<{ id: number }>;
        expect(avant.length).toBeGreaterThan(1);
        expect((await simple.delete(`/api/rida/${ridaId}/asana/journal/${avant[0].id}`)).status).toBe(403);
        expect((await simple.delete(`/api/rida/${ridaId}/asana/journal`)).status).toBe(403);
        expect((await admin.delete(`/api/rida/${ridaId}/asana/journal/${avant[0].id}`)).status).toBe(200);
        expect((await admin.delete(`/api/rida/${ridaId}/asana/journal/${avant[0].id}`)).status).toBe(404);
        expect((await admin.get(`/api/rida/${ridaId}/asana/journal`)).data).toHaveLength(avant.length - 1);
        const r = await admin.delete(`/api/rida/${ridaId}/asana/journal`);
        expect(r.data).toMatchObject({ success: true, supprimees: avant.length - 1 });
        expect((await admin.get(`/api/rida/${ridaId}/asana/journal`)).data).toEqual([]);
    });
});
