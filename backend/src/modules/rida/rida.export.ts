// RIDA › exports : classeur Excel (.xlsx, un onglet par RIDA), mails au chef de projet (HTML aux styles en ligne, .eml).
// Les « notes internes ANS » ne sortent jamais sans demande explicite (inclure_notes) ; tout texte est échappé.
import JSZip from 'jszip';
import MailComposer from 'nodemailer/lib/mail-composer';
import { prisma } from '../../db/prisma.ts';
import { badRequest } from '../../lib/http-error.ts';
import { enLots } from '../../lib/lots.ts';
import { enqueueEmail, newBatchId } from '../../services/email-queue.ts';
import { STATUTS_FERMES } from './rida.referentiels.ts';
import { aujourdhuiParis, enRetard } from './rida.service.ts';
import { garantirRegles } from './rida.tableau.service.ts';
import { COLONNES_EXPORT, modeleMail, resoudreTheme, type ColonneExport, type ThemeConfig } from './rida.theme.ts';

const MAX_RIDA = 200;

export const TITRES: Record<ColonneExport, string> = {
    numero: 'N°',
    diffusable: 'À diffuser',
    origine: 'Origine',
    type: 'Type',
    thematique: 'Thématique',
    description: 'Description',
    date_ouverture: "Date d'ouverture",
    date_cible: 'Date cible',
    date_cloture: 'Date de clôture',
    statut: 'Statut',
    priorite: 'Priorité',
    porteur: 'Porteur',
    commentaires: 'Commentaires',
    notes_internes_ans: 'Notes internes ANS (ne pas diffuser)'
};

const LARGEURS: Record<ColonneExport, number> = {
    numero: 6,
    diffusable: 9,
    origine: 16,
    type: 12,
    thematique: 22,
    description: 55,
    date_ouverture: 13,
    date_cible: 13,
    date_cloture: 13,
    statut: 12,
    priorite: 10,
    porteur: 16,
    commentaires: 55,
    notes_internes_ans: 35
};

// ---------- Données ----------

interface LigneExport {
    rida_id: number;
    id: number;
    numero: number;
    diffusable: number;
    origine: string;
    origine_detail: string;
    type: string;
    thematique: string;
    description: string;
    date_ouverture: string | null;
    date_cible: string | null;
    date_cloture: string | null;
    statut: string;
    priorite: string;
    porteur: string;
    notes_internes_ans: string;
    commentaires: string;
}

export interface RidaExport {
    id: number;
    nom: string;
    theme_id: number | null;
    chef_projet_id: number | null;
    chef_projet_nom: string;
    chef_projet_email: string;
    lignes: LigneExport[];
}

