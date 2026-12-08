<!-- Formations présentielles › planning (enregistré, ou proposition enregistrée à la première modification) : glisser-déposer, séquences mises de côté, contenu des cellules -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
    apiFormations,
    type CalendrierFormation,
    type CouleursFormation,
    type PlanFormation,
    type SequenceFormation
} from '@/api/formations';
import { useConfirmation } from '@/composants/confirmation';
import EditeurSequence from './EditeurSequence.vue';
import { ajouterJours, anomalies, compter, grille, placer, libellePopulation } from './formations';
import GrilleSemaine from './GrilleSemaine.vue';
import { creerHistorique } from './historique';

const props = defineProps<{
    samu: string;
    plan: Pick<PlanFormation, 'parametres' | 'sequences'>;
    experts: string[];
    couleurs: CouleursFormation;
    /** Proposition : enregistre le planning et renvoie ses séquences ; null si abandon */
    retenir?: () => Promise<SequenceFormation[] | null>;
    /** Apprenants inscrits par référence : déplacer ou supprimer leur séquence se confirme */
    inscrits?: Record<string, number>;
}>();
const emit = defineEmits<{ change: []; renommer: [nomsRelais: string[]] }>();
const confirmer = useConfirmation();

const salles = computed(() => props.plan.parametres.salles);
const edition = computed(() => ({
    salles: salles.value.flatMap((s, i) => (s.positions > 0 ? [i] : [])),
    lundi: props.plan.parametres.lundi,
    jusqua: jusqua.value,
    retirees: retirees.value
}));
/** Dernière semaine ajoutée à la demande */
const jusqua = ref('');
/** Semaines supprimées : masquées tant qu'elles restent vides */
const retirees = ref<string[]>([]);
watch(
    () => props.samu,
    () => {
        jusqua.value = '';
        retirees.value = [];
    }
);
// Une semaine qui retrouve des séquences (annulation, dépôt) n'est plus considérée comme supprimée
watch(
    () => props.plan.sequences,
    sequences => {
        retirees.value = retirees.value.filter(l => !sequences.some(s => s.date >= l && s.date <= ajouterJours(l, 6)));
    }
);
function ajouterSemaine() {
    // Une semaine supprimée au milieu du planning est d'abord rétablie
    const affichees = grille(props.plan.sequences, edition.value).map(s => s.lundi);
    const trou = [...retirees.value].sort().find(l => l < affichees.at(-1)! && !affichees.includes(l));
    if (trou) {
        retirees.value = retirees.value.filter(l => l !== trou);
        return;
    }
    retirees.value = [];
    const dernier = grille(props.plan.sequences, edition.value).at(-1)!.lundi;
    jusqua.value = ajouterJours(dernier, 7);
}
const calendrier = ref<CalendrierFormation | null>(null);
watch(
    () => props.samu,
    async samu => {
        calendrier.value = null;
        if (!samu) return;
        // Repères facultatifs : le planning reste utilisable sans eux
        const lu = await apiFormations.calendrier(samu).catch(() => null);
        if (samu === props.samu) calendrier.value = lu;
    },
    { immediate: true }
);
const cote = computed(() => props.plan.sequences.filter(s => !s.date));
const alertes = computed(() =>
    anomalies(props.plan.sequences, props.plan.parametres.nomsRelais, calendrier.value?.feries)
);
const compteurs = computed(() => compter(props.plan.sequences, props.plan.parametres.effectifs));
const choisie = ref<SequenceFormation | null>(null);
const erreur = ref('');
let saisie: { sequence: SequenceFormation; ecart: number } | null = null;

const historique = creerHistorique(apiFormations);
const taille = historique.taille;
watch(
    () => props.samu,
    () => historique.vider()
);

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
/** Séquence telle qu'elle est enregistrée, avant la modification */
const etat = (id: number) => props.plan.sequences.find(x => x.id === id);

