<!-- Rubrique de l'accueil : en-tête en bandeau, repliable ; l'état replié est mémorisé par navigateur -->
<script setup lang="ts">
import { ref } from 'vue';
import { lireReplis, memoriserRepli } from './replis';

const props = defineProps<{ id: string; titre: string; large?: boolean }>();
const replie = ref(lireReplis().has(props.id));

function basculer() {
    replie.value = !replie.value;
    memoriserRepli(props.id, replie.value);
}
</script>

<template>
    <section
        class="ac-carte ac-rubrique"
        :class="{ 'ac-carte--large': large, 'ac-rubrique--repliee': replie }"
        :aria-labelledby="`ac-${id}`"
        :data-testid="`rubrique-${id}`"
    >
        <div class="ac-rubrique__entete">
            <h3 :id="`ac-${id}`" class="ac-carte__titre ac-rubrique__titre">
                <button
                    type="button"
                    class="ac-rubrique__bascule"
                    :aria-expanded="replie ? 'false' : 'true'"
                    :aria-controls="`ac-${id}-corps`"
                    :data-testid="`rubrique-${id}-bascule`"
                    @click="basculer"
                >
                    <svg class="ac-rubrique__chevron" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                    </svg>
                    <span>{{ titre }}</span>
                </button>
            </h3>
            <div v-show="!replie" class="ac-rubrique__actions"><slot name="actions" /></div>
        </div>
        <div v-show="!replie" :id="`ac-${id}-corps`" class="ac-rubrique__corps"><slot /></div>
    </section>
</template>
