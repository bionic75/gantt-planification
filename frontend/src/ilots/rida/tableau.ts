// RIDA › tableau avancé : colonnes, filtres, recherche, tri multi-colonnes, règles de mise en forme, synthèse.
// Fonctions pures (aucun accès réseau) pour pouvoir les tester.
import type { CSSProperties } from 'vue';
import type { LigneRida, RegleFormat } from '@/api/rida';
import { enRetard, STATUTS_FERMES } from './calculs';

export type CleColonne =
    | 'numero'
    | 'diffusable'
    | 'origine'
    | 'type'
    | 'thematique'
    | 'description'
    | 'date_ouverture'
    | 'date_cible'
    | 'date_cloture'
    | 'statut'
    | 'priorite'
    | 'porteur'
    | 'notes_internes_ans';

export interface DefColonne {
    cle: CleColonne;
    titre: string;
    largeur: number;
    /** Valeurs triées comme des nombres (numero) ou des dates (texte AAAA-MM-JJ) : l'ordre alphabétique suffit */
    tri: 'texte' | 'nombre';
}

export const COLONNES: DefColonne[] = [
    { cle: 'numero', titre: 'N°', largeur: 56, tri: 'nombre' },
    { cle: 'diffusable', titre: 'Dif.', largeur: 48, tri: 'nombre' },
    { cle: 'origine', titre: 'Origine', largeur: 110, tri: 'texte' },
    { cle: 'type', titre: 'Type', largeur: 110, tri: 'texte' },
    { cle: 'thematique', titre: 'Thématique', largeur: 150, tri: 'texte' },
    { cle: 'description', titre: 'Description', largeur: 360, tri: 'texte' },
    { cle: 'date_ouverture', titre: 'Ouverture', largeur: 120, tri: 'texte' },
    { cle: 'date_cible', titre: 'Cible', largeur: 120, tri: 'texte' },
    { cle: 'date_cloture', titre: 'Clôture', largeur: 120, tri: 'texte' },
    { cle: 'statut', titre: 'Statut', largeur: 110, tri: 'texte' },
    { cle: 'priorite', titre: 'Priorité', largeur: 100, tri: 'texte' },
    { cle: 'porteur', titre: 'Porteur', largeur: 130, tri: 'texte' },
    { cle: 'notes_internes_ans', titre: 'Notes ANS (privé)', largeur: 220, tri: 'texte' }
];

const CLES = COLONNES.map(c => c.cle);
export const defColonne = (cle: string) => COLONNES.find(c => c.cle === cle);

/** Champs sur lesquels on filtre par liste de valeurs */
export const CHAMPS_FILTRE = ['statut', 'type', 'thematique', 'priorite', 'origine', 'porteur'] as const;
export type ChampFiltre = (typeof CHAMPS_FILTRE)[number];

export interface Tri {
    champ: CleColonne;
    sens: 'asc' | 'desc';
}

export interface ColonneVue {
    cle: CleColonne;
    visible: boolean;
    largeur: number;
}

/** Ce qu'une vue enregistrée mémorise : filtres, tri, colonnes visibles (ordre et largeurs compris) */
export interface ConfigVue {
    recherche: string;
    filtres: Partial<Record<ChampFiltre, string[]>>;
    /** Seulement les lignes en retard */
    retard: boolean;
    /** Seulement les lignes « À diffuser » */
    diffusable: boolean;
    /** Masquer les lignes Clos et Annulé */
    masquerFermees: boolean;
    tri: Tri[];
    colonnes: ColonneVue[];
    /** Thème choisi pour cette vue (null : celui du RIDA, sinon le thème par défaut) */
    themeId: number | null;
}

export const configParDefaut = (): ConfigVue => ({
    recherche: '',
    filtres: {},
    retard: false,
    diffusable: false,
    masquerFermees: false,
    tri: [],
    colonnes: COLONNES.map(c => ({ cle: c.cle, visible: true, largeur: c.largeur })),
    themeId: null
});

export type RaccourciSynthese =
    { type: 'retard' } | { type: 'diffusable' } | { type: 'valeur'; champ: ChampFiltre; valeur: string };

/** Valeur choisie par un raccourci de la synthèse quand elle porte sur un champ filtrable */
const valeurFiltre = (v: string) => (v === '(sans porteur)' || v === '(sans thématique)' ? '' : v);

