<!-- Fenêtre « Ouvrir » : le planning enregistré devient le plan en cours, modifiable ici ; « Enregistrer » remplace la
     ligne ouverte, « Enregistrer comme nouvelle version » en ajoute une ; fermer sans enregistrer le rétablit -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
    apiFormations,
    type CouleursFormation,
    type PlanFormation,
    type ResumePlanFormation,
    type TypeSequence
} from '@/api/formations';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';
import { LIBELLES_TYPES } from './formations';
import PlanningEditable from './PlanningEditable.vue';

const props = defineProps<{ ligne: ResumePlanFormation; experts: string[]; couleurs: CouleursFormation }>();
const emit = defineEmits<{ close: []; change: [] }>();
const confirmer = useConfirmation();

const samu = props.ligne.samu_name;
/** Ligne enregistrée ouverte ; null : plan jamais enregistré */
const id = ref(props.ligne.id);
const plan = ref<PlanFormation | null>(null);
/** Change à chaque rétablissement : la grille repart avec un historique d'annulation vide */
const reprise = ref(0);
const erreur = ref('');
const message = ref('');
const modifie = computed(() => !!plan.value && !plan.value.enregistre);
const typesPresents = computed(() => [...new Set(plan.value?.sequences.map(s => s.type) ?? [])] as TypeSequence[]);

async function tenter(action: () => Promise<unknown>) {
    erreur.value = '';
    message.value = '';
    try {
        await action();
        return true;
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : 'Action impossible';
        return false;
    }
}
const relire = async () => {
    plan.value = (await apiFormations.lire(samu)).plan;
};

onMounted(() =>
    tenter(async () => {
        if (id.value) {
            const enCours = (await apiFormations.lire(samu)).plan;
            const question = `Le planning en cours de ${samu} a des modifications non enregistrées : elles seront perdues.`;
            if (enCours?.sequences.length && !enCours.enregistre && !(await confirmer(question, 'Ouvrir')))
                return emit('close');
            await apiFormations.ouvrirVersion(id.value);
        }
        await relire();
    })
);

const modification = () =>
    tenter(async () => {
        await relire();
        emit('change');
    });

const renommer = (nomsRelais: string[]) =>
    tenter(async () => {
        await apiFormations.enregistrer(samu, { ...plan.value!.parametres, nomsRelais });
        await relire();
    });

const enregistrer = (nouvelle: boolean) =>
    tenter(async () => {
        if (nouvelle || !id.value) id.value = (await apiFormations.enregistrerVersion(samu)).id;
        else await apiFormations.remplacerVersion(id.value);
        await relire();
        message.value = nouvelle ? 'Nouvelle version enregistrée.' : 'Planning enregistré.';
        emit('change');
    });

const retablir = () =>
    tenter(async () => {
        await apiFormations.ouvrirVersion(id.value!);
        await relire();
        reprise.value++;
        emit('change');
    });

async function fermer() {
    if (id.value && modifie.value) {
        const question = `Les modifications du planning de ${samu} ne sont pas enregistrées : les abandonner ?`;
        if (!(await confirmer(question, 'Abandonner'))) return;
        if (!(await retablir())) return;
    }
    emit('close');
}
</script>

<template>
    <AppModal id="fpFenetre" class="fp-fenetre" opened :title="`Planning de formation : ${samu}`" @close="fermer">
        <div class="fp">
            <div class="fp-barre">
                <div class="fp-vues">
                    <button
                        v-if="id"
                        type="button"
                        class="fp-bouton fp-bouton--principal"
                        :disabled="!modifie"
                        @click="enregistrer(false)"
                    >
                        Enregistrer
                    </button>
                    <button
                        type="button"
                        class="fp-bouton"
                        :disabled="!plan?.sequences.length"
                        @click="enregistrer(true)"
                    >
                        Enregistrer comme nouvelle version
                    </button>
                    <button v-if="id" type="button" class="fp-bouton" :disabled="!modifie" @click="retablir">
                        Annuler les modifications
                    </button>
                </div>
                <span v-if="modifie" class="fp-aide">Modifications non enregistrées.</span>
            </div>
            <p v-if="message" class="fp-succes" role="status">{{ message }}</p>
            <p v-if="erreur" class="fp-alerte" role="alert">{{ erreur }}</p>
            <template v-if="plan">
                <PlanningEditable
                    :key="reprise"
                    :samu="samu"
                    :plan="plan"
                    :experts="experts"
                    :couleurs="couleurs"
                    @change="modification"
                    @renommer="renommer"
                />
                <ul class="fp-legende" aria-label="Légende">
                    <li v-for="t in typesPresents" :key="t">
                        <span class="fp-pastille" :style="{ background: couleurs[t] }"></span>
                        {{ LIBELLES_TYPES[t] }}
                    </li>
                </ul>
            </template>
        </div>
    </AppModal>
</template>