const dateFr = (iso: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

function listeIds(v: unknown, champ: string): number[] {
    if (!Array.isArray(v) || !v.length) throw badRequest(`${champ} : au moins un RIDA`);
    if (v.length > MAX_RIDA) throw badRequest(`${champ} : ${MAX_RIDA} RIDA au plus`);
    const ids = v.map(Number);
    if (ids.some(n => !Number.isInteger(n) || n <= 0)) throw badRequest(`${champ} : identifiants invalides`);
    return [...new Set(ids)];
}

/** Colonnes demandées, validées ; les notes internes ne passent que sur demande explicite */
export function colonnesDemandees(colonnes: unknown, inclureNotes: boolean): ColonneExport[] {
    const permises = COLONNES_EXPORT as readonly string[];
    let liste: ColonneExport[];
    if (colonnes === undefined || colonnes === null) liste = [...COLONNES_EXPORT];
    else {
        if (!Array.isArray(colonnes) || !colonnes.length) throw badRequest('Choisir au moins une colonne');
        if (colonnes.some(c => !permises.includes(c))) throw badRequest('Colonne inconnue');
        liste = COLONNES_EXPORT.filter(c => colonnes.includes(c));
    }
    return liste.filter(c => c !== 'notes_internes_ans' || inclureNotes);
}

export interface Demande {
    rida_ids: unknown;
    /** Lignes retenues par RIDA (identifiants) ; absent : toutes (ou la présélection du mail) */
    lignes?: unknown;
    colonnes?: unknown;
    theme_id?: unknown;
    inclure_notes?: unknown;
}

async function charger(
    ridaIds: number[],
    choisies: unknown,
    selection?: (l: LigneExport) => boolean
): Promise<RidaExport[]> {
    const ridas = await prisma.rida.findMany({ where: { id: { in: ridaIds } }, orderBy: { nom: 'asc' } });
    if (ridas.length !== ridaIds.length) throw badRequest('RIDA introuvable');
    const parRida: Record<string, unknown> =
        choisies && typeof choisies === 'object' && !Array.isArray(choisies)
            ? (choisies as Record<string, unknown>)
            : {};
    const users = await prisma.user.findMany({
        where: { id: { in: ridas.map(r => r.chef_projet_id).filter((x): x is number => x !== null) } },
        select: { id: true, prenom: true, nom: true, email: true }
    });
    const lignes = await prisma.ridaLigne.findMany({
        where: { rida_id: { in: ridaIds } },
        orderBy: [{ ordre: 'asc' }, { numero: 'asc' }]
    });
    const commentaires = (
        await enLots(
            lignes.map(l => l.id),
            lot => prisma.ridaCommentaire.findMany({ where: { ligne_id: { in: lot } } })
        )
    ).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.id - a.id);
    const texteCommentaires = new Map<number, string[]>();
    for (const c of commentaires) {
        const liste = texteCommentaires.get(c.ligne_id) ?? [];
        liste.push(`${c.date ? `${dateFr(c.date)} : ` : ''}${c.texte}`);
        texteCommentaires.set(c.ligne_id, liste);
    }
    return ridas.map(r => {
        const chef = users.find(u => u.id === r.chef_projet_id);
        const demandees = parRida[String(r.id)];
        const retenues = Array.isArray(demandees) ? new Set(demandees.map(Number)) : null;
        const siennes: LigneExport[] = lignes
            .filter(l => l.rida_id === r.id && (!retenues || retenues.has(l.id)))
            .map(l => ({ ...l, commentaires: (texteCommentaires.get(l.id) ?? []).join('\n') }));
        return {
            id: r.id,
            nom: r.nom,
            theme_id: r.theme_id,
            chef_projet_id: r.chef_projet_id,
            chef_projet_nom: chef ? `${chef.prenom} ${chef.nom}`.trim() : '',
            chef_projet_email: chef?.email ?? '',
            lignes: !retenues && selection ? siennes.filter(selection) : siennes
        };
    });
}

function valeur(l: LigneExport, cle: ColonneExport): string | number {
    switch (cle) {
        case 'numero':
            return l.numero;
        case 'diffusable':
            return l.diffusable ? 'X' : '';
        case 'date_ouverture':
        case 'date_cible':
        case 'date_cloture':
            return dateFr(l[cle]);
        case 'origine':
            return l.origine_detail ? `${l.origine} ${l.origine_detail}`.trim() : l.origine;
        default:
            return l[cle];
    }
}

// ---------- Règles de mise en forme conditionnelle ----------

interface StyleRegle {
    texte?: string;
    fond?: string;
    barre?: boolean;
    gras?: boolean;
}

interface Regle {
    champ: string;
    operateur: string;
    valeur: string;
    cible: string;
    couleur_texte: string | null;
    couleur_fond: string | null;
    barre: number;
    gras: number;
}

const sansAccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function remplie(l: LigneExport, r: Regle, jour: string) {
    let v: string;
    if (r.champ === 'en_retard')
        v = l.date_cible && l.date_cible < jour && !STATUTS_FERMES.includes(l.statut) ? '1' : '';
    else if (r.champ === 'diffusable') v = l.diffusable ? '1' : '';
    else v = String((l as unknown as Record<string, unknown>)[r.champ] ?? '');
    const cherche = sansAccent(r.valeur);
    switch (r.operateur) {
        case 'egal':
            return sansAccent(v) === cherche;
        case 'different':
            return sansAccent(v) !== cherche;
        case 'contient':
            return !!cherche && sansAccent(v).includes(cherche);
        case 'vide':
            return v === '';
        case 'non_vide':
        case 'vrai':
            return v !== '';
        default:
            return false;
    }
}

const styleDe = (r: Regle): StyleRegle => ({
    ...(r.couleur_texte ? { texte: r.couleur_texte } : {}),
    ...(r.couleur_fond ? { fond: r.couleur_fond } : {}),
    ...(r.barre ? { barre: true } : {}),
    ...(r.gras ? { gras: true } : {})
});

function appliquer(l: LigneExport, regles: Regle[], jour: string) {
    const res: { ligne: StyleRegle; cellules: Partial<Record<ColonneExport, StyleRegle>> } = {
        ligne: {},
        cellules: {}
    };
    for (const r of regles) {
        if (!remplie(l, r, jour)) continue;
        if (r.cible === 'ligne') Object.assign(res.ligne, styleDe(r));
        else {
            const col = (r.champ === 'en_retard' ? 'date_cible' : r.champ) as ColonneExport;
            if ((COLONNES_EXPORT as readonly string[]).includes(col))
                res.cellules[col] = { ...res.cellules[col], ...styleDe(r) };
        }
    }
    return res;
}

