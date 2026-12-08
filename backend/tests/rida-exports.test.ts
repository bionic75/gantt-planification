// RIDA, thèmes et exports : thèmes validés, modèles de mail, classeur Excel stylé (relu), mails HTML et .eml
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let admin: Client;
let compteSimple = 0;
let simple: Client;
let chef: { id: number; email: string; prenom: string; nom: string };
let ridaA: number;
let ridaB: number;
let ridaC: number;

/** Téléchargement binaire (le client de test décode le corps en texte) */
async function binaire(client: Client, url: string, corps: unknown) {
    const res = await fetch(client.baseUrl + url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: client.cookie },
        body: JSON.stringify(corps)
    });
    return { status: res.status, headers: res.headers, contenu: Buffer.from(await res.arrayBuffer()) };
}

const ligne = (rida: number, corps: object) => admin.post(`/api/rida/${rida}/lignes`, corps);

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    const compte = await createUser(admin, { is_user: 1 });
    simple = await loginAs(server, compte, 'user');
    await accesRida(admin, true, compte.id);
    compteSimple = compte.id;
    chef = (await createUser(admin, { is_user: 1 })) as typeof chef;
    ridaA = (await admin.post('/api/rida', { nom: '49_Angers', chef_projet_id: chef.id })).data.id;
    ridaB = (await admin.post('/api/rida', { nom: '44_Nantes', chef_projet_id: chef.id })).data.id;
    ridaC = (await admin.post('/api/rida', { nom: 'SUPPORT_N2' })).data.id;
    await ligne(ridaA, {
        description: 'Diffusée <b>& "ouverte"</b>',
        diffusable: true,
        statut: 'En cours',
        priorite: 'Haute',
        porteur: 'ANS',
        date_cible: '2020-01-01',
        notes_internes_ans: 'SECRET-ANS'
    });
    await ligne(ridaA, { description: 'Non diffusée', statut: 'En cours' });
    await ligne(ridaA, { description: 'Diffusée mais close', diffusable: true, statut: 'Clos' });
    await ligne(ridaB, { description: 'Nantes diffusée', diffusable: true, date_cible: '2031-05-04' });
    await ligne(ridaC, { description: 'Support sans chef', diffusable: true });
    const l1 = (await admin.get(`/api/rida/${ridaA}/lignes`)).data[0];
    await admin.post(`/api/rida/${ridaA}/lignes/${l1.id}/commentaires`, { texte: 'ancien', date: '2026-01-05' });
    await admin.post(`/api/rida/${ridaA}/lignes/${l1.id}/commentaires`, { texte: 'récent', date: '2026-03-01' });
});
afterAll(() => server?.stop());

