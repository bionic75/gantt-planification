<!-- Formations présentielles › planning enregistré : glisser-déposer, séquences mises de côté, contenu des cellules -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import { apiFormations, type CouleursFormation, type PlanFormation, type SequenceFormation } from '@/api/formations';
import { useConfirmation } from '@/composants/confirmation';
import EditeurSequence from './EditeurSequence.vue';
import { anomalies, deposer, LIBELLES_POPULATIONS } from './formations';
import GrilleSemaine from './GrilleSemaine.vue';

const props = defineProps<{ samu: string; plan: PlanFormation; experts: string[]; couleurs: CouleursFormation }>();
const emit = defineEmits<{ change: [] }>();
const confirmer = useConfirmation();

const salles = computed(() => props.plan.parametres.salles);
const edition = computed(() => ({
    salles: salles.value.flatMap((s, i) => (s.positions > 0 ? [i] : [])),
    lundi: props.plan.parametres.lundi
}));
const cote = computed(() => props.plan.sequences.filter(s => !s.date));
const alertes = computed(() => anomalies(props.plan.sequences));
const choisie = ref<SequenceFormation | null>(null);
const erreur = ref('');
let saisie: { sequence: SequenceFormation; ecart: number } | null = null;

async function executer(action: () => Promise<unknown>) {
    erreur.value = '';
    try {
        await action();
        choisie.value = null;
        emit('change');
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : 'Action impossible';
    }
}
const enregistrer = (s: SequenceFormation) =>
    executer(() => (s.id ? apiFormations.modifierSequence(s) : apiFormations.ajouterSequence(props.samu, s)));

async function supprimer(id: number) {
    if (await confirmer('Supprimer définitivement cette séquence ?', 'Supprimer'))
        await executer(() => apiFormations.supprimerSequence(id));
}

function saisir(sequence: SequenceFormation, ecart: number) {
    saisie = { sequence, ecart };
}
function saisirCote(e: DragEvent, sequence: SequenceFormation) {
    e.dataTransfer?.setData('text/plain', String(sequence.id));
    saisir(sequence, 0);
}
function poser(date: string, salle: number, minutes: number) {
    if (!saisie) return;
    const { sequence, ecart } = saisie;
    saisie = null;
    void enregistrer(deposer(sequence, date, salle, minutes - ecart));
}
function mettreDeCote() {
    const sequence = saisie?.sequence;
    saisie = null;
    if (sequence?.date) void enregistrer({ ...sequence, date: '' });
}

function ajouter() {
    erreur.value = '';
    choisie.value = {
        date: '',
        debut: '09:00',
        fin: '10:30',
        salle: edition.value.salles[0] ?? 0,
        population: 'AUTRES',
        type: 'ans_autres',
        formateurs: [],
        capacite: 0
    };
}
function modifier(s: SequenceFormation) {
    erreur.value = '';
    choisie.value = s;
}
const h = (t: string) => t.replace(':', 'h').replace(/^0/, '');
</script>

<template>
    <p class="fp-aide">
        Glissez une séquence pour la déplacer, ou dans « Mises de côté » pour la replacer plus tard. Cliquez dessus pour
        modifier son contenu.
    </p>
    <p v-if="erreur && !choisie" class="fp-alerte" role="alert">{{ erreur }}</p>
    <ul v-if="alertes.length" class="fp-alerte" aria-label="Points à vérifier">
        <li v-for="a in alertes" :key="a">{{ a }}</li>
    </ul>
    <div class="fp-editable">
        <div class="fp-editable-grille">
            <GrilleSemaine
                :sequences="plan.sequences"
                :salles="salles"
                :couleurs="couleurs"
                :edition="edition"
                @modifier="modifier"
                @saisir="saisir"
                @deposer="poser"
            />
        </div>
        <aside class="fp-cote" aria-label="Séquences mises de côté" @dragover.prevent @drop.prevent="mettreDeCote">
            <h4>Mises de côté</h4>
            <button
                v-for="s in cote"
                :key="s.id"
                type="button"
                class="fp-carte"
                draggable="true"
                :style="{ background: s.couleur || couleurs[s.type] }"
                @dragstart="saisirCote($event, s)"
                @click="modifier(s)"
            >
                <strong>{{ h(s.debut) }} - {{ h(s.fin) }}</strong>
                <span>{{ LIBELLES_POPULATIONS[s.population] }}</span>
                <small>{{ s.formateurs.join(' + ') }}</small>
            </button>
            <p v-if="!cote.length" class="fp-aide">Déposez ici une séquence à replacer.</p>
            <button type="button" class="fp-bouton" @click="ajouter">Ajouter une séquence</button>
        </aside>
    </div>
    <EditeurSequence
        v-if="choisie"
        :sequence="choisie"
        :salles="salles"
        :experts="experts"
        :couleurs="couleurs"
        :erreur="erreur"
        @close="choisie = null"
        @enregistrer="enregistrer"
        @supprimer="supprimer"
    />
</template>
