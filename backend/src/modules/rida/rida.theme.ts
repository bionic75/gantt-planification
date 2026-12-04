// RIDA › thèmes de mise en forme (écran, export Excel, mail) et modèles de mail.
// La configuration d'un thème est validée ici, champ par champ : ce que le client envoie (ou importe depuis un fichier
// JSON) n'est jamais stocké tel quel.
import { prisma } from '../../db/prisma.ts';
import { idParam, isUniqueViolation } from '../../db/values.ts';
import { badRequest, notFound } from '../../lib/http-error.ts';
import { getSetting, setSetting } from '../../services/settings.ts';

export const POLICES = [
    'Calibri',
    'Arial',
    'Verdana',
    'Tahoma',
    'Trebuchet MS',
    'Segoe UI',
    'Georgia',
    'Times New Roman',
    'Courier New'
];
export const BORDURES = ['aucune', 'fine', 'moyenne', 'epaisse', 'pointillee', 'tiretee'] as const;
export const ALIGNEMENTS = ['left', 'center', 'right'] as const;
export const USAGES = ['tous', 'ecran', 'excel', 'mail'] as const;

/** Colonnes qu'un thème ou un export peut désigner */
export const COLONNES_EXPORT = [
    'numero',
    'diffusable',
    'origine',
    'type',
    'thematique',
    'description',
    'date_ouverture',
    'date_cible',
    'date_cloture',
    'statut',
    'priorite',
    'porteur',
    'commentaires',
    'notes_internes_ans'
] as const;
export type ColonneExport = (typeof COLONNES_EXPORT)[number];

type Alignement = (typeof ALIGNEMENTS)[number];

export interface StyleColonne {
    fond?: string;
    texte?: string;
    alignement?: Alignement;
    /** Largeur en caractères */
    largeur?: number;
}

export interface ThemeConfig {
    police: string;
    tailleEntete: number;
    tailleCorps: number;
    entete: { fond: string; texte: string; gras: boolean; italique: boolean; alignement: Alignement };
    corps: {
        texte: string;
        gras: boolean;
        italique: boolean;
        fondPair: string;
        fondImpair: string;
        alignement: Alignement;
        retourLigne: boolean;
    };
    bordures: { style: (typeof BORDURES)[number]; couleur: string; lignes: boolean; colonnes: boolean };
    /** Hauteur des lignes en points ; 0 : automatique */
    hauteurLigne: number;
    densite: 'compact' | 'confort';
    colonnes: Partial<Record<ColonneExport, StyleColonne>>;
    figerEntete: boolean;
    /** Nombre de colonnes figées à gauche (0 à 5) */
    colonnesFigees: number;
}

/** Thème du classeur Excel d'origine : Calibri 9, en-tête #0084B9 blanc gras, bordures pointillées */
export const THEME_STANDARD: ThemeConfig = {
    police: 'Calibri',
    tailleEntete: 9,
    tailleCorps: 9,
    entete: { fond: '#0084B9', texte: '#FFFFFF', gras: true, italique: false, alignement: 'left' },
    corps: {
        texte: '#000000',
        gras: false,
        italique: false,
        fondPair: '#FFFFFF',
        fondImpair: '#FFFFFF',
        alignement: 'left',
        retourLigne: true
    },
    bordures: { style: 'pointillee', couleur: '#808080', lignes: true, colonnes: true },
    hauteurLigne: 0,
    densite: 'compact',
    colonnes: {},
    figerEntete: true,
    colonnesFigees: 1
};

/** Thème des mails : police courante des messageries, bordures fines, lignes alternées */
export const THEME_MAIL: ThemeConfig = {
    ...THEME_STANDARD,
    police: 'Arial',
    tailleEntete: 11,
    tailleCorps: 11,
    corps: { ...THEME_STANDARD.corps, fondImpair: '#F2F7FA' },
    bordures: { style: 'fine', couleur: '#BFC9CC', lignes: true, colonnes: true },
    densite: 'confort',
    figerEntete: false,
    colonnesFigees: 0
};

// ---------- Validation ----------

