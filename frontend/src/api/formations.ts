// Aide à l'affectation › formations présentielles (backend/src/modules/affectation/formations.*)
import type { ModeleExport } from '@/api/affectation';
import { api } from '@/api/client';

export type TypeSequence = 'relais' | 'ans_amu' | 'ans_autres' | 'seuls_amu' | 'seuls_autres';
export type VarianteFormation = 'court' | 'equilibree' | 'ans';

export interface ParametresFormation {
    lundi: string;
    effectifs: { arm: number; mru: number; mrl: number; osnp: number; divers: number };
    /** Durées en minutes */
    dureeAmu: number;
    dureeAutres: number;
    /** Apprenants maximum par formateur */
    ratio: number;
    /** null : valeur calculée (1 pour 50) */
    relaisAmu: number | null;
    relaisAutres: number | null;
    salles: Array<{ nom: string; positions: number }>;
    experts: string[];
    experts2?: string[];
    nomsRelais?: string[];
}

export interface SequenceFormation {
    /** Présent pour une séquence enregistrée */
    id?: number;
    /** Identifiant stable, pour les inscriptions */
    reference?: string | null;
    /** Vide : séquence mise de côté */
    date: string;
    debut: string;
    fin: string;
    salle: number;
    /** « RELAIS », « AMU », « AUTRES » ou nom libre */
    population: string;
    type: TypeSequence;
    formateurs: string[];
    capacite: number;
    couleur?: string | null;
}

export interface PlanningFormation {
    variante: VarianteFormation;
    sequences: SequenceFormation[];
    semaines: number;
    nbAmu: number;
    nbAutres: number;
}

export interface CalculFormation {
    plannings: PlanningFormation[];
    identiques: VarianteFormation[];
    alertes: string[];
    relais: { amu: number; autres: number; necessaires: number };
    experts: number;
}

export interface PlanFormation {
    /** Le plan en cours figure déjà parmi les plannings enregistrés */
    enregistre?: boolean;
    id: number;
    variante: VarianteFormation;
    parametres: ParametresFormation;
    sequences: SequenceFormation[];
}

export interface ResumePlanFormation {
    /** null : plan en cours jamais enregistré */
    id: number | null;
    valide: boolean;
    auteur: string;
    created_at: string | null;
    semaines: number;
    formes: number;
    /** Jours de formation des utilisateurs (hors formation des relais) */
    jours: number;
    /** Formateurs relais, toutes filières */
    relais: number;
    salles: number;
    samu_name: string;
    variante: VarianteFormation;
    debut: string | null;
    fin: string | null;
    sequences: number;
    apprenants: number;
    updated_at: string | null;
}

export interface CalendrierFormation {
    zone: string | null;
    /** Date → nom du jour férié */
    feries: Record<string, string>;
    vacances: Array<{ debut: string; fin: string; nom: string }>;
}

export type CouleursFormation = Record<TypeSequence, string>;

export const apiFormations = {
    meta: () =>
        api.get<{
            samus: string[];
            experts: string[];
            misesEnService: Record<string, string | null>;
            couleurs: CouleursFormation;
        }>('/affectation/formations/meta'),
    calculer: (p: ParametresFormation, samu_name: string) =>
        api.post<CalculFormation>('/affectation/formations/calculer', { ...p, samu_name }),
    calendrier: (samu: string) =>
        api.get<CalendrierFormation>(`/affectation/formations/calendrier?samu=${encodeURIComponent(samu)}`),
    liste: () => api.get<{ plans: ResumePlanFormation[] }>('/affectation/formations'),
    supprimer: (samu: string) =>
        api.delete<{ success: boolean }>(`/affectation/formations/plan?samu=${encodeURIComponent(samu)}`),
    lire: (samu: string) =>
        api.get<{ plan: PlanFormation | null }>(`/affectation/formations/plan?samu=${encodeURIComponent(samu)}`),
    ajouterSequence: (samu_name: string, s: SequenceFormation) =>
        api.post<{ id: number }>('/affectation/formations/sequences', { samu_name, ...s }),
    modifierSequence: (s: SequenceFormation) => api.put<{ id: number }>(`/affectation/formations/sequences/${s.id}`, s),
    supprimerSequence: (id: number) => api.delete<{ id: number }>(`/affectation/formations/sequences/${id}`),
    enregistrer: (samu_name: string, parametres: ParametresFormation, variante?: VarianteFormation) =>
        api.put<{ id: number }>('/affectation/formations', { samu_name, parametres, variante }),
    enregistrerVersion: (samu_name: string) =>
        api.post<{ id: number }>('/affectation/formations/versions', { samu_name }),
    remplacerVersion: (id: number) =>
        api.put<{ success: boolean }>(`/affectation/formations/versions/${id}/contenu`, {}),
    validerVersion: (id: number, valide: boolean) =>
        api.put<{ success: boolean }>(`/affectation/formations/versions/${id}`, { valide }),
    /** Dimensionnement d'un planning enregistré, sans l'ouvrir */
    lireVersion: (id: number) =>
        api.get<{ samu_name: string; parametres: ParametresFormation }>(`/affectation/formations/versions/${id}`),
    ouvrirVersion: (id: number) => api.post<{ success: boolean }>(`/affectation/formations/versions/${id}/ouvrir`, {}),
    supprimerVersion: (id: number) => api.delete<{ success: boolean }>(`/affectation/formations/versions/${id}`),
    urlExport: (samu: string, format: 'pdf' | 'pptx' | 'xlsx') =>
        `/api/affectation/formations/export?samu=${encodeURIComponent(samu)}&format=${format}`,
    /** Grille du planning en image PNG */
    copie: async (samu: string) => {
        const r = await fetch(`/api/affectation/formations/copie?samu=${encodeURIComponent(samu)}`, {
            credentials: 'same-origin'
        });
        if (!r.ok) throw new Error(r.status === 404 ? 'Aucun planning à copier' : 'Image du planning indisponible');
        return r.blob();
    },
    destinataires: (q: string) =>
        api.get<Array<{ nom: string; email: string }>>(
            `/affectation/formations/destinataires?q=${encodeURIComponent(q)}`
        ),
    envoyer: (samu_name: string, destinataires: string[], message: string) =>
        api.post<{ destinataires: number }>('/affectation/formations/envoyer', { samu_name, destinataires, message }),
    modele: () => api.get<ModeleExport>('/affectation/formations/modele'),
    importerModele: (name: string, data: string) =>
        api.put<ModeleExport>('/affectation/formations/modele', { name, data }),
    supprimerModele: () => api.delete<ModeleExport>('/affectation/formations/modele'),
    couleurs: (couleurs: Partial<CouleursFormation>) =>
        api.put<{ couleurs: CouleursFormation }>('/affectation/formations/couleurs', { couleurs })
};
