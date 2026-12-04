// RIDA › vue consolidée : synthèse des RIDA actifs par chef de projet et état de la synchronisation ASANA
import type { Rida } from '@/api/rida';

export interface LigneConsolidee {
    chef: string;
    nbRida: number;
    ouvertes: number;
    enRetard: number;
    aDiffuser: number;
    derniereMaj: string | null;
    asanaAEnvoyer: number;
    asanaErreurs: number;
}

export const SANS_CHEF = '(sans chef de projet)';

/** Un groupe par chef de projet (les RIDA historiques sont exclus), triés par nombre de retards puis par nom */
export function consoliderParChef(ridas: Rida[]): LigneConsolidee[] {
    const groupes = new Map<string, LigneConsolidee>();
    for (const r of ridas) {
        if (r.statut === 'historique') continue;
        const chef = r.chef_projet_nom || SANS_CHEF;
        const g = groupes.get(chef) ?? {
            chef,
            nbRida: 0,
            ouvertes: 0,
            enRetard: 0,
            aDiffuser: 0,
            derniereMaj: null,
            asanaAEnvoyer: 0,
            asanaErreurs: 0
        };
        g.nbRida++;
        g.ouvertes += r.nb_ouvertes;
        g.enRetard += r.nb_en_retard;
        g.aDiffuser += r.nb_a_diffuser;
        if (r.derniere_maj && (!g.derniereMaj || r.derniere_maj > g.derniereMaj)) g.derniereMaj = r.derniere_maj;
        g.asanaAEnvoyer += r.asana_a_envoyer;
        g.asanaErreurs += r.asana_erreurs;
        groupes.set(chef, g);
    }
    return [...groupes.values()].sort((a, b) => b.enRetard - a.enRetard || a.chef.localeCompare(b.chef, 'fr'));
}

export type EtatAsana = 'sans-projet' | 'jamais' | 'erreurs' | 'a-envoyer' | 'a-jour';

/** État de la synchronisation ASANA d'un RIDA, pour la liste */
export function etatAsana(
    r: Pick<
        Rida,
        'asana_project_url' | 'asana_project_gid' | 'asana_derniere_synchro' | 'asana_erreurs' | 'asana_a_envoyer'
    >
): EtatAsana {
    if (!r.asana_project_url && !r.asana_project_gid) return 'sans-projet';
    if (!r.asana_derniere_synchro) return 'jamais';
    if (r.asana_erreurs) return 'erreurs';
    return r.asana_a_envoyer ? 'a-envoyer' : 'a-jour';
}

export const LIBELLE_ETAT: Record<EtatAsana, string> = {
    'sans-projet': 'Pas de projet ASANA',
    jamais: 'Jamais synchronisé',
    erreurs: 'Erreurs au dernier envoi',
    'a-envoyer': 'Lignes à envoyer',
    'a-jour': 'À jour'
};
