<!-- RIDA › relance d'un porteur : ses actions ouvertes (ou en retard) de tous les RIDA actifs dans un seul mail, même
     moteur que l'export mail. Le destinataire se saisit ; rien n'est envoyé par l'application. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRida, enregistrerFichier, type MailRida } from '@/api/rida';
import AppModal from '@/composants/AppModal.vue';
import { colonnesInitiales, copierTableau, emlVersBlob, lienMailto, nomEml } from './exports';

const props = defineProps<{ porteur: string; retard?: boolean }>();
const emit = defineEmits<{ close: []; erreur: [string] }>();

const seulementRetard = ref(!!props.retard);
const destinataire = ref('');
const objet = ref('');
const intro = ref('');
const mail = ref<MailRida | null>(null);
const vide = ref(false);
const occupe = ref(false);
const info = ref('');

const message = (e: unknown) => (e instanceof Error ? e.message : 'Relance impossible');
const colonnes = colonnesInitiales(['numero', 'type', 'description', 'date_cible', 'statut', 'priorite']).filter(
    c => c !== 'commentaires'
);

/** Pas de `rida_ids` : le serveur prend tous les RIDA non historiques */
const demande = (eml = false) =>
    ({
        porteur: props.porteur,
        seulement_retard: seulementRetard.value,
        colonnes,
        ...(destinataire.value.trim() ? { destinataire: destinataire.value.trim() } : {}),
        ...(objet.value.trim() ? { objet: objet.value } : {}),
        ...(intro.value.trim() ? { intro: intro.value } : {}),
        eml
    }) as unknown as Parameters<typeof apiRida.relance>[0];

async function agir(action: () => Promise<void>) {
    occupe.value = true;
    info.value = '';
    try {
        await action();
    } catch (e) {
        emit('erreur', message(e));
    } finally {
        occupe.value = false;
    }
}

const apercu = () =>
    agir(async () => {
        const r = await apiRida.relance(demande());
        mail.value = r.mails[0] ?? null;
        vide.value = !r.mails.length;
        if (mail.value) {
            objet.value = objet.value || mail.value.objet;
            intro.value = intro.value || mail.value.intro;
        }
    });

const telecharger = () =>
    agir(async () => {
        const r = await apiRida.relance(demande(true));
        const eml = r.mails[0]?.eml;
        if (!eml) throw new Error('Message non généré');
        enregistrerFichier(emlVersBlob(eml), nomEml([], `relance_${props.porteur}`));
        info.value = 'Brouillon .eml téléchargé.';
    });

const copierEtOuvrir = () =>
    agir(async () => {
        if (!mail.value) return;
        const ok = await copierTableau(mail.value.html, mail.value.texte);
        info.value = ok ? 'Tableau copié : collez-le dans le corps du mail.' : 'Copie refusée : utilisez le .eml.';
        window.location.href = lienMailto(destinataire.value.trim(), objet.value || mail.value.objet);
    });

onMounted(() => void apercu());
</script>

<template>
    <AppModal id="ridaRelanceModal" :opened="true" :title="`Relancer ${porteur}`" @close="emit('close')">
        <div class="rida-export">
            <label>
                <input v-model="seulementRetard" type="checkbox" @change="apercu" />
                Seulement les actions en retard
            </label>
            <label>
                Destinataire
                <input v-model="destinataire" type="email" placeholder="prenom.nom@exemple.fr" />
            </label>
            <label>
                Objet <input v-model="objet" placeholder="{nb_actions} {date} {porteur}" @change="apercu" />
            </label>
            <label> Introduction <textarea v-model="intro" rows="3" @change="apercu"></textarea></label>
            <small>Variables : {porteur} {samu} {date} {nb_actions}</small>
            <div class="rida-export__actions">
                <button type="button" :disabled="occupe" @click="apercu">👁 Actualiser l'aperçu</button>
                <button type="button" :disabled="occupe || !mail || !destinataire.trim()" @click="telecharger">
                    ⬇ Brouillon .eml
                </button>
                <button type="button" :disabled="occupe || !mail || !destinataire.trim()" @click="copierEtOuvrir">
                    📋 Copier le tableau + ouvrir le mail
                </button>
            </div>
            <p v-if="vide" class="rida-vide">
                Aucune action {{ seulementRetard ? 'en retard' : 'ouverte' }} pour ce porteur.
            </p>
            <template v-if="mail">
                <p>
                    <strong>{{ mail.nb_lignes }}</strong> action(s) · {{ mail.rida_noms.join(', ') }}
                </p>
                <iframe sandbox="" title="Aperçu de la relance" class="rida-export__cadre" :srcdoc="mail.html"></iframe>
            </template>
            <p v-if="info" class="rida-export__info" role="status">{{ info }}</p>
        </div>
    </AppModal>
</template>
