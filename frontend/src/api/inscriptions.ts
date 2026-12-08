// Inscriptions aux formations (backend/src/modules/affectation/formations.inscriptions.ts)
import { api } from '@/api/client';

export const PROFILS = ['ARM', 'MRU', 'MRL', 'OSNP', 'Divers'];

export interface Apprenant {
    nom: string;
    prenom: string;
    profil: string;
    email: string;
}
export interface Inscrit extends Apprenant {
    id: number;
    reference: string;
    /** Horaire à l'inscription, s'il a changé depuis */
    avant: string | null;
}
export interface SequenceInscriptions {
    reference: string;
    date: string;
    debut: string;
    fin: string;
    salle: string;
    /** « RELAIS », « AMU », « AUTRES » ou nom libre */
    population: string;
    formateurs: string[];
    capacite: number;
    inscrits: Inscrit[];
}
export interface EtatInscriptions {
    samu: string;
    sequences: SequenceInscriptions[];
    orphelins: Inscrit[];
}
export interface GestionInscriptions extends EtatInscriptions {
    valide: boolean;
    lien: { token: string; expiration: string | null } | null;
    historique: Array<{
        id: number;
        action: string;
        reference: string;
        ancienne: string | null;
        nouvelle: string | null;
        auteur: string;
        created_at: string | null;
    }>;
}
export interface ActionsInscription {
    ajouter: (reference: string, a: Apprenant) => Promise<unknown>;
    modifier: (id: number, a: Apprenant) => Promise<unknown>;
    retirer: (id: number) => Promise<unknown>;
}

const q = encodeURIComponent;
const BASE = '/affectation/formations';

export const apiGestion = {
    lire: (samu: string) => api.get<GestionInscriptions>(`${BASE}/inscriptions?samu=${q(samu)}`),
    creerLien: (samu_name: string) => api.post<{ token: string }>(`${BASE}/lien`, { samu_name }),
    revoquerLien: (samu: string) => api.delete(`${BASE}/lien?samu=${q(samu)}`),
    effacer: (samu: string) => api.delete(`${BASE}/inscriptions?samu=${q(samu)}`),
    effacerUn: (samu: string, id: number) => api.delete(`${BASE}/apprenants/${id}?samu=${q(samu)}`),
    urlEmargement: (samu: string, reference?: string) =>
        `/api${BASE}/emargement?samu=${q(samu)}${reference ? `&reference=${q(reference)}` : ''}`,
    actions: (samu_name: string): ActionsInscription => ({
        ajouter: (reference, a) => api.post(`${BASE}/inscriptions`, { ...a, reference, samu_name }),
        modifier: (id, a) => api.put(`${BASE}/inscriptions/${id}`, { ...a, samu_name }),
        retirer: id => api.delete(`${BASE}/inscriptions/${id}?samu=${q(samu_name)}`)
    })
};

export const apiPageSamu = (token: string, saisiPar: () => string) => {
    const base = `/inscriptions-publiques/${q(token)}`;
    return {
        lire: () => api.get<EtatInscriptions>(base),
        ajouter: (reference: string, a: Apprenant) =>
            api.post(`${base}/apprenants`, { ...a, reference, saisi_par: saisiPar() }),
        modifier: (id: number, a: Apprenant) => api.put(`${base}/apprenants/${id}`, { ...a, saisi_par: saisiPar() }),
        retirer: (id: number) => api.delete(`${base}/apprenants/${id}`, { saisi_par: saisiPar() })
    };
};
