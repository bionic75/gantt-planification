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
import { apiGestion } from '@/api/inscriptions';
import AppModal from '@/composants/AppModal.vue';
import AppRubrique from '@/composants/AppRubrique.vue';
import { useConfirmation } from '@/composants/confirmation';
import ChampDestinataires from '@/ilots/rida/ChampDestinataires.vue';
import { copierPlanning, LIBELLES_TYPES } from './formations';
import DimensionnementPlan from './DimensionnementPlan.vue';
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
const dimensionnementOuvert = ref(false);
const inscrits = ref<Record<string, number>>({});
const erreur = ref('');
const message = ref('');
/** Planning copié dans le presse-papiers, tel qu'enregistré côté serveur (comme les exports) */
async function copier() {
    erreur.value = '';
    message.value = '';
    try {
        await copierPlanning(apiFormations.copie(samu));
        message.value = 'Planning copié : collez-le dans un mail, Word ou Excel.';
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : 'Copie impossible';
    }
}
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
        const etat = await apiGestion.lire(samu);
        inscrits.value = Object.fromEntries(etat.sequences.map(s => [s.reference, s.inscrits.length]));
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

/** Noms des salles, des relais et des experts ANS : le reste du dimensionnement n'est pas modifiable ici */
const caracteristiques = (p: PlanFormation['parametres']) =>
    tenter(async () => {
        const actuel = plan.value!.parametres;
        await apiFormations.enregistrer(samu, {
            ...actuel,
            salles: actuel.salles.map((s, i) => ({ ...s, nom: p.salles[i]?.nom || s.nom })),
            experts: p.experts,
            experts2: p.experts2,
            nomsRelais: p.nomsRelais
        });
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

/** Envoi par mail du planning affiché, en PDF joint */
const courriel = ref(false);
const adresses = ref<string[]>([]);
const texteMail = ref('');
const envoi = ref(false);
const envoyer = async () => {
    envoi.value = true;
    await tenter(async () => {
        const r = await apiFormations.envoyer(samu, adresses.value, texteMail.value);
        courriel.value = false;
        message.value = `Planning envoyé à ${r.destinataires} destinataire(s).`;
    });
    envoi.value = false;
};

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
                <div v-if="plan?.sequences.some(s => s.date)" class="fp-vues" role="group" aria-label="Diffusion">
                    <a class="fp-bouton" :href="apiFormations.urlExport(samu, 'pptx')" download>PowerPoint</a>
                    <a class="fp-bouton" :href="apiFormations.urlExport(samu, 'pdf')" download>PDF</a>
                    <a class="fp-bouton" :href="apiFormations.urlExport(samu, 'xlsx')" download>Excel</a>
                    <button type="button" class="fp-bouton" @click="copier">Copier</button>
                    <button type="button" class="fp-bouton" :aria-expanded="courriel" @click="courriel = !courriel">
                        Envoyer par mail
                    </button>
                </div>
            </div>
            <p v-if="modifie" class="fp-aide">
                Modifications non enregistrées (les exports et le mail reprennent le planning affiché).
            </p>
            <form v-if="courriel" class="fp-courriel" @submit.prevent="envoyer">
                <ChampDestinataires
                    v-model="adresses"
                    libelle="Destinataires"
                    :chercher="apiFormations.destinataires"
                    aide="Comptes proposés dès les premières lettres ; adresses extérieures acceptées (Entrée pour valider)."
                />
                <label>
                    Message (facultatif)
                    <textarea v-model="texteMail" rows="3" maxlength="4000"></textarea>
                </label>
                <button type="submit" class="fp-bouton fp-bouton--principal" :disabled="!adresses.length || envoi">
                    {{ envoi ? 'Envoi…' : 'Envoyer le planning en PDF' }}
                </button>
            </form>
            <p v-if="message" class="fp-succes" role="status">{{ message }}</p>
            <p v-if="erreur" class="fp-alerte" role="alert">{{ erreur }}</p>
            <AppRubrique
                v-if="plan"
                v-model:ouverte="dimensionnementOuvert"
                titre="Dimensionnement du plan"
                id-corps="fpDimensionnement"
                icone="mesure"
                description="Consultation ; seuls les noms des salles, des relais et des experts se modifient"
            >
                <DimensionnementPlan :parametres="plan.parametres" :experts="experts" @modifier="caracteristiques" />
            </AppRubrique>
            <template v-if="plan">
                <PlanningEditable
                    :key="reprise"
                    :samu="samu"
                    :plan="plan"
                    :experts="experts"
                    :couleurs="couleurs"
                    :inscrits="inscrits"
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
