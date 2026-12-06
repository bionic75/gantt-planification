<!-- RIDA › icône stylisée d'un onglet (liste, porteurs, tableau d'un RIDA, paramétrage) : tracés constants, décorative.
     `tuile` : pastille colorée avant le titre de l'onglet ; sinon icône seule dans la barre d'onglets. -->
<script setup lang="ts">
import { computed } from 'vue';

export type NomIconeRida = 'liste' | 'porteurs' | 'tableau' | 'param';

const props = withDefaults(defineProps<{ nom: NomIconeRida; tuile?: boolean }>(), { tuile: false });

const TRACES: Record<NomIconeRida, string> = {
    // Bloc-notes à cases cochées : la liste des RIDA
    liste: '<rect x="5" y="4" width="14" height="17" rx="2.2"/><path d="M9 4V3h6v1"/><path d="m8.5 10 1.2 1.2 2-2.2M14 10.4h2.5m-8 4.6 1.2 1.2 2-2.2M14 15.4h2.5"/>',
    // Personne portant un fanion : les actions par porteur
    porteurs:
        '<circle cx="8.5" cy="8.5" r="3.3"/><path d="M2.5 20.5c0-3.5 2.7-5.8 6-5.8s6 2.3 6 5.8"/><path d="M18 3.5v8m0-8h3.5l-1 2.2 1 2.2H18"/>',
    // Tableau à en-tête : le tableau d'un RIDA
    tableau: '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="M3 9.5h18M3 14.5h18M9.5 9.5v10"/>',
    // Curseurs de réglage : le paramétrage
    param: '<path d="M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20"/><circle cx="15" cy="7" r="2.4"/><circle cx="9" cy="17" r="2.4"/>'
};
const traces = computed(() => TRACES[props.nom]);
</script>

<template>
    <span class="rida-icone" :class="[`rida-icone--${nom}`, { 'rida-icone--tuile': tuile }]" aria-hidden="true">
        <!-- Tracés constants du composant, jamais de donnée saisie -->
        <!-- eslint-disable vue/no-v-html -->
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            v-html="traces"
        />
        <!-- eslint-enable vue/no-v-html -->
    </span>
</template>
