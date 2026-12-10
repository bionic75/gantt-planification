// Formations présentielles : planning en cours exporté en paysage (Excel, PowerPoint, PDF), une semaine par feuille,
// diapositive ou page, avec les mêmes colonnes (jour et salle), couleurs et légende qu'à l'écran
import JSZip from 'jszip';
import { HttpError, badRequest, notFound } from '../../lib/http-error.ts';
import { escapeHtml } from '../../lib/html.ts';
import { isolatePage, puppeteer } from '../../lib/puppeteer.ts';
import { affBrowserPath, affPptxToPdf, affRenderPages, affTplBuild } from './export.service.ts';
import { getJsonSetting } from '../../services/settings.ts';
import * as svc from './formations.service.ts';
import { aFormer, type Parametres, type TypeSequence } from './formations.calc.ts';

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
const JOURS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
/** « Lun. 08/03 », comme à l'écran */
const jourCourt = (date: string) =>
    `${JOURS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]} ${date.split('-').reverse().slice(0, 2).join('/')}`;

/** Couleurs de l'écran (formations.css) */
export const TEINTES = {
    bandeau: '2F6FB8',
    bandeauFonce: '1F4E8C',
    jour: 'EAF1FB',
    jourTexte: '1F3A5F',
    salle: 'F7F9FD',
    salleTexte: '4A5D78',
    salleDetail: '7A8AA3',
    cadre: 'DBE3F0',
    ligne: 'EDF1F7',
    heure: '8493AA',
    pied: 'F3F7FD',
    detail: '4A5568',
    reference: '6B7280',
    liseret: '5A6B85'
};

interface Bloc {
    /** Premier créneau et créneau suivant le dernier, en demi-heures depuis 8h */
    de: number;
    a: number;
    couleur: string;
    heure: string;
    population: string;
    formateurs: string;
    reference: string;
    /** Toutes les lignes, dans l'ordre d'affichage */
    lignes: string[];
}
interface Colonne {
    salle: string;
    /** « 6 positions » */
    positions: string;
    blocs: Bloc[];
}
interface Jour {
    titre: string;
    colonnes: Colonne[];
    /** Agents formés ce jour et en cumul (pied de colonne de l'écran) */
    pied: { jour: string; cumul: string } | null;
}
interface Semaine {
    titre: string;
    jours: Jour[];
}
export interface Document {
    samu: string;
    /** « Agents formés sur ce planning : 72 / 245 — 173 sans place » */
    compteur: string;
    semaines: Semaine[];
    legende: Array<{ libelle: string; couleur: string }>;
}

/** Agents formés par jour et en cumul, dans la limite des agents à former (formateurs relais déduits), comme à l'écran */
function compter(
    sequences: Array<{ date: string; debut: string; population: string; capacite: number }>,
    p: Parametres
) {
    const reste = aFormer(p);
    const total = reste.AMU + reste.AUTRES;
    const jours: Record<string, { jour: number; cumul: number }> = {};
    let formes = 0;
    for (const s of [...sequences].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut))) {
        if (!s.date || (s.population !== 'AMU' && s.population !== 'AUTRES')) continue;
        const n = Math.min(s.capacite, reste[s.population]);
        reste[s.population] -= n;
        formes += n;
        jours[s.date] = { jour: (jours[s.date]?.jour ?? 0) + n, cumul: formes };
    }
    return { jours, formes, total };
}