async function reglesActives() {
    await garantirRegles();
    return prisma.ridaRegleFormat.findMany({ where: { actif: 1 }, orderBy: [{ ordre: 'asc' }, { id: 'asc' }] });
}

/** Style final d'une cellule : thème, colonne, règle de ligne, règle de cellule (la dernière l'emporte) */
function styleCellule(
    theme: ThemeConfig,
    cle: ColonneExport,
    rang: number,
    r: { ligne: StyleRegle; cellules: Partial<Record<ColonneExport, StyleRegle>> }
) {
    const colonne = theme.colonnes[cle] ?? {};
    const fusion = { ...r.ligne, ...r.cellules[cle] };
    return {
        texte: fusion.texte ?? colonne.texte ?? theme.corps.texte,
        fond: fusion.fond ?? colonne.fond ?? (rang % 2 === 0 ? theme.corps.fondPair : theme.corps.fondImpair),
        gras: fusion.gras ?? theme.corps.gras,
        italique: theme.corps.italique,
        barre: fusion.barre ?? false,
        alignement: colonne.alignement ?? theme.corps.alignement
    };
}

// ---------- Excel (.xlsx) ----------

/** Caractères interdits en XML 1.0 (contrôles sauf tabulation, saut de ligne, retour chariot ; U+FFFE, U+FFFF) */
const interdit = (code: number) =>
    (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0xfffe || code === 0xffff;
const xml = (s: string) =>
    [...s]
        .filter(c => !interdit(c.charCodeAt(0)))
        .join('')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const argb = (c: string) => `FF${c.replace('#', '').toUpperCase()}`;
const BORDURE_EXCEL: Record<string, string> = {
    fine: 'thin',
    moyenne: 'medium',
    epaisse: 'thick',
    pointillee: 'dotted',
    tiretee: 'dashed'
};

interface SpecStyle {
    police: string;
    taille: number;
    gras: boolean;
    italique: boolean;
    barre: boolean;
    texte: string;
    fond: string;
    alignement: string;
    retour: boolean;
}

class Styles {
    private polices: string[] = [];
    private remplissages: string[] = [];
    private xfs: string[] = [];
    private bordure: string;

    constructor(theme: ThemeConfig) {
        const cote = (nom: string, actif: boolean) =>
            actif && BORDURE_EXCEL[theme.bordures.style]
                ? `<${nom} style="${BORDURE_EXCEL[theme.bordures.style]}"><color rgb="${argb(theme.bordures.couleur)}"/></${nom}>`
                : `<${nom}/>`;
        this.bordure =
            cote('left', theme.bordures.colonnes) +
            cote('right', theme.bordures.colonnes) +
            cote('top', theme.bordures.lignes) +
            cote('bottom', theme.bordures.lignes) +
            '<diagonal/>';
        // Index 0 de chaque liste : valeurs par défaut exigées par le format
        this.polices.push('<font><sz val="11"/><name val="Calibri"/></font>');
        this.remplissages.push(
            '<fill><patternFill patternType="none"/></fill>',
            '<fill><patternFill patternType="gray125"/></fill>'
        );
        this.xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>');
    }

    private index(liste: string[], element: string) {
        const i = liste.indexOf(element);
        if (i >= 0) return i;
        liste.push(element);
        return liste.length - 1;
    }

    xf(s: SpecStyle) {
        const police = this.index(
            this.polices,
            `<font>${s.gras ? '<b/>' : ''}${s.italique ? '<i/>' : ''}${s.barre ? '<strike/>' : ''}<sz val="${s.taille}"/><color rgb="${argb(s.texte)}"/><name val="${xml(s.police)}"/></font>`
        );
        const fond = this.index(
            this.remplissages,
            `<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.fond)}"/><bgColor indexed="64"/></patternFill></fill>`
        );
        const xf = `<xf numFmtId="0" fontId="${police}" fillId="${fond}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${s.alignement}" vertical="top"${s.retour ? ' wrapText="1"' : ''}/></xf>`;
        return this.index(this.xfs, xf);
    }

    xml() {
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            `<fonts count="${this.polices.length}">${this.polices.join('')}</fonts>` +
            `<fills count="${this.remplissages.length}">${this.remplissages.join('')}</fills>` +
            `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${this.bordure}</border></borders>` +
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
            `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>` +
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
            '</styleSheet>'
        );
    }
}