describe('thèmes', () => {
    it("thèmes d'origine, défaut global ; écriture réservée à l'administrateur", async () => {
        const r = (await simple.get('/api/rida/themes')).data;
        expect(r.themes.map((t: any) => t.nom).sort()).toEqual(['Mail', 'Standard ANS']);
        const standard = r.themes.find((t: any) => t.nom === 'Standard ANS');
        expect(r.defaut).toBe(standard.id);
        expect(standard.config).toMatchObject({
            police: 'Calibri',
            tailleCorps: 9,
            entete: { fond: '#0084B9', texte: '#FFFFFF', gras: true },
            bordures: { style: 'pointillee' }
        });
        expect((await simple.post('/api/rida/themes', { nom: 'X', config: {} })).status).toBe(403);
        expect((await simple.put('/api/rida/themes/defaut', { id: standard.id })).status).toBe(403);
    });

    it('configuration validée champ par champ ; configuration partielle complétée', async () => {
        const mauvais = (config: object) => admin.post('/api/rida/themes', { nom: 'Mauvais', config });
        expect((await mauvais({ police: 'Comic Sans' })).status).toBe(400);
        expect((await mauvais({ entete: { fond: 'rouge' } })).status).toBe(400);
        expect((await mauvais({ entete: { fond: 'url(javascript:alert(1))' } })).status).toBe(400);
        expect((await mauvais({ tailleCorps: 3 })).status).toBe(400);
        expect((await mauvais({ bordures: { style: 'laser' } })).status).toBe(400);
        expect((await mauvais({ colonnes: { statut: { largeur: 5000 } } })).status).toBe(400);
        expect((await admin.post('/api/rida/themes', { nom: '', config: {} })).status).toBe(400);

        const { id } = (
            await admin.post('/api/rida/themes', {
                nom: 'Sobre',
                usage: 'excel',
                config: { police: 'Arial', entete: { fond: '#112233' }, inconnu: 1 }
            })
        ).data;
        const sobre = (await admin.get('/api/rida/themes')).data.themes.find((t: any) => t.id === id);
        expect(sobre.config.police).toBe('Arial');
        expect(sobre.config.entete).toMatchObject({ fond: '#112233', texte: '#FFFFFF' });
        expect(sobre.config.inconnu).toBeUndefined();
        expect((await admin.post('/api/rida/themes', { nom: 'Sobre', config: {} })).status).toBe(400);
        expect((await admin.put(`/api/rida/themes/${id}`, { usage: 'mail', config: { tailleCorps: 14 } })).status).toBe(
            200
        );
        expect((await admin.put(`/api/rida/themes/${id}`, { config: { tailleCorps: 99 } })).status).toBe(400);
        expect((await admin.put('/api/rida/themes/99999', { nom: 'Rien' })).status).toBe(404);
    });

    it("thème d'un RIDA, défaut protégé, suppression qui libère les RIDA", async () => {
        const themes = (await admin.get('/api/rida/themes')).data;
        const sobre = themes.themes.find((t: any) => t.nom === 'Sobre');
        expect((await admin.put(`/api/rida/${ridaC}`, { theme_id: 99999 })).status).toBe(400);
        expect((await simple.put(`/api/rida/${ridaC}`, { theme_id: sobre.id })).status).toBe(200);
        expect((await admin.get(`/api/rida/${ridaC}`)).data.theme_id).toBe(sobre.id);

        expect((await admin.delete(`/api/rida/themes/${themes.defaut}`)).status).toBe(400);
        expect((await admin.delete(`/api/rida/themes/${sobre.id}`)).status).toBe(200);
        expect((await admin.get(`/api/rida/${ridaC}`)).data.theme_id).toBeNull();

        const mail = themes.themes.find((t: any) => t.nom === 'Mail');
        expect((await admin.put('/api/rida/themes/defaut', { id: mail.id })).status).toBe(200);
        expect((await admin.get('/api/rida/themes')).data.defaut).toBe(mail.id);
        await admin.put('/api/rida/themes/defaut', { id: themes.defaut });
    });
});

describe('modèles de mail', () => {
    it("modèle d'origine ; CRUD administrateur ; le modèle par défaut ne se supprime pas", async () => {
        const liste = (await simple.get('/api/rida/modeles-mail')).data;
        expect(liste).toHaveLength(1);
        expect(liste[0]).toMatchObject({ defaut: 1 });
        expect(liste[0].objet).toContain('{samu}');
        expect((await simple.post('/api/rida/modeles-mail', { nom: 'X', objet: 'Y' })).status).toBe(403);
        expect((await admin.post('/api/rida/modeles-mail', { nom: 'Sans objet', objet: ' ' })).status).toBe(400);
        const { id } = (
            await admin.post('/api/rida/modeles-mail', { nom: 'Relance', objet: 'Relance {samu}', intro: 'Bonjour' })
        ).data;
        expect((await admin.post('/api/rida/modeles-mail', { nom: 'Relance', objet: 'Doublon' })).status).toBe(400);
        expect((await admin.put(`/api/rida/modeles-mail/${id}`, { intro: 'Salut {chef_projet}' })).status).toBe(200);
        expect((await admin.delete(`/api/rida/modeles-mail/${liste[0].id}`)).status).toBe(400);
        expect((await admin.delete(`/api/rida/modeles-mail/${id}`)).status).toBe(200);
        expect((await admin.delete(`/api/rida/modeles-mail/${id}`)).status).toBe(404);
    });
});

