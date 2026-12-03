// Invitations Outlook des affectations : comparaison des blocs de rendez-vous déjà envoyés (mémorisés) aux changements
// en attente, pour décider quoi envoyer à l'expert : nouveau rendez-vous, mise à jour du même rendez-vous, annulation.
import { checkContiguous, groupContiguousAssignments } from '../../lib/ics.ts';

export interface Creneau {
    date: string;
    period: string;
}

/** Bloc de demi-journées contiguës déjà invité (un rendez-vous Outlook) */
export interface BlocMemorise {
    id: number;
    slots: Creneau[];
    activityCode: string;
    activity: string;
    location: string;
}

/** Changement d'une demi-journée, tel que la fenêtre des invitations l'envoie (sans type : nouvelle) */
export interface Changement extends Creneau {
    actionType?: 'new' | 'modified' | 'deleted';
    activityCode: string;
    activity: string;
    location: string;
    oldActivityCode?: string | null;
    oldActivity?: string | null;
    oldLocation?: string | null;
}

export interface Groupe {
    activity: string;
    activityCode: string;
    location: string;
    slots: Creneau[];
}

export type ActionInvitation =
    /** Rendez-vous à créer */
    | { type: 'nouveau'; groupe: Groupe }
    /** Même rendez-vous (même identifiant), contenu modifié */
    | { type: 'mise_a_jour'; blocId: number; groupe: Groupe }
    /** Rendez-vous à retirer de l'agenda */
    | { type: 'annulation'; blocId: number }
    /** Demi-journée retirée ou modifiée qui n'appartient à aucun bloc mémorisé (invitation antérieure) */
    | { type: 'annulation_ancienne'; creneau: Changement };

const cle = (c: Creneau) => `${c.date}${c.period}`;
const lieu = (l: string | null | undefined) => (l && l !== '-' ? l : '');

/**
 * Actions à mener pour un expert. Seuls les blocs touchés par un changement sont recalculés : leurs demi-journées
 * restantes et les demi-journées ajoutées sont regroupées (contiguïté, activité, lieu), chaque groupe reprend le bloc
 * d'origine dont il est le plus proche (même activité d'abord, puis le plus de demi-journées en commun).
 */
export function planifierInvitations(blocs: BlocMemorise[], changements: Changement[]): ActionInvitation[] {
    const actions: ActionInvitation[] = [];
    const blocDe = new Map<string, BlocMemorise>();
    for (const b of blocs) for (const s of b.slots) blocDe.set(cle(s), b);

    const touches = new Map<number, { bloc: BlocMemorise; restantes: Map<string, Creneau> }>();
    const toucher = (b: BlocMemorise) => {
        let t = touches.get(b.id);
        if (!t) {
            t = { bloc: b, restantes: new Map(b.slots.map(s => [cle(s), s])) };
            touches.set(b.id, t);
        }
        return t;
    };
    const ajouts = new Map<string, Changement>();

    for (const c of changements) {
        const type = c.actionType ?? 'new';
        const k = cle(c);
        const bloc = blocDe.get(k);
        if (type === 'deleted' || type === 'modified') {
            if (bloc) toucher(bloc).restantes.delete(k);
            else actions.push({ type: 'annulation_ancienne', creneau: c });
        }
        if (type === 'new' || type === 'modified') {
            if (type === 'new' && bloc) {
                const identique = bloc.activityCode === c.activityCode && lieu(bloc.location) === lieu(c.location);
                if (identique) continue;
                toucher(bloc).restantes.delete(k);
            }
            ajouts.set(k, c);
        }
    }
    // Une demi-journée ajoutée à la suite (ou en amont) d'un bloc de même activité et de même lieu le prolonge
    for (const c of ajouts.values()) {
        for (const bloc of blocs) {
            if (bloc.activityCode !== c.activityCode || lieu(bloc.location) !== lieu(c.location)) continue;
            const voisin = bloc.slots.some(
                s =>
                    checkContiguous(s.date, s.period, c.date, c.period) ||
                    checkContiguous(c.date, c.period, s.date, s.period)
            );
            if (voisin) toucher(bloc);
        }
    }
    if (touches.size === 0 && ajouts.size === 0) return actions;

    const elements: Array<
        Creneau & { activity: string; activityCode: string; location: string; [k: string]: unknown }
    > = [];
    for (const { bloc, restantes } of touches.values()) {
        for (const s of restantes.values()) {
            elements.push({
                date: s.date,
                period: s.period,
                activity: bloc.activity,
                activityCode: bloc.activityCode,
                location: bloc.location
            });
        }
    }
    for (const c of ajouts.values()) {
        elements.push({
            date: c.date,
            period: c.period,
            activity: c.activity,
            activityCode: c.activityCode,
            location: c.location
        });
    }
    const groupes: Groupe[] = groupContiguousAssignments(elements).map(g => ({
        activity: String(g.activity ?? ''),
        activityCode: String(g.activityCode ?? ''),
        location: String(g.location ?? ''),
        slots: g.slots.map(s => ({ date: s.date, period: s.period }))
    }));

    // Appariement groupe / bloc d'origine : même activité et même lieu d'abord, puis le plus de demi-journées communes
    const paires: Array<{ groupe: number; bloc: BlocMemorise; meme: boolean; commun: number }> = [];
    groupes.forEach((g, i) => {
        for (const { bloc } of touches.values()) {
            const origine = new Set(bloc.slots.map(cle));
            const commun = g.slots.filter(s => origine.has(cle(s))).length;
            if (commun === 0) continue;
            const meme = bloc.activityCode === g.activityCode && lieu(bloc.location) === lieu(g.location);
            paires.push({ groupe: i, bloc, meme, commun });
        }
    });
    paires.sort((a, b) => Number(b.meme) - Number(a.meme) || b.commun - a.commun || a.groupe - b.groupe);
    const blocDuGroupe = new Map<number, BlocMemorise>();
    const blocsPris = new Set<number>();
    for (const p of paires) {
        if (blocDuGroupe.has(p.groupe) || blocsPris.has(p.bloc.id)) continue;
        blocDuGroupe.set(p.groupe, p.bloc);
        blocsPris.add(p.bloc.id);
    }

    groupes.forEach((groupe, i) => {
        const bloc = blocDuGroupe.get(i);
        if (!bloc) {
            actions.push({ type: 'nouveau', groupe });
            return;
        }
        const memes =
            bloc.activityCode === groupe.activityCode &&
            lieu(bloc.location) === lieu(groupe.location) &&
            bloc.slots.length === groupe.slots.length &&
            bloc.slots.every(s => groupe.slots.some(g => cle(g) === cle(s)));
        if (!memes) actions.push({ type: 'mise_a_jour', blocId: bloc.id, groupe });
    });
    for (const { bloc } of touches.values()) {
        if (!blocsPris.has(bloc.id)) actions.push({ type: 'annulation', blocId: bloc.id });
    }
    return actions;
}
