// Formations présentielles : planning en cours exporté en paysage (Excel, PowerPoint, PDF), une semaine par feuille,
// diapositive ou page, avec les mêmes colonnes (jour et salle), couleurs et légende qu'à l'écran
import JSZip from 'jszip';
import { HttpError, badRequest, notFound } from '../../lib/http-error.ts';
import { escapeHtml } from '../../lib/html.ts';
import { isolatePage, puppeteer } from '../../lib/puppeteer.ts';
import { affBrowserPath, affPptxToPdf, affRenderPages, affTplBuild } from './export.service.ts';
import { getJsonSetting } from '../../services/settings.ts';
import * as svc from './formations.service.ts';
import type { TypeSequence } from './formations.calc.ts';

/** Modèle PowerPoint propre aux formations (distinct de celui du planning des déploiements) */
export const CLE_MODELE = 'formation_ppt_template';
export const lireModele = () => getJsonSetting(CLE_MODELE);

export const FORMATS = {
    pdf: 'application/pdf',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
export type Format = keyof typeof FORMATS;

const TYPES: Record<TypeSequence, string> = {
    relais: 'Formation des formateurs relais',
    ans_amu: 'Filière AMU : formateur ANS et relais',
    ans_autres: 'Filière Autres : formateur ANS et relais',
    seuls_amu: 'Filière AMU : relais en autonomie',
    seuls_autres: 'Filière Autres : relais en autonomie'
};
const POPULATIONS: Record<string, string> = {
    RELAIS: 'Formation des relais',
    AMU: 'Filière AMU',
    AUTRES: 'Filière Autres'
};

/** Plage affichée, découpée en demi-heures */
const DEBUT = 8 * 60;
const CRENEAUX = (19 * 60 - DEBUT) / 30;
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const heure = (h: string) => h.replace(':', 'h').replace(/^0/, '');
const plus = (date: string, n: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const lundiDe = (date: string) => plus(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
const court = (date: string) => date.split('-').reverse().slice(0, 2).join('/');
const long = (date: string) => date.split('-').reverse().join('/');
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

interface Bloc {
    /** Premier créneau et créneau suivant le dernier, en demi-heures depuis 8h */
    de: number;
    a: number;
    lignes: string[];
    couleur: string;
}
interface Colonne {
    salle: string;
    blocs: Bloc[];
}
interface Semaine {
    titre: string;
    jours: Array<{ titre: string; colonnes: Colonne[] }>;
}
export interface Document {
    samu: string;
    semaines: Semaine[];
    legende: Array<{ libelle: string; couleur: string }>;
}

export async function document(samu: unknown): Promise<Document> {
    const { plan } = await svc.lire(samu);
    const placees = plan?.sequences.filter(s => s.date) ?? [];
    if (!plan || !placees.length) throw notFound('Aucun planning à exporter pour ce SAMU');
    const couleurs = await svc.couleurs();
    const { feries } = await svc.calendrier(samu);
    const couleur = (s: (typeof placees)[number]) => s.couleur || couleurs[s.type as TypeSequence] || '#ffffff';

    const semaines = [...new Set(placees.map(s => lundiDe(s.date)))].sort().map((lundi, i) => {
        // Samedi et dimanche affichés seulement s'ils portent une séquence
        const dates = [0, 1, 2, 3, 4, 5, 6]
            .map(n => plus(lundi, n))
            .filter((d, n) => n < 5 || placees.some(s => s.date === d));
        return {
            titre: `Semaine ${i + 1} — du ${long(lundi)}`,
            jours: dates.map(date => {
                const duJour = placees.filter(s => s.date === date);
                const salles = [...new Set(duJour.map(s => s.salle))].sort((a, b) => a - b);
                const nom = JOURS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
                return {
                    titre: `${nom} ${court(date)}${feries[date] ? ' (férié)' : ''}`,
                    colonnes: (salles.length ? salles : [-1]).map(salle => {
                        let libre = 0;
                        const blocs = duJour
                            .filter(s => s.salle === salle)
                            .sort((a, b) => a.debut.localeCompare(b.debut))
                            .map(s => {
                                const de = Math.max(libre, Math.floor((minutes(s.debut) - DEBUT) / 30));
                                const a = Math.min(CRENEAUX, Math.ceil((minutes(s.fin) - DEBUT) / 30));
                                libre = a;
                                return {
                                    de,
                                    a,
                                    couleur: couleur(s),
                                    lignes: [
                                        `${heure(s.debut)} - ${heure(s.fin)}`,
                                        POPULATIONS[s.population] ?? s.population,
                                        s.formateurs.join(' + '),
                                        s.reference ?? ''
                                    ].filter(Boolean)
                                };
                            })
                            .filter(b => b.a > b.de);
                        const infos = plan.parametres.salles[salle];
                        return {
                            salle: salle < 0 ? '' : infos?.nom || `Salle ${salle + 1}`,
                            blocs
                        };
                    })
                };
            })
        };
    });
    const types = [...new Set(placees.map(s => s.type as TypeSequence))];
    return {
        samu: String(samu),
        semaines,
        legende: types.map(t => ({ libelle: TYPES[t], couleur: couleurs[t] }))
    };
}

const colonnesDe = (s: Semaine) => s.jours.reduce((n, j) => n + j.colonnes.length, 0);
const titreDe = (d: Document, s: Semaine) => `Formations présentielles — ${d.samu} — ${s.titre}`;

// ---------- Excel ----------

const xml = (s: string) =>
    [...s]
        .filter(c => c >= ' ' || c === '\n')
        .join('')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const lettre = (i: number) => {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
};

export async function excel(doc: Document) {
    const fonds: string[] = [];
    /** Style 0 : défaut ; 1 : titre ; 2 : en-tête ; 3 : heure ; ensuite un style par couleur de séquence */
    const styleDe = (couleur: string) => {
        const c = couleur.replace('#', '').toUpperCase();
        if (!fonds.includes(c)) fonds.push(c);
        return 4 + fonds.indexOf(c);
    };
    const cellule = (col: number, ligne: number, texte: string, style: number) =>
        `<c r="${lettre(col)}${ligne}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(texte)}</t></is></c>`;

    const feuilles = doc.semaines.map(semaine => {
        const total = colonnesDe(semaine) + 1;
        const lignes = new Map<number, string[]>();
        const poser = (col: number, ligne: number, texte: string, style: number) => {
            if (!lignes.has(ligne)) lignes.set(ligne, []);
            lignes.get(ligne)!.push(cellule(col, ligne, texte, style));
        };
        const fusions: string[] = [];
        const fusionner = (c1: number, l1: number, c2: number, l2: number) => {
            if (c2 > c1 || l2 > l1) fusions.push(`${lettre(c1)}${l1}:${lettre(c2)}${l2}`);
        };

        poser(0, 1, titreDe(doc, semaine), 1);
        fusionner(0, 1, total - 1, 1);
        // Lignes 2 et 3 : jours puis salles ; à partir de la ligne 4, une demi-heure par ligne
        let col = 1;
        for (const jour of semaine.jours) {
            jour.colonnes.forEach((_, i) => poser(col + i, 2, i ? '' : jour.titre, 2));
            fusionner(col, 2, col + jour.colonnes.length - 1, 2);
            for (const colonne of jour.colonnes) {
                poser(col, 3, colonne.salle, 2);
                for (let r = 0; r < CRENEAUX; r++)
                    if (!colonne.blocs.some(b => r >= b.de && r < b.a)) poser(col, 4 + r, '', 3);
                for (const b of colonne.blocs) {
                    const style = styleDe(b.couleur);
                    for (let r = b.de; r < b.a; r++) poser(col, 4 + r, r === b.de ? b.lignes.join('\n') : '', style);
                    fusionner(col, 4 + b.de, col, 3 + b.a);
                }
                col++;
            }
        }
        for (let r = 0; r < CRENEAUX; r += 2) {
            poser(0, 4 + r, `${8 + r / 2}h`, 3);
            poser(0, 5 + r, '', 3);
            fusionner(0, 4 + r, 0, 5 + r);
        }
        doc.legende.forEach((l, i) => {
            const ligne = 5 + CRENEAUX + i;
            poser(0, ligne, '', styleDe(l.couleur));
            poser(1, ligne, l.libelle, 0);
        });

        const ordre = (c: string) => {
            const ref = /r="([A-Z]+)/.exec(c)![1]!;
            return ref.length * 100 + ref.charCodeAt(ref.length - 1);
        };
        const rangs = [...lignes.keys()]
            .sort((a, b) => a - b)
            .map(n => {
                const points = n === 1 ? 24 : n < 4 ? 18 : n < 4 + CRENEAUX ? 22 : 16;
                const hauteur = ` ht="${points}" customHeight="1"`;
                return `<row r="${n}"${hauteur}>${lignes
                    .get(n)!
                    .sort((a, b) => ordre(a) - ordre(b))
                    .join('')}</row>`;
            });
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
            `<cols><col min="1" max="1" width="6" customWidth="1"/><col min="2" max="${total}" width="22" customWidth="1"/></cols>` +
            `<sheetData>${rangs.join('')}</sheetData>` +
            `<mergeCells count="${fusions.length}">${fusions.map(f => `<mergeCell ref="${f}"/>`).join('')}</mergeCells>` +
            '<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>' +
            '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>' +
            '</worksheet>'
        );
    });

    const police = (taille: number, gras: boolean) =>
        `<font>${gras ? '<b/>' : ''}<sz val="${taille}"/><name val="Calibri"/></font>`;
    const plein = (c: string) =>
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
    const xf = (fontId: number, fillId: number, borderId: number, vertical = 'center', horizontal = 'center') =>
        `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="${vertical}" wrapText="1"/></xf>`;
    const cote = (n: string) => `<${n} style="thin"><color rgb="FF8A94A6"/></${n}>`;
    const styles =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<fonts count="4">${police(11, false)}${police(14, true)}${police(11, true)}${police(9, false)}</fonts>` +
        `<fills count="${3 + fonds.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${plein('E3E9F5')}${fonds.map(plein).join('')}</fills>` +
        `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${cote('left')}${cote('right')}${cote('top')}${cote('bottom')}<diagonal/></border></borders>` +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        `<cellXfs count="${4 + fonds.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
        xf(1, 0, 0, 'center', 'left') +
        xf(2, 2, 1) +
        xf(3, 0, 1, 'top') +
        fonds.map((_, i) => xf(3, 3 + i, 1)).join('') +
        '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    const declarer = (corps: string) =>
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${corps}</Relationships>`;
    const zip = new JSZip();
    zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/>' +
            `<Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>` +
            `<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>` +
            feuilles
                .map(
                    (_, i) =>
                        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`
                )
                .join('') +
            '</Types>'
    );
    zip.file(
        '_rels/.rels',
        declarer(`<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>`)
    );
    zip.file(
        'xl/workbook.xml',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>` +
            feuilles.map((_, i) => `<sheet name="Semaine ${i + 1}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
            '</sheets></workbook>'
    );
    zip.file(
        'xl/_rels/workbook.xml.rels',
        declarer(
            feuilles
                .map(
                    (_, i) =>
                        `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
                )
                .join('') + `<Relationship Id="rId${feuilles.length + 1}" Type="${REL}/styles" Target="styles.xml"/>`
        )
    );
    zip.file('xl/styles.xml', styles);
    feuilles.forEach((f, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, f));
    return zip.generateAsync({ type: 'nodebuffer' });
}

// ---------- PowerPoint ----------

export async function powerpoint(doc: Document): Promise<Buffer> {
    const { default: PptxGenJS } = (await import('pptxgenjs')) as any;
    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: 'PAYSAGE', width: 13.333, height: 7.5 });
    pptx.layout = 'PAYSAGE';
    pptx.title = `Formations présentielles ${doc.samu}`;
    const X = 0.25;
    const HEURES = 0.5;
    const Y = 1.35;
    const PAS = 5.5 / CRENEAUX;
    const bordure = { color: '8A94A6', width: 0.5 };

    for (const semaine of doc.semaines) {
        const diapo = pptx.addSlide();
        const case_ = (texte: string, x: number, y: number, w: number, h: number, options: object = {}) =>
            diapo.addText(texte, {
                x,
                y,
                w,
                h,
                shape: 'rect',
                align: 'center',
                valign: 'middle',
                margin: 1,
                fontSize: 9,
                color: '1A1A1A',
                line: bordure,
                ...options
            });
        diapo.addText(titreDe(doc, semaine), { x: X, y: 0.1, w: 12.8, h: 0.45, fontSize: 18, bold: true });
        const largeur = (13.333 - 2 * X - HEURES) / colonnesDe(semaine);
        for (let r = 0; r < CRENEAUX; r += 2)
            case_(`${8 + r / 2}h`, X, Y + r * PAS, HEURES, 2 * PAS, { valign: 'top' });
        let x = X + HEURES;
        for (const jour of semaine.jours) {
            case_(jour.titre, x, 0.65, largeur * jour.colonnes.length, 0.35, { bold: true, fill: { color: 'E3E9F5' } });
            for (const colonne of jour.colonnes) {
                case_(colonne.salle, x, 1.0, largeur, 0.35, { fontSize: 8, fill: { color: 'E3E9F5' } });
                case_('', x, Y, largeur, CRENEAUX * PAS);
                for (const b of colonne.blocs)
                    case_(b.lignes.join('\n'), x, Y + b.de * PAS, largeur, (b.a - b.de) * PAS, {
                        fontSize: largeur < 1.4 ? 7 : 9,
                        fill: { color: b.couleur.replace('#', '') }
                    });
                x += largeur;
            }
        }
        doc.legende.forEach((l, i) => {
            const lx = X + i * 2.57;
            case_('', lx, 7.05, 0.2, 0.2, { fill: { color: l.couleur.replace('#', '') } });
            diapo.addText(l.libelle, { x: lx + 0.22, y: 6.95, w: 2.3, h: 0.4, fontSize: 8, margin: 1 });
        });
    }
    return pptx.write({ outputType: 'nodebuffer' });
}

