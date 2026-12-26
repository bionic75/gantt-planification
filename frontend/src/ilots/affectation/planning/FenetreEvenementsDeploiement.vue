<!-- Aide à l'affectation › Planning des déploiements : événements du déploiement d'un SAMU dont le profil « Chef de
     projet » a la charge. Pour chaque activité datée : relier un événement déjà existant du SAMU, ou en créer un. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiAffectation, type CandidatsActivite, type Deploiement } from '@/api/affectation';
import AppModal from '@/composants/AppModal.vue';
import LienEvenement from '../administration/LienEvenement.vue';
import { definitionEtape } from './grille';
import { usePlanningAffectationStore } from './magasin';
import { activitesEvenements, datesActiviteDeploiement, sansEvenement } from './evenements-deploiement';

const props = defineProps<{ deploiement: Deploiement }>();
const emit = defineEmits<{ fermer: []; annonce: [texte: string] }>();

const magasin = usePlanningAffectationStore();
const activites = computed(() => activitesEvenements(props.deploiement));
/** undefined : recherche en cours ; null : indisponibles */
const candidats = ref<Record<string, CandidatsActivite> | null | undefined>(undefined);
const erreur = ref('');
let modifie = false;

const libelle = (cle: string) => definitionEtape(magasin.contexte, cle).label;
const candidatsDe = (cle: string) => (candidats.value === undefined ? undefined : (candidats.value?.[cle] ?? null));
const manquants = computed(() => activites.value.filter(k => sansEvenement(candidatsDe(k))).length);

async function charger() {
    try {
        candidats.value = (await apiAffectation.candidatsEvenements(props.deploiement.id)).candidates;
    } catch {
        candidats.value = null;
    }
}

function liaison(cle: string, maj: Partial<CandidatsActivite>) {
    const c = candidats.value?.[cle];
    if (c) Object.assign(c, maj);
    modifie = true;
}

async function recharger() {
    modifie = true;
    await charger();
}

async function fermer() {
    if (modifie) await magasin.relireDeploiements();
    emit('fermer');
}

onMounted(charger);
</script>

<template>
    <AppModal
        id="affEvenementsModal"
        :opened="true"
        :title="`Événements — ${deploiement.samu_name}`"
        class="aff-evenements"
        @close="fermer"
    >
        <p class="aff-muted aff-evenements__intro">
            Pour chaque activité datée de ce déploiement : raccrochez un événement déjà créé pour ce SAMU, ou créez-le
            aux dates de l'activité.
        </p>
        <p
            v-if="candidats && manquants"
            class="aff-evenements__manque"
            role="status"
            data-testid="evenements-manquants"
        >
            {{ manquants }} activité(s) sans événement.
        </p>
        <p v-if="!activites.length" class="aff-muted">Aucune activité datée : saisissez d'abord les dates.</p>
        <div v-for="k in activites" :key="k" class="aff-evenements__ligne" :data-testid="`evenements-${k}`">
            <strong>{{ libelle(k) }}</strong>
            <LienEvenement
                :projet-id="deploiement.id"
                :cle="k"
                :libelle="libelle(k)"
                :samu="deploiement.samu_name"
                :candidats="candidatsDe(k)"
                :dates="datesActiviteDeploiement(deploiement, k)"
                compact
                @liaison="maj => liaison(k, maj)"
                @recharger="recharger"
                @erreur="erreur = $event"
                @annonce="emit('annonce', $event)"
            />
        </div>
        <template #footer>
            <span class="aff-error" role="alert">{{ erreur }}</span>
            <button type="button" class="aff-btn aff-btn-primary" data-testid="evenements-fermer" @click="fermer">
                Fermer
            </button>
        </template>
    </AppModal>
</template>

<style>
.gp-modale.aff-evenements .gp-modale__boite {
    width: min(720px, 96vw);
}
.aff-evenements__intro {
    margin: 0 0 12px;
}
.aff-evenements__manque {
    margin: 0 0 10px;
    padding: 6px 10px;
    border-radius: 8px;
    background: #fff4e0;
    color: #8a5a00;
    font-size: 13px;
}
.aff-evenements__ligne {
    display: grid;
    grid-template-columns: 170px 1fr;
    align-items: start;
    gap: 4px 12px;
    padding: 8px 0;
    border-top: 1px solid #eef1f6;
}
</style>
