<!-- RIDA › modèles de mail (administrateur) : objet et introduction avec variables {samu} {chef_projet} {date} {nb_actions}. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRida, type ModeleMail } from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';

const emit = defineEmits<{ erreur: [string] }>();
const confirmer = useConfirmation();

const modeles = ref<ModeleMail[]>([]);
const nouveauNom = ref('');
const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function charger() {
    try {
        modeles.value = await apiRida.modelesMail();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function agir(action: () => Promise<unknown>) {
    try {
        await action();
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

const enregistrer = (m: ModeleMail) =>
    agir(() => apiRida.modifierModele(m.id, { nom: m.nom, objet: m.objet, intro: m.intro }));
const definirDefaut = (m: ModeleMail) => agir(() => apiRida.modifierModele(m.id, { defaut: true }));
async function supprimer(m: ModeleMail) {
    if (await confirmer(`Supprimer le modèle « ${m.nom} » ?`, 'Supprimer'))
        await agir(() => apiRida.supprimerModele(m.id));
}
async function ajouter() {
    const nom = nouveauNom.value.trim();
    if (!nom) return;
    await agir(() => apiRida.ajouterModele({ nom, objet: '{samu} : points ouverts au {date}', intro: 'Bonjour,' }));
    nouveauNom.value = '';
}

onMounted(() => void charger());
</script>

<template>
    <section class="rida-modeles" aria-label="Modèles de mail">
        <h3>Modèles de mail</h3>
        <small>Variables : {samu} {chef_projet} {date} {nb_actions}</small>
        <form v-for="m in modeles" :key="m.id" class="rida-modeles__modele" @submit.prevent="enregistrer(m)">
            <label>Nom <input v-model="m.nom" :aria-label="`Nom du modèle ${m.nom}`" /></label>
            <label>Objet <input v-model="m.objet" :aria-label="`Objet du modèle ${m.nom}`" /></label>
            <label
                >Introduction
                <textarea v-model="m.intro" rows="3" :aria-label="`Introduction du modèle ${m.nom}`"></textarea>
            </label>
            <div>
                <button type="submit">Enregistrer</button>
                <span v-if="m.defaut" class="rida-badge">par défaut</span>
                <template v-else>
                    <button type="button" @click="definirDefaut(m)">★ Par défaut</button>
                    <button type="button" @click="supprimer(m)">🗑</button>
                </template>
            </div>
        </form>
        <form @submit.prevent="ajouter">
            <input v-model="nouveauNom" aria-label="Nom du nouveau modèle" placeholder="Nouveau modèle" />
            <button type="submit">Ajouter</button>
        </form>
    </section>
</template>