const nbInscrits = (s?: SequenceFormation) => (s?.reference && props.inscrits?.[s.reference]) || 0;
const enregistrer = async (s: SequenceFormation, avant = s.id ? etat(s.id) : undefined) => {
    const deplacee = !!avant && (avant.date !== s.date || avant.debut !== s.debut || avant.salle !== s.salle);
    const n = nbInscrits(avant);
    if (deplacee && n && !(await confirmer(`${n} apprenant(s) inscrit(s) à cette séquence. La déplacer ?`, 'Déplacer')))
        return;
    await executer(async () => {
        if (s.id) {
            await apiFormations.modifierSequence(s);
            if (avant) historique.noter({ type: 'modifiee', avant: { ...avant } });
        } else {
            const { id } = await apiFormations.ajouterSequence(props.samu, s);
            historique.noter({ type: 'ajoutee', id });
        }
    });
};

const annuler = () => executer(() => historique.annuler(props.samu));

const racine = ref<HTMLElement | null>(null);
function clavier(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
    // Pas dans un champ de saisie, ni quand l'onglet est masqué ou une fenêtre ouverte
    if ((e.target as HTMLElement).closest('input, textarea, select') || choisie.value) return;
    if (!racine.value?.offsetParent || !taille.value) return;
    e.preventDefault();
    void annuler();
}
onMounted(() => window.addEventListener('keydown', clavier));
onBeforeUnmount(() => window.removeEventListener('keydown', clavier));

async function supprimer(id: number) {
    const avant = etat(id);
    const n = nbInscrits(avant);
    const question = n ? `${n} apprenant(s) inscrit(s) à cette séquence. La supprimer ?` : 'Supprimer cette séquence ?';
    if (!(await confirmer(question, 'Supprimer'))) return;
    await executer(async () => {
        await apiFormations.supprimerSequence(id);
        if (avant) historique.noter({ type: 'supprimee', avant: { ...avant } });
    });
}

/** Séquence modifiable : celle d'une proposition est d'abord enregistrée avec tout le planning */
async function enregistree(s: SequenceFormation) {
    if (!props.retenir) return s;
    if (!props.samu) {
        erreur.value = 'Choisissez un SAMU (étape 1) pour modifier ce planning.';
        return null;
    }
    const sequences = await props.retenir();
    if (sequences) historique.vider();
    return sequences?.find(x => x.date === s.date && x.salle === s.salle && x.debut === s.debut) ?? null;
}

async function mettreSequenceDeCote(sequence: SequenceFormation) {
    erreur.value = '';
    const s = await enregistree(sequence);
    if (s) await enregistrer({ ...s, date: '' }, s);
}
/** Supprime une semaine ; ses séquences passent dans « Mises de côté » */
async function retirerSemaine(lundi: string) {
    erreur.value = '';
    const fin = ajouterJours(lundi, 6);
    const deLaSemaine = (liste: SequenceFormation[]) => liste.filter(s => s.date >= lundi && s.date <= fin);
    let sequences = deLaSemaine(props.plan.sequences);
    if (sequences.length) {
        const n = sequences.reduce((total, s) => total + nbInscrits(s), 0);
        const inscrits = n ? ` ${n} apprenant(s) y sont inscrit(s).` : '';
        const question = `Supprimer cette semaine ? Ses ${sequences.length} séquence(s) passent dans « Mises de côté ».${inscrits}`;
        if (!(await confirmer(question, 'Supprimer la semaine'))) return;
        if (props.retenir) {
            const enregistrees = await props.retenir();
            if (!enregistrees) return;
            historique.vider();
            sequences = deLaSemaine(enregistrees);
        }
        await executer(async () => {
            const faites: Array<{ type: 'modifiee'; avant: SequenceFormation }> = [];
            try {
                for (const s of sequences) {
                    await apiFormations.modifierSequence({ ...s, date: '' });
                    faites.push({ type: 'modifiee', avant: { ...s } });
                }
            } finally {
                // Un seul « Annuler » remet toute la semaine, même après un échec en cours de route
                if (faites.length) historique.noter({ type: 'groupe', operations: faites });
            }
        });
        if (erreur.value) return;
    }
    retirees.value = [...retirees.value, lundi];
    if (jusqua.value >= lundi) jusqua.value = ajouterJours(lundi, -7);
}
/** Contenu de la fenêtre ; des relais renommés le sont ensuite dans tout le plan */
async function valider(s: SequenceFormation, nomsRelais?: string[]) {
    await enregistrer(s);
    if (nomsRelais && !erreur.value) emit('renommer', nomsRelais);
}

