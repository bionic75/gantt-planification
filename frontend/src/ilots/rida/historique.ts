// RIDA › historique d'une ligne : libellés et mise en forme des valeurs avant/après
import { dateFr } from './calculs';
import type { ChangementHistorique } from '@/api/rida';

export const LIBELLES_CHAMPS: Record<string, string> = {
    diffusable: 'À diffuser',
    origine: 'Origine',
    origine_detail: "Détail de l'origine",
    type: 'Type',
    thematique: 'Thématique',
    description: 'Description',
    date_ouverture: 'Ouverture',
    date_cible: 'Cible',
    date_cloture: 'Clôture',
    statut: 'Statut',
    priorite: 'Priorité',
    porteur: 'Porteur',
    notes_internes_ans: 'Notes internes ANS (privé)'
};

export const LIBELLES_ACTIONS: Record<string, string> = {
    creation: 'Création',
    modification: 'Modification',
    import: "Mise à jour par l'import",
    annulation: 'Annulation'
};

const MAX = 90;

/** Valeur lisible : « (vide) », Oui/Non, date française, texte long tronqué */
export function valeurHistorique(champ: string, v: ChangementHistorique['avant']): string {
    if (v === null || v === undefined || v === '') return '(vide)';
    if (champ === 'diffusable') return Number(v) ? 'Oui' : 'Non';
    const s = String(v);
    if (/^date_/.test(champ) && /^\d{4}-\d{2}-\d{2}$/.test(s)) return dateFr(s);
    return s.length > MAX ? `${s.slice(0, MAX)}…` : s;
}

/** « 2026-12-04 09:12:00 » → « 04/12/2026 09:12 » */
export function horodatageFr(v: string | null | undefined): string {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(v ?? '');
    return m ? `${dateFr(m[1]!)} ${m[2]}` : dateFr((v ?? '').slice(0, 10));
}
