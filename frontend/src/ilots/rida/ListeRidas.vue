<!-- RIDA › liste : un RIDA par projet de déploiement, chef de projet modifiable en place, synthèse (ouvertes, en retard,
     à diffuser), filtre par statut ; l'administrateur crée un RIDA. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiRida, type Rida } from '@/api/rida';
import { surReouverture } from '@/ilots/activation';
import { dateHeureFr, GROUPES } from './calculs';

const props = defineProps<{ admin: boolean }>();
const emit = defineEmits<{ ouvrir: [Rida]; erreur: [string] }>();

const ridas = ref<Rida[]>([]);
const utilisateurs = ref<Array<{ id: number; nom: string }>>([]);
const filtre = ref<'tous' | Rida['statut']>('tous');
const nouveau = ref('');
const nouveauType = ref<Rida['type']>('samu');

const affiches = computed(() => ridas.value.filter(r => filtre.value === 'tous' || r.statut === filtre.value));
const total = computed(() => ({
    ouvertes: affiches.value.reduce((n, r) => n + r.nb_ouvertes, 0),
    retard: affiches.value.reduce((n, r) => n + r.nb_en_retard, 0),
    diffuser: affiches.value.reduce((n, r) => n + r.nb_a_diffuser, 0)
}));

async function charger() {
    try {
        [ridas.value, utilisateurs.value] = await Promise.all([apiRida.liste(), apiRida.utilisateurs()]);
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Chargement impossible');
    }
}

async function changerChef(r: Rida, valeur: string) {
    try {
        await apiRida.modifier(r.id, { chef_projet_id: valeur ? Number(valeur) : null });
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    }
}

async function changerStatut(r: Rida, valeur: string) {
    try {
        await apiRida.modifier(r.id, { statut: valeur as Rida['statut'] });
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    }
}

async function creer() {
    if (!nouveau.value.trim()) return;
    try {
        await apiRida.creer({ nom: nouveau.value.trim(), type: nouveauType.value });
        nouveau.value = '';
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Création impossible');
    }
}

onMounted(() => void charger());
surReouverture(() => void charger());
defineExpose({ charger });
</script>

<template>
    <section class="rida-liste">
        <div class="rida-liste__barre">
            <label>
                Afficher
                <select id="ridaFiltreStatut" v-model="filtre">
                    <option value="tous">Tous les RIDA</option>
                    <option v-for="g in GROUPES" :key="g.cle" :value="g.cle">{{ g.titre }}</option>
                </select>
            </label>
            <span id="ridaTotaux" class="rida-liste__totaux">
                {{ affiches.length }} RIDA · {{ total.ouvertes }} ligne(s) ouverte(s) ·
                <strong :class="{ 'rida-rouge': total.retard }">{{ total.retard }} en retard</strong> ·
                {{ total.diffuser }} à diffuser
            </span>
            <form v-if="props.admin" class="rida-liste__creation" @submit.prevent="creer">
                <input id="ridaNouveauNom" v-model="nouveau" placeholder="Nouveau RIDA (ex. 49_Angers)" />
                <select v-model="nouveauType" aria-label="Type de RIDA">
                    <option value="samu">SAMU</option>
                    <option value="transverse">Transverse</option>
                    <option value="modele">Modèle</option>
                </select>
                <button id="ridaCreer" type="submit">Créer</button>
            </form>
        </div>
        <table id="ridaTableListe" class="rida-table">
            <thead>
                <tr>
                    <th>RIDA</th>
                    <th>Chef de projet</th>
                    <th>Statut</th>
                    <th>Lignes ouvertes</th>
                    <th>En retard</th>
                    <th>À diffuser</th>
                    <th>Dernière mise à jour</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="r in affiches" :key="r.id" :data-rida="r.nom">
                    <td>
                        <button type="button" class="rida-lien" @click="emit('ouvrir', r)">{{ r.nom }}</button>
                    </td>
                    <td>
                        <select
                            :value="r.chef_projet_id ?? ''"
                            :aria-label="`Chef de projet de ${r.nom}`"
                            @change="changerChef(r, ($event.target as HTMLSelectElement).value)"
                        >
                            <option value="">—</option>
                            <option v-for="u in utilisateurs" :key="u.id" :value="u.id">{{ u.nom }}</option>
                        </select>
                    </td>
                    <td>
                        <select
                            :value="r.statut"
                            :aria-label="`Statut de ${r.nom}`"
                            @change="changerStatut(r, ($event.target as HTMLSelectElement).value)"
                        >
                            <option v-for="g in GROUPES" :key="g.cle" :value="g.cle">
                                {{ g.cle === 'actif' ? 'Actif' : g.cle === 'transverse' ? 'Transverse' : 'Historique' }}
                            </option>
                        </select>
                    </td>
                    <td>{{ r.nb_ouvertes }}</td>
                    <td :class="{ 'rida-rouge': r.nb_en_retard }">{{ r.nb_en_retard }}</td>
                    <td>{{ r.nb_a_diffuser }}</td>
                    <td>{{ dateHeureFr(r.derniere_maj) }}</td>
                </tr>
                <tr v-if="!affiches.length">
                    <td colspan="7" class="rida-vide">Aucun RIDA.</td>
                </tr>
            </tbody>
        </table>
    </section>
</template>
