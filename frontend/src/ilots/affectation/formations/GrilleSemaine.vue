<!-- Formations présentielles › planning d'une semaine, au format du classeur de référence -->
<script setup lang="ts">
import { computed } from 'vue';
import IconeRubrique from '@/composants/IconeRubrique.vue';
import type { CalendrierFormation, CouleursFormation, ParametresFormation, SequenceFormation } from '@/api/formations';
import { type compter, DERNIERE_HEURE, grille, libellePopulation, PREMIERE_HEURE } from './formations';

const props = defineProps<{
    sequences: SequenceFormation[];
    salles: ParametresFormation['salles'];
    couleurs: CouleursFormation;
    calendrier?: CalendrierFormation | null;
    /** Agents formés par jour et en cumul */
    compteurs?: ReturnType<typeof compter>;
    /** Modification : blocs déplaçables et cliquables */
    edition?: { salles: number[]; lundi: string; jusqua?: string; retirees?: string[] };
}>();
const emit = defineEmits<{
    modifier: [sequence: SequenceFormation];
    cote: [sequence: SequenceFormation];
    saisir: [sequence: SequenceFormation, ecartMinutes: number];
    deposer: [date: string, salle: number, minutes: number];
    retirerSemaine: [lundi: string];
}>();

const semaines = computed(() => grille(props.sequences, props.edition));
const PLAGE = (DERNIERE_HEURE - PREMIERE_HEURE) * 60;

/** Minutes correspondant à une position verticale dans un élément de hauteur égale à `plage` minutes */
function ecart(e: DragEvent, plage: number) {
    const cadre = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return cadre.height ? ((e.clientY - cadre.top) / cadre.height) * plage : 0;
}
const duree = (s: SequenceFormation) =>
    Number(s.fin.slice(0, 2)) * 60 +
    Number(s.fin.slice(3)) -
    Number(s.debut.slice(0, 2)) * 60 -
    Number(s.debut.slice(3));

function saisir(e: DragEvent, s: SequenceFormation) {
    e.dataTransfer?.setData('text/plain', String(s.id));
    emit('saisir', s, ecart(e, duree(s)));
}
function lacher(e: DragEvent, date: string, salle: number) {
    if (props.edition) emit('deposer', date, salle, PREMIERE_HEURE * 60 + ecart(e, PLAGE));
}
/** La première semaine et la formation des relais (place fixe) ne se suppriment pas */
const supprimable = (semaine: ReturnType<typeof grille>[number], rang: number) =>
    !!props.edition &&
    rang > 0 &&
    !semaine.jours.some(j => j.colonnes.some(c => c.blocs.some(b => b.sequence.population === 'RELAIS')));
const ferie = (d: string) => props.calendrier?.feries[d];
const vacances = (d: string) => props.calendrier?.vacances.find(v => v.debut <= d && d <= v.fin)?.nom;
const heures = Array.from({ length: DERNIERE_HEURE - PREMIERE_HEURE }, (_, i) => `${PREMIERE_HEURE + i}h`);
const jourFr = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const h = (t: string) => t.replace(':', 'h').replace(/^0/, '');
</script>

<template>
    <section v-for="(semaine, i) in semaines" :key="semaine.lundi" class="fp-semaine">
        <h4>
            Semaine {{ i + 1 }} — du {{ jourFr(semaine.lundi) }}
            <button
                v-if="supprimable(semaine, i)"
                type="button"
                class="fp-retirer-semaine"
                title="Supprimer la semaine"
                :aria-label="`Supprimer la semaine ${i + 1}`"
                @click="emit('retirerSemaine', semaine.lundi)"
            >
                <IconeRubrique nom="corbeille" />
            </button>
        </h4>
        <div class="fp-grille">
            <div class="fp-heures" aria-hidden="true">
                <div class="fp-entete" :class="{ 'fp-entete--repere': calendrier }"></div>
                <div class="fp-corps">
                    <span v-for="x in heures" :key="x">{{ x }}</span>
                </div>
            </div>
            <div
                v-for="jour in semaine.jours"
                :key="jour.date"
                class="fp-jour"
                :class="{ 'fp-jour--ferie': ferie(jour.date), 'fp-jour--vacances': vacances(jour.date) }"
                :style="{ flexGrow: Math.max(1, jour.colonnes.length) }"
            >
                <div class="fp-date">{{ jourFr(jour.date) }}</div>
                <div v-if="calendrier" class="fp-repere">
                    <span v-if="ferie(jour.date)" class="fp-ferie">Férié : {{ ferie(jour.date) }}</span>
                    <span v-else-if="vacances(jour.date)">Vacances : {{ vacances(jour.date) }}</span>
                </div>
                <div class="fp-colonnes">
                    <div v-if="!jour.colonnes.length" class="fp-colonne">
                        <div class="fp-salle"></div>
                        <div class="fp-corps"></div>
                    </div>
                    <div v-for="col in jour.colonnes" :key="col.salle" class="fp-colonne">
                        <div class="fp-salle">
                            {{ salles[col.salle]?.nom || `Salle ${col.salle + 1}` }}
                            <small>{{ salles[col.salle]?.positions }} positions</small>
                        </div>
                        <ul
                            class="fp-corps"
                            :data-date="jour.date"
                            :data-salle="col.salle"
                            @dragover="edition && $event.preventDefault()"
                            @drop.prevent="lacher($event, jour.date, col.salle)"
                        >
                            <li
                                v-for="b in col.blocs"
                                :key="b.sequence.id ?? b.sequence.debut"
                                class="fp-bloc"
                                :class="{ 'fp-bloc--mobile': edition && b.sequence.population !== 'RELAIS' }"
                                :draggable="!!edition && b.sequence.population !== 'RELAIS'"
                                :tabindex="edition ? 0 : undefined"
                                :role="edition ? 'button' : undefined"
                                :style="{
                                    top: `${b.haut}%`,
                                    height: `${b.hauteur}%`,
                                    background: b.sequence.couleur || couleurs[b.sequence.type]
                                }"
                                @dragstart="saisir($event, b.sequence)"
                                @click="edition && emit('modifier', b.sequence)"
                                @keydown.enter="edition && emit('modifier', b.sequence)"
                            >
                                <button
                                    v-if="edition && b.sequence.population !== 'RELAIS'"
                                    type="button"
                                    class="fp-points"
                                    title="Mettre de côté"
                                    :aria-label="`Mettre de côté la séquence de ${h(b.sequence.debut)}`"
                                    @click.stop="emit('cote', b.sequence)"
                                    @keydown.enter.stop
                                >
                                    …
                                </button>
                                <strong>{{ h(b.sequence.debut) }} - {{ h(b.sequence.fin) }}</strong>
                                <span>{{ libellePopulation(b.sequence.population) }}</span>
                                <small>{{ b.sequence.formateurs.join(' + ') }}</small>
                                <small v-if="b.sequence.reference" class="fp-ref">{{ b.sequence.reference }}</small>
                            </li>
                        </ul>
                    </div>
                </div>
                <div v-if="compteurs" class="fp-pied">
                    <template v-if="compteurs.jours[jour.date]">
                        <strong>{{ compteurs.jours[jour.date]!.jour }} formés</strong>
                        <small>Cumul : {{ compteurs.jours[jour.date]!.cumul }} / {{ compteurs.total }}</small>
                    </template>
                </div>
            </div>
        </div>
    </section>
</template>
