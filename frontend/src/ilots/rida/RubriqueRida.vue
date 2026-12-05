<!-- RIDA › rubrique pliable du Paramétrage, même modèle que les sections de l'onglet Administration
     (AppSectionAdmin) ; état plié/déplié mémorisé sur ce poste -->
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import AppSectionAdmin, { type TeinteSection } from '@/composants/AppSectionAdmin.vue';

const props = defineProps<{ id: string; titre: string; teinte: TeinteSection; ouvertParDefaut?: boolean }>();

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
    <AppSectionAdmin v-model:ouverte="ouverte" :titre="titre" :id-corps="`rida-rubrique-${id}`" :teinte="teinte">
        <slot />
    </AppSectionAdmin>
</template>
