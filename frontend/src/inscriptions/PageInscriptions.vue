<!-- Page d'un SAMU, sans compte : son planning validé et l'inscription de ses apprenants -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiPageSamu, type EtatInscriptions } from '@/api/inscriptions';
import ListeInscriptions from '@/ilots/affectation/formations/ListeInscriptions.vue';

const token = window.location.pathname.split('/').filter(Boolean).at(-1) ?? '';
const saisiPar = ref(sessionStorage.getItem('inscriptionsSaisiPar') ?? '');
const nom = ref('');
const api = apiPageSamu(token, () => saisiPar.value);
const etat = ref<EtatInscriptions | null>(null);
const erreur = ref('');
const pret = computed(() => !!saisiPar.value && !!etat.value);

async function lire() {
    try {
        etat.value = await api.lire();
        erreur.value = '';
    } catch (e) {
        etat.value = null;
        erreur.value = e instanceof Error ? e.message : 'Page indisponible';
    }
}
function identifier() {
    saisiPar.value = nom.value.trim();
    sessionStorage.setItem('inscriptionsSaisiPar', saisiPar.value);
}
onMounted(lire);
</script>

<template>
    <p v-if="erreur" role="alert">{{ erreur }}</p>
    <template v-if="etat">
        <h1>Inscriptions aux formations — {{ etat.samu }}</h1>
        <form v-if="!saisiPar" @submit.prevent="identifier">
            <p><label for="saisiPar">Votre nom (conservé dans l’historique des inscriptions)</label></p>
            <input id="saisiPar" v-model="nom" required maxlength="100" />
            <button type="submit">Continuer</button>
        </form>
        <template v-if="pret">
            <p>Saisie par {{ saisiPar }}. Chaque inscription est enregistrée immédiatement.</p>
            <p v-if="!etat.sequences.length">Le planning est en préparation.</p>
            <ListeInscriptions :etat="etat" :actions="api" @change="lire" />
        </template>
    </template>
</template>
