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
    asana_project_gid: string | null;
    asana_derniere_synchro: string | null;
    asana_erreurs: number;
    asana_a_envoyer: number;
    theme_id: number | null;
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
    ordre?: number;
    en_retard?: boolean;
    nb_commentaires?: number;
    /** Mentions pas encore traitées */
    nb_mentions?: number;
    a_revoir?: number;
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

export interface ProjetAsana {
    gid: string;
    nom: string;
    url: string;
}

export interface DemandeFeuille {
    asanaProjetGid?: string | null;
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

export interface MentionRida {
    id: number;
    commentaire_id: number;
    mention: string;
    traitee: number;
}

export interface ChangementHistorique {
    champ: string;
    avant: string | number | null;
    apres: string | number | null;
}

export interface EntreeHistorique {
    id: number;
    date: string | null;
    auteur_id: number | null;
    auteur_nom: string;
    action: 'creation' | 'modification' | 'import' | 'annulation';
    detail: string;
    changements: ChangementHistorique[];
    annulee: boolean;
    annulable: boolean;
}

export interface CommentaireRida {
    id: number;
    ligne_id: number;
    date: string | null;
    auteur_id: number | null;
    auteur_nom: string;
    texte: string;
    a_revoir: number;
    mentions: MentionRida[];
}

export interface RegleFormat {
    id: number;
    rida_id: number | null;
    nom: string;
    champ: string;
    operateur: 'egal' | 'different' | 'contient' | 'vide' | 'non_vide' | 'vrai';
    valeur: string;
    cible: 'ligne' | 'cellule';
    couleur_texte: string | null;
    couleur_fond: string | null;
    barre: number;
    gras: number;
    ordre: number;
    actif: number;
}

export interface VueRida {
    id: number;
    nom: string;
    rida_id: number | null;
    config: unknown;
    partagee: number;
    auteur_id: number | null;
    auteur_nom: string;
    mienne: boolean;
}

export interface ActionPorteur {
    ligne_id: number;
    rida_id: number;
    rida: string;
    numero: number;
    type: string;
    description: string;
    statut: string;
    priorite: string;
    date_cible: string | null;
    en_retard: boolean;
}

export interface MentionPorteur {
    id: number;
    mention: string;
    ligne_id: number;
    rida_id: number;
    rida: string;
    numero: number;
    date: string | null;
    auteur: string;
    texte: string;
}

export interface GroupePorteur {
    porteur: string;
    actions: ActionPorteur[];
    mentions: MentionPorteur[];
    nb_en_retard: number;
}

export type Alignement = 'left' | 'center' | 'right';
export type CleExport =
    | 'numero'
    | 'diffusable'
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
    | 'notes_internes_ans';

export interface StyleColonneTheme {
    fond?: string;
    texte?: string;
    alignement?: Alignement;
    largeur?: number;
}

export interface ThemeConfig {
    police: string;
    tailleEntete: number;
    tailleCorps: number;
    entete: { fond: string; texte: string; gras: boolean; italique: boolean; alignement: Alignement };
    corps: {
        texte: string;
        gras: boolean;
        italique: boolean;
        fondPair: string;
        fondImpair: string;
        alignement: Alignement;
        retourLigne: boolean;
    };
    bordures: {
        style: 'aucune' | 'fine' | 'moyenne' | 'epaisse' | 'pointillee' | 'tiretee';
        couleur: string;
        lignes: boolean;
        colonnes: boolean;
    };
    hauteurLigne: number;
    densite: 'compact' | 'confort';
    colonnes: Partial<Record<CleExport, StyleColonneTheme>>;
    figerEntete: boolean;
    colonnesFigees: number;
}

export interface ThemeRida {
    id: number;
    nom: string;
    usage: 'tous' | 'ecran' | 'excel' | 'mail';
    config: ThemeConfig;
}

export interface ModeleMail {
    id: number;
    nom: string;
    objet: string;
    intro: string;
    defaut: number;
}

export interface DemandeExport {
    rida_ids: number[];
    lignes?: Record<number, number[]>;
    colonnes?: CleExport[];
    theme_id?: number | null;
    inclure_notes?: boolean;
}

export interface DemandeMail extends DemandeExport {
    inclure_closes?: boolean;
    modele_id?: number | null;
    objet?: string;
    intro?: string;
    destinataire?: string;
    eml?: boolean;
}

export interface BilanEnvoiMails {
    success: boolean;
    batchId: string;
    enqueued: number;
    destinataires: string[];
    sansDestinataire: string[];
}

export interface DestinatairePropose {
    nom: string;
    email: string;
}

export interface MailRida {
    destinataire: string;
    chef_projet: string;
    rida_ids: number[];
    rida_noms: string[];
    nb_lignes: number;
    nb_closes_ecartees?: number;
    objet: string;
    intro: string;
    html: string;
    texte: string;
    eml?: string;
}

/** Nom de fichier annoncé par le serveur (filename* UTF-8 de préférence) */
export function nomServeur(entete: string | null): string | null {
    if (!entete) return null;
    const etendu = /filename\*=UTF-8''([^;]+)/i.exec(entete)?.[1];
    if (etendu) {
        try {
            return decodeURIComponent(etendu);
        } catch {
            /* repli sur le nom simple */
        }
    }
    return /filename="?([^";]+)"?/i.exec(entete)?.[1] ?? null;
}

