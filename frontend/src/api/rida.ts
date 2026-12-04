// RIDA (backend/src/modules/rida) : relevé d'informations, décisions et actions d'un projet de déploiement
import { api } from '@/api/client';

export interface Rida {
    id: number;
    nom: string;
    type: 'samu' | 'transverse' | 'modele';
    projet_id: number | null;
    chef_projet_id: number | null;
    chef_projet_nom: string | null;
    statut: 'actif' | 'transverse' | 'historique';
    asana_project_url: string | null;
    nb_lignes: number;
    nb_ouvertes: number;
    nb_en_retard: number;
    nb_a_diffuser: number;
    derniere_maj: string | null;
}

export interface LigneRida {
    id: number;
    rida_id: number;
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
    en_retard?: boolean;
    updated_by: number | null;
    updated_at: string | null;
}

export type NatureReferentiel = 'origine' | 'type' | 'thematique' | 'statut' | 'priorite';

export interface ValeurReferentiel {
    id: number;
    nature: NatureReferentiel;
    valeur: string;
    couleur: string | null;
    ordre: number;
    actif: number;
}

export type Referentiels = Record<NatureReferentiel, ValeurReferentiel[]>;

export const apiRida = {
    parametres: () => api.get<{ actif: boolean }>('/rida/parametres'),
    activer: (actif: boolean) => api.put<{ actif: boolean }>('/rida/parametres', { actif }),
    liste: () => api.get<Rida[]>('/rida'),
    utilisateurs: () => api.get<Array<{ id: number; nom: string }>>('/rida/utilisateurs'),
    creer: (corps: Partial<Rida>) => api.post<{ id: number }>('/rida', corps),
    modifier: (id: number, corps: Partial<Rida>) => api.put<{ success: boolean }>(`/rida/${id}`, corps),
    supprimer: (id: number) => api.delete<{ success: boolean }>(`/rida/${id}`),
    lignes: (id: number) => api.get<LigneRida[]>(`/rida/${id}/lignes`),
    ajouterLigne: (id: number, corps: Partial<LigneRida> = {}) => api.post<LigneRida>(`/rida/${id}/lignes`, corps),
    modifierLigne: (id: number, ligne: number, corps: Partial<LigneRida>) =>
        api.put<LigneRida>(`/rida/${id}/lignes/${ligne}`, corps),
    supprimerLigne: (id: number, ligne: number) => api.delete<{ success: boolean }>(`/rida/${id}/lignes/${ligne}`),
    referentiels: () => api.get<Referentiels>('/rida/referentiels'),
    ajouterValeur: (nature: NatureReferentiel, valeur: string, couleur = '') =>
        api.post<{ id: number }>('/rida/referentiels', { nature, valeur, couleur }),
    modifierValeur: (id: number, corps: Partial<ValeurReferentiel>) =>
        api.put<{ success: boolean }>(`/rida/referentiels/${id}`, corps)
};
