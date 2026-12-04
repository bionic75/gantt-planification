<!-- RIDA › correspondances porteur ↔ utilisateur ASANA (administrateur) : saisie manuelle, jamais déduite. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRida, type CorrespondanceAsana, type UtilisateurAsana } from '@/api/rida';

const emit = defineEmits<{ erreur: [string] }>();

const liste = ref<CorrespondanceAsana[]>([]);
const utilisateurs = ref<UtilisateurAsana[]>([]);
const porteur = ref('');
const choix = ref('');
const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function charger() {
    try {
        liste.value = await apiRida.asanaCorrespondances();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function chargerUtilisateurs() {
    try {
        utilisateurs.value = await apiRida.asanaUtilisateurs();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function ajouter() {
    const u = utilisateurs.value.find(x => x.gid === choix.value);
    if (!porteur.value.trim() || !u) return;
    try {
        await apiRida.asanaEnregistrerCorrespondance({
            porteur: porteur.value,
            asana_user_gid: u.gid,
            asana_user_nom: u.nom
        });
        porteur.value = '';
        choix.value = '';
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function retirer(c: CorrespondanceAsana) {
    try {
        await apiRida.asanaSupprimerCorrespondance(c.id);
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

onMounted(() => void charger());
</script>

<template>
    <section class="rida-correspondances" aria-label="Correspondances ASANA">
        <h3>Porteurs ↔ utilisateurs ASANA</h3>
        <small>Un porteur sans correspondance est synchronisé sans assigné.</small>
        <ul>
            <li v-for="c in liste" :key="c.id">
                {{ c.porteur }} → {{ c.asana_user_nom || c.asana_user_gid }}
                <button type="button" :aria-label="`Retirer ${c.porteur}`" @click="retirer(c)">🗑</button>
            </li>
            <li v-if="!liste.length" class="rida-vide">Aucune correspondance.</li>
        </ul>
        <form @submit.prevent="ajouter">
            <input v-model="porteur" aria-label="Porteur" placeholder="Porteur (ex. ES)" maxlength="120" />
            <select
                v-model="choix"
                aria-label="Utilisateur ASANA"
                @focus="!utilisateurs.length && chargerUtilisateurs()"
            >
                <option value="">Utilisateur ASANA…</option>
                <option v-for="u in utilisateurs" :key="u.gid" :value="u.gid">{{ u.nom }} {{ u.email }}</option>
            </select>
            <button type="submit" :disabled="!porteur.trim() || !choix">Ajouter</button>
        </form>
    </section>
</template>
