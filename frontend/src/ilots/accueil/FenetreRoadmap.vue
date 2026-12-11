<!-- Accueil › « Afficher la Roadmap de déploiement » : charge les déploiements en lecture (sans synchronisation des
     événements) puis ouvre la fenêtre de la Roadmap de l'Aide à l'affectation opérationnelle -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AppAlert from '@/composants/AppAlert.vue';
import FenetreImpression from '@/ilots/affectation/planning/FenetreImpression.vue';
import { usePlanningAffectationStore } from '@/ilots/affectation/planning/magasin';
// Styles de l'application (cette fenêtre en dépend : ils ne sont chargés qu'avec elle)
import '@/ilots/affectation/affectation.css';
import '@/ilots/affectation/planning/grille.css';
import '@/ilots/affectation/planning/planning.css';
import '@/ilots/affectation/planning/impression.css';

const emit = defineEmits<{ fermer: [] }>();
const magasin = usePlanningAffectationStore();

/** Fenêtre ouverte une fois les données relues : ses réglages sont préparés à l'ouverture */
const pret = ref(false);
onMounted(async () => {
    await magasin.charger(false);
    pret.value = true;
});
</script>

<template>
    <AppAlert v-if="magasin.erreur" type="error" :description="magasin.erreur" />
    <FenetreImpression v-else-if="pret" roadmap @fermer="emit('fermer')" />
</template>
