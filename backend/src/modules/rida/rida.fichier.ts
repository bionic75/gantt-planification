// RIDA › format du nom des classeurs Excel exportés (téléchargement et pièce jointe ASANA) : suite de blocs
// paramétrable (texte libre, nom du SAMU/RIDA, date JJMMAAAA, heure HHMM, trigramme du chef de projet, type).
// Plusieurs RIDA : noms agrégés, ou « GLOBAL ».
import { prisma } from '../../db/prisma.ts';
import { badRequest } from '../../lib/http-error.ts';
import { getSetting, setSetting } from '../../services/settings.ts';

export const TYPES_BLOC = ['texte', 'nom', 'date', 'heure', 'chef', 'type'] as const;
export type TypeBloc = (typeof TYPES_BLOC)[number];
export interface Bloc {
    type: TypeBloc;
    /** Texte libre (type « texte » seulement) */
    texte?: string;
}
export interface FormatFichier {
    blocs: Bloc[];
    separateur: string;
    /** Plusieurs RIDA : agréger les valeurs (au plus 4, sinon GLOBAL) ou toujours GLOBAL */
    plusieurs: 'agreger' | 'global';
}

export const SEPARATEURS = ['_', '-', ' ', '.', ''];
const CLE = 'rida_format_fichier';
const GLOBAL = 'GLOBAL';
const MAX_AGREGE = 4;
const LIBELLE_TYPE: Record<string, string> = { samu: 'SAMU', transverse: 'Transverse', modele: 'Modèle' };

export const FORMAT_PAR_DEFAUT: FormatFichier = {
    blocs: [
        { type: 'texte', texte: 'SI-SAMU' },
        { type: 'texte', texte: 'RIDA' },
        { type: 'nom' },
        { type: 'date' },
        { type: 'heure' },
        { type: 'chef' }
    ],
    separateur: '_',
    plusieurs: 'agreger'
};

const nettoyer = (v: string) =>
    v
        // eslint-disable-next-line no-control-regex
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
        .replace(/\s+/g, ' ')
        .trim();

/** Valide et normalise une configuration reçue du client */
export function normaliserFormat(brut: unknown): FormatFichier {
    const b = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>;
    if (!Array.isArray(b.blocs) || b.blocs.length < 1 || b.blocs.length > 12)
        throw badRequest('Le format doit comporter entre 1 et 12 blocs');
    const blocs: Bloc[] = b.blocs.map(x => {
        const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
        if (!TYPES_BLOC.includes(o.type as TypeBloc)) throw badRequest('Type de bloc inconnu');
        if (o.type !== 'texte') return { type: o.type as TypeBloc };
        const texte = nettoyer(String(o.texte ?? ''));
        if (!texte) throw badRequest('Un bloc de texte ne peut pas être vide');
        if (texte.length > 40) throw badRequest('Texte de bloc trop long (40 caractères au plus)');
        return { type: 'texte', texte };
    });
    const separateur = String(b.separateur ?? '_');
    if (!SEPARATEURS.includes(separateur)) throw badRequest('Séparateur non autorisé');
    const plusieurs = b.plusieurs === 'global' ? 'global' : 'agreger';
    return { blocs, separateur, plusieurs };
}

export async function lireFormat(): Promise<FormatFichier> {
    try {
        const stocke = await getSetting(CLE);
        return stocke ? normaliserFormat(JSON.parse(stocke)) : FORMAT_PAR_DEFAUT;
    } catch {
        return FORMAT_PAR_DEFAUT;
    }
}

export async function enregistrerFormat(brut: unknown): Promise<FormatFichier> {
    const f = normaliserFormat(brut);
    await setSetting(CLE, JSON.stringify(f));
    return f;
}

export interface ContexteNom {
    noms: string[];
    types: string[];
    trigrammes: string[];
    /** « AAAA-MM-JJ » et « HH:MM » à l'heure de Paris */
    jour: string;
    heure: string;
}