const COULEUR = /^#[0-9a-fA-F]{6}$/;

function couleur(v: unknown, repli: string, champ: string) {
    if (v === undefined || v === null || v === '') return repli;
    if (typeof v !== 'string' || !COULEUR.test(v)) throw badRequest(`${champ} : couleur invalide (#RRGGBB attendu)`);
    return v.toUpperCase();
}

function booleen(v: unknown, repli: boolean) {
    return v === undefined || v === null ? repli : v === true || v === 1;
}

function nombre(v: unknown, repli: number, min: number, max: number, champ: string) {
    if (v === undefined || v === null || v === '') return repli;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max) throw badRequest(`${champ} : nombre entre ${min} et ${max} attendu`);
    return n;
}

function choix<T extends string>(v: unknown, permis: readonly T[], repli: T, champ: string): T {
    if (v === undefined || v === null || v === '') return repli;
    if (!permis.includes(v as T)) throw badRequest(`${champ} : valeur inconnue (${permis.join(', ')})`);
    return v as T;
}

type Objet = Record<string, unknown>;
const objet = (v: unknown): Objet => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Objet) : {});

/** Configuration complète à partir d'une configuration partielle ; refuse toute valeur hors limites */
export function normaliserTheme(brut: unknown, base: ThemeConfig = THEME_STANDARD): ThemeConfig {
    const b = objet(brut);
    const e = objet(b.entete);
    const c = objet(b.corps);
    const bo = objet(b.bordures);
    const colonnes: ThemeConfig['colonnes'] = {};
    for (const [cle, valeur] of Object.entries(objet(b.colonnes))) {
        if (!(COLONNES_EXPORT as readonly string[]).includes(cle)) continue;
        const s = objet(valeur);
        const style: StyleColonne = {};
        if (s.fond) style.fond = couleur(s.fond, '', `colonnes.${cle}.fond`);
        if (s.texte) style.texte = couleur(s.texte, '', `colonnes.${cle}.texte`);
        if (s.alignement) style.alignement = choix(s.alignement, ALIGNEMENTS, 'left', `colonnes.${cle}.alignement`);
        if (s.largeur) style.largeur = nombre(s.largeur, 12, 3, 150, `colonnes.${cle}.largeur`);
        colonnes[cle as ColonneExport] = style;
    }
    const police = b.police === undefined || b.police === '' ? base.police : String(b.police);
    if (!POLICES.includes(police)) throw badRequest(`police : choisir parmi ${POLICES.join(', ')}`);
    return {
        police,
        tailleEntete: nombre(b.tailleEntete, base.tailleEntete, 6, 24, 'tailleEntete'),
        tailleCorps: nombre(b.tailleCorps, base.tailleCorps, 6, 24, 'tailleCorps'),
        entete: {
            fond: couleur(e.fond, base.entete.fond, 'entete.fond'),
            texte: couleur(e.texte, base.entete.texte, 'entete.texte'),
            gras: booleen(e.gras, base.entete.gras),
            italique: booleen(e.italique, base.entete.italique),
            alignement: choix(e.alignement, ALIGNEMENTS, base.entete.alignement, 'entete.alignement')
        },
        corps: {
            texte: couleur(c.texte, base.corps.texte, 'corps.texte'),
            gras: booleen(c.gras, base.corps.gras),
            italique: booleen(c.italique, base.corps.italique),
            fondPair: couleur(c.fondPair, base.corps.fondPair, 'corps.fondPair'),
            fondImpair: couleur(c.fondImpair, base.corps.fondImpair, 'corps.fondImpair'),
            alignement: choix(c.alignement, ALIGNEMENTS, base.corps.alignement, 'corps.alignement'),
            retourLigne: booleen(c.retourLigne, base.corps.retourLigne)
        },
        bordures: {
            style: choix(bo.style, BORDURES, base.bordures.style, 'bordures.style'),
            couleur: couleur(bo.couleur, base.bordures.couleur, 'bordures.couleur'),
            lignes: booleen(bo.lignes, base.bordures.lignes),
            colonnes: booleen(bo.colonnes, base.bordures.colonnes)
        },
        hauteurLigne: nombre(b.hauteurLigne, base.hauteurLigne, 0, 400, 'hauteurLigne'),
        densite: choix(b.densite, ['compact', 'confort'] as const, base.densite, 'densite'),
        colonnes,
        figerEntete: booleen(b.figerEntete, base.figerEntete),
        colonnesFigees: Math.round(nombre(b.colonnesFigees, base.colonnesFigees, 0, 5, 'colonnesFigees'))
    };
}

