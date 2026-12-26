// Aide à l'affectation › Planning des déploiements : ressources nécessaires par activité, modifiables par le chef de
// projet du déploiement (VFT, test des prérequis, formation « utilisateurs », accompagnement, visite métier)
import type { Deploiement, PeriodeEtape } from '@/api/affectation';

/** Activités dont le chef de projet fixe le nombre de ressources, dans l'ordre de la fenêtre */
export const ACTIVITES_RESSOURCES = [
    'vft',
    'test_prerequis',
    'formation_utilisateurs',
    'accompagnement',
    'visite_metier'
] as const;

export const RESSOURCES_MIN = 1;
export const RESSOURCES_MAX = 10;

/** Ligne de la fenêtre : valeur enregistrée et valeur saisie (texte) */
export interface LigneRessources {
    cle: string;
    /** Période définie pour l'activité sur ce déploiement (sans elle, le nombre se saisit quand même) */
    avecPeriode: boolean;
    actuel: number | null;
    saisie: string | number;
}

const periode = (d: Deploiement, cle: string): PeriodeEtape | undefined => d.periods?.[cle]?.[0];

/** Lignes de la fenêtre pour un déploiement */
export function lignesRessources(d: Deploiement): LigneRessources[] {
    return ACTIVITES_RESSOURCES.map(cle => {
        const p = periode(d, cle);
        const actuel = p?.needed ?? d.besoins_sans_dates?.[cle] ?? null;
        return { cle, avecPeriode: !!p, actuel, saisie: actuel ? String(actuel) : '' };
    });
}

/** Texte d'une saisie : un champ numérique renvoie un nombre (ou une chaîne vide) à v-model */
const texte = (saisie: string | number | null | undefined) => String(saisie ?? '').trim();

/** Nombre saisi valide (entier de 1 à 10) */
export const nombreValide = (saisie: string | number | null | undefined) => {
    const t = texte(saisie);
    const n = Number(t);
    return t !== '' && Number.isInteger(n) && n >= RESSOURCES_MIN && n <= RESSOURCES_MAX;
};

/** Corps de la demande : activités dont le nombre change ; null si une saisie est invalide */
export function changements(lignes: LigneRessources[]): Record<string, number> | null {
    const out: Record<string, number> = {};
    for (const l of lignes) {
        // Sans dates, le nombre est facultatif (laissé vide : rien n'est enregistré)
        if (!l.avecPeriode && texte(l.saisie) === '') continue;
        if (!nombreValide(l.saisie)) return null;
        if (Number(l.saisie) !== l.actuel) out[l.cle] = Number(l.saisie);
    }
    return out;
}

/** Activités dont le nombre baisse : des experts affectés en surnombre seront retirés */
export const reductions = (lignes: LigneRessources[]) =>
    lignes.filter(l => l.actuel !== null && nombreValide(l.saisie) && Number(l.saisie) < l.actuel).map(l => l.cle);