// ---------- PDF ----------

/** `image` : une page par semaine aux proportions de la zone libre du modèle, destinée à être photographiée */
export function html(doc: Document, image?: { hauteur: number }) {
    const e = escapeHtml;
    const pages = doc.semaines.map(semaine => {
        const jours = semaine.jours
            .map(j => {
                const colonnes = j.colonnes
                    .map(c => {
                        const blocs = c.blocs
                            .map(
                                b =>
                                    `<div class="b" style="top:${(b.de / CRENEAUX) * 100}%;height:${((b.a - b.de) / CRENEAUX) * 100}%;background:${e(b.couleur)}">${b.lignes.map(l => `<span>${e(l)}</span>`).join('')}</div>`
                            )
                            .join('');
                        return `<div class="c"><div class="s">${e(c.salle)}</div><div class="g">${blocs}</div></div>`;
                    })
                    .join('');
                return `<div class="j" style="flex:${j.colonnes.length}"><div class="d">${e(j.titre)}</div><div class="cs">${colonnes}</div></div>`;
            })
            .join('');
        const heures = Array.from({ length: CRENEAUX / 2 }, (_, i) => `<span>${8 + i}h</span>`).join('');
        const legende = doc.legende
            .map(l => `<span><i style="background:${e(l.couleur)}"></i>${e(l.libelle)}</span>`)
            .join('');
        return `<section class="pg"><h1>${e(image ? semaine.titre : titreDe(doc, semaine))}</h1><div class="t"><div class="h">${heures}</div>${jours}</div><footer>${legende}</footer></section>`;
    });
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
@page{size:A4 landscape;margin:8mm}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a}
section{height:193mm;display:flex;flex-direction:column;break-after:page;overflow:hidden}
section:last-child{break-after:auto}
h1{font-size:13pt;margin-bottom:3mm}
.t{flex:1;display:flex;min-height:0}
.h{width:9mm;display:flex;flex-direction:column;padding-top:12mm;font-size:7pt}
.h span{flex:1;border-top:.2mm solid #c9d4ea}
.j,.c{display:flex;flex-direction:column;min-width:0}
.d,.s{background:#e3e9f5;border:.2mm solid #8a94a6;text-align:center;height:6mm;line-height:6mm;overflow:hidden;white-space:nowrap}
.d{font-size:8pt;font-weight:bold}
.s{font-size:7pt}
.cs{flex:1;display:flex;min-height:0}
.c{flex:1}
.g{flex:1;position:relative;border:.2mm solid #8a94a6}
.b{position:absolute;left:0;right:0;border:.2mm solid #8a94a6;overflow:hidden;display:flex;flex-direction:column;justify-content:center;text-align:center;font-size:7pt;line-height:1.15}
footer{display:flex;flex-wrap:wrap;gap:4mm;font-size:7pt;margin-top:2mm}
i{display:inline-block;width:3mm;height:3mm;border:.2mm solid #8a94a6;margin-right:1mm;vertical-align:middle}
${image ? `section{width:281mm;height:${image.hauteur}mm}` : ''}
</style></head><body>${pages.join('')}</body></html>`;
}

export const pdf = (doc: Document) => pdfDepuisHtml(html(doc));

/** Semaines insérées en image dans la diapositive « Titre et contenu » du modèle */
export async function powerpointModele(doc: Document, modele: any): Promise<Buffer> {
    const { wMm, hMm } = modele.info.zone;
    const hauteur = Math.round((281 * hMm) / wMm);
    const px = (mm: number) => (mm / 25.4) * 96;
    const images = await affRenderPages(html(doc, { hauteur }), px(281), px(hauteur), 'pptx', 281, hauteur, true);
    return affTplBuild(modele, images, {
        title: `Formations présentielles — ${doc.samu}`,
        subtitles: doc.semaines.map(s => s.titre),
        descr: 'Planning des formations présentielles',
        dateStr: new Date().toLocaleDateString('fr-FR').replaceAll('/', '-'),
        cover: true,
        end: true
    });
}

/** PDF habillé par le modèle (LibreOffice) ; mise en page standard si la conversion est impossible */
async function pdfModele(doc: Document, modele: any) {
    const diapos = await powerpointModele(doc, modele);
    try {
        return await affPptxToPdf(diapos);
    } catch (erreur) {
        console.warn('Formations : PDF sans le modèle :', (erreur as Error).message);
        return pdf(doc);
    }
}

export async function pdfDepuisHtml(contenu: string) {
    if (!puppeteer) throw new HttpError(503, 'Génération PDF indisponible sur ce serveur');
    const navigateur = await puppeteer.launch({
        executablePath: affBrowserPath(),
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });
    try {
        const page = await navigateur.newPage();
        await isolatePage(page);
        await page.setContent(contenu, { waitUntil: 'load' });
        return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
    } finally {
        await navigateur.close();
    }
}

export async function produire(samu: unknown, format: unknown) {
    if (!Object.hasOwn(FORMATS, String(format))) throw badRequest('Format d’export inconnu');
    const f = String(format) as Format;
    const doc = await document(samu);
    const modele = f === 'xlsx' ? null : await lireModele();
    const contenu = modele
        ? await (f === 'pdf' ? pdfModele(doc, modele) : powerpointModele(doc, modele))
        : await { pdf, pptx: powerpoint, xlsx: excel }[f](doc);
    const nom = `Formations_${doc.samu.replace(/[^\p{L}\p{N}]+/gu, '_')}.${f}`;
    return { contenu, nom, type: FORMATS[f], doc };
}
