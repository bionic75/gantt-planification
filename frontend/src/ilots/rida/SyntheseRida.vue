<!-- RIDA › bandeau de synthèse d'un RIDA : compteurs par statut, retards, répartition par porteur et par thématique,
     prochaines échéances. Un clic sur un compteur ou une valeur filtre le tableau. -->
<script setup lang="ts">
import { dateFr } from './calculs';
import type { Synthese } from './tableau';

defineProps<{
    synthese: Synthese;
    ouvert: boolean;
    retardActif?: boolean;
    diffuserActif?: boolean;
    /** Statut filtré par un raccourci de la synthèse */
    statutActif?: string;
}>();
const emit = defineEmits<{
    basculer: [];
    filtrerStatut: [string];
    filtrerPorteur: [string];
    filtrerThematique: [string];
    filtrerRetard: [];
    filtrerDiffuser: [];
    ouvrirLigne: [number];
}>();

const MAX_REPARTITION = 6;
</script>

<template>
    <section class="rida-synthese" aria-label="Synthèse du RIDA">
        <div class="rida-synthese__compteurs">
            <span class="rida-pastille"
                ><strong>{{ synthese.ouvertes }}</strong> ouverte(s) / {{ synthese.total }}</span
            >
            <button
                type="button"
                class="rida-pastille rida-pastille--retard"
                :class="{ 'rida-pastille--zero': !synthese.enRetard, 'rida-pastille--active': retardActif }"
                :aria-pressed="!!retardActif"
                title="Afficher seulement les lignes en retard"
                @click="emit('filtrerRetard')"
            >
                <strong>{{ synthese.enRetard }}</strong> en retard
            </button>
            <button
                v-for="s in synthese.parStatut"
                :key="s.valeur"
                type="button"
                class="rida-pastille"
                :class="{ 'rida-pastille--active': statutActif === s.valeur }"
                :aria-pressed="statutActif === s.valeur"
                :title="`Filtrer : ${s.valeur}`"
                @click="emit('filtrerStatut', s.valeur)"
            >
                <strong>{{ s.nb }}</strong> {{ s.valeur }}
            </button>
            <button
                type="button"
                class="rida-pastille"
                :class="{ 'rida-pastille--zero': !synthese.aDiffuser, 'rida-pastille--active': diffuserActif }"
                :aria-pressed="!!diffuserActif"
                title="Afficher seulement les lignes à diffuser"
                @click="emit('filtrerDiffuser')"
            >
                <strong>{{ synthese.aDiffuser }}</strong> à diffuser
            </button>
            <button type="button" class="rida-synthese__bascule" :aria-expanded="ouvert" @click="emit('basculer')">
                {{ ouvert ? 'Masquer le détail ▴' : 'Détail ▾' }}
            </button>
        </div>
        <div v-if="ouvert" class="rida-synthese__detail">
            <div>
                <h4>Par porteur (ouvertes)</h4>
                <ul>
                    <li v-for="p in synthese.parPorteur.slice(0, MAX_REPARTITION)" :key="p.valeur">
                        <button type="button" class="rida-lien" @click="emit('filtrerPorteur', p.valeur)">
                            {{ p.valeur }}
                        </button>
                        : {{ p.nb }}
                    </li>
                </ul>
            </div>
            <div>
                <h4>Par thématique (ouvertes)</h4>
                <ul>
                    <li v-for="t in synthese.parThematique.slice(0, MAX_REPARTITION)" :key="t.valeur">
                        <button type="button" class="rida-lien" @click="emit('filtrerThematique', t.valeur)">
                            {{ t.valeur }}
                        </button>
                        : {{ t.nb }}
                    </li>
                </ul>
            </div>
            <div>
                <h4>Prochaines échéances</h4>
                <p v-if="!synthese.echeances.length" class="rida-vide">Aucune échéance à venir.</p>
                <ul>
                    <li v-for="e in synthese.echeances" :key="e.id">
                        {{ dateFr(e.date_cible) }} ·
                        <button type="button" class="rida-lien" @click="emit('ouvrirLigne', e.id)">
                            n° {{ e.numero }}
                        </button>
                        {{ e.description.slice(0, 60) }}<template v-if="e.porteur"> ({{ e.porteur }})</template>
                    </li>
                </ul>
            </div>
        </div>
    </section>
</template>