describe('export Excel', () => {
    async function classeur(corps: object) {
        const r = await binaire(simple, '/api/rida/export/xlsx', corps);
        expect(r.status).toBe(200);
        const zip = await JSZip.loadAsync(r.contenu);
        return { r, zip, wb: XLSX.read(r.contenu, { type: 'buffer' }) };
    }

    it('un onglet par RIDA, notes internes exclues par défaut, valeurs relues', async () => {
        const { r, wb, zip } = await classeur({ rida_ids: [ridaA, ridaB] });
        expect(r.headers.get('content-type')).toContain('spreadsheetml');
        expect(wb.SheetNames).toEqual(['44_Nantes', '49_Angers']);
        const lignes = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['49_Angers']);
        expect(lignes).toHaveLength(3);
        expect(lignes[0]).toMatchObject({
            'N°': 1,
            'À diffuser': 'X',
            Description: 'Diffusée <b>& "ouverte"</b>',
            Priorité: 'Haute',
            'Date cible': '01/01/2020',
            Commentaires: '01/03/2026 : récent\n05/01/2026 : ancien'
        });
        const tout = JSON.stringify(wb.Sheets) + (await zip.file('xl/worksheets/sheet2.xml')!.async('string'));
        expect(tout).not.toContain('SECRET-ANS');
        expect(Object.keys(lignes[0])).not.toContain('Notes internes ANS (ne pas diffuser)');
    });

    it('notes internes seulement sur demande explicite ET colonne choisie', async () => {
        const avec = await classeur({ rida_ids: [ridaA], inclure_notes: true });
        expect(XLSX.utils.sheet_to_json<Record<string, unknown>>(avec.wb.Sheets['49_Angers'])[0]).toHaveProperty(
            'Notes internes ANS (ne pas diffuser)',
            'SECRET-ANS'
        );
        const demandeeSansCase = await classeur({ rida_ids: [ridaA], colonnes: ['numero', 'notes_internes_ans'] });
        expect(
            Object.keys(XLSX.utils.sheet_to_json<Record<string, unknown>>(demandeeSansCase.wb.Sheets['49_Angers'])[0])
        ).toEqual(['N°']);
    });

    it('export partiel : colonnes et lignes choisies', async () => {
        const premiere = (await admin.get(`/api/rida/${ridaA}/lignes`)).data[1].id;
        const { wb } = await classeur({
            rida_ids: [ridaA],
            colonnes: ['description', 'numero'],
            lignes: { [ridaA]: [premiere] }
        });
        expect(XLSX.utils.sheet_to_json(wb.Sheets['49_Angers'], { header: 1 })).toEqual([
            ['N°', 'Description'],
            [2, 'Non diffusée']
        ]);
    });

    it('thème, règles conditionnelles, volets figés, filtre automatique, échappement', async () => {
        const { zip } = await classeur({ rida_ids: [ridaA] });
        const feuille = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
        const styles = await zip.file('xl/styles.xml')!.async('string');
        expect(styles).toContain('FF0084B9');
        expect(styles).toContain('style="dotted"');
        expect(styles).toContain('<name val="Calibri"/>');
        expect(styles).toContain('FFC0392B');
        expect(feuille).toContain('state="frozen"');
        expect(feuille).toContain('<autoFilter ref="A1:M4"/>');
        expect(feuille).toContain('&lt;b&gt;&amp; &quot;ouverte&quot;&lt;/b&gt;');
        expect(feuille).not.toContain('<b>');
        const wbxml = await zip.file('xl/workbook.xml')!.async('string');
        expect(wbxml).toContain('_xlnm._FilterDatabase');
    });

    it("thème choisi pour l'export ; noms d'onglet assainis et uniques ; contrôles", async () => {
        const { id } = (await admin.post('/api/rida/themes', { nom: 'Vert', config: { entete: { fond: '#00AA55' } } }))
            .data;
        const { zip } = await classeur({ rida_ids: [ridaA], theme_id: id });
        expect(await zip.file('xl/styles.xml')!.async('string')).toContain('FF00AA55');

        const a = (await admin.post('/api/rida', { nom: 'A/B:C*[x]?' + 'z'.repeat(40) })).data.id;
        const b = (await admin.post('/api/rida', { nom: 'a b c x z'.padEnd(31, 'z') + 'Q' })).data.id;
        const { wb } = await classeur({ rida_ids: [a, b] });
        expect(wb.SheetNames).toHaveLength(2);
        expect(new Set(wb.SheetNames.map(n => n.toLowerCase())).size).toBe(2);
        expect(wb.SheetNames.every(n => n.length <= 31 && !/[[\]:*?/\\]/.test(n))).toBe(true);

        expect((await binaire(simple, '/api/rida/export/xlsx', { rida_ids: [] })).status).toBe(400);
        expect((await binaire(simple, '/api/rida/export/xlsx', { rida_ids: [99999] })).status).toBe(400);
        expect(
            (await binaire(simple, '/api/rida/export/xlsx', { rida_ids: [ridaA], colonnes: ['mot_de_passe'] })).status
        ).toBe(400);
        expect((await binaire(simple, '/api/rida/export/xlsx', { rida_ids: ['1; DROP'] })).status).toBe(400);
    });

    it('caractères interdits en XML retirés du classeur', async () => {
        const rida = (await admin.post('/api/rida', { nom: 'CTRL' })).data.id;
        await ligne(rida, { description: 'avant\u0001\u0008après' });
        const { wb } = await classeur({ rida_ids: [rida], colonnes: ['description'] });
        expect(XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets.CTRL)[0].Description).toBe('avantaprès');
    });
});