// ---------- Thèmes enregistrés ----------

const CLE_DEFAUT = 'rida_theme_defaut';
const CLE_INITIAUX = 'rida_themes_initiaux';
const CLE_MODELES_INITIAUX = 'rida_modeles_mail_initiaux';

function lire(config: string): ThemeConfig {
    try {
        return normaliserTheme(JSON.parse(config));
    } catch {
        return THEME_STANDARD;
    }
}

/** Insère « Standard ANS » et « Mail » une seule fois ; « Standard ANS » devient le thème par défaut */
async function garantirThemes() {
    if ((await getSetting(CLE_INITIAUX)) === '1') return;
    if (!(await prisma.ridaTheme.count())) {
        const standard = await prisma.ridaTheme.create({
            data: { nom: 'Standard ANS', usage: 'tous', config: JSON.stringify(THEME_STANDARD) }
        });
        await prisma.ridaTheme.create({ data: { nom: 'Mail', usage: 'mail', config: JSON.stringify(THEME_MAIL) } });
        await setSetting(CLE_DEFAUT, String(standard.id));
    }
    await setSetting(CLE_INITIAUX, '1');
}

export async function listThemes() {
    await garantirThemes();
    const themes = await prisma.ridaTheme.findMany({ orderBy: { nom: 'asc' } });
    const defaut = Number(await getSetting(CLE_DEFAUT)) || null;
    return {
        defaut,
        themes: themes.map(t => ({ id: t.id, nom: t.nom, usage: t.usage, config: lire(t.config) }))
    };
}

/** Thème demandé, sinon celui du RIDA, sinon le défaut global, sinon le thème d'origine */
export async function resoudreTheme(...ids: Array<number | null | undefined>): Promise<ThemeConfig> {
    await garantirThemes();
    for (const id of [...ids, Number(await getSetting(CLE_DEFAUT)) || null]) {
        if (!id) continue;
        const t = await prisma.ridaTheme.findUnique({ where: { id } });
        if (t) return lire(t.config);
    }
    return THEME_STANDARD;
}

function champsTheme(corps: Objet, complet: boolean) {
    const data: { nom?: string; usage?: string; config?: string } = {};
    if (complet || corps.nom !== undefined) {
        const nom = String(corps.nom ?? '').trim();
        if (!nom || nom.length > 80) throw badRequest('Nom du thème obligatoire (80 caractères au plus)');
        data.nom = nom;
    }
    if (complet || corps.usage !== undefined) data.usage = choix(corps.usage, USAGES, 'tous', 'usage');
    if (complet || corps.config !== undefined) data.config = JSON.stringify(normaliserTheme(corps.config));
    return data;
}

export async function addTheme(corps: Objet, userId: number) {
    await garantirThemes();
    try {
        return (
            await prisma.ridaTheme.create({
                data: { ...(champsTheme(corps, true) as Required<ReturnType<typeof champsTheme>>), created_by: userId }
            })
        ).id;
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest('Un thème porte déjà ce nom');
        throw e;
    }
}

export async function updateTheme(id: unknown, corps: Objet) {
    try {
        const r = await prisma.ridaTheme.updateMany({ where: { id: idParam(id) }, data: champsTheme(corps, false) });
        if (!r.count) throw notFound('Thème introuvable');
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest('Un thème porte déjà ce nom');
        throw e;
    }
}

export async function deleteTheme(id: unknown) {
    const themeId = idParam(id);
    if (Number(await getSetting(CLE_DEFAUT)) === themeId)
        throw badRequest('Ce thème est le thème par défaut : en choisir un autre avant de le supprimer');
    const r = await prisma.ridaTheme.deleteMany({ where: { id: themeId } });
    if (!r.count) throw notFound('Thème introuvable');
    await prisma.rida.updateMany({ where: { theme_id: themeId }, data: { theme_id: null } });
}