const lettre = (i: number) => {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
};

/** Nom d'onglet : sans caractères interdits, 31 caractères au plus, unique sans tenir compte de la casse */
export function nomOnglet(nom: string, pris: Set<string>) {
    const base =
        nom
            .replace(/[[\]:*?/\\]/g, ' ')
            .trim()
            .slice(0, 31) || 'RIDA';
    let candidat = base;
    for (let n = 2; pris.has(candidat.toLowerCase()); n++)
        candidat = `${base.slice(0, 31 - String(n).length - 1)}_${n}`;
    pris.add(candidat.toLowerCase());
    return candidat;
}

function feuille(
    rida: RidaExport,
    colonnes: ColonneExport[],
    theme: ThemeConfig,
    styles: Styles,
    regles: Regle[],
    jour: string
) {
    const texteEntete = (cle: ColonneExport) =>
        styles.xf({
            police: theme.police,
            taille: theme.tailleEntete,
            gras: theme.entete.gras,
            italique: theme.entete.italique,
            barre: false,
            texte: theme.entete.texte,
            fond: theme.entete.fond,
            alignement: theme.colonnes[cle]?.alignement ?? theme.entete.alignement,
            retour: true
        });
    const cellule = (ref: string, v: string | number, s: number) =>
        typeof v === 'number'
            ? `<c r="${ref}" s="${s}"><v>${v}</v></c>`
            : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v.slice(0, 32000))}</t></is></c>`;

    const lignes: string[] = [];
    lignes.push(
        `<row r="1">${colonnes.map((cle, i) => cellule(`${lettre(i)}1`, TITRES[cle], texteEntete(cle))).join('')}</row>`
    );
    rida.lignes.forEach((l, rang) => {
        const r = appliquer(l, regles, jour);
        const hauteur = theme.hauteurLigne ? ` ht="${theme.hauteurLigne}" customHeight="1"` : '';
        const cellules = colonnes.map((cle, i) => {
            const s = styleCellule(theme, cle, rang, r);
            const index = styles.xf({
                police: theme.police,
                taille: theme.tailleCorps,
                gras: s.gras,
                italique: s.italique,
                barre: s.barre,
                texte: s.texte,
                fond: s.fond,
                alignement: s.alignement,
                retour: theme.corps.retourLigne
            });
            return cellule(`${lettre(i)}${rang + 2}`, valeur(l, cle), index);
        });
        lignes.push(`<row r="${rang + 2}"${hauteur}>${cellules.join('')}</row>`);
    });

    const derniere = lettre(colonnes.length - 1);
    const fin = rida.lignes.length + 1;
    const fige = Math.min(theme.colonnesFigees, colonnes.length);
    const volet =
        theme.figerEntete || fige
            ? `<pane${fige ? ` xSplit="${fige}"` : ''}${theme.figerEntete ? ' ySplit="1"' : ''} topLeftCell="${lettre(fige)}${theme.figerEntete ? 2 : 1}" activePane="${fige && theme.figerEntete ? 'bottomRight' : fige ? 'topRight' : 'bottomLeft'}" state="frozen"/>`
            : '';
    const largeurs = colonnes
        .map(
            (cle, i) =>
                `<col min="${i + 1}" max="${i + 1}" width="${theme.colonnes[cle]?.largeur ?? LARGEURS[cle]}" customWidth="1"/>`
        )
        .join('');
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        `<dimension ref="A1:${derniere}${fin}"/>` +
        `<sheetViews><sheetView workbookViewId="0">${volet}</sheetView></sheetViews>` +
        '<sheetFormatPr defaultRowHeight="15"/>' +
        `<cols>${largeurs}</cols>` +
        `<sheetData>${lignes.join('')}</sheetData>` +
        `<autoFilter ref="A1:${derniere}${fin}"/>` +
        '</worksheet>'
    );
}

export async function exporterExcel(demande: Demande) {
    const ridaIds = listeIds(demande.rida_ids, 'rida_ids');
    const colonnes = colonnesDemandees(demande.colonnes, demande.inclure_notes === true);
    const ridas = await charger(ridaIds, demande.lignes);
    const [regles, jour] = [await reglesActives(), aujourdhuiParis()];
    const themeChoisi = demande.theme_id ? Number(demande.theme_id) : null;

    const zip = new JSZip();
    const pris = new Set<string>();
    const noms: string[] = [];
    // Un thème par classeur : celui choisi pour l'export, sinon celui du premier RIDA, sinon le thème par défaut
    const theme = await resoudreTheme(themeChoisi, ridas[0]?.theme_id);
    const styles = new Styles(theme);
    const feuilles = ridas.map(r => {
        noms.push(nomOnglet(r.nom, pris));
        return feuille(r, colonnes, theme, styles, regles, jour);
    });
    feuilles.forEach((contenu, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, contenu));
    zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
            feuilles
                .map(
                    (_, i) =>
                        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
                )
                .join('') +
            '</Types>'
    );
    zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    );
    const filtres = noms
        .map((n, i) => {
            const fin = ridas[i].lignes.length + 1;
            return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${n.replace(/'/g, "''")}'!$A$1:$${lettre(colonnes.length - 1)}$${fin}</definedName>`;
        })
        .join('');
    zip.file(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
            noms.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
            `</sheets><definedNames>${filtres}</definedNames></workbook>`
    );
    zip.file(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            noms
                .map(
                    (_, i) =>
                        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
                )
                .join('') +
            `<Relationship Id="rId${noms.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`
    );
    zip.file('xl/styles.xml', styles.xml());
    return {
        contenu: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }),
        ridaIds: ridas.map(r => r.id),
        nbRida: ridas.length,
        nbLignes: ridas.reduce((n, r) => n + r.lignes.length, 0)
    };
}

