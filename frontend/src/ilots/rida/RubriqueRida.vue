<!-- RIDA › grande rubrique pliable du Paramétrage : titre bien visible, séparation entre rubriques, état plié/déplié
     mémorisé sur ce poste -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';

const props = defineProps<{ id: string; titre: string; resume?: string; ouverteParDefaut?: boolean }>();

const CLE = 'rida.param.rubriques';
const ouverte = ref(props.ouverteParDefaut ?? true);

function lire(): Record<string, boolean> {
    try {
        return JSON.parse(localStorage.getItem(CLE) ?? '{}');
    } catch {
        return {};
    }
}
onMounted(() => {
    const memo = lire()[props.id];
    if (typeof memo === 'boolean') ouverte.value = memo;
});
function basculer(e: Event) {
    ouverte.value = (e.target as HTMLDetailsElement).open;
    try {
        localStorage.setItem(CLE, JSON.stringify({ ...lire(), [props.id]: ouverte.value }));
    } catch {
        /* stockage indisponible : l'état n'est pas conservé */
    }
}
</script>

<template>
    <details class="rida-rubrique" :open="ouverte" :data-rubrique="id" @toggle="basculer">
        <summary class="rida-rubrique__titre">
            <span class="rida-rubrique__chevron" aria-hidden="true"></span>
            <h2>{{ titre }}</h2>
            <span v-if="resume" class="rida-rubrique__resume">{{ resume }}</span>
        </summary>
        <div class="rida-rubrique__corps"><slot /></div>
    </details>
</template>

<style scoped>
.rida-rubrique {
    border-top: 3px solid #d5dbdb;
    padding-top: 6px;
}
.rida-rubrique__titre {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 4px;
    cursor: pointer;
    list-style: none;
    user-select: none;
}
.rida-rubrique__titre::-webkit-details-marker {
    display: none;
}
.rida-rubrique__titre:hover h2,
.rida-rubrique__titre:focus-visible h2 {
    color: #1d70b7;
}
.rida-rubrique__titre h2 {
    margin: 0;
    font-size: 22px;
    color: #2c3e50;
}
.rida-rubrique__resume {
    margin-left: auto;
    color: #7f8c8d;
    font-size: 13px;
}
.rida-rubrique__chevron {
    width: 0;
    height: 0;
    flex: none;
    border-left: 8px solid transparent;
    border-right: 8px solid transparent;
    border-top: 10px solid #1d70b7;
    transition: transform 0.15s;
}
.rida-rubrique:not([open]) .rida-rubrique__chevron {
    transform: rotate(-90deg);
}
.rida-rubrique__corps {
    padding: 4px 4px 28px;
}
</style>
