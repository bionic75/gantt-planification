<!-- RIDA › entête de colonne triable (tri d'affichage, clic : croissant, décroissant, aucun) -->
<script setup lang="ts">
import type { EtatTri } from './tri';

const props = defineProps<{ cle: string; titre: string; tri: EtatTri | null }>();
defineEmits<{ trier: [string] }>();

const sens = () => (props.tri?.cle === props.cle ? props.tri.sens : null);
</script>

<template>
    <th scope="col" :aria-sort="sens() === 'asc' ? 'ascending' : sens() === 'desc' ? 'descending' : 'none'">
        <button type="button" class="rida-tri" :title="`Trier par ${titre.toLowerCase()}`" @click="$emit('trier', cle)">
            {{ titre }}
            <span v-if="sens()" aria-hidden="true">{{ sens() === 'asc' ? '▲' : '▼' }}</span>
        </button>
    </th>
</template>
