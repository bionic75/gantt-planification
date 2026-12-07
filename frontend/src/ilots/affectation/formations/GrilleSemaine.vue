<!-- Formations présentielles › planning d'une semaine, au format du classeur de référence -->
<script setup lang="ts">
import { computed } from 'vue';
import type { CouleursFormation, ParametresFormation, SequenceFormation } from '@/api/formations';
import { DERNIERE_HEURE, grille, LIBELLES_POPULATIONS, PREMIERE_HEURE } from './formations';

const props = defineProps<{
    sequences: SequenceFormation[];
    salles: ParametresFormation['salles'];
    couleurs: CouleursFormation;
}>();

const semaines = computed(() => grille(props.sequences));
const heures = Array.from({ length: DERNIERE_HEURE - PREMIERE_HEURE }, (_, i) => `${PREMIERE_HEURE + i}h`);
const jourFr = (d: string) =>
    new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const h = (t: string) => t.replace(':', 'h').replace(/^0/, '');
</script>

<template>
    <section v-for="(semaine, i) in semaines" :key="semaine.lundi" class="fp-semaine">
        <h4>Semaine {{ i + 1 }} — du {{ jourFr(semaine.lundi) }}</h4>
        <div class="fp-grille">
            <div class="fp-heures" aria-hidden="true">
                <div class="fp-entete"></div>
                <div class="fp-corps">
                    <span v-for="x in heures" :key="x">{{ x }}</span>
                </div>
            </div>
            <div
                v-for="jour in semaine.jours"
                :key="jour.date"
                class="fp-jour"
                :style="{ flexGrow: Math.max(1, jour.colonnes.length) }"
            >
                <div class="fp-date">{{ jourFr(jour.date) }}</div>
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
                        <ul class="fp-corps">
                            <li
                                v-for="b in col.blocs"
                                :key="b.sequence.debut"
                                class="fp-bloc"
                                :style="{
                                    top: `${b.haut}%`,
                                    height: `${b.hauteur}%`,
                                    background: b.sequence.couleur || couleurs[b.sequence.type]
                                }"
                            >
                                <strong>{{ h(b.sequence.debut) }} - {{ h(b.sequence.fin) }}</strong>
                                <span>{{ LIBELLES_POPULATIONS[b.sequence.population] }}</span>
                                <small>{{ b.sequence.formateurs.join(' + ') }}</small>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    </section>
</template>
