<!-- RIDA › entête de colonne triable (clic : croissant, décroissant, aucun) et réagençable
     (glisser-déposer, ou Alt + flèche gauche/droite au clavier) -->
<script setup lang="ts">
import { ref } from 'vue';
import type { EtatTri } from './tri';

const props = defineProps<{ cle: string; titre: string; tri: EtatTri | null; deplacable?: boolean }>();
const emit = defineEmits<{
    trier: [string];
    deposer: [de: string, vers: string];
    decaler: [cle: string, sens: -1 | 1];
}>();

const survol = ref(false);
const sens = () => (props.tri?.cle === props.cle ? props.tri.sens : null);

function depart(e: DragEvent) {
    e.dataTransfer?.setData('text/rida-colonne', props.cle);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}
function survolee(e: DragEvent) {
    if (!props.deplacable || !e.dataTransfer?.types.includes('text/rida-colonne')) return;
    e.preventDefault();
    survol.value = true;
}
function depose(e: DragEvent) {
    survol.value = false;
    const de = e.dataTransfer?.getData('text/rida-colonne');
    if (props.deplacable && de) {
        e.preventDefault();
        emit('deposer', de, props.cle);
    }
}
function clavier(e: KeyboardEvent) {
    if (!props.deplacable || !e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    emit('decaler', props.cle, e.key === 'ArrowLeft' ? -1 : 1);
}
</script>

<template>
    <th
        scope="col"
        :class="{ 'rida-colonne--cible': survol }"
        :draggable="deplacable ? 'true' : undefined"
        :aria-sort="sens() === 'asc' ? 'ascending' : sens() === 'desc' ? 'descending' : 'none'"
        @dragstart="depart"
        @dragover="survolee"
        @dragleave="survol = false"
        @drop="depose"
    >
        <button
            type="button"
            class="rida-tri"
            :title="`Trier par ${titre.toLowerCase()}${deplacable ? ' · glisser pour déplacer la colonne (Alt + ← →)' : ''}`"
            @click="emit('trier', cle)"
            @keydown="clavier"
        >
            {{ titre }}
            <span v-if="sens()" aria-hidden="true">{{ sens() === 'asc' ? '▲' : '▼' }}</span>
        </button>
    </th>
</template>
