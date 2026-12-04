<!-- RIDA › correspondances porteur ↔ utilisateur ASANA (administrateur) : saisie manuelle, jamais déduite. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRida, type ChampsAsana, type Rida, type CorrespondanceAsana, type UtilisateurAsana } from '@/api/rida';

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

const LIBELLES: Array<[keyof ChampsAsana, string]> = [
    ['type', 'Type'],
    ['statut', 'Statut'],
    ['priorite', 'Priorité'],
    ['thematique', 'Thématique'],
    ['numero', 'N° RIDA'],
    ['origine', 'Origine'],
    ['porteur', 'Porteur'],
    ['ouverture', 'Ouverture (date)'],
    ['cloture', 'Clôture (date)'],
    ['diffusion', 'À diffuser']
];
const champs = ref<ChampsAsana | null>(null);
const champsOk = ref(false);
const renommer = ref(false);
const ridaProjet = ref<number | ''>('');
const ridas = ref<Rida[]>([]);
const renommes = ref<Array<{ ancien: string; nouveau: string }>>([]);

async function chargerRidas() {
    if (ridas.value.length) return;
    try {
        ridas.value = (await apiRida.liste()).filter(r => r.asana_project_url || r.asana_project_gid);
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function chargerChamps() {
    try {
        champs.value = await apiRida.asanaChamps();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function enregistrerChamps() {
    if (!champs.value) return;
    try {
        const { renommes: faits, ...noms } = await apiRida.asanaEnregistrerChamps({
            ...champs.value,
            ...(renommer.value && ridaProjet.value ? { renommer_asana_rida_id: Number(ridaProjet.value) } : {})
        });
        champs.value = noms;
        renommes.value = faits;
        champsOk.value = true;
    } catch (e) {
        emit('erreur', message(e));
    }
}

onMounted(() => {
    void charger();
    void chargerChamps();
});
</script>

<template>
    <section class="rida-correspondances" aria-label="Correspondances ASANA">
        <h3>Champs personnalisés ASANA</h3>
        <small>
            Nom des champs du projet ASANA à remplir. Le champ est retrouvé par son nom ; un nom vide désactive le
            champ.
        </small>
        <form v-if="champs" @submit.prevent="enregistrerChamps">
            <label v-for="[cle, defaut] in LIBELLES" :key="cle">
                {{ defaut }}
                <input v-model="champs[cle]" :placeholder="defaut" maxlength="100" @input="champsOk = false" />
            </label>
            <label>
                <input v-model="renommer" type="checkbox" @change="chargerRidas" />
                Renommer aussi le champ dans ASANA
            </label>
            <template v-if="renommer">
                <select v-model="ridaProjet" aria-label="Projet ASANA où retrouver les champs">
                    <option value="">Projet ASANA…</option>
                    <option v-for="r in ridas" :key="r.id" :value="r.id">{{ r.nom }}</option>
                </select>
                <small>
                    Un champ appartient à l'espace de travail ASANA : le renommage vaut pour tous les projets qui
                    l'utilisent.
                </small>
            </template>
            <button type="submit" :disabled="renommer && !ridaProjet">Enregistrer les noms</button>
            <span v-if="renommes.length" role="status">
                Renommé dans ASANA : {{ renommes.map(r => `${r.ancien} → ${r.nouveau}`).join(', ') }}
            </span>
            <span v-if="champsOk" role="status">Enregistré</span>
        </form>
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
