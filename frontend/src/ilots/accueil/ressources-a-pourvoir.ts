// Accueil : activités à ressources dont le nombre d'experts affectés est inférieur à la cible, d'aujourd'hui à +3 mois
import { debutMoisDecale, LIBELLES_ETAPES, type Deploiement } from './deploiements';

/** Activités suivies (visite métier, test des prérequis, VFT, formation « utilisateurs », accompagnement) */
export const ETAPES_A_POURVOIR = [
    'visite_metier',
    'test_prerequis',
    'vft',
    'formation_utilisateurs',
    'accompagnement'
] as const;

const LIBELLES: Record<string, string> = {
    ...LIBELLES_ETAPES,
    formation_utilisateurs: 'Formation « Utilisateurs »',
    test_prerequis: 'Test des prérequis',
    accompagnement: 'Accompagnement post démarrage'
};

export interface RessourceAPourvoir {
    id: number;
    samu: string;
    /** Chef de projet du SAMU (vide si non renseigné) */
    chef: string;
    cle: string;
    libelle: string;
    debut: string;
    fin: string;
    /** Ressources affectées à l'étape, cible par jour, et écart (comme « 1/4 » du planning) */
    affectees: number;
    cible: number;
    manque: number;
}

/** Date + n mois (jour conservé, ramené en fin de mois si besoin) */
function plusMois(cle: string, n: number): string {
    const debut = debutMoisDecale(cle, n);
    const [a, m] = debut.split('-').map(Number);
    const dernier = new Date(Date.UTC(a ?? 1970, m ?? 1, 0)).getUTCDate();
    return `${debut.slice(0, 8)}${String(Math.min(Number(cle.slice(8, 10)), dernier)).padStart(2, '0')}`;
}

/** Périodes à ressources touchant [aujourd'hui, aujourd'hui + mois] et incomplètes, triées par date de début puis SAMU */
export function ressourcesAPourvoir(deploiements: Deploiement[], aujourdhui: string, mois = 3): RessourceAPourvoir[] {
    const limite = plusMois(aujourdhui, mois);
    const lignes: RessourceAPourvoir[] = [];
    for (const d of deploiements) {
        for (const cle of ETAPES_A_POURVOIR) {
            const affectees = new Set(d.assignments?.[cle] ?? []).size;
            for (const p of d.periods?.[cle] ?? []) {
                const cible = Number(p.needed) || 0;
                if (cible <= 0 || affectees >= cible) continue;
                if (p.end < aujourdhui || p.start > limite) continue;
                lignes.push({
                    id: d.id,
                    samu: d.samu_name,
                    chef: d.chef_projet_nom ?? '',
                    cle,
                    libelle: LIBELLES[cle] ?? cle,
                    debut: p.start,
                    fin: p.end,
                    affectees,
                    cible,
                    manque: cible - affectees
                });
            }
        }
    }
    return lignes.sort(
        (a, b) => a.debut.localeCompare(b.debut) || a.samu.localeCompare(b.samu, 'fr', { numeric: true })
    );
}

export type TriPourvoir = 'date' | 'samu' | 'chef';

/** Tri d'affichage : par date (ordre de base), par nom de SAMU ou par chef de projet (sans chef en dernier) */
export function trierAPourvoir(lignes: RessourceAPourvoir[], tri: TriPourvoir): RessourceAPourvoir[] {
    const nom = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
    const dates = (a: RessourceAPourvoir, b: RessourceAPourvoir) => a.debut.localeCompare(b.debut);
    if (tri === 'samu') return [...lignes].sort((a, b) => nom(a.samu, b.samu) || dates(a, b));
    if (tri === 'chef') {
        return [...lignes].sort((a, b) => {
            if (!a.chef !== !b.chef) return a.chef ? -1 : 1;
            return nom(a.chef, b.chef) || nom(a.samu, b.samu) || dates(a, b);
        });
    }
    return lignes;
}
