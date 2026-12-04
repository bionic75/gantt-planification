<!-- Application RIDA : interrupteur global. Désactivée, elle n'est plus proposée dans le menu Applications et ses
     routes sont refusées. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRida } from '@/api/rida';
import AppAlert from '@/composants/AppAlert.vue';
import AppSousSectionAdmin from '@/composants/AppSousSectionAdmin.vue';
import { emettre } from '@/evenements';

const actif = ref(false);
const message = ref<{ type: 'success' | 'error'; texte: string } | null>(null);

onMounted(async () => {
    try {
        actif.value = (await apiRida.parametres()).actif;
    } catch {
        /* inchangé */
    }
});

async function enregistrer() {
    message.value = null;
    try {
        actif.value = (await apiRida.activer(actif.value)).actif;
        message.value = { type: 'success', texte: actif.value ? '✅ RIDA activée' : '✅ RIDA désactivée' };
        emettre('applications-modifiees');
    } catch {
        message.value = { type: 'error', texte: '❌ Erreur lors de la sauvegarde' };
    }
}
</script>

<template>
    <AppSousSectionAdmin titre="Application RIDA" id-corps="subRida">
        <template #icone>
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="2" />
                <path d="M8 8h8M8 12h8M8 16h5" />
            </svg>
        </template>
        <div class="param__ligne">
            <div class="param__champ">
                <label class="param__activation">
                    <input id="ridaActive" v-model="actif" type="checkbox" />
                    <span>Afficher et autoriser l'application RIDA (tous les comptes)</span>
                </label>
            </div>
            <button type="button" class="param__bouton" @click="enregistrer">💾 Sauvegarder</button>
        </div>
        <AppAlert v-if="message" :type="message.type" :description="message.texte" />
    </AppSousSectionAdmin>
</template>
