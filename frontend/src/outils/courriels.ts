// Envois de courriels par le système : mots et messages communs à toute l'application. Avant un envoi, une question
// de confirmation qui nomme les destinataires ; après, un message de résultat (tout est parti, envoi partiel, rien).

/** Destinataire : son nom complet, ou son nom et son adresse (le nom prime, à défaut l'adresse) */
export type Destinataire = string | { nom?: string | null; email?: string | null };

const MAX_NOMS = 5;

const nomDe = (d: Destinataire) => (typeof d === 'string' ? d : d.nom || d.email || '?');
const destinataires = (n: number) => `${n} destinataire${n > 1 ? 's' : ''}`;

/** « A, B, C » ; au-delà de 5 noms : « A, B, C, D, E et 2 autres » */
export function listeDestinataires(liste: Destinataire[], max = MAX_NOMS): string {
    const noms = liste.map(nomDe);
    if (noms.length <= max) return noms.join(', ');
    const reste = noms.length - max;
    return `${noms.slice(0, max).join(', ')} et ${reste} autre${reste > 1 ? 's' : ''}`;
}

/**
 * Question posée avant tout envoi ; destinataires nommés, ou seulement leur nombre quand les noms ne sont pas connus, ou
 * null quand le serveur les détermine (« destinataires configurés »)
 */
export function questionEnvoi(cibles: Destinataire[] | number | null, objet?: string): string {
    const sujet = objet ? `Un courriel « ${objet} »` : 'Un courriel';
    if (cibles === null) return `${sujet} sera envoyé aux destinataires configurés.`;
    const nombre = typeof cibles === 'number' ? cibles : cibles.length;
    const noms = typeof cibles === 'number' ? '' : ` : ${listeDestinataires(cibles)}`;
    return `${sujet} sera envoyé à ${destinataires(nombre)}${noms}.`;
}

export interface BilanEnvoi {
    envoyes: number;
    total: number;
    /** Destinataires du courriel, si connus (tout est parti) */
    destinataires?: Destinataire[];
    /** Destinataires pour lesquels l'envoi a échoué, si connus */
    echecs?: Destinataire[];
}

export type TypeMessage = 'success' | 'warning' | 'error';

/** Message affiché après un envoi */
export function messageEnvoi({ envoyes, total, destinataires: noms, echecs }: BilanEnvoi): {
    type: TypeMessage;
    texte: string;
} {
    const echec = echecs?.length ? ` Échec pour : ${listeDestinataires(echecs)}.` : '';
    if (envoyes <= 0) return { type: 'error', texte: `❌ Aucun courriel envoyé.${echec}` };
    if (envoyes < total)
        return { type: 'warning', texte: `⚠️ Courriel envoyé à ${destinataires(envoyes)} sur ${total}.${echec}` };
    const liste = noms?.length ? ` : ${listeDestinataires(noms)}` : '';
    return { type: 'success', texte: `✅ Courriel envoyé à ${destinataires(envoyes)}${liste}.` };
}

/** Message d'erreur quand l'envoi n'a pas pu être tenté ou a été refusé (détail du serveur, s'il y en a un) */
export const erreurEnvoi = (detail?: string) => {
    const texte = detail?.trim();
    return `❌ Aucun courriel envoyé.${texte ? ` ${/[.!?]$/.test(texte) ? texte : `${texte}.`}` : ''}`;
};
