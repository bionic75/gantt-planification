<!-- Fenêtre « Inscriptions » d'un SAMU : lien à lui transmettre, saisie, émargement, historique, effacement -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiGestion, type GestionInscriptions, type Inscrit } from '@/api/inscriptions';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';
import ListeInscriptions from './ListeInscriptions.vue';

const props = defineProps<{ samu: string; admin: boolean }>();
defineEmits<{ close: [] }>();
const confirmer = useConfirmation();

const gestion = ref<GestionInscriptions | null>(null);
const erreur = ref('');
const copie = ref(false);
const actions = apiGestion.actions(props.samu);
const feuille = (reference: string) => apiGestion.urlEmargement(props.samu, reference);
const adresse = computed(() =>
    gestion.value?.lien ? `${window.location.origin}/inscriptions/${gestion.value.lien.token}` : ''
);
const jour = (d: string) => d.split('-').reverse().join('/');
const horodatage = (d: string | null) =>
    d ? new Date(`${d.replace(' ', 'T')}Z`).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '';

async function tenter(action?: () => Promise<unknown>) {
    erreur.value = '';
    try {
        await action?.();
        gestion.value = await apiGestion.lire(props.samu);
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : 'Action impossible';
    }
}
onMounted(() => tenter());

async function renouveler() {
    const question = 'L’ancien lien cessera de fonctionner. Renouveler ?';
    if (gestion.value?.lien && !(await confirmer(question, 'Renouveler'))) return;
    copie.value = false;
    await tenter(() => apiGestion.creerLien(props.samu));
}
async function revoquer() {
    if (!(await confirmer('Le SAMU n’aura plus accès à la page d’inscription. Révoquer ?', 'Révoquer'))) return;
    await tenter(() => apiGestion.revoquerLien(props.samu));
}
async function effacer() {
    const question = `Tous les apprenants de ${props.samu} et l’historique seront définitivement effacés. Cette action est irréversible.`;
    if (!(await confirmer(question, 'Effacer définitivement'))) return;
    await tenter(() => apiGestion.effacer(props.samu));
}
async function effacerUn(i: Inscrit) {
    const question = `${i.prenom} ${i.nom} sera définitivement effacé, historique compris. Cette action est irréversible.`;
    if (!(await confirmer(question, 'Effacer définitivement'))) return;
    await tenter(() => apiGestion.effacerUn(props.samu, i.id));
}
async function copier() {
    await navigator.clipboard.writeText(adresse.value);
    copie.value = true;
}
</script>

<template>
    <AppModal id="fpInscriptions" class="fp-fenetre" opened :title="`Inscriptions : ${samu}`" @close="$emit('close')">
        <div class="fp fi">
            <p v-if="erreur" class="fp-alerte" role="alert">{{ erreur }}</p>
            <template v-if="gestion">
                <p v-if="!gestion.valide" class="fp-aide">
                    Les inscriptions portent sur le planning validé : cochez « Validé » sur une ligne de ce SAMU.
                </p>
                <template v-else>
                    <div class="fp-courriel">
                        <strong>Lien à transmettre au SAMU (sans compte)</strong>
                        <template v-if="gestion.lien">
                            <input
                                :value="adresse"
                                readonly
                                aria-label="Lien SAMU"
                                @focus="($event.target as HTMLInputElement).select()"
                            />
                            <small v-if="gestion.lien.expiration">
                                Expire après le {{ jour(gestion.lien.expiration) }}. Toute personne qui détient le lien
                                voit les noms des inscrits.
                            </small>
                        </template>
                        <div class="fp-vues">
                            <button v-if="gestion.lien" type="button" class="fp-bouton" @click="copier">
                                {{ copie ? 'Lien copié' : 'Copier' }}
                            </button>
                            <button type="button" class="fp-bouton" @click="renouveler">
                                {{ gestion.lien ? 'Renouveler' : 'Générer le lien SAMU' }}
                            </button>
                            <button v-if="gestion.lien" type="button" class="fp-bouton" @click="revoquer">
                                Révoquer
                            </button>
                            <a class="fp-bouton" :href="apiGestion.urlEmargement(samu)" download>
                                Toutes les feuilles d’émargement
                            </a>
                        </div>
                    </div>
                </template>
                <ListeInscriptions
                    :etat="gestion"
                    :actions="actions"
                    :emargement="feuille"
                    :effacer="admin ? effacerUn : undefined"
                    @change="tenter()"
                />
                <details v-if="gestion.historique.length">
                    <summary>Historique ({{ gestion.historique.length }})</summary>
                    <ul>
                        <li v-for="h in gestion.historique" :key="h.id">
                            {{ horodatage(h.created_at) }} · {{ h.auteur }} · {{ h.action }} ({{ h.reference }}) :
                            {{ [h.ancienne, h.nouvelle].filter(Boolean).join(' → ') }}
                        </li>
                    </ul>
                </details>
                <button
                    v-if="admin && gestion.historique.length"
                    type="button"
                    class="fp-bouton fp-bouton--danger"
                    @click="effacer"
                >
                    Effacer tous les apprenants
                </button>
            </template>
        </div>
    </AppModal>
</template>
