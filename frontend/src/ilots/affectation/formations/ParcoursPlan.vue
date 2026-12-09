<!-- Fil d'étapes d'un nouveau plan (création ou duplication) : ce qui est fait, ce qui reste à faire -->
<script setup lang="ts">
import type { EtapeParcours } from './formations';

defineProps<{ etapes: EtapeParcours[] }>();
</script>

<template>
    <ol class="fp-parcours" aria-label="Étapes du nouveau plan">
        <li
            v-for="(e, i) in etapes"
            :key="e.libelle"
            :class="`fp-parcours__etape fp-parcours__etape--${e.etat}`"
            :aria-current="e.etat === 'en-cours' ? 'step' : undefined"
        >
            <span class="fp-parcours__rond" aria-hidden="true">{{ e.etat === 'fait' ? '✓' : i + 1 }}</span>
            <span>
                <strong>{{ e.libelle }}</strong>
                <small>{{ e.detail }}</small>
            </span>
        </li>
    </ol>
</template>

<style scoped>
.fp-parcours {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 28px;
    margin: 16px 0;
    padding: 12px 16px;
    list-style: none;
    border: 1px solid #c9d4ea;
    border-radius: 8px;
    background: #f6f9ff;
}
.fp-parcours__etape {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    max-width: 330px;
    color: #667;
}
.fp-parcours__etape strong,
.fp-parcours__etape small {
    display: block;
}
.fp-parcours__etape small {
    font-size: 12px;
}
.fp-parcours__rond {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid #b0bcd4;
    font-size: 13px;
    font-weight: 700;
}
.fp-parcours__etape--en-cours {
    color: #0d47a1;
}
.fp-parcours__etape--en-cours .fp-parcours__rond {
    border-color: #1565c0;
    background: #1565c0;
    color: #fff;
}
.fp-parcours__etape--fait {
    color: #1e7e34;
}
.fp-parcours__etape--fait .fp-parcours__rond {
    border-color: #1e7e34;
    background: #e6f4ea;
}
</style>
