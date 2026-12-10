// Formations présentielles : exports paysage (Excel, PowerPoint, PDF) et envoi du planning par mail
import JSZip from 'jszip';
import XLSX from 'xlsx';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, BROWSER_PATH, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { startSmtpSink, type SmtpSink } from './helpers/smtp-sink.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;
let smtp: SmtpSink;

const base = '/api/affectation/formations';
const parametres = {
    lundi: '2030-01-07',
    effectifs: { arm: 40, mru: 20, mrl: 10, osnp: 12, divers: 0 },
    dureeAmu: 180,
    dureeAutres: 90,
    ratio: 6,
    relaisAmu: null,
    relaisAutres: null,
    salles: [{ nom: 'Salle <A>', positions: 12 }],
    experts: ['Jade BENJAMIN']
};

beforeAll(async () => {
    smtp = await startSmtpSink();
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await admin.post('/api/affectation/projects', {
        samu_name: 'SAMU 25',
        date_debut: '2030-01-07',
        date_fin: '2030-06-30'
    });
    await admin.put(base, { samu_name: 'SAMU 25', parametres, variante: 'court' });
});
afterAll(async () => {
    await server?.stop();
    await smtp?.stop();
});

const plan = async () => (await admin.get(`${base}/plan?samu=SAMU%2025`)).data.plan;
const semaines = async () => {
    const lundis = (await plan()).sequences
        .filter((s: any) => s.date)
        .map((s: any) => {
            const d = new Date(`${s.date}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
            return d.toISOString().slice(0, 10);
        });
    return new Set(lundis).size;
};
const fichier = async (format: string) => {
    const r = await fetch(`${admin.baseUrl}${base}/export?samu=SAMU%2025&format=${format}`, {
        headers: { Cookie: admin.cookie }
    });
    return { status: r.status, headers: r.headers, contenu: Buffer.from(await r.arrayBuffer()) };
};

describe('exports', () => {
    it('Excel : une feuille par semaine, en paysage, avec les séquences', async () => {
        const f = await fichier('xlsx');
        expect(f.status).toBe(200);
        expect(f.headers.get('content-disposition')).toContain('.xlsx');
        const classeur = XLSX.read(f.contenu, { type: 'buffer' });
        expect(classeur.SheetNames).toHaveLength(await semaines());
        const texte = XLSX.utils.sheet_to_csv(classeur.Sheets[classeur.SheetNames[0]!]!);
        expect(texte).toContain('Formation des relais');
        expect(texte).toContain('SALLE <A>'); // en majuscules, comme à l'écran
        expect(classeur.Sheets[classeur.SheetNames[0]!]!['!merges']!.length).toBeGreaterThan(5);
        const zip = await JSZip.loadAsync(f.contenu);
        expect(await zip.file('xl/worksheets/sheet1.xml')!.async('string')).toContain('orientation="landscape"');
    });

    it('PowerPoint : une diapositive par semaine, en paysage', async () => {
        const f = await fichier('pptx');
        expect(f.status).toBe(200);
        const zip = await JSZip.loadAsync(f.contenu);
        const diapos = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n));
        expect(diapos).toHaveLength(await semaines());
        const premiere = await zip.file('ppt/slides/slide1.xml')!.async('string');
        expect(premiere).toContain('Formation des relais');
        expect(premiere).toContain('SALLE &lt;A&gt;');
        const [, cx, cy] = /<p:sldSz cx="(\d+)" cy="(\d+)"/.exec(
            await zip.file('ppt/presentation.xml')!.async('string')
        )!;
        expect(Number(cx)).toBeGreaterThan(Number(cy));
    });

    it.skipIf(!BROWSER_PATH)(
        'PDF',
        async () => {
            const f = await fichier('pdf');
            expect(f.status).toBe(200);
            expect(f.contenu.subarray(0, 4).toString()).toBe('%PDF');
        },
        60000
    );

    // Même présentation qu'à l'écran : bandeau « Semaine n — du lun. jj/mm », jours abrégés, toutes les salles avec
    // leurs positions, compteurs d'agents formés (formateurs relais déduits) et légende
    const ECRAN = [
        'Semaine 1 — du lun. 07/01',
        'Lun. 07/01',
        'Mer. 09/01',
        '12 positions',
        'Agents formés sur ce planning : ',
        'Cumul : ',
        'Filière AMU : formateur ANS et relais'
    ];

    it('Excel : présentation de l’écran', async () => {
        const classeur = XLSX.read((await fichier('xlsx')).contenu, { type: 'buffer' });
        const texte = XLSX.utils.sheet_to_csv(classeur.Sheets[classeur.SheetNames[0]!]!);
        for (const attendu of ECRAN) expect(texte, attendu).toContain(attendu);
        // 60 AMU et 22 Autres, moins 2 et 1 relais : 79 agents à former
        expect(texte).toMatch(/Agents formés sur ce planning : \d+ \/ 79/);
    });

    it('PowerPoint : présentation de l’écran, séquences en cartes arrondies', async () => {
        const zip = await JSZip.loadAsync((await fichier('pptx')).contenu);
        const premiere = await zip.file('ppt/slides/slide1.xml')!.async('string');
        for (const attendu of ECRAN) expect(premiere, attendu).toContain(attendu);
        expect(premiere).toContain('prstGeom prst="roundRect"');
    });

    it('format ou SAMU inconnu refusé', async () => {
        expect((await fichier('doc')).status).toBe(400);
        expect((await admin.get(`${base}/export?samu=SAMU%2099&format=xlsx`)).status).toBe(404);
    });
});

describe('copie dans le presse-papiers', () => {
    it('tableau HTML aux styles en ligne et version texte', async () => {
        const r = await admin.get(`${base}/copie?samu=SAMU%2025`);
        expect(r.status).toBe(200);
        const { html, texte } = r.data;
        // Collable dans Word ou Outlook : un tableau, pas de feuille de style ni de positionnement
        expect(html).toContain('<table');
        expect(html).not.toMatch(/<style|position:\s*absolute/);
        // Couleurs des séquences valides
        expect(html).not.toContain('##');
        for (const attendu of [
            'Formations présentielles — SAMU 25',
            'Semaine 1 — du lun. 07/01',
            'Lun. 07/01',
            'Filière AMU'
        ])
            expect(html, attendu).toContain(attendu);
        expect(html).toContain('Salle &lt;A&gt;');
        expect(texte).toMatch(/Agents formés sur ce planning : \d+ \/ 79/);
        expect(texte).toMatch(/Lun\. 07\/01\n\s+14h00 - 18h00\tSalle <A>\tFormation des relais/);
    });

    it('SAMU sans planning : 404', async () => {
        expect((await admin.get(`${base}/copie?samu=SAMU%2099`)).status).toBe(404);
    });
});

describe.skipIf(!BROWSER_PATH)('envoi par mail', () => {
    const envoyer = (destinataires: unknown, message = '') =>
        admin.post(`${base}/envoyer`, { samu_name: 'SAMU 25', destinataires, message });

    it('un destinataire valide au moins', async () => {
        expect((await envoyer([])).status).toBe(400);
        expect((await envoyer(['pas une adresse'])).status).toBe(400);
    });

    it('un seul mail à tous, le PDF joint, le message échappé', async () => {
        await admin.post('/api/email-config', {
            host: '127.0.0.1',
            port: smtp.port,
            secure: false,
            user: 'test@exemple.fr',
            password: 'secret'
        });
        const r = await envoyer(['a@exemple.fr', 'b@exemple.fr'], 'Bonjour <script>');
        expect(r.status).toBe(200);
        const mail = await smtp.waitFor(/SAMU 25/);
        expect(mail).toContain('a@exemple.fr, b@exemple.fr');
        expect(mail).toContain('Bonjour &lt;script&gt;');
        expect(mail).toMatch(/filename=.*\.pdf/);
        // Compteur de l'écran repris dans le corps du mail
        expect(mail).toMatch(/Agents form/);
        expect(smtp.messages).toHaveLength(1);
    }, 60000);
});

/** Modèle réduit au nécessaire : une diapositive « Titre et contenu » */
async function modele() {
    const zip = new JSZip();
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    zip.file('[Content_Types].xml', '<Types></Types>');
    zip.file(
        'ppt/presentation.xml',
        '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>'
    );
    zip.file(
        'ppt/_rels/presentation.xml.rels',
        `<Relationships><Relationship Id="rId1" Type="${rel}/slide" Target="slides/slide1.xml"/></Relationships>`
    );
    zip.file(
        'ppt/slides/slide1.xml',
        '<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12192000" cy="900000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody></p:sp></p:spTree></p:cSld></p:sld>'
    );
    zip.file('ppt/slides/_rels/slide1.xml.rels', '<Relationships></Relationships>');
    // Le serveur refuse les fichiers de moins de 1 000 octets
    zip.file('docProps/remplissage.txt', 'x'.repeat(2000), { compression: 'STORE' });
    return (await zip.generateAsync({ type: 'nodebuffer' })).toString('base64');
}

describe('modèle d’export des formations', () => {
    it('est réservé à l’administrateur et doit être un .pptx', async () => {
        expect((await admin.get(`${base}/modele`)).data).toEqual({ exists: false });
        const refus = await admin.put(`${base}/modele`, { name: 'charte.pdf', data: await modele() });
        expect(refus.status).toBe(400);
        const client = await loginAs(server, await createUser(admin, { is_user: 1 }), 'user');
        expect((await client.put(`${base}/modele`, { name: 'c.pptx', data: await modele() })).status).toBe(403);
    });

    it('s’enregistre sans toucher au modèle des déploiements', async () => {
        const r = await admin.put(`${base}/modele`, { name: 'charte.pptx', data: await modele() });
        expect(r.data).toMatchObject({ exists: true, name: 'charte.pptx' });
        expect((await admin.get('/api/affectation/template')).data).toEqual({ exists: false });
    });

    it.skipIf(!BROWSER_PATH)('habille les exports PowerPoint et PDF', { timeout: 90000 }, async () => {
        const pptx = await fichier('pptx');
        expect(pptx.status).toBe(200);
        const zip = await JSZip.loadAsync(pptx.contenu);
        expect(await zip.file('ppt/slides/slide1.xml')!.async('string')).toContain(
            'Formations présentielles — SAMU 25'
        );
        expect(zip.file(/^ppt\/media\/planning_/)).toHaveLength(await semaines());
        const pdf = await fichier('pdf');
        expect(pdf.status).toBe(200);
        expect(pdf.contenu.subarray(0, 4).toString()).toBe('%PDF');
    });

    it('se retire', async () => {
        expect((await admin.delete(`${base}/modele`)).data).toEqual({ exists: false });
    });
});

describe('séquence au nom personnalisé', () => {
    const ajout = (population: string) =>
        admin.post(`${base}/sequences`, {
            samu_name: 'SAMU 25',
            date: '',
            debut: '09:00',
            fin: '10:30',
            salle: 0,
            population,
            formateurs: [],
            capacite: 0
        });

    it('s’enregistre avec son nom', async () => {
        const r = await ajout('  Atelier DSI  ');
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect((await plan()).sequences.find((s: any) => s.id === r.data.id).population).toBe('Atelier DSI');
    });

    it('refuse un nom vide ou trop long', async () => {
        expect((await ajout('   ')).status).toBe(400);
        expect((await ajout('x'.repeat(61))).status).toBe(400);
    });
});