/** Le raccourci est-il le seul filtre actif de la configuration ? */
export function raccourciActif(c: ConfigVue, r: RaccourciSynthese): boolean {
    const champs = Object.entries(c.filtres).filter(([, v]) => v?.length);
    if (r.type === 'retard') return c.retard && !c.diffusable && !c.masquerFermees && !champs.length;
    if (r.type === 'diffusable') return c.diffusable && !c.retard && !c.masquerFermees && !champs.length;
    const v = c.filtres[r.champ];
    return (
        !c.retard &&
        !c.diffusable &&
        !c.masquerFermees &&
        champs.length === 1 &&
        v?.length === 1 &&
        v[0] === valeurFiltre(r.valeur)
    );
}

/** Un seul filtre à la fois depuis la synthèse : le raccourci remplace les autres filtres ; un second clic le retire */
export function appliquerRaccourciSynthese(c: ConfigVue, r: RaccourciSynthese): ConfigVue {
    const vierge: ConfigVue = { ...c, filtres: {}, retard: false, diffusable: false, masquerFermees: false };
    if (raccourciActif(c, r)) return vierge;
    if (r.type === 'retard') return { ...vierge, retard: true };
    if (r.type === 'diffusable') return { ...vierge, diffusable: true };
    return { ...vierge, filtres: { [r.champ]: [valeurFiltre(r.valeur)] } };
}

/** Reconstruit une configuration complète depuis ce qui est stocké (vue ancienne, champ inconnu, valeur douteuse) */
export function normaliserConfig(brut: unknown): ConfigVue {
    const base = configParDefaut();
    if (!brut || typeof brut !== 'object') return base;
    const b = brut as {
        recherche?: unknown;
        filtres?: Record<string, unknown>;
        retard?: unknown;
        diffusable?: unknown;
        masquerFermees?: unknown;
        themeId?: unknown;
        tri?: Array<{ champ?: unknown; sens?: unknown } | null>;
        colonnes?: Array<{ cle?: unknown; visible?: unknown; largeur?: unknown } | null>;
    };
    const filtres: ConfigVue['filtres'] = {};
    for (const champ of CHAMPS_FILTRE) {
        const v = b.filtres?.[champ];
        if (Array.isArray(v) && v.length) filtres[champ] = v.map(String);
    }
    const tri: Tri[] = [];
    if (Array.isArray(b.tri))
        for (const t of b.tri)
            if (CLES.includes(t?.champ as CleColonne) && (t?.sens === 'asc' || t?.sens === 'desc'))
                tri.push({ champ: t?.champ as CleColonne, sens: t.sens });
    const vues: ColonneVue[] = [];
    if (Array.isArray(b.colonnes))
        for (const c of b.colonnes) {
            const cle = c?.cle as CleColonne;
            if (!CLES.includes(cle) || vues.some(v => v.cle === cle)) continue;
            const largeur = Number(c?.largeur);
            vues.push({
                cle,
                visible: c?.visible !== false,
                largeur:
                    Number.isFinite(largeur) && largeur >= 40 && largeur <= 1200
                        ? largeur
                        : (defColonne(cle)?.largeur ?? 120)
            });
        }
    // Colonnes absentes de la vue (ajoutées depuis) : à la fin, visibles
    for (const c of base.colonnes) if (!vues.some(v => v.cle === c.cle)) vues.push(c);
    return {
        recherche: typeof b.recherche === 'string' ? b.recherche : '',
        filtres,
        retard: b.retard === true,
        diffusable: b.diffusable === true,
        masquerFermees: b.masquerFermees === true,
        tri,
        themeId: Number.isInteger(b.themeId) && (b.themeId as number) > 0 ? (b.themeId as number) : null,
        colonnes: vues
    };
}

/** Vrai quand la configuration restreint ou réordonne les lignes (le glisser-déposer n'a plus de sens) */
export const filtreActif = (c: ConfigVue) =>
    !!c.recherche.trim() || Object.keys(c.filtres).length > 0 || c.retard || c.diffusable || c.masquerFermees;

const sansAccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const TEXTE_RECHERCHE: Array<keyof LigneRida> = [
    'description',
    'origine',
    'origine_detail',
    'thematique',
    'porteur',
    'type',
    'statut',
    'priorite',
    'notes_internes_ans'
];

