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

export type ChampImport =
    | 'numero'
    | 'tag'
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
    | 'commentaires'
    | 'notes';
export type MappingImport = Partial<Record<ChampImport, number>>;
export type NatureImport = 'statut' | 'priorite' | 'type' | 'thematique' | 'origine';

export interface FeuilleClasseur {
    nom: string;
    cache: boolean;
    nbLignes: number;
    format: 'standard' | 'herite' | 'hors';
    mapping: MappingImport;
    entetes: string[];
    type: Rida['type'];
    statut: Rida['statut'];
    projet: { id: number; nom: string } | null;
    ridaExistant: number | null;
}

export interface DemandeFeuille {
    nom: string;
    mapping?: MappingImport;
    ridaId?: number | null;
    creer?: { nom?: string; type?: Rida['type']; statut?: Rida['statut'] };
}

export type ReglesImport = Partial<Record<NatureImport, Record<string, string>>>;

export interface ValeurImport {
    source: string;
    nb: number;
    cible: string;
    etat: 'ok' | 'arbitrer' | 'anomalie';
}

export interface ApercuImport {
    feuilles: Array<{ nom: string; lignes: number; anomalies: number }>;
    valeurs: Record<NatureImport, ValeurImport[]>;
    anomalies: Array<{ feuille: string; ligne: number; message: string }>;
    nbAnomalies: number;
}

export interface BilanFeuilleImport {
    feuille: string;
    rida: string;
    ridaId: number;
    lues: number;
    importees: number;
    dejaPresentes: number;
    misesAJour: number;
    renumerotees: number;
    commentaires: number;
    anomalies: Array<{ feuille: string; ligne: number; message: string }>;
}

export interface RapportImport {
    id: number;
    fichier: string;
    date: string;
    feuilles: BilanFeuilleImport[];
    total: { lues: number; importees: number; dejaPresentes: number; misesAJour: number; anomalies: number };
}

export const apiRida = {
    importAnalyser: (contenu: string) => api.post<{ feuilles: FeuilleClasseur[] }>('/rida/import/analyse', { contenu }),
    importApercu: (contenu: string, feuilles: DemandeFeuille[], regles: ReglesImport) =>
        api.post<ApercuImport>('/rida/import/apercu', { contenu, feuilles, regles }),
    importExecuter: (corps: {
        contenu: string;
        fichier: string;
        feuilles: DemandeFeuille[];
        regles: ReglesImport;
        ecraser: boolean;
    }) => api.post<RapportImport>('/rida/import/executer', corps),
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
