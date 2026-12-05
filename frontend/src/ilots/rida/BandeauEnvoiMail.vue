<!-- RIDA › message d'envoi des mails (bas de page, à droite) : « envoi en cours » animé, puis résultat -->
<script setup lang="ts">
import { fermerMessageEnvoi, messageEnvoiMail } from './suiviEnvoiMail';
</script>

<template>
    <Teleport to="body">
        <div
            v-if="messageEnvoiMail"
            class="rida-envoi-mail"
            :class="`rida-envoi-mail--${messageEnvoiMail.etat}`"
            role="status"
            aria-live="polite"
        >
            <div class="rida-envoi-mail__corps">
                <strong>{{ messageEnvoiMail.texte }}</strong>
                <button type="button" class="rida-envoi-mail__fermer" aria-label="Fermer" @click="fermerMessageEnvoi">
                    ✕
                </button>
            </div>
            <div v-if="messageEnvoiMail.etat === 'en_cours'" class="rida-envoi-mail__barre" aria-hidden="true"></div>
        </div>
    </Teleport>
</template>
