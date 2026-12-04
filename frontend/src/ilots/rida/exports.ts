// RIDA › exports : choix de colonnes, demandes envoyées au serveur, aides au mail (.eml, mailto)
import type { CleExport, DemandeMail } from '@/api/rida';
import { defColonne } from './tableau';

/** Colonnes exportables, dans l'ordre du classeur ; les notes internes ANS ne sont jamais cochées d'office */
export const COLONNES_EXPORT: Array<{ cle: CleExport; titre: string }> = [
    'numero',
    'diffusable',
    'origine',
    'type',
    'thematique',
    'description',
    'date_ouverture',
    'date_cible',
    'date_cloture',
    'statut',
    'priorite',
    'porteur',
    'commentaires',
    'notes_internes_ans'
].map(cle => ({
    cle: cle as CleExport,
    titre: cle === 'commentaires' ? 'Commentaires' : (defColonne(cle)?.titre ?? cle)
}));

/** Colonnes cochées au départ : celles visibles à l'écran (commentaires inclus), jamais les notes ANS */
export function colonnesInitiales(visibles?: string[]): CleExport[] {
    const base = visibles?.length ? visibles : COLONNES_EXPORT.map(c => c.cle);
    return COLONNES_EXPORT.map(c => c.cle).filter(
        cle => cle !== 'notes_internes_ans' && (base.includes(cle) || cle === 'commentaires')
    );
}

/** Demande d'aperçu ou de génération des mails */
export function demandeMail(base: DemandeMail, ridaIds: number[], destinataire = ''): DemandeMail {
    return { ...base, rida_ids: ridaIds, ...(destinataire.trim() ? { destinataire: destinataire.trim() } : {}) };
}

/** Lien mailto : sujet et destinataire seulement (le tableau se colle depuis le presse-papiers) */
export function lienMailto(destinataire: string, objet: string) {
    return `mailto:${encodeURIComponent(destinataire).replace(/%40/g, '@')}?subject=${encodeURIComponent(objet)}`;
}

/** Contenu base64 (message .eml renvoyé par le serveur) → fichier */
export function emlVersBlob(base64: string) {
    const binaire = atob(base64);
    const octets = new Uint8Array(binaire.length);
    for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
    return new Blob([octets], { type: 'message/rfc822' });
}

/** Nom de fichier sûr pour un .eml */
export const nomEml = (rida_noms: string[], chef: string) =>
    `${[...rida_noms, chef].filter(Boolean).join('_')}`.replace(/[^\w.-]+/g, '_').slice(0, 80) + '.eml';

/** Copie le tableau (HTML mis en forme + texte brut) dans le presse-papiers ; renvoie false si le navigateur refuse */
export async function copierTableau(html: string, texte: string): Promise<boolean> {
    try {
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
            await navigator.clipboard.write([
                new ClipboardItem({
                    'text/html': new Blob([html], { type: 'text/html' }),
                    'text/plain': new Blob([texte], { type: 'text/plain' })
                })
            ]);
            return true;
        }
        await navigator.clipboard.writeText(texte);
        return true;
    } catch {
        return false;
    }
}
