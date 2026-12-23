<!-- Aide à l'affectation › Planning des déploiements : nombre de ressources nécessaires par activité (VFT, test des
     prérequis, formation « utilisateurs », accompagnement, visite métier) du déploiement d'un SAMU dont le profil
     « Chef de projet » a la charge. Seul ce nombre change : les dates restent celles de l'Administration (le nombre
     se saisit même sans dates). -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import { apiAffectation, type Deploiement } from '@/api/affectation';
import AppModal from '@/composants/AppModal.vue';
import { definitionEtape } from './grille';
import { usePlanningAffectationStore } from './magasin';
import {
    changements,
    lignesRessources,
    nombreValide,
    reductions,
    RESSOURCES_MAX,
    RESSOURCES_MIN
} from './ressources-necessaires';

const props = defineProps<{ deploiement: Deploiement }>();
const emit = defineEmits<{ fermer: []; enregistre: [texte: string] }>();

const magasin = usePlanningAffectationStore();
const lignes = ref(lignesRessources(props.deploiement));
const erreur = ref('');
const enCours = ref(false);

const libelle = (cle: string) => definitionEtape(magasin.contexte, cle).label;
const baisses = computed(() => reductions(lignes.value).map(libelle));
const modifie = computed(() => Object.keys(changements(lignes.value) ?? { invalide: 1 }).length > 0);

async function enregistrer() {
    const corps = changements(lignes.value);
    if (!corps) {
        erreur.value = `Indiquez, pour chaque activité, un nombre de ressources de ${RESSOURCES_MIN} à ${RESSOURCES_MAX}.`;
        return;
    }
    if (!Object.keys(corps).length) {
        emit('fermer');
        return;
    }
    enCours.value = true;
    erreur.value = '';
    try {
        await apiAffectation.ressourcesNecessaires(props.deploiement.id, corps);
        await magasin.relireDeploiements();
        emit('enregistre', `${props.deploiement.samu_name} : ressources nécessaires mises à jour.`);
        emit('fermer');
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : String(e);
    } finally {
        enCours.value = false;
    }
}
</script>

<template>
    <AppModal
        id="affRessourcesModal"
        :opened="true"
        :title="`Ressources nécessaires — ${deploiement.samu_name}`"
        class="aff-ressources"
        @close="emit('fermer')"
    >
        <p class="aff-muted aff-ressources__intro">
            Nombre d'experts à affecter à chaque activité de ce déploiement ({{ RESSOURCES_MIN }} à
            {{ RESSOURCES_MAX }}).
        </p>
        <div v-for="l in lignes" :key="l.cle" class="aff-ressources__ligne">
            <label :for="`affNeeded-${l.cle}`">{{ libelle(l.cle) }}</label>
            <input
                :id="`affNeeded-${l.cle}`"
                v-model="l.saisie"
                type="number"
                :min="RESSOURCES_MIN"
                :max="RESSOURCES_MAX"
                step="1"
                :disabled="enCours"
                :class="{ 'aff-ressources__invalide': l.avecPeriode && !nombreValide(l.saisie) }"
                :data-testid="`ressources-${l.cle}`"
            />
            <span v-if="!l.avecPeriode" class="aff-muted aff-ressources__absente">Dates non encore définies</span>
        </div>
        <p v-if="baisses.length" class="aff-ressources__alerte" role="status">
            Baisse du nombre de ressources ({{ baisses.join(', ') }}) : les experts affectés en surnombre seront retirés
            de l'activité.
        </p>
        <template #footer>
            <span class="aff-error" role="alert">{{ erreur }}</span>
            <button type="button" class="aff-btn" :disabled="enCours" @click="emit('fermer')">Annuler</button>
            <button
                type="button"
                class="aff-btn aff-btn-primary"
                :disabled="enCours || !modifie"
                data-testid="ressources-enregistrer"
                @click="enregistrer"
            >
                Enregistrer
            </button>
        </template>
    </AppModal>
</template>

<style>
.gp-modale.aff-ressources .gp-modale__boite {
    width: min(480px, 94vw);
}
.aff-ressources__intro {
    margin: 0 0 12px;
}
.aff-ressources__ligne {
    display: grid;
    grid-template-columns: 1fr 80px;
    align-items: center;
    gap: 4px 12px;
    padding: 6px 0;
    border-top: 1px solid #eef1f6;
}
.aff-ressources__ligne input {
    width: 80px;
    padding: 4px 6px;
}
.aff-ressources__invalide {
    border-color: #b3261e;
}
.aff-ressources__absente {
    grid-column: 1 / -1;
    font-size: 12px;
}
.aff-ressources__alerte {
    margin: 12px 0 0;
    padding: 8px 10px;
    border-radius: 6px;
    background: #fff4e5;
    color: #8a4b00;
    font-size: 13px;
}
</style>