export async function definirThemeDefaut(id: unknown) {
    const themeId = idParam(id);
    if (!(await prisma.ridaTheme.findUnique({ where: { id: themeId }, select: { id: true } })))
        throw notFound('Thème introuvable');
    await setSetting(CLE_DEFAUT, String(themeId));
}

/** Vérifie qu'un thème existe (choix d'un thème pour un RIDA) */
export async function themeExiste(id: unknown) {
    if (id === null || id === undefined || id === '') return null;
    const themeId = idParam(id);
    if (!(await prisma.ridaTheme.findUnique({ where: { id: themeId }, select: { id: true } })))
        throw badRequest('Thème inconnu');
    return themeId;
}

// ---------- Modèles de mail ----------

export const MODELE_PAR_DEFAUT = {
    nom: 'Relevé du RIDA',
    objet: 'RIDA {samu} : relevé du {date}',
    intro: 'Bonjour {chef_projet},\n\nVoici le relevé du RIDA {samu} au {date} : {nb_actions} ligne(s).\n\nCordialement,'
};

async function garantirModeles() {
    if ((await getSetting(CLE_MODELES_INITIAUX)) === '1') return;
    if (!(await prisma.ridaModeleMail.count()))
        await prisma.ridaModeleMail.create({ data: { ...MODELE_PAR_DEFAUT, defaut: 1 } });
    await setSetting(CLE_MODELES_INITIAUX, '1');
}

export async function listModeles() {
    await garantirModeles();
    return prisma.ridaModeleMail.findMany({ orderBy: [{ defaut: 'desc' }, { nom: 'asc' }] });
}

function champsModele(corps: Objet, complet: boolean) {
    const data: { nom?: string; objet?: string; intro?: string } = {};
    const texte = (k: 'nom' | 'objet' | 'intro', max: number, requis: boolean) => {
        if (!complet && corps[k] === undefined) return;
        const v = String(corps[k] ?? '').trim();
        if (requis && !v) throw badRequest(`${k} : obligatoire`);
        if (v.length > max) throw badRequest(`${k} : ${max} caractères au plus`);
        data[k] = v;
    };
    texte('nom', 80, true);
    texte('objet', 200, true);
    texte('intro', 5000, false);
    return data;
}

export async function addModele(corps: Objet) {
    await garantirModeles();
    try {
        return (
            await prisma.ridaModeleMail.create({
                data: champsModele(corps, true) as Required<ReturnType<typeof champsModele>>
            })
        ).id;
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest('Un modèle porte déjà ce nom');
        throw e;
    }
}

export async function updateModele(id: unknown, corps: Objet) {
    const modeleId = idParam(id);
    const data: Record<string, unknown> = champsModele(corps, false);
    try {
        if (corps.defaut === true || corps.defaut === 1) {
            await prisma.ridaModeleMail.updateMany({ data: { defaut: 0 } });
            data.defaut = 1;
        }
        const r = await prisma.ridaModeleMail.updateMany({ where: { id: modeleId }, data });
        if (!r.count) throw notFound('Modèle introuvable');
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest('Un modèle porte déjà ce nom');
        throw e;
    }
}

export async function deleteModele(id: unknown) {
    const modele = await prisma.ridaModeleMail.findUnique({ where: { id: idParam(id) } });
    if (!modele) throw notFound('Modèle introuvable');
    if (modele.defaut)
        throw badRequest('Ce modèle est le modèle par défaut : en choisir un autre avant de le supprimer');
    await prisma.ridaModeleMail.delete({ where: { id: modele.id } });
}

export async function modeleMail(id?: unknown) {
    const modeles = await listModeles();
    return (
        (id ? modeles.find(m => m.id === Number(id)) : null) ??
        modeles.find(m => m.defaut) ??
        modeles[0] ?? { id: 0, ...MODELE_PAR_DEFAUT, defaut: 1 }
    );
}
