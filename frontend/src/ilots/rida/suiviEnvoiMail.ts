// RIDA › suivi d'un envoi de mails : message affiché en bas à droite dès la mise en file, puis mis à jour quand le lot
// est terminé (relevé du statut de la file d'envoi). L'état est commun à l'application : la fenêtre d'envoi peut se
// fermer sans perdre le suivi.
import { ref } from 'vue';
import { apiNotifications } from '@/api/notifications';
import { messageEnvoi } from '@/outils/courriels';

export interface MessageEnvoi {
    etat: 'en_cours' | 'succes' | 'partiel';
    texte: string;
}

export const messageEnvoiMail = ref<MessageEnvoi | null>(null);

const DELAI_PREMIER_RELEVE_MS = 1500;
const INTERVALLE_MS = 2000;
const RELEVES_MAX = 60;
const AFFICHAGE_FIN_MS = 12000;

let minuteur: ReturnType<typeof setTimeout> | undefined;
let fermeture: ReturnType<typeof setTimeout> | undefined;

export function fermerMessageEnvoi() {
    clearTimeout(minuteur);
    clearTimeout(fermeture);
    messageEnvoiMail.value = null;
}

/** Suit le lot de `total` mails ; `noms` : destinataires nommés dans le message de fin */
export function suivreEnvoiMail(batchId: string, total: number, noms: string[], remarque = '') {
    fermerMessageEnvoi();
    messageEnvoiMail.value = {
        etat: 'en_cours',
        texte: `✉️ Envoi en cours : ${total} courriel${total > 1 ? 's' : ''}…`
    };
    let releves = 0;
    const relever = async () => {
        releves++;
        try {
            const statut = await apiNotifications.statutEnvoi(batchId);
            if (statut.isComplete) {
                const { type, texte } = messageEnvoi({
                    envoyes: statut.sent || 0,
                    total,
                    destinataires: statut.failed ? undefined : noms
                });
                messageEnvoiMail.value = {
                    etat: type === 'success' ? 'succes' : 'partiel',
                    texte: remarque ? `${texte} ${remarque}` : texte
                };
                fermeture = setTimeout(() => (messageEnvoiMail.value = null), AFFICHAGE_FIN_MS);
                return;
            }
        } catch {
            // Relevé suivant
        }
        if (releves < RELEVES_MAX) minuteur = setTimeout(() => void relever(), INTERVALLE_MS);
        else
            messageEnvoiMail.value = {
                etat: 'partiel',
                texte: "⚠️ L'envoi est en cours de traitement ; le résultat n'a pas pu être relevé."
            };
    };
    minuteur = setTimeout(() => void relever(), DELAI_PREMIER_RELEVE_MS);
}