describe('export mail', () => {
    const corps = (extra: object = {}) => ({ rida_ids: [ridaA, ridaB, ridaC], ...extra });

    it('un mail par chef de projet, présélection : à diffuser et non clos', async () => {
        const r = await simple.post('/api/rida/export/mail', corps());
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const mails = r.data.mails as any[];
        expect(mails).toHaveLength(2);
        const mailChef = mails.find(m => m.chef_projet);
        expect(mailChef).toMatchObject({
            destinataire: chef.email,
            nb_lignes: 2,
            rida_noms: ['44_Nantes', '49_Angers']
        });
        expect(mailChef.objet).toMatch(/^RIDA 44_Nantes, 49_Angers : relevé du \d{2}\/\d{2}\/\d{4}$/);
        expect(mailChef.intro).toContain(`Bonjour ${chef.prenom} ${chef.nom}`);
        expect(mailChef.html).toContain('Nantes diffusée');
        expect(mailChef.html).not.toContain('Non diffusée');
        expect(mailChef.html).not.toContain('Diffusée mais close');
        const sansChef = mails.find(m => !m.chef_projet);
        expect(sansChef).toMatchObject({ destinataire: '', rida_noms: ['SUPPORT_N2'] });
    });

    it('lignes closes cochées : écartées et comptées, incluses sur demande', async () => {
        const parDefaut = (await simple.post('/api/rida/export/mail', corps())).data.mails as any[];
        expect(parDefaut.find(m => m.chef_projet).nb_closes_ecartees).toBe(1);
        const r = await simple.post('/api/rida/export/mail', corps({ inclure_closes: true }));
        const mail = (r.data.mails as any[]).find(m => m.chef_projet);
        expect(mail).toMatchObject({ nb_lignes: 3, nb_closes_ecartees: 0 });
        expect(mail.html).toContain('Diffusée mais close');
        expect(mail.html).not.toContain('Non diffusée');
    });

    it('mail : en-têtes et valeurs sur une ligne, colonnes de texte à largeur fixe, cellules vides gardant leurs bordures', async () => {
        const { mails } = (await simple.post('/api/rida/export/mail', corps())).data;
        const html = mails.find((m: any) => m.chef_projet).html as string;
        const entetes = [...html.matchAll(/<th([^>]*)>([^<]*)<\/th>/g)];
        expect(entetes.length).toBeGreaterThan(5);
        for (const [, attrs, titre] of entetes) {
            if (['Description', 'Commentaires'].includes(titre)) {
                expect(attrs).toMatch(/width="\d+"/);
                expect(attrs).not.toContain('nowrap');
            } else {
                expect(attrs, titre).toContain('nowrap="nowrap"');
            }
        }
        expect(html).toContain('white-space:nowrap');
        // aucune cellule de données vide : l'espace insécable maintient les bordures
        expect(html).not.toMatch(/<td[^>]*><\/td>/);
        expect(html).toContain('&nbsp;');
    });

    it('mail : chaque colonne et le tableau ont une largeur écrite (Outlook ignore nowrap au collage)', async () => {
        const { mails } = (await simple.post('/api/rida/export/mail', corps())).data;
        const html = mails.find((m: any) => m.chef_projet).html as string;
        const entetes = [...html.matchAll(/<th([^>]*)>([^<]*)<\/th>/g)];
        for (const [, attrs, titre] of entetes) {
            const largeur = Number(/ width="(\d+)"/.exec(attrs)?.[1] ?? 0);
            // assez large pour le titre sur une ligne
            expect(largeur, titre).toBeGreaterThanOrEqual(titre.replace(/&#39;/g, "'").length * 6);
        }
        const premier = /<table width="(\d+)"[\s\S]*?<\/thead>/.exec(html);
        expect(premier).not.toBeNull();
        const somme = [...premier![0].matchAll(/<th[^>]*? width="(\d+)"/g)].reduce((n, m) => n + Number(m[1]), 0);
        expect(Number(premier![1])).toBe(somme);
    });

    it("HTML compatible messagerie : styles en ligne, rien d'externe, tout échappé, notes absentes", async () => {
        const { mails } = (await simple.post('/api/rida/export/mail', corps())).data;
        const html = mails.find((m: any) => m.chef_projet).html as string;
        expect(html).toContain('style="');
        expect(html).not.toMatch(/<style|<link|<script|<img|src=|class=/i);
        expect(html).toContain('&lt;b&gt;&amp; &quot;ouverte&quot;&lt;/b&gt;');
        expect(html).not.toContain('<b>&');
        expect(html).not.toContain('SECRET-ANS');
        expect(html).toContain('#0084B9');
        expect(html).toContain('#C0392B');
        const avec = (
            await simple.post(
                '/api/rida/export/mail',
                corps({ inclure_notes: true, colonnes: ['numero', 'notes_internes_ans'] })
            )
        ).data.mails.find((m: any) => m.chef_projet);
        expect(avec.html).toContain('SECRET-ANS');
        const sans = (
            await simple.post('/api/rida/export/mail', corps({ colonnes: ['numero', 'notes_internes_ans'] }))
        ).data.mails.find((m: any) => m.chef_projet);
        expect(sans.html).not.toContain('SECRET-ANS');
    });

    it('objet et introduction modifiables, variables, destinataire imposé et contrôlé', async () => {
        const r = (
            await simple.post(
                '/api/rida/export/mail',
                corps({
                    rida_ids: [ridaA],
                    objet: 'Point {samu} ({nb_actions}) {inconnue}\nligne 2',
                    intro: 'Salut <{chef_projet}>',
                    destinataire: 'autre@example.test'
                })
            )
        ).data.mails[0];
        expect(r.objet).toBe('Point 49_Angers (1) {inconnue} ligne 2');
        expect(r.destinataire).toBe('autre@example.test');
        expect(r.html).toContain(`Salut &lt;${chef.prenom} ${chef.nom}&gt;`);
        expect((await simple.post('/api/rida/export/mail', corps({ destinataire: 'pas une adresse' }))).status).toBe(
            400
        );
        expect((await simple.post('/api/rida/export/mail', corps({ destinataire: 'a@b.c>\nBcc: x@y.z' }))).status).toBe(
            400
        );
    });

    it('.eml : brouillon prêt à envoyer (destinataire, objet, corps HTML), jamais envoyé', async () => {
        const r = (await simple.post('/api/rida/export/mail', corps({ rida_ids: [ridaA], eml: true }))).data.mails[0];
        const eml = Buffer.from(r.eml, 'base64').toString('utf8');
        expect(eml).toContain(`To: ${chef.email}`);
        expect(eml).toMatch(/Subject: [^\r\n]*RIDA_49=5FAngers/);
        expect(eml).toContain('X-Unsent: 1');
        expect(eml).toContain('Content-Type: text/html');
        expect(eml).toContain('Content-Type: text/plain');
        expect(eml).not.toContain('SECRET-ANS');
    });

    it('lot : un .eml par chef de projet dans une archive', async () => {
        const r = await binaire(simple, '/api/rida/export/mail/zip', corps());
        expect(r.status).toBe(200);
        const zip = await JSZip.loadAsync(r.contenu);
        const noms = Object.keys(zip.files);
        expect(noms).toHaveLength(2);
        expect(noms.every(n => n.endsWith('.eml'))).toBe(true);
        expect(noms.some(n => n.includes('/') || n.includes('..'))).toBe(false);
    });

    it('application désactivée : exports refusés', async () => {
        await accesRida(admin, false, compteSimple);
        expect((await binaire(simple, '/api/rida/export/xlsx', { rida_ids: [ridaA] })).status).toBe(403);
        expect((await simple.post('/api/rida/export/mail', corps())).status).toBe(403);
        expect((await simple.get('/api/rida/themes')).status).toBe(403);
        await accesRida(admin, true, compteSimple);
    });
});
