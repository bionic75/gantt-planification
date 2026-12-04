// RIDA : fonctions pures de l'écran (dates, couleurs, tri, synthèse)
import type { LigneRida, Rida } from '@/api/rida';

/** Statuts après lesquels une ligne n'est plus à traiter (comme le serveur) */
export const STATUTS_FERMES = ['Clos', 'Annulé'];

/** AAAA-MM-JJ → jj/mm/aaaa ; vide si absente */
export function dateFr(iso: string | null | undefined): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** « 2026-12-04 09:12:00 » → jj/mm/aaaa */
export const dateHeureFr = (v: string | null | undefined) => dateFr((v ?? '').slice(0, 10));

/** Ligne en retard : date cible passée, statut ni Clos ni Annulé (aujourd'hui : AAAA-MM-JJ) */
export const enRetard = (l: Pick<LigneRida, 'date_cible' | 'statut'>, aujourdhui: string) =>
    !!l.date_cible && l.date_cible < aujourdhui && !STATUTS_FERMES.includes(l.statut);

/** Classe de la ligne : type, annulé */
export function classeLigne(l: Pick<LigneRida, 'type' | 'statut'>): string {
    if (l.statut === 'Annulé') return 'rida-ligne--annule';
    if (l.type === 'Décision') return 'rida-ligne--decision';
    if (l.type === 'Information') return 'rida-ligne--information';
    return '';
}

export const GROUPES: Array<{ cle: Rida['statut']; titre: string }> = [
    { cle: 'actif', titre: 'En cours' },
    { cle: 'transverse', titre: 'Transverses' },
    { cle: 'historique', titre: 'Historiques' }
];

/** Date du jour AAAA-MM-JJ (fuseau de Paris) */
export const aujourdhui = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