// ---------- Mail ----------

export const echapperHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const BORDURE_CSS: Record<string, string> = {
    fine: '1px solid',
    moyenne: '2px solid',
    epaisse: '3px solid',
    pointillee: '1px dotted',
    tiretee: '1px dashed'
};

function css(propriete: Record<string, string | undefined>) {
    return Object.entries(propriete)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}:${v}`)
        .join(';');
}

/** Variables du modèle ; une variable inconnue reste telle quelle */
export function remplacerVariables(modele: string, valeurs: Record<string, string>) {
    return modele.replace(/\{(\w+)\}/g, (tout, nom: string) => (nom in valeurs ? valeurs[nom] : tout));
}

function tableauHtml(rida: RidaExport, colonnes: ColonneExport[], theme: ThemeConfig, regles: Regle[], jour: string) {
    const bord = BORDURE_CSS[theme.bordures.style]
        ? `${BORDURE_CSS[theme.bordures.style]} ${theme.bordures.couleur}`
        : 'none';
    const marge = theme.densite === 'compact' ? '3px 5px' : '6px 9px';
    const police = `${theme.police}, Arial, sans-serif`;
    // Colonnes de texte long : largeur fixée (celle du thème, en caractères) et retour à la ligne ; toutes les autres
    // colonnes restent sur une ligne. Leur largeur est écrite aussi (selon le plus long texte) : au collage, Outlook
    // ignore « nowrap » et écrase les colonnes sans largeur
    const LONGUES: string[] = ['description', 'commentaires', 'notes_internes_ans'];
    // Environ 0,75 px par point de police et par caractère, plus les marges de la cellule
    const calculerLargeur = (cle: ColonneExport) => {
        const textes = rida.lignes.flatMap(l => String(valeur(l, cle)).split('\n'));
        const corpsPx = Math.max(0, ...textes.map(t => t.length)) * theme.tailleCorps;
        const titrePx = TITRES[cle].length * theme.tailleEntete;
        return Math.ceil(Math.max(corpsPx, titrePx) * 0.75) + 20;
    };
    // Une seule mesure par colonne : la refaire à chaque cellule coûterait le carré du nombre de lignes
    const largeurs = new Map(colonnes.map(cle => [cle, calculerLargeur(cle)]));
    const gabarit = (cle: ColonneExport) => {
        if (!LONGUES.includes(cle)) {
            const largeur = largeurs.get(cle);
            return {
                attr: ` nowrap="nowrap" width="${largeur}"`,
                style: { width: `${largeur}px`, 'min-width': `${largeur}px`, 'white-space': 'nowrap' }
            };
        }
        const px = Math.round((theme.colonnes[cle]?.largeur ?? LARGEURS[cle]) * 6.5) + 16;
        return {
            attr: ` width="${px}"`,
            style: { width: `${px}px`, 'min-width': `${px}px`, 'white-space': 'normal', 'word-wrap': 'break-word' }
        };
    };
    const cadre = (fond: string, texte: string) =>
        css({
            'border-left': theme.bordures.colonnes ? bord : 'none',
            'border-right': theme.bordures.colonnes ? bord : 'none',
            'border-top': theme.bordures.lignes ? bord : 'none',
            'border-bottom': theme.bordures.lignes ? bord : 'none',
            'background-color': fond,
            color: texte,
            padding: marge,
            'vertical-align': 'top'
        });
    const entete = colonnes
        .map(cle => {
            const g = gabarit(cle);
            return `<th${g.attr} style="${cadre(theme.entete.fond, theme.entete.texte)};${css({
                ...g.style,
                'font-size': `${theme.tailleEntete}pt`,
                'font-weight': theme.entete.gras ? 'bold' : 'normal',
                'font-style': theme.entete.italique ? 'italic' : 'normal',
                'text-align': theme.colonnes[cle]?.alignement ?? theme.entete.alignement
            })}">${echapperHtml(TITRES[cle])}</th>`;
        })
        .join('');
    const corps = rida.lignes
        .map((l, rang) => {
            const r = appliquer(l, regles, jour);
            const cellules = colonnes
                .map(cle => {
                    const s = styleCellule(theme, cle, rang, r);
                    const g = gabarit(cle);
                    // Cellule vide : espace insécable, sinon Outlook n'affiche pas ses bordures
                    const texte = echapperHtml(String(valeur(l, cle))).replace(/\n/g, '<br>') || '&nbsp;';
                    return `<td${g.attr} style="${cadre(s.fond, s.texte)};${css({
                        ...g.style,
                        'font-size': `${theme.tailleCorps}pt`,
                        'font-weight': s.gras ? 'bold' : 'normal',
                        'font-style': s.italique ? 'italic' : 'normal',
                        'text-decoration': s.barre ? 'line-through' : 'none',
                        'text-align': s.alignement
                    })}">${texte}</td>`;
                })
                .join('');
            return `<tr>${cellules}</tr>`;
        })
        .join('');
    const total = colonnes.reduce((n, cle) => n + Number(/width="(\d+)"/.exec(gabarit(cle).attr)?.[1]), 0);
    return (
        `<table width="${total}" style="width:${total}px;border-collapse:collapse;font-family:${police}" cellspacing="0" cellpadding="0">` +
        `<thead><tr>${entete}</tr></thead><tbody>${corps || `<tr><td colspan="${colonnes.length}" style="padding:6px">Aucune ligne.</td></tr>`}</tbody></table>`
    );
}