/** Tous les mots de la recherche doivent se trouver (sans accent ni casse) dans la ligne ou son numéro */
export function correspondRecherche(l: LigneRida, recherche: string): boolean {
    const mots = sansAccent(recherche).split(/\s+/).filter(Boolean);
    if (!mots.length) return true;
    const texte = sansAccent([`${l.numero}`, ...TEXTE_RECHERCHE.map(k => String(l[k] ?? ''))].join(' \n '));
    return mots.every(m => texte.includes(m));
}

/** Porteur composé (« ANS/ES ») : le filtre porte sur chacun des porteurs */
const porteursDe = (l: Pick<LigneRida, 'porteur'>) =>
    l.porteur
        .split('/')
        .map(p => p.trim())
        .filter(Boolean);

export function filtrer(lignes: LigneRida[], c: ConfigVue, jour: string): LigneRida[] {
    return lignes.filter(l => {
        if (c.masquerFermees && STATUTS_FERMES.includes(l.statut)) return false;
        if (c.retard && !enRetard(l, jour)) return false;
        if (c.diffusable && !l.diffusable) return false;
        for (const champ of CHAMPS_FILTRE) {
            const choisies = c.filtres[champ];
            if (!choisies?.length) continue;
            const valeurs = champ === 'porteur' ? porteursDe(l) : [l[champ]];
            if (!(valeurs.length ? valeurs : ['']).some(v => choisies.includes(v))) return false;
        }
        return correspondRecherche(l, c.recherche);
    });
}

const collateur = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

/** Priorités classées par importance et non par ordre alphabétique */
const RANG_PRIORITE: Record<string, number> = { faible: 1, moyenne: 2, haute: 3 };
const valeurTri = (l: LigneRida, champ: CleColonne) => {
    const v = (l as unknown as Record<string, string | number | null>)[champ];
    return champ === 'priorite' ? (RANG_PRIORITE[String(v).toLowerCase()] ?? v) : v;
};

/** Tri multi-colonnes stable ; les valeurs vides passent toujours en dernier */
export function trier(lignes: LigneRida[], tri: Tri[]): LigneRida[] {
    if (!tri.length) return lignes;
    return lignes
        .map((l, i) => ({ l, i }))
        .sort((a, b) => {
            for (const t of tri) {
                const va = valeurTri(a.l, t.champ);
                const vb = valeurTri(b.l, t.champ);
                const videA = va === null || va === '' || va === undefined;
                const videB = vb === null || vb === '' || vb === undefined;
                if (videA !== videB) return videA ? 1 : -1;
                if (videA && videB) continue;
                const c =
                    typeof va === 'number' && typeof vb === 'number'
                        ? va - vb
                        : collateur.compare(String(va), String(vb));
                if (c) return t.sens === 'asc' ? c : -c;
            }
            return a.i - b.i;
        })
        .map(x => x.l);
}

/** Clic sur un en-tête : la colonne s'ajoute après les critères déjà posés (croissant) ; nouveaux clics : décroissant,
 *  puis retrait. Le rang des autres critères ne change pas. */
export function basculerTri(tri: Tri[], champ: CleColonne): Tri[] {
    const actuel = tri.find(t => t.champ === champ);
    if (!actuel) return [...tri, { champ, sens: 'asc' }];
    if (actuel.sens === 'desc') return tri.filter(t => t.champ !== champ);
    return tri.map(t => (t.champ === champ ? { champ, sens: 'desc' } : t));
}

// ---------- Règles de mise en forme conditionnelle ----------

export type StyleRegle = CSSProperties;

export interface ResultatRegles {
    ligne: StyleRegle;
    cellules: Partial<Record<CleColonne, StyleRegle>>;
}

/** Colonne colorée par une règle de cellule : celle du champ testé (« en retard » colore la date cible) */
const colonneDeRegle = (champ: string): CleColonne | null =>
    champ === 'en_retard' ? 'date_cible' : CLES.includes(champ as CleColonne) ? (champ as CleColonne) : null;

function valeurChamp(l: LigneRida, champ: string, jour: string): string {
    if (champ === 'en_retard') return enRetard(l, jour) ? '1' : '';
    if (champ === 'diffusable') return l.diffusable ? '1' : '';
    return String((l as unknown as Record<string, unknown>)[champ] ?? '');
}

