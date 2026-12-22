// Types des réponses de l'API utilisées par l'interface Vue

export type Profil = 'admin' | 'expert' | 'user' | 'chef_projet' | 'rh';

/** GET /api/check-session (backend/src/modules/auth/auth.controller.ts, checkSession) */
export interface Session {
    userId: number;
    username: string;
    nom: string | null;
    prenom: string | null;
    email: string | null;
    activeProfile: Profil;
    resourceId: number | null;
    trigramme: string | null;
    profilePhoto: string | null;
    availableApps: string[];
    /** Accès à l'application « Suivi des déplacements » (onglet Reporting de l'application) */
    is_amoa_ced?: boolean;
    is_admin: boolean;
    /** Administrateur complet : onglets Administration de l'application principale et de « Suivi des déplacements » */
    is_super_admin?: boolean;
    is_expert: boolean;
    is_user: boolean;
    /** Profil « Chef de projet » détenu par le compte */
    is_chef_projet?: boolean;
    is_rh: boolean;
    astreinte_volontaire: boolean;
    astreinte_date_activation: string | null;
    /** Onglet ouvert à la connexion (choisi dans « Mon profil ») */
    defaultTab?: string;
    mustChangePassword: boolean;
}