function saisir(sequence: SequenceFormation, ecart: number) {
    saisie = { sequence, ecart };
}
function saisirCote(e: DragEvent, sequence: SequenceFormation) {
    e.dataTransfer?.setData('text/plain', String(sequence.id));
    saisir(sequence, 0);
}
async function poser(date: string, salle: number, minutes: number) {
    if (!saisie) return;
    const { sequence, ecart } = saisie;
    saisie = null;
    erreur.value = '';
    const s = await enregistree(sequence);
    if (!s) return;
    const place = placer(props.plan.sequences, s, date, salle, minutes - ecart);
    if (place) await enregistrer(place, s);
    else
        erreur.value =
            'Pas de créneau ce jour-là : pauses obligatoires, ou formateur déjà mobilisé dans une autre salle.';
}
async function mettreDeCote() {
    const sequence = saisie?.sequence;
    saisie = null;
    if (sequence?.date && sequence.population !== 'RELAIS') await mettreSequenceDeCote(sequence);
}

function ajouter() {
    erreur.value = '';
    // Proposée au début de la formation, pour que l'agenda s'ouvre sur ses semaines (effacer : mise de côté)
    const dates = props.plan.sequences.flatMap(s => (s.date ? [s.date] : [])).sort();
    choisie.value = {
        date: dates[0] ?? props.plan.parametres.lundi,
        debut: '09:00',
        fin: '10:30',
        salle: edition.value.salles[0] ?? 0,
        population: 'AUTRES',
        type: 'ans_autres',
        formateurs: [],
        capacite: 0
    };
}
async function modifier(s: SequenceFormation) {
    erreur.value = '';
    choisie.value = await enregistree(s);
}
const h = (t: string) => t.replace(':', 'h').replace(/^0/, '');
</script>

<template>
    <div ref="racine" class="fp-vues">
        <button type="button" class="fp-bouton" :disabled="!taille" title="Ctrl+Z (⌘Z sur Mac)" @click="annuler">
            ↶ Annuler la dernière modification
        </button>
    </div>
    <p class="fp-aide">
        Glissez une séquence pour la déplacer, ou dans « Mises de côté » pour la replacer plus tard. Cliquez dessus pour
        modifier son contenu.
    </p>
    <p v-if="erreur && !choisie" class="fp-alerte" role="alert">{{ erreur }}</p>
    <ul v-if="alertes.length" class="fp-alerte" aria-label="Points à vérifier">
        <li v-for="a in alertes" :key="a">{{ a }}</li>
    </ul>
    <p class="fp-global" role="status">
        Agents formés sur ce planning : <strong>{{ compteurs.formes }} / {{ compteurs.total }}</strong>
        <span v-if="compteurs.formes < compteurs.total" class="fp-alerte">
            — {{ compteurs.total - compteurs.formes }} sans place
        </span>
    </p>
    <div class="fp-editable">
        <div class="fp-editable-grille">
            <GrilleSemaine
                :sequences="plan.sequences"
                :salles="salles"
                :couleurs="couleurs"
                :compteurs="compteurs"
                :edition="edition"
                :calendrier="calendrier"
                @modifier="modifier"
                @cote="mettreSequenceDeCote"
                @saisir="saisir"
                @deposer="poser"
                @retirer-semaine="retirerSemaine"
            />
            <button type="button" class="fp-bouton fp-plus" title="Ajouter une semaine" @click="ajouterSemaine">
                <span aria-hidden="true">+</span> Ajouter une semaine
            </button>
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
                <span>{{ libellePopulation(s.population) }}</span>
                <small>{{ s.formateurs.join(' + ') }}</small>
                <small v-if="s.reference" class="fp-ref">{{ s.reference }}</small>
            </button>
            <p v-if="!cote.length" class="fp-aide">Déposez ici une séquence à replacer.</p>
            <button v-if="!retenir" type="button" class="fp-bouton" @click="ajouter">Ajouter une séquence</button>
        </aside>
    </div>
    <EditeurSequence
        v-if="choisie"
        :sequence="choisie"
        :salles="salles"
        :noms-relais="plan.parametres.nomsRelais ?? []"
        :experts="experts"
        :couleurs="couleurs"
        :erreur="erreur"
        @close="choisie = null"
        @enregistrer="valider"
        @supprimer="supprimer"
    />
</template>