export interface MailPrepare {
    destinataire: string;
    chef_projet: string;
    rida_ids: number[];
    rida_noms: string[];
    nb_lignes: number;
    /** Lignes cochées « Dif. » non reprises car closes ou annulées */
    nb_closes_ecartees?: number;
    objet: string;
    intro: string;
    html: string;
    texte: string;
}

export interface DemandeMail extends Demande {
    /** Reprendre aussi les lignes cochées « Dif. » closes ou annulées */
    inclure_closes?: unknown;
    modele_id?: unknown;
    objet?: unknown;
    intro?: unknown;
    destinataire?: unknown;
}

const courriel = (v: unknown) => {
    const s = String(v ?? '').trim();
    if (s && !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(s)) throw badRequest('Adresse du destinataire invalide');
    return s;
};

interface EntreeMail {
    groupe: RidaExport[];
    colonnes: ColonneExport[];
    themeChoisi: number | null;
    regles: Regle[];
    jour: string;
    objetModele: string;
    introModele: string;
    destinataire: string;
    /** Chef de projet (mail du RIDA) ou porteur (relance) : sert aux variables et au nom de fichier */
    nom: string;
    variablesSup: Record<string, string>;
}

/** Un message (HTML aux styles en ligne + texte) pour un groupe de RIDA */
async function fabriquerMail(e: EntreeMail): Promise<MailPrepare> {
    const { groupe, colonnes, regles, jour } = e;
    const theme = await resoudreTheme(e.themeChoisi, groupe[0].theme_id);
    const nbLignes = groupe.reduce((n, r) => n + r.lignes.length, 0);
    const variables = {
        samu: groupe.map(r => r.nom).join(', '),
        rida: groupe.map(r => r.nom).join(', '),
        chef_projet: e.nom,
        date: dateFr(jour),
        nb_actions: String(nbLignes),
        ...e.variablesSup
    };
    const objet = remplacerVariables(e.objetModele, variables).replace(/[\r\n]+/g, ' ');
    const intro = remplacerVariables(e.introModele, variables);
    const tables = groupe
        .map(
            r =>
                `<h3 style="font-family:${theme.police}, Arial, sans-serif;font-size:${theme.tailleEntete + 2}pt">${echapperHtml(r.nom)} (${r.lignes.length})</h3>${tableauHtml(r, colonnes, theme, regles, jour)}`
        )
        .join('<br>');
    const html =
        `<div style="font-family:${theme.police}, Arial, sans-serif;font-size:${theme.tailleCorps + 1}pt">` +
        `<p>${echapperHtml(intro).replace(/\n/g, '<br>')}</p>${tables}</div>`;
    const texte =
        `${intro}\n\n` +
        groupe
            .map(
                r =>
                    `${r.nom} (${r.lignes.length})\n` +
                    r.lignes
                        .map(l => colonnes.map(c => String(valeur(l, c)).replace(/\s*\n\s*/g, ' / ')).join('\t'))
                        .join('\n')
            )
            .join('\n\n');
    return {
        destinataire: e.destinataire,
        chef_projet: e.nom,
        rida_ids: groupe.map(r => r.id),
        rida_noms: groupe.map(r => r.nom),
        nb_lignes: nbLignes,
        objet,
        intro,
        html,
        texte
    };
}