export async function document(samu: unknown): Promise<Document> {
    const { plan } = await svc.lire(samu);
    const placees = plan?.sequences.filter(s => s.date) ?? [];
    if (!plan || !placees.length) throw notFound('Aucun planning à exporter pour ce SAMU');
    const couleurs = await svc.couleurs();
    const { feries } = await svc.calendrier(samu);
    const couleur = (s: (typeof placees)[number]) => s.couleur || couleurs[s.type as TypeSequence] || '#ffffff';
    const compteurs = compter(placees, plan.parametres);
    const sansPlace = compteurs.total - compteurs.formes;
    /** Salles utilisables : toutes affichées chaque jour, comme à l'écran */
    const utiles = plan.parametres.salles.flatMap((s, i) => (s.positions > 0 ? [i] : []));

    const semaines = [...new Set(placees.map(s => lundiDe(s.date)))].sort().map((lundi, i) => {
        // Samedi et dimanche affichés seulement s'ils portent une séquence
        const dates = [0, 1, 2, 3, 4, 5, 6]
            .map(n => plus(lundi, n))
            .filter((d, n) => n < 5 || placees.some(s => s.date === d));
        return {
            titre: `Semaine ${i + 1} — du ${jourCourt(lundi).toLowerCase()}`,
            jours: dates.map(date => {
                const duJour = placees.filter(s => s.date === date);
                // La formation des relais n'occupe qu'une salle : les autres ne sont pas affichées ces jours-là
                const relaisSeuls = duJour.length > 0 && duJour.every(s => s.population === 'RELAIS');
                const salles = [...new Set([...(relaisSeuls ? [] : utiles), ...duJour.map(s => s.salle)])].sort(
                    (a, b) => a - b
                );
                const c = compteurs.jours[date];
                return {
                    titre: `${jourCourt(date)}${feries[date] ? ' (férié)' : ''}`,
                    pied: c ? { jour: `${c.jour} formés`, cumul: `Cumul : ${c.cumul} / ${compteurs.total}` } : null,
                    colonnes: (salles.length ? salles : [-1]).map(salle => {
                        let libre = 0;
                        const blocs = duJour
                            .filter(s => s.salle === salle)
                            .sort((a, b) => a.debut.localeCompare(b.debut))
                            .map(s => {
                                const de = Math.max(libre, Math.floor((minutes(s.debut) - DEBUT) / 30));
                                const a = Math.min(CRENEAUX, Math.ceil((minutes(s.fin) - DEBUT) / 30));
                                libre = a;
                                const bloc = {
                                    de,
                                    a,
                                    couleur: couleur(s),
                                    heure: `${heure(s.debut)} - ${heure(s.fin)}`,
                                    population: POPULATIONS[s.population] ?? s.population,
                                    formateurs: s.formateurs.join(' + '),
                                    reference: s.reference ?? ''
                                };
                                return {
                                    ...bloc,
                                    lignes: [bloc.heure, bloc.population, bloc.formateurs, bloc.reference].filter(
                                        Boolean
                                    )
                                };
                            })
                            .filter(b => b.a > b.de);
                        const infos = plan.parametres.salles[salle];
                        return {
                            salle: salle < 0 ? '' : infos?.nom || `Salle ${salle + 1}`,
                            positions: salle < 0 || !infos ? '' : `${infos.positions} positions`,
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
        compteur:
            `Agents formés sur ce planning : ${compteurs.formes} / ${compteurs.total}` +
            (sansPlace > 0 ? ` — ${sansPlace} sans place` : ''),
        semaines,
        legende: types.map(t => ({ libelle: TYPES[t], couleur: couleurs[t] }))
    };
}

const colonnesDe = (s: Semaine) => s.jours.reduce((n, j) => n + j.colonnes.length, 0);
const titreDe = (d: Document) => `Formations présentielles — ${d.samu}`;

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

/** Morceau de texte enrichi d'une cellule Excel */
interface Morceau {
    texte: string;
    gras?: boolean;
    taille?: number;
    couleur?: string;
}

export async function excel(doc: Document) {
    const fonds: string[] = [];
    /**
     * Styles fixes (voir cellXfs) : 0 défaut ; 1 titre ; 2 compteur ; 3 bandeau ; 4 jour ; 5 salle ; 6 heure ; 7 case
     * vide ; 8 pied ; ensuite un style par couleur de séquence (carte : liseré gauche) puis par couleur de légende
     */
    const FIXES = 9;
    const styleDe = (couleur: string) => {
        const c = couleur.replace('#', '').toUpperCase();
        if (!fonds.includes(c)) fonds.push(c);
        return FIXES + fonds.indexOf(c);
    };
    const run = (m: Morceau) =>
        `<r><rPr>${m.gras ? '<b/>' : ''}<sz val="${m.taille ?? 9}"/><color rgb="FF${m.couleur ?? '1A1A1A'}"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${xml(m.texte)}</t></r>`;
    const cellule = (col: number, ligne: number, contenu: string | Morceau[], style: number) =>
        `<c r="${lettre(col)}${ligne}" s="${style}" t="inlineStr"><is>${
            typeof contenu === 'string'
                ? `<t xml:space="preserve">${xml(contenu)}</t>`
                : contenu.map((m, i) => run({ ...m, texte: (i ? '\n' : '') + m.texte })).join('')
        }</is></c>`;

    const feuilles = doc.semaines.map(semaine => {
        const total = colonnesDe(semaine) + 1;
        const lignes = new Map<number, string[]>();
        const poser = (col: number, ligne: number, contenu: string | Morceau[], style: number) => {
            if (!lignes.has(ligne)) lignes.set(ligne, []);
            lignes.get(ligne)!.push(cellule(col, ligne, contenu, style));
        };
        const fusions: string[] = [];
        const fusionner = (c1: number, l1: number, c2: number, l2: number) => {
            if (c2 > c1 || l2 > l1) fusions.push(`${lettre(c1)}${l1}:${lettre(c2)}${l2}`);
        };
        /** Ligne entière (titre, compteur, bandeau) */
        const bandeau = (ligne: number, texte: string, style: number) => {
            for (let c = 0; c < total; c++) poser(c, ligne, c ? '' : texte, style);
            fusionner(0, ligne, total - 1, ligne);
        };

        bandeau(1, titreDe(doc), 1);
        bandeau(2, doc.compteur, 2);
        bandeau(3, semaine.titre, 3);
        // Ligne 4 : jours ; 5 : salles ; à partir de 6, une demi-heure par ligne ; puis le pied des jours
        const GRILLE = 6;
        const PIED = GRILLE + CRENEAUX;
        poser(0, 4, '', 0);
        poser(0, 5, '', 0);
        let col = 1;
        for (const jour of semaine.jours) {
            const fin = col + jour.colonnes.length - 1;
            jour.colonnes.forEach((_, i) => {
                poser(col + i, 4, i ? '' : jour.titre, 4);
                poser(
                    col + i,
                    PIED,
                    i || !jour.pied
                        ? ''
                        : [
                              { texte: jour.pied.jour, gras: true, couleur: TEINTES.jourTexte },
                              { texte: jour.pied.cumul, taille: 8, couleur: TEINTES.salleDetail }
                          ],
                    8
                );
            });
            fusionner(col, 4, fin, 4);
            fusionner(col, PIED, fin, PIED);
            for (const colonne of jour.colonnes) {
                poser(
                    col,
                    5,
                    [
                        { texte: colonne.salle.toUpperCase(), gras: true, couleur: TEINTES.salleTexte },
                        ...(colonne.positions
                            ? [{ texte: colonne.positions, taille: 8, couleur: TEINTES.salleDetail }]
                            : [])
                    ],
                    5
                );
                for (let r = 0; r < CRENEAUX; r++)
                    if (!colonne.blocs.some(b => r >= b.de && r < b.a)) poser(col, GRILLE + r, '', 7);
                for (const b of colonne.blocs) {
                    const style = styleDe(b.couleur);
                    const carte: Morceau[] = [
                        { texte: b.heure, gras: true },
                        { texte: b.population },
                        ...(b.formateurs ? [{ texte: b.formateurs, taille: 8, couleur: TEINTES.detail }] : []),
                        ...(b.reference ? [{ texte: b.reference, taille: 7, couleur: TEINTES.reference }] : [])
                    ];
                    for (let r = b.de; r < b.a; r++) poser(col, GRILLE + r, r === b.de ? carte : '', style);
                    fusionner(col, GRILLE + b.de, col, GRILLE - 1 + b.a);
                }
                col++;
            }
        }
        for (let r = 0; r < CRENEAUX; r += 2) {
            poser(0, GRILLE + r, `${8 + r / 2}h`, 6);
            poser(0, GRILLE + 1 + r, '', 6);
            fusionner(0, GRILLE + r, 0, GRILLE + 1 + r);
        }
        poser(0, PIED, '', 0);
        const legende = doc.legende.map(l => styleDe(l.couleur));
        doc.legende.forEach((l, i) => {
            const ligne = PIED + 2 + i;
            poser(0, ligne, '', legende[i]!);
            poser(1, ligne, l.libelle, 0);
        });

        const ordre = (c: string) => {
            const ref = /r="([A-Z]+)/.exec(c)![1]!;
            return ref.length * 100 + ref.charCodeAt(ref.length - 1);
        };
        const hauteurDe = (n: number) =>
            n === 1
                ? 22
                : n === 2
                  ? 18
                  : n === 3
                    ? 24
                    : n === 4
                      ? 20
                      : n === 5
                        ? 30
                        : n < PIED
                          ? 22
                          : n === PIED
                            ? 30
                            : 16;
        const rangs = [...lignes.keys()]
            .sort((a, b) => a - b)
            .map(
                n =>
                    `<row r="${n}" ht="${hauteurDe(n)}" customHeight="1">${lignes
                        .get(n)!
                        .sort((a, b) => ordre(a) - ordre(b))
                        .join('')}</row>`
            );
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
            '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>' +
            `<cols><col min="1" max="1" width="6" customWidth="1"/><col min="2" max="${total}" width="22" customWidth="1"/></cols>` +
            `<sheetData>${rangs.join('')}</sheetData>` +
            `<mergeCells count="${fusions.length}">${fusions.map(f => `<mergeCell ref="${f}"/>`).join('')}</mergeCells>` +
            '<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>' +
            '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>' +
            '</worksheet>'
        );
    });

    const police = (taille: number, gras: boolean, couleur = '1A1A1A') =>
        `<font>${gras ? '<b/>' : ''}<sz val="${taille}"/><color rgb="FF${couleur}"/><name val="Calibri"/></font>`;
    const plein = (c: string) =>
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
    const xf = (fontId: number, fillId: number, borderId: number, vertical = 'center', horizontal = 'center') =>
        `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="${vertical}" wrapText="1"/></xf>`;
    const cote = (n: string, couleur: string, style = 'thin') =>
        `<${n} style="${style}"><color rgb="FF${couleur}"/></${n}>`;
    const cadre = (couleur: string) =>
        `<border>${cote('left', couleur)}${cote('right', couleur)}${cote('top', couleur)}${cote('bottom', couleur)}<diagonal/></border>`;
    // Remplissages : 0 et 1 réservés ; 2 bandeau ; 3 jour ; 4 salle ; 5 pied ; ensuite les couleurs des séquences
    const remplissages = [TEINTES.bandeau, TEINTES.jour, TEINTES.salle, TEINTES.pied];
    const styles =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<fonts count="6">${police(11, false)}${police(14, true)}${police(10, true, TEINTES.jourTexte)}${police(12, true, 'FFFFFF')}${police(10, true, TEINTES.jourTexte)}${police(8, true, TEINTES.heure)}</fonts>` +
        `<fills count="${2 + remplissages.length + fonds.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${remplissages.map(plein).join('')}${fonds.map(plein).join('')}</fills>` +
        // Bordures : 0 aucune ; 1 cadre de l'écran ; 2 ligne d'heure ; 3 carte (liseré gauche foncé)
        `<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border>${cadre(TEINTES.cadre)}${cadre(TEINTES.ligne)}<border>${cote('left', TEINTES.liseret, 'thick')}${cote('right', TEINTES.cadre)}${cote('top', TEINTES.cadre)}${cote('bottom', TEINTES.cadre)}<diagonal/></border></borders>` +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        `<cellXfs count="${FIXES + fonds.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
        xf(1, 0, 0, 'center', 'left') +
        xf(4, 0, 0, 'center', 'left') +
        xf(3, 2, 0) +
        xf(2, 3, 1) +
        xf(0, 4, 1) +
        xf(5, 0, 2, 'top', 'right') +
        xf(0, 0, 2) +
        xf(0, 5, 1) +
        fonds.map((_, i) => xf(0, 6 + i, 3)).join('') +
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
    const HEURES = 0.45;
    const Y = 1.72;
    const PAS = 4.75 / CRENEAUX;
    const PIED = Y + CRENEAUX * PAS;
    const cadre = { color: TEINTES.cadre, width: 0.75 };
    type Run = { text: string; options?: object };

    for (const semaine of doc.semaines) {
        const diapo = pptx.addSlide();
        const zone = (texte: string | Run[], x: number, y: number, w: number, h: number, options: object = {}) =>
            diapo.addText(texte, {
                x,
                y,
                w,
                h,
                shape: 'rect',
                align: 'center',
                valign: 'middle',
                margin: 2,
                fontSize: 9,
                fontFace: 'Arial',
                color: '1A1A1A',
                line: cadre,
                ...options
            });
        const lignes = (runs: Array<[string, object]>): Run[] =>
            runs.map(([text, options], i) => ({ text, options: { ...options, breakLine: i < runs.length - 1 } }));

        diapo.addText(titreDe(doc), { x: X, y: 0.08, w: 7.5, h: 0.4, fontSize: 16, bold: true, fontFace: 'Arial' });
        diapo.addText(doc.compteur, {
            x: 7.8,
            y: 0.08,
            w: 13.333 - 7.8 - X,
            h: 0.4,
            fontSize: 10,
            bold: true,
            align: 'right',
            color: TEINTES.jourTexte,
            fontFace: 'Arial'
        });
        // Bandeau de la semaine (dégradé bleu de l'écran : teinte moyenne)
        zone(semaine.titre, X, 0.55, 13.333 - 2 * X, 0.4, {
            shape: 'roundRect',
            rectRadius: 0.12,
            fill: { color: TEINTES.bandeau },
            line: { color: TEINTES.bandeauFonce, width: 0.75 },
            color: 'FFFFFF',
            bold: true,
            fontSize: 13
        });
        const largeur = (13.333 - 2 * X - HEURES) / colonnesDe(semaine);
        for (let r = 0; r < CRENEAUX; r += 2)
            diapo.addText(`${8 + r / 2}h`, {
                x: X,
                y: Y + r * PAS - 0.08,
                w: HEURES - 0.05,
                h: 0.2,
                fontSize: 8,
                bold: true,
                color: TEINTES.heure,
                align: 'right',
                margin: 0,
                fontFace: 'Arial'
            });
        let x = X + HEURES;
        for (const jour of semaine.jours) {
            const l = largeur * jour.colonnes.length;
            zone(jour.titre, x, 1.02, l, 0.3, { bold: true, color: TEINTES.jourTexte, fill: { color: TEINTES.jour } });
            zone(
                jour.pied
                    ? lignes([
                          [jour.pied.jour, { bold: true, color: TEINTES.jourTexte, fontSize: 8 }],
                          [jour.pied.cumul, { color: TEINTES.salleDetail, fontSize: 7 }]
                      ])
                    : '',
                x,
                PIED,
                l,
                0.38,
                { fill: { color: TEINTES.pied } }
            );
            for (const colonne of jour.colonnes) {
                zone(
                    lignes([
                        [colonne.salle.toUpperCase(), { bold: true, color: TEINTES.salleTexte, fontSize: 8 }],
                        ...(colonne.positions
                            ? [[colonne.positions, { color: TEINTES.salleDetail, fontSize: 7 }] as [string, object]]
                            : [])
                    ]),
                    x,
                    1.32,
                    largeur,
                    0.4,
                    { fill: { color: TEINTES.salle } }
                );
                zone('', x, Y, largeur, CRENEAUX * PAS);
                // Lignes des heures
                for (let r = 2; r < CRENEAUX; r += 2)
                    diapo.addShape('line', {
                        x,
                        y: Y + r * PAS,
                        w: largeur,
                        h: 0,
                        line: { color: TEINTES.ligne, width: 0.75 }
                    });
                const petit = largeur < 1.4;
                for (const b of colonne.blocs) {
                    const bx = x + 0.04;
                    const by = Y + b.de * PAS + 0.02;
                    const bw = largeur - 0.08;
                    const bh = (b.a - b.de) * PAS - 0.04;
                    // Carte arrondie, liseré gauche foncé comme à l'écran
                    diapo.addShape('roundRect', {
                        x: bx,
                        y: by,
                        w: bw,
                        h: bh,
                        rectRadius: 0.08,
                        fill: { color: TEINTES.liseret },
                        line: { color: TEINTES.liseret, width: 0.5 }
                    });
                    zone(
                        lignes([
                            [b.heure, { bold: true, fontSize: petit ? 7 : 9 }],
                            [b.population, { fontSize: petit ? 7 : 9 }],
                            ...(b.formateurs
                                ? [
                                      [b.formateurs, { fontSize: petit ? 6 : 7, color: TEINTES.detail }] as [
                                          string,
                                          object
                                      ]
                                  ]
                                : []),
                            ...(b.reference
                                ? [[b.reference, { fontSize: 6, color: TEINTES.reference }] as [string, object]]
                                : [])
                        ]),
                        bx + 0.05,
                        by,
                        bw - 0.05,
                        bh,
                        {
                            shape: 'roundRect',
                            rectRadius: 0.08,
                            fill: { color: b.couleur.replace('#', '') },
                            line: { color: b.couleur.replace('#', ''), width: 0.5 }
                        }
                    );
                }
                x += largeur;
            }
        }
        doc.legende.forEach((l, i) => {
            const lx = X + i * 2.57;
            zone('', lx, 7.1, 0.2, 0.2, { fill: { color: l.couleur.replace('#', '') } });
            diapo.addText(l.libelle, {
                x: lx + 0.22,
                y: 7.0,
                w: 2.3,
                h: 0.4,
                fontSize: 8,
                margin: 1,
                fontFace: 'Arial'
            });
        });
    }
    return pptx.write({ outputType: 'nodebuffer' });
}

// ---------- PDF ----------

/**
 * Mise en page de l'écran (bandeau, cartes, pied des jours). `image` : une page par semaine aux proportions de la zone
 * libre du modèle, destinée à être photographiée ; le titre de la semaine y est porté par la diapositive du modèle.
 */
export function html(doc: Document, image?: { hauteur: number }) {
    const e = escapeHtml;
    const t = TEINTES;
    // Lignes des heures (11 heures de 8h à 19h)
    const lignesHeures = Array.from(
        { length: CRENEAUX / 2 - 1 },
        (_, i) => `<span class="l" style="top:${((2 * (i + 1)) / CRENEAUX) * 100}%"></span>`
    ).join('');
    const pages = doc.semaines.map(semaine => {
        const jours = semaine.jours
            .map(j => {
                const colonnes = j.colonnes
                    .map(c => {
                        const blocs = c.blocs
                            .map(
                                b =>
                                    `<div class="b" style="top:${(b.de / CRENEAUX) * 100}%;height:${((b.a - b.de) / CRENEAUX) * 100}%;background:${e(b.couleur)}"><strong>${e(b.heure)}</strong><span>${e(b.population)}</span>${b.formateurs ? `<small>${e(b.formateurs)}</small>` : ''}${b.reference ? `<small class="r">${e(b.reference)}</small>` : ''}</div>`
                            )
                            .join('');
                        const positions = c.positions ? `<small>${e(c.positions)}</small>` : '';
                        return `<div class="c"><div class="s">${e(c.salle)}${positions}</div><div class="g">${lignesHeures}${blocs}</div></div>`;
                    })
                    .join('');
                const pied = j.pied ? `<strong>${e(j.pied.jour)}</strong><small>${e(j.pied.cumul)}</small>` : '';
                return `<div class="j" style="flex:${j.colonnes.length}"><div class="d">${e(j.titre)}</div><div class="cs">${colonnes}</div><div class="p">${pied}</div></div>`;
            })
            .join('');
        const heures = Array.from({ length: CRENEAUX / 2 }, (_, i) => `<span>${8 + i}h</span>`).join('');
        const legende = doc.legende
            .map(l => `<span><i style="background:${e(l.couleur)}"></i>${e(l.libelle)}</span>`)
            .join('');
        const entete = image
            ? `<p class="n">${e(doc.compteur)}</p>`
            : `<header><h1>${e(titreDe(doc))}</h1><p class="n">${e(doc.compteur)}</p></header><h2>${e(semaine.titre)}</h2>`;
        return `<section class="pg">${entete}<div class="t"><div class="h">${heures}</div>${jours}</div><footer>${legende}</footer></section>`;
    });
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
@page{size:A4 landscape;margin:8mm}
*{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a}
section{height:193mm;display:flex;flex-direction:column;break-after:page;overflow:hidden}
section:last-child{break-after:auto}
header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:2mm}
h1{font-size:12pt}
.n{font-size:8pt;font-weight:bold;color:#${t.jourTexte};text-align:right;margin-bottom:1.5mm}
h2{margin-bottom:2mm;padding:2mm;border-radius:3mm;background:linear-gradient(135deg,#${t.bandeauFonce},#${t.bandeau});color:#fff;font-size:10pt;text-align:center}
.t{flex:1;display:flex;gap:1.5mm;min-height:0}
.h{width:7mm;display:flex;flex-direction:column;padding-top:14mm;padding-bottom:8mm;font-size:6.5pt;font-weight:bold;color:#${t.heure}}
.h span{flex:1}
.j{display:flex;flex-direction:column;min-width:0;border:.25mm solid #${t.cadre};border-radius:3mm;overflow:hidden;background:#fff}
.c{display:flex;flex-direction:column;min-width:0;flex:1}
.c+.c{border-left:.25mm dashed #d3dcea}
.d{background:#${t.jour};color:#${t.jourTexte};text-align:center;height:6mm;line-height:6mm;font-size:8pt;font-weight:bold;white-space:nowrap;overflow:hidden}
.s{background:#${t.salle};border-bottom:.25mm solid #${t.cadre};color:#${t.salleTexte};text-align:center;height:8mm;font-size:6.5pt;font-weight:bold;text-transform:uppercase;display:flex;flex-direction:column;justify-content:center;overflow:hidden}
.s small{font-size:5.5pt;font-weight:normal;text-transform:none;color:#${t.salleDetail}}
.cs{flex:1;display:flex;min-height:0}
.g{flex:1;position:relative}
.l{position:absolute;left:0;right:0;border-top:.25mm solid #${t.ligne}}
.b{position:absolute;left:1mm;right:1mm;border:.25mm solid rgba(20,40,70,.12);border-left:1.2mm solid rgba(20,40,70,.35);border-radius:2.2mm;overflow:hidden;display:flex;flex-direction:column;justify-content:center;text-align:center;font-size:6.5pt;line-height:1.2;padding:.5mm 1mm}
.b strong{font-size:7pt}
.b small{font-size:5.5pt;color:#${t.detail}}
.b small.r{color:#${t.reference}}
.p{height:8mm;border-top:.25mm solid #${t.cadre};background:#${t.pied};color:#${t.jourTexte};display:flex;flex-direction:column;justify-content:center;text-align:center;font-size:6.5pt}
.p small{font-size:5.5pt;color:#${t.salleDetail}}
footer{display:flex;flex-wrap:wrap;gap:4mm;font-size:7pt;margin-top:2mm}
i{display:inline-block;width:3mm;height:3mm;border:.2mm solid #8a94a6;border-radius:.8mm;margin-right:1mm;vertical-align:middle}
${image ? `section{width:281mm;height:${image.hauteur}mm}` : ''}
</style></head><body>${pages.join('')}</body></html>`;
}

export const pdf = (doc: Document) => pdfDepuisHtml(html(doc));

/** Copie dans le presse-papiers : un tableau aux styles en ligne (Word et Outlook ignorent feuilles de style et
 *  positionnement), une ligne par séquence dans l'ordre du jour, et sa version texte */
export function copie(doc: Document) {
    const e = escapeHtml;
    const t = TEINTES;
    const td = (contenu: string, style = '') =>
        `<td style="border:1px solid #${t.cadre};padding:4px 8px;${style}">${contenu}</td>`;
    const lignesHtml: string[] = [];
    const lignesTexte = [`Formations présentielles — ${doc.samu}`, doc.compteur];
    for (const semaine of doc.semaines) {
        lignesHtml.push(
            `<tr><td colspan="5" style="background:#${t.bandeau};color:#fff;font-weight:bold;text-align:center;padding:6px">${e(semaine.titre)}</td></tr>`
        );
        lignesTexte.push('', semaine.titre);
        for (const jour of semaine.jours) {
            const blocs = jour.colonnes
                .flatMap(c => c.blocs.map(b => ({ salle: c.salle, b })))
                .sort((x, y) => x.b.de - y.b.de);
            if (!blocs.length) continue;
            const pied = jour.pied ? ` — ${jour.pied.jour}, ${jour.pied.cumul}` : '';
            lignesHtml.push(
                `<tr><td colspan="5" style="background:#${t.jour};color:#${t.jourTexte};font-weight:bold;padding:4px 8px">${e(jour.titre + pied)}</td></tr>`
            );
            lignesTexte.push(jour.titre + pied);
            for (const { salle, b } of blocs) {
                lignesHtml.push(
                    `<tr>${td(e(b.heure), 'font-weight:bold;white-space:nowrap')}${td(e(salle))}${td(e(b.population), `background:${b.couleur}`)}${td(e(b.formateurs))}${td(e(b.reference), `color:#${t.reference}`)}</tr>`
                );
                lignesTexte.push(`  ${[b.heure, salle, b.population, b.formateurs, b.reference].join('\t')}`);
            }
        }
    }
    const legende = doc.legende
        .map(l => `<span style="background:${l.couleur};padding:2px 6px;margin-right:8px">${e(l.libelle)}</span>`)
        .join('');
    const html =
        `<div style="font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#1a1a1a">` +
        `<p style="font-size:13pt;font-weight:bold;margin:0 0 4px">Formations présentielles — ${e(doc.samu)}</p>` +
        `<p style="color:#${t.jourTexte};font-weight:bold;margin:0 0 8px">${e(doc.compteur)}</p>` +
        `<table style="border-collapse:collapse">` +
        `<tr>${['Horaire', 'Salle', 'Séquence', 'Formateurs', 'Référence'].map(h => td(h, `background:#${t.salle};color:#${t.salleTexte};font-weight:bold`)).join('')}</tr>` +
        `${lignesHtml.join('')}</table><p style="margin-top:8px">${legende}</p></div>`;
    return { html, texte: lignesTexte.join('\n') };
}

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
