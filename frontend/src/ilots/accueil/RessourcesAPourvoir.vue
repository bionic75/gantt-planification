<!-- Accueil : activités sans ressource identifiée ou incomplètes d'ici trois mois (même compteur que le planning) -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import { dateFr } from './calculs';
import { trierAPourvoir, type TriPourvoir } from './ressources-a-pourvoir';
import { useAccueilStore } from './magasin';
import RubriqueAccueil from './RubriqueAccueil.vue';
import { ouvrirApplication } from '@/ilots/navigation/navigation';

const accueil = useAccueilStore();
const tri = ref<TriPourvoir>('date');
const lignes = computed(() => trierAPourvoir(accueil.aPourvoir, tri.value));
const manque = (n: number) => `${n} manquante${n > 1 ? 's' : ''}`;
</script>

<template>
    <RubriqueAccueil id="a-pourvoir" titre="Ressources à pourvoir (3 prochains mois)">
        <p v-if="!accueil.charge" class="ac-vide">Chargement…</p>
        <p v-else-if="!accueil.aPourvoir.length" class="ac-vide" data-testid="a-pourvoir-vide">
            Aucune ressource manquante d’ici 3 mois.
        </p>
        <template v-else>
            <label class="ac-pourvoir__tri">
                Trier par
                <select v-model="tri" data-testid="a-pourvoir-tri">
                    <option value="date">Date</option>
                    <option value="samu">Nom du SAMU</option>
                    <option value="chef">Chef de projet</option>
                </select>
            </label>
            <ul class="ac-liste ac-pourvoir" data-testid="a-pourvoir-liste">
                <li v-for="(l, i) in lignes" :key="`${l.id}-${l.cle}-${i}`" class="ac-pourvoir__ligne">
                    <component
                        :is="accueil.acces?.affectation ? 'button' : 'div'"
                        class="ac-pourvoir__lien"
                        :type="accueil.acces?.affectation ? 'button' : undefined"
                        :title="accueil.acces?.affectation ? 'Ouvrir le planning des déploiements' : undefined"
                        @click="accueil.acces?.affectation && ouvrirApplication('affectation')"
                    >
                        <strong>{{ l.samu }}</strong>
                        <span v-if="l.chef" class="ac-pourvoir__chef">{{ l.chef }}</span>
                        <span>{{ l.libelle }}</span>
                        <span class="ac-pourvoir__dates">{{ dateFr(l.debut) }} → {{ dateFr(l.fin) }}</span>
                    </component>
                    <span class="ac-pourvoir__badge" :class="{ 'ac-pourvoir__badge--zero': l.affectees === 0 }"
                        >{{ l.affectees }}/{{ l.cible }} · {{ manque(l.manque) }}</span
                    >
                </li>
            </ul>
        </template>
    </RubriqueAccueil>
</template>