const instantParis = (d = new Date()) => ({
    jour: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(d),
    heure: new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Europe/Paris',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
    }).format(d)
});

function agreger(valeurs: string[], mode: FormatFichier['plusieurs']): string {
    const uniques = [...new Set(valeurs.map(nettoyer).filter(Boolean))];
    if (uniques.length <= 1) return uniques[0] ?? '';
    return mode === 'global' || uniques.length > MAX_AGREGE ? GLOBAL : uniques.join('-');
}

function valeurBloc(b: Bloc, c: ContexteNom, f: FormatFichier): string {
    switch (b.type) {
        case 'texte':
            return b.texte ?? '';
        case 'nom':
            return agreger(c.noms, f.plusieurs);
        case 'type':
            return agreger(c.types, f.plusieurs);
        case 'chef':
            return agreger(c.trigrammes, f.plusieurs);
        case 'date':
            return c.jour.split('-').reverse().join('');
        case 'heure':
            return c.heure.replace(':', '');
    }
}

const finaliser = (base: string) => `${(nettoyer(base).replace(/\.+$/, '').slice(0, 150) || 'RIDA').trim()}.xlsx`;

/** Nom du classeur (extension .xlsx comprise), les blocs vides étant omis */
export function construireNom(f: FormatFichier, c: ContexteNom): string {
    const parts = f.blocs.map(b => valeurBloc(b, c, f)).filter(Boolean);
    return finaliser(parts.join(f.separateur));
}

/** Motif reconnaissant les anciennes versions du même classeur (date et heure quelconques) */
export function motifNom(f: FormatFichier, c: ContexteNom): RegExp {
    const echap = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = f.blocs
        .map(b => (b.type === 'date' ? '\\d{8}' : b.type === 'heure' ? '\\d{4}' : echap(valeurBloc(b, c, f))))
        .filter(Boolean);
    return new RegExp(`^${parts.join(echap(f.separateur))}\\.xlsx$`);
}

export async function contexteRidas(ridaIds: number[], quand = new Date()): Promise<ContexteNom> {
    const ridas = await prisma.rida.findMany({
        where: { id: { in: ridaIds } },
        orderBy: { nom: 'asc' },
        select: { nom: true, type: true, chef_projet_id: true }
    });
    const chefs = await prisma.user.findMany({
        where: { id: { in: ridas.map(r => r.chef_projet_id).filter((x): x is number => x !== null) } },
        select: { id: true, trigramme: true }
    });
    const tri = new Map(chefs.map(u => [u.id, u.trigramme ?? '']));
    return {
        noms: ridas.map(r => r.nom),
        types: ridas.map(r => LIBELLE_TYPE[r.type] ?? r.type),
        trigrammes: ridas.map(r => (r.chef_projet_id !== null ? (tri.get(r.chef_projet_id) ?? '') : '')),
        ...instantParis(quand)
    };
}

export async function nomFichierExport(ridaIds: number[]): Promise<string> {
    return construireNom(await lireFormat(), await contexteRidas(ridaIds));
}

/** Exemples pour la fenêtre de paramétrage : un RIDA, puis plusieurs (premiers RIDA de la base) */
export async function apercuFormat(brut: unknown) {
    const f = normaliserFormat(brut);
    const ridas = await prisma.rida.findMany({ orderBy: { nom: 'asc' }, take: 3, select: { id: true } });
    const ids = ridas.map(r => r.id);
    const un = ids.length ? await contexteRidas(ids.slice(0, 1)) : null;
    const plusieurs = ids.length > 1 ? await contexteRidas(ids) : null;
    const exemple: ContexteNom = un ?? {
        noms: ['49_Angers'],
        types: ['SAMU'],
        trigrammes: ['ABC'],
        ...instantParis()
    };
    return {
        un: construireNom(f, exemple),
        plusieurs: construireNom(
            f,
            plusieurs ?? { ...exemple, noms: ['49_Angers', '22_Saint-Brieuc'], trigrammes: ['ABC', 'DEF'] }
        )
    };
}
