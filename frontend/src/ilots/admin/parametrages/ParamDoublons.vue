<!-- Doubles affectations : experts engagés sur deux SAMU le même jour, recherchés à la demande (lecture seule) et
     exportables vers Excel -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import { apiAffectation, type DoubleAffectation } from '@/api/affectation';
import AppAlert from '@/composants/AppAlert.vue';
import AppSousSectionAdmin from '@/composants/AppSousSectionAdmin.vue';
import { csvDoublons } from './calculs';

const lignes = ref<DoubleAffectation[] | null>(null);
const enCours = ref(false);
const erreur = ref('');
const passees = ref(false);

const aujourdhui = new Date().toISOString().slice(0, 10);
const visibles = computed(() => (lignes.value ?? []).filter(l => passees.value || l.date >= aujourdhui));
const nbPassees = computed(() => (lignes.value ?? []).filter(l => l.date < aujourdhui).length);
const fr = (d: string) => d.split('-').reverse().join('/');
const samus = (numeros: string[]) => numeros.map(n => `SAMU ${n}`).join(' + ') || '—';

async function rechercher() {
    enCours.value = true;
    erreur.value = '';
    try {
        lignes.value = (await apiAffectation.doublons()).doublons;
    } catch (e) {
        erreur.value = (e as Error).message;
    }
    enCours.value = false;
}

function exporter() {
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(new Blob([csvDoublons(visibles.value)], { type: 'text/csv;charset=utf-8' }));
    lien.download = 'doubles-affectations.csv';
    lien.click();
    URL.revokeObjectURL(lien.href);
}
</script>

<template>
    <AppSousSectionAdmin titre="Doubles affectations d'experts" id-corps="subDoublons">
        <template #icone>
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="9" cy="8" r="3.5" />
                <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
                <path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.5a6.5 6.5 0 0 1 3 5.5" />
            </svg>
        </template>
        <div class="doublons">
            <p>
                Experts cochés sur deux SAMU le même jour, ou cochés sur un SAMU et inscrits sur un autre dans la
                planification. Rien n'est modifié : la correction se fait dans le planning des déploiements.
            </p>
            <div class="doublons__actions">
                <button type="button" class="doublons__bouton" :disabled="enCours" @click="rechercher">
                    {{ enCours ? 'Recherche…' : 'Rechercher' }}
                </button>
                <button v-if="visibles.length" type="button" class="doublons__bouton" @click="exporter">
                    Exporter (Excel)
                </button>
                <label v-if="lignes" class="doublons__case">
                    <input v-model="passees" type="checkbox" /> Afficher les journées passées ({{ nbPassees }})
                </label>
            </div>
            <AppAlert v-if="erreur" type="error" :description="erreur" />
            <template v-else-if="lignes">
                <p v-if="!visibles.length" role="status">Aucune double affectation à venir.</p>
                <table v-else class="doublons__table">
                    <thead>
                        <tr>
                            <th>Jour</th>
                            <th>Expert</th>
                            <th>Planning des déploiements</th>
                            <th>Planification</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="l in visibles" :key="`${l.resource_id}-${l.date}`">
                            <td>{{ fr(l.date) }}</td>
                            <td>{{ l.nom }}</td>
                            <td>{{ l.grille.join(' + ') }}</td>
                            <td>{{ samus(l.planification) }}</td>
                        </tr>
                    </tbody>
                </table>
            </template>
        </div>
    </AppSousSectionAdmin>
</template>

<style scoped>
.doublons {
    background: #e8eaf6;
    border-radius: 8px;
    padding: 14px 16px;
    font-size: 13px;
}
.doublons__actions {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin: 10px 0;
}
.doublons__bouton,
.doublons__bouton:hover {
    background: #3f51b5;
    color: white;
    border: none;
    padding: 6px 14px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 12px;
}
.doublons__case {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    white-space: nowrap;
}
.doublons__case input {
    width: auto;
    margin: 0;
}
.doublons__table {
    width: 100%;
    border-collapse: collapse;
    background: white;
}
.doublons__table th,
.doublons__table td {
    border: 1px solid #c5cae9;
    padding: 6px 10px;
    text-align: left;
}
</style>
