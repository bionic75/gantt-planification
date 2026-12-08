<!-- RIDA › rubrique pliable d'un onglet, au modèle commun (AppRubrique) ; état plié/déplié mémorisé sur ce poste -->
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import AppRubrique from '@/composants/AppRubrique.vue';
import type { NomIconeRubrique } from '@/composants/IconeRubrique.vue';

const props = defineProps<{
    id: string;
    titre: string;
    icone: NomIconeRubrique;
    description?: string;
    ouvertParDefaut?: boolean;
}>();

const CLE = 'rida.param.rubriques';
const ouverte = ref(props.ouvertParDefaut ?? false);

function lire(): Record<string, boolean> {
    try {
        return JSON.parse(localStorage.getItem(CLE) ?? '{}');
    } catch {
        return {};
    }
}
watch(ouverte, memoriser);
onMounted(() => {
    const memo = lire()[props.id];
    if (typeof memo === 'boolean') ouverte.value = memo;
});
function memoriser() {
    try {
        localStorage.setItem(CLE, JSON.stringify({ ...lire(), [props.id]: ouverte.value }));
    } catch {
        /* stockage indisponible : l'état n'est pas conservé */
    }
}
</script>

<template>
    <AppRubrique
        v-model:ouverte="ouverte"
        :titre="titre"
        :icone="icone"
        :description="description"
        :id-corps="`rida-rubrique-${id}`"
    >
        <slot />
    </AppRubrique>
</template>