/** Télécharge la réponse binaire d'une route POST (classeur, archive) sous le nom donné */
async function telecharger(chemin: string, corps: unknown, nom: string) {
    const reponse = await fetch(`/api${chemin}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps)
    });
    if (!reponse.ok) {
        let message = `Erreur ${reponse.status}`;
        try {
            message = ((await reponse.json()) as { error?: string }).error || message;
        } catch {
            /* corps non JSON */
        }
        throw new Error(message);
    }
    enregistrerFichier(await reponse.blob(), nomServeur(reponse.headers.get('Content-Disposition')) ?? nom);
}

/** Propose un fichier au téléchargement */
export function enregistrerFichier(contenu: Blob, nom: string) {
    const url = URL.createObjectURL(contenu);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = nom;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export type TypeBlocFichier = 'texte' | 'nom' | 'date' | 'heure' | 'chef' | 'type';
export interface FormatFichier {
    blocs: Array<{ type: TypeBlocFichier; texte?: string }>;
    separateur: string;
    plusieurs: 'agreger' | 'global';
}

export type PorteeAsana = 'tout' | 'modifiees' | 'selection';

export interface LigneSynchro {
    ligne_id: number;
    numero: number;
    titre: string;
    action: 'creation' | 'maj' | 'ignoree';
    commentaires: number;
    raison?: string;
    resultat?: 'ok' | 'erreur';
    message?: string;
}

/** Avancement d'un envoi en cours (lu toutes les ~600 ms pendant l'envoi) */
export interface ProgressionAsana {
    etape: string;
    total: number;
    faites: number;
    derniere: string;
}

export interface RapportAsana {
    rida_id: number;
    mode: 'apercu' | 'envoi';
    projet_gid: string;
    section: 'existante' | 'a_creer' | 'creee';
    lignes: LigneSynchro[];
    orphelines: Array<{ gid: string; nom: string }>;
    avertissements: string[];
    totaux: {
        creees: number;
        maj: number;
        ignorees: number;
        erreurs: number;
        orphelines: number;
        commentaires: number;
    };
    journal_id?: number;
    brief?: { etat: 'tableau' | 'liste' | 'texte' | 'erreur'; message?: string };
    piece_jointe?: { etat: 'ok' | 'erreur'; nom?: string; message?: string };
}

export interface EntreeJournalAsana {
    id: number;
    mode: string;
    auteur_nom: string;
    debut: string | null;
    nb_creees: number;
    nb_maj: number;
    nb_ignorees: number;
    nb_erreurs: number;
    nb_orphelines: number;
    nb_commentaires: number;
}

export interface ChampsAsana {
    type: string;
    statut: string;
    priorite: string;
    thematique: string;
    numero: string;
    origine: string;
    porteur: string;
    ouverture: string;
    cloture: string;
    diffusion: string;
}

export interface CorrespondanceAsana {
    id: number;
    porteur: string;
    asana_user_gid: string;
    asana_user_nom: string;
}

export interface UtilisateurAsana {
    gid: string;
    nom: string;
    email: string;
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
        api.put<{ success: boolean }>(`/rida/referentiels/${id}`, corps),
    dupliquerLigne: (id: number, ligne: number) => api.post<LigneRida>(`/rida/${id}/lignes/${ligne}/dupliquer`, {}),
    ordonner: (id: number, ids: number[]) => api.put<{ success: boolean }>(`/rida/${id}/ordre`, { ids }),
    historique: (id: number, ligne: number) => api.get<EntreeHistorique[]>(`/rida/${id}/lignes/${ligne}/historique`),
    annulerModification: (id: number, ligne: number, entree: number) =>
        api.post<LigneRida>(`/rida/${id}/lignes/${ligne}/historique/${entree}/annuler`, {}),
    commentaires: (id: number, ligne: number) => api.get<CommentaireRida[]>(`/rida/${id}/lignes/${ligne}/commentaires`),
    ajouterCommentaire: (id: number, ligne: number, corps: { texte: string; date?: string }) =>
        api.post<{ id: number }>(`/rida/${id}/lignes/${ligne}/commentaires`, corps),
    modifierCommentaire: (id: number, ligne: number, commentaire: number, corps: { texte?: string; date?: string }) =>
        api.put<{ success: boolean }>(`/rida/${id}/lignes/${ligne}/commentaires/${commentaire}`, corps),
    supprimerCommentaire: (id: number, ligne: number, commentaire: number) =>
        api.delete<{ success: boolean }>(`/rida/${id}/lignes/${ligne}/commentaires/${commentaire}`),
    parPorteur: () => api.get<GroupePorteur[]>('/rida/par-porteur'),
    traiterMention: (id: number, traitee: boolean) =>
        api.put<{ success: boolean }>(`/rida/mentions/${id}`, { traitee }),
    regles: () => api.get<RegleFormat[]>('/rida/regles'),
    ajouterRegle: (corps: Partial<RegleFormat>) => api.post<{ id: number }>('/rida/regles', corps),
    modifierRegle: (id: number, corps: Partial<RegleFormat>) =>
        api.put<{ success: boolean }>(`/rida/regles/${id}`, corps),
    supprimerRegle: (id: number) => api.delete<{ success: boolean }>(`/rida/regles/${id}`),
    vues: (ridaId: number) => api.get<VueRida[]>(`/rida/vues?rida=${ridaId}`),
    ajouterVue: (corps: { nom: string; rida_id: number | null; config: unknown; partagee: boolean }) =>
        api.post<{ id: number }>('/rida/vues', corps),
    modifierVue: (id: number, corps: { nom?: string; config?: unknown; partagee?: boolean }) =>
        api.put<{ success: boolean }>(`/rida/vues/${id}`, corps),
    supprimerVue: (id: number) => api.delete<{ success: boolean }>(`/rida/vues/${id}`),
    detail: (id: number) => api.get<Rida>(`/rida/${id}`),
    themes: () => api.get<{ defaut: number | null; themes: ThemeRida[] }>('/rida/themes'),
    ajouterTheme: (corps: { nom: string; usage: string; config: ThemeConfig }) =>
        api.post<{ id: number }>('/rida/themes', corps),
    modifierTheme: (id: number, corps: { nom?: string; usage?: string; config?: ThemeConfig }) =>
        api.put<{ success: boolean }>(`/rida/themes/${id}`, corps),
    supprimerTheme: (id: number) => api.delete<{ success: boolean }>(`/rida/themes/${id}`),
    themeParDefaut: (id: number) => api.put<{ success: boolean }>('/rida/themes/defaut', { id }),
    modelesMail: () => api.get<ModeleMail[]>('/rida/modeles-mail'),
    ajouterModele: (corps: Partial<ModeleMail>) => api.post<{ id: number }>('/rida/modeles-mail', corps),
    modifierModele: (id: number, corps: Partial<Omit<ModeleMail, 'defaut'>> & { defaut?: boolean }) =>
        api.put<{ success: boolean }>(`/rida/modeles-mail/${id}`, corps),
    supprimerModele: (id: number) => api.delete<{ success: boolean }>(`/rida/modeles-mail/${id}`),
    exporterExcel: (corps: DemandeExport) => telecharger('/rida/export/xlsx', corps, 'RIDA.xlsx'),
    mails: (corps: DemandeMail) => api.post<{ mails: MailRida[] }>('/rida/export/mail', corps),
    relance: (corps: DemandeMail & { porteur: string; seulement_retard?: boolean }) =>
        api.post<{ mails: MailRida[] }>('/rida/relance', corps),
    destinatairesMail: (q: string) => api.get<DestinatairePropose[]>(`/rida/destinataires?q=${encodeURIComponent(q)}`),
    envoyerMails: (corps: DemandeMail & { destinataires?: string[] }) =>
        api.post<BilanEnvoiMails>('/rida/export/mail/envoyer', corps),
    mailsZip: (corps: DemandeMail) => telecharger('/rida/export/mail/zip', corps, 'RIDA_mails.zip'),
    asanaApercu: (id: number, corps: { portee: PorteeAsana; lignes?: number[] }) =>
        api.post<RapportAsana>(`/rida/${id}/asana/apercu`, corps),
    asanaEnvoyer: (
        id: number,
        corps: { portee: PorteeAsana; lignes?: number[]; taches?: boolean; brief?: boolean; piece_jointe?: boolean }
    ) => api.post<RapportAsana>(`/rida/${id}/asana/envoyer`, corps),
    asanaProgression: (id: number) => api.get<ProgressionAsana | null>(`/rida/${id}/asana/progression`),
    asanaJournal: (id: number) => api.get<EntreeJournalAsana[]>(`/rida/${id}/asana/journal`),
    asanaSupprimerJournal: (id: number, journalId?: number) =>
        api.delete<{ success: boolean; supprimees: number }>(
            `/rida/${id}/asana/journal${journalId === undefined ? '' : `/${journalId}`}`
        ),
    asanaJournalDetail: (id: number, journalId: number) =>
        api.get<{
            detail: {
                lignes?: LigneSynchro[];
                orphelines?: Array<{ gid: string; nom: string }>;
                avertissements?: string[];
                brief?: { etat: string; message?: string };
                piece_jointe?: { etat: string; nom?: string; message?: string };
            };
        }>(`/rida/${id}/asana/journal/${journalId}`),
    formatFichier: () => api.get<FormatFichier>('/rida/format-fichier'),
    enregistrerFormatFichier: (corps: FormatFichier) => api.put<FormatFichier>('/rida/format-fichier', corps),
    apercuFormatFichier: (corps: FormatFichier) =>
        api.post<{ un: string; plusieurs: string }>('/rida/format-fichier/apercu', corps),
    asanaChamps: () => api.get<ChampsAsana>('/rida/asana/champs'),
    asanaEnregistrerChamps: (corps: Partial<ChampsAsana> & { renommer_asana_rida_id?: number }) =>
        api.put<ChampsAsana & { renommes: Array<{ ancien: string; nouveau: string }> }>('/rida/asana/champs', corps),
    asanaCorrespondances: () => api.get<CorrespondanceAsana[]>('/rida/asana/correspondances'),
    asanaEnregistrerCorrespondance: (corps: { porteur: string; asana_user_gid: string; asana_user_nom?: string }) =>
        api.put<{ success: boolean }>('/rida/asana/correspondances', corps),
    asanaSupprimerCorrespondance: (id: number) => api.delete<{ success: boolean }>(`/rida/asana/correspondances/${id}`),
    asanaUtilisateurs: () => api.get<UtilisateurAsana[]>('/rida/asana/utilisateurs'),
    asanaProjets: () => api.get<ProjetAsana[]>('/rida/asana/projets')
};