/** Un mail par chef de projet (tous ses RIDA dans le même message) ; présélection : à diffuser et non clos */
const MAX_DESTINATAIRES = 20;

/** Adresses saisies pour le mail (au plus 20, sans doublon) ; liste vide : chaque mail va au chef de projet du RIDA */
export function adressesMail(brut: unknown): string[] {
    if (brut === undefined || brut === null || brut === '') return [];
    if (!Array.isArray(brut)) throw badRequest('Destinataires invalides');
    const liste = [...new Set(brut.map(a => courriel(a)).filter(Boolean))];
    if (liste.length > MAX_DESTINATAIRES) throw badRequest(`${MAX_DESTINATAIRES} destinataires au plus`);
    return liste;
}

export interface BilanEnvoiMails {
    batchId: string;
    enqueued: number;
    destinataires: string[];
    sansDestinataire: string[];
}

/**
 * Met les mails en file d'envoi (un par chef de projet). Le contenu est toujours recalculé par le serveur ; seules les
 * adresses viennent du client : `destinataires` remplace alors celle du chef de projet pour tous les mails.
 */
export async function envoyerMails(
    demande: DemandeMail,
    destinataires: string[],
    expediteur: { nom: string; email: string | null }
): Promise<BilanEnvoiMails> {
    const mails = (await preparerMails({ ...demande, destinataire: '' })).filter(m => m.nb_lignes > 0);
    if (!mails.length) throw badRequest('Aucune ligne à envoyer : rien ne correspond à la sélection');
    const batchId = newBatchId();
    const envoyes = new Set<string>();
    const sansDestinataire: string[] = [];
    let enqueued = 0;
    for (const m of mails) {
        const a = destinataires.length ? destinataires.join(', ') : m.destinataire;
        if (!a) {
            sansDestinataire.push(m.rida_noms.join(', '));
            continue;
        }
        await enqueueEmail({
            batchId,
            recipientEmail: a,
            recipientName: m.chef_projet || undefined,
            senderName: expediteur.nom,
            senderEmail: expediteur.email ?? undefined,
            subject: m.objet,
            htmlBody: m.html,
            actionType: 'rida_mail'
        });
        a.split(', ').forEach(x => envoyes.add(x));
        enqueued++;
    }
    if (!enqueued) throw badRequest('Aucun destinataire : renseignez une adresse ou un chef de projet avec e-mail');
    return { batchId, enqueued, destinataires: [...envoyes], sansDestinataire };
}

export async function preparerMails(demande: DemandeMail): Promise<MailPrepare[]> {
    const ridaIds = listeIds(demande.rida_ids, 'rida_ids');
    const colonnes = colonnesDemandees(demande.colonnes, demande.inclure_notes === true);
    const avecCloses = demande.inclure_closes === true;
    const ecartees = new Map<number, number>();
    const ridas = await charger(ridaIds, demande.lignes, l => {
        if (l.diffusable !== 1) return false;
        if (avecCloses || !STATUTS_FERMES.includes(l.statut)) return true;
        ecartees.set(l.rida_id, (ecartees.get(l.rida_id) ?? 0) + 1);
        return false;
    });
    const [regles, jour, modele] = [await reglesActives(), aujourdhuiParis(), await modeleMail(demande.modele_id)];
    const objetModele = demande.objet === undefined ? modele.objet : String(demande.objet).slice(0, 200);
    const introModele = demande.intro === undefined ? modele.intro : String(demande.intro).slice(0, 5000);
    const forcee =
        demande.destinataire === undefined || demande.destinataire === '' ? null : courriel(demande.destinataire);
    const themeChoisi = demande.theme_id ? Number(demande.theme_id) : null;

    const groupes = new Map<string, RidaExport[]>();
    for (const r of ridas) {
        const cle = r.chef_projet_id === null ? 'aucun' : String(r.chef_projet_id);
        groupes.set(cle, [...(groupes.get(cle) ?? []), r]);
    }
    const mails: MailPrepare[] = [];
    for (const groupe of groupes.values()) {
        const mail = await fabriquerMail({
            groupe,
            colonnes,
            themeChoisi,
            regles,
            jour,
            objetModele,
            introModele,
            destinataire: forcee ?? groupe[0].chef_projet_email,
            nom: groupe[0].chef_projet_nom,
            variablesSup: {}
        });
        mails.push({ ...mail, nb_closes_ecartees: groupe.reduce((n, r) => n + (ecartees.get(r.id) ?? 0), 0) });
    }
    return mails;
}