export function conditionRemplie(l: LigneRida, r: RegleFormat, jour: string): boolean {
    const v = valeurChamp(l, r.champ, jour);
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
            return v !== '';
        case 'vrai':
            return v !== '';
        default:
            return false;
    }
}

const styleDe = (r: RegleFormat): StyleRegle => ({
    ...(r.couleur_texte ? { color: r.couleur_texte } : {}),
    ...(r.couleur_fond ? { background: r.couleur_fond } : {}),
    ...(r.barre ? { textDecoration: 'line-through' } : {}),
    ...(r.gras ? { fontWeight: '700' } : {})
});

/** Règles dans l'ordre : une règle plus bas dans la liste l'emporte sur les précédentes, propriété par propriété */
export function appliquerRegles(l: LigneRida, regles: RegleFormat[], jour: string): ResultatRegles {
    const res: ResultatRegles = { ligne: {}, cellules: {} };
    for (const r of regles) {
        if (!r.actif || !conditionRemplie(l, r, jour)) continue;
        if (r.cible === 'ligne') Object.assign(res.ligne, styleDe(r));
        else {
            const col = colonneDeRegle(r.champ);
            if (col) res.cellules[col] = { ...res.cellules[col], ...styleDe(r) };
        }
    }
    return res;
}

// ---------- Synthèse (tableau de bord d'un RIDA) ----------

export interface Synthese {
    total: number;
    ouvertes: number;
    enRetard: number;
    aDiffuser: number;
    parStatut: Array<{ valeur: string; nb: number }>;
    parPorteur: Array<{ valeur: string; nb: number }>;
    parThematique: Array<{ valeur: string; nb: number }>;
    echeances: Array<{ id: number; numero: number; description: string; date_cible: string; porteur: string }>;
}

function compter(valeurs: string[], vide: string): Array<{ valeur: string; nb: number }> {
    const m = new Map<string, number>();
    for (const v of valeurs) m.set(v || vide, (m.get(v || vide) ?? 0) + 1);
    return [...m.entries()]
        .map(([valeur, nb]) => ({ valeur, nb }))
        .sort((a, b) => b.nb - a.nb || collateur.compare(a.valeur, b.valeur));
}

export function synthese(lignes: LigneRida[], jour: string, nbEcheances = 5): Synthese {
    const ouvertes = lignes.filter(l => !STATUTS_FERMES.includes(l.statut));
    return {
        total: lignes.length,
        ouvertes: ouvertes.length,
        enRetard: lignes.filter(l => enRetard(l, jour)).length,
        aDiffuser: ouvertes.filter(l => l.diffusable).length,
        parStatut: compter(
            lignes.map(l => l.statut),
            '—'
        ),
        // Actions ouvertes seulement : c'est la charge restante de chacun
        parPorteur: compter(
            ouvertes.flatMap(l => (porteursDe(l).length ? porteursDe(l) : [''])),
            '(sans porteur)'
        ),
        parThematique: compter(
            ouvertes.map(l => l.thematique),
            '(sans thématique)'
        ),
        echeances: ouvertes
            .filter((l): l is LigneRida & { date_cible: string } => !!l.date_cible && l.date_cible >= jour)
            .sort((a, b) => (a.date_cible < b.date_cible ? -1 : a.date_cible > b.date_cible ? 1 : a.numero - b.numero))
            .slice(0, nbEcheances)
            .map(l => ({
                id: l.id,
                numero: l.numero,
                description: l.description,
                date_cible: l.date_cible,
                porteur: l.porteur
            }))
    };
}

// ---------- Mentions dans un texte (même motif que le serveur) ----------

const MENTION = /@([\p{L}\p{N}_-]+(?:\s[A-Z]{2,}(?![\p{L}]))?)/gu;

/** Texte découpé en morceaux simples et mentions, pour l'afficher sans HTML injecté */
export function decouperMentions(texte: string): Array<{ texte: string; mention: boolean }> {
    const morceaux: Array<{ texte: string; mention: boolean }> = [];
    let curseur = 0;
    for (const m of texte.matchAll(MENTION)) {
        const debut = m.index ?? 0;
        if (debut > curseur) morceaux.push({ texte: texte.slice(curseur, debut), mention: false });
        morceaux.push({ texte: m[0], mention: true });
        curseur = debut + m[0].length;
    }
    if (curseur < texte.length) morceaux.push({ texte: texte.slice(curseur), mention: false });
    return morceaux;
}
