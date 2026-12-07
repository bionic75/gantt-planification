<!-- Formations présentielles › paramétrage : couleur de chaque type de séquence (commune à tous les SAMU) -->
<script setup lang="ts">
import type { CouleursFormation, TypeSequence } from '@/api/formations';
import { LIBELLES_TYPES } from './formations';

defineProps<{ couleurs: CouleursFormation }>();
const emit = defineEmits<{ couleur: [TypeSequence, string] }>();
const types = Object.keys(LIBELLES_TYPES) as TypeSequence[];
</script>

<template>
    <div class="fp-champs">
        <label v-for="t in types" :key="t">
            {{ LIBELLES_TYPES[t] }}
            <input
                :id="`fpCouleur-${t}`"
                type="color"
                :value="couleurs[t]"
                @change="emit('couleur', t, ($event.target as HTMLInputElement).value)"
            />
        </label>
    </div>
</template>