/** Porteurs d'une ligne (« ANS/ES » = deux porteurs, comme dans la page « Par porteur ») */
const porteursDe = (v: string) =>
    v
        .split('/')
        .map(p => p.trim().toLowerCase())
        .filter(Boolean);

export const RELANCE_PAR_DEFAUT = {
    objet: 'Relance RIDA : {nb_actions} action(s) ouverte(s) au {date}',
    intro: 'Bonjour {porteur},\n\nVoici les {nb_actions} action(s) ouverte(s) dont vous êtes porteur (RIDA {samu}) au {date}.\nMerci de faire le point sur chacune.\n\nCordialement,'
};

export interface DemandeRelance extends DemandeMail {
    porteur?: unknown;
    /** Seulement les lignes en retard (sinon toutes les lignes ouvertes du porteur) */
    seulement_retard?: unknown;
}

/** Relance d'un porteur : ses lignes ouvertes (ou en retard) de tous les RIDA non historiques, dans un seul mail.
 *  Même moteur que l'export mail ; le destinataire se saisit (le porteur est un texte libre, sans adresse). */
export async function preparerRelance(demande: DemandeRelance): Promise<MailPrepare[]> {
    const porteur = String(demande.porteur ?? '').trim();
    if (!porteur) throw badRequest('Porteur obligatoire');
    const tous = await prisma.rida.findMany({ where: { statut: { not: 'historique' } }, select: { id: true } });
    const ridaIds = demande.rida_ids === undefined ? tous.map(r => r.id) : listeIds(demande.rida_ids, 'rida_ids');
    const colonnes = colonnesDemandees(demande.colonnes, demande.inclure_notes === true);
    const jour = aujourdhuiParis();
    const seulementRetard = demande.seulement_retard === true;
    const ridas = (
        await charger(
            ridaIds,
            undefined,
            l =>
                porteursDe(l.porteur).includes(porteur.toLowerCase()) &&
                !STATUTS_FERMES.includes(l.statut) &&
                (!seulementRetard || enRetard(l, jour))
        )
    ).filter(r => r.lignes.length);
    if (!ridas.length) return [];
    return [
        await fabriquerMail({
            groupe: ridas,
            colonnes,
            themeChoisi: demande.theme_id ? Number(demande.theme_id) : null,
            regles: await reglesActives(),
            jour,
            objetModele: demande.objet === undefined ? RELANCE_PAR_DEFAUT.objet : String(demande.objet).slice(0, 200),
            introModele: demande.intro === undefined ? RELANCE_PAR_DEFAUT.intro : String(demande.intro).slice(0, 5000),
            destinataire:
                demande.destinataire === undefined || demande.destinataire === '' ? '' : courriel(demande.destinataire),
            nom: porteur,
            variablesSup: { porteur }
        })
    ];
}

/** Message .eml ouvrable comme brouillon (X-Unsent) : jamais envoyé par l'application */
export async function construireEml(m: MailPrepare): Promise<Buffer> {
    const composer = new MailComposer({
        to: m.destinataire || undefined,
        subject: m.objet,
        html: m.html,
        text: m.texte,
        headers: { 'X-Unsent': '1' }
    });
    return composer.compile().build();
}

export const nomFichier = (s: string) =>
    s
        .replace(/[^\p{L}\p{N}_-]+/gu, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80) || 'rida';

export async function emlEnZip(mails: MailPrepare[]) {
    const zip = new JSZip();
    const pris = new Set<string>();
    for (const m of mails) {
        let nom = nomFichier(m.chef_projet || m.rida_noms.join('_'));
        for (let n = 2; pris.has(nom); n++) nom = `${nom}_${n}`;
        pris.add(nom);
        zip.file(`${nom}.eml`, await construireEml(m));
    }
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
