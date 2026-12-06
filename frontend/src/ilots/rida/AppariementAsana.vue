<!-- RIDA › appariement d'un RIDA avec un projet ASANA : choisir un projet dans la liste (ou coller son adresse),
     ou rompre le lien existant pour le remplacer. Le lien se pose sur le RIDA ; rien n'est écrit dans ASANA. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiRida, type ProjetAsana, type Rida } from '@/api/rida';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';

const props = defineProps<{ rida: Rida }>();
const emit = defineEmits<{ close: []; erreur: [string]; modifie: [] }>();
const confirmer = useConfirmation();

const projets = ref<ProjetAsana[]>([]);
const chargement = ref(true);
const indisponible = ref('');
const recherche = ref('');
const adresse = ref('');
const occupe = ref(false);

const GID_URL = /app\.asana\.com\/\d+\/(\d+)/;
const gidActuel = computed(
    () => props.rida.asana_project_gid || GID_URL.exec(props.rida.asana_project_url ?? '')?.[1] || ''
);
const lie = computed(() => !!(props.rida.asana_project_url || props.rida.asana_project_gid));
const nomActuel = computed(() => projets.value.find(p => p.gid === gidActuel.value)?.nom ?? '');

const normaliser = (s: string) =>
    s
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase();
const filtres = computed(() => {
    const q = normaliser(recherche.value.trim());
    return [...projets.value]
        .filter(p => !q || normaliser(p.nom).includes(q))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));
});

onMounted(async () => {
    try {
        projets.value = await apiRida.asanaProjets();
    } catch (e) {
        indisponible.value = e instanceof Error ? e.message : 'ASANA indisponible';
    } finally {
        chargement.value = false;
    }
});

async function ecrire(donnees: { asana_project_url: string; asana_project_gid: string }) {
    occupe.value = true;
    try {
        await apiRida.modifier(props.rida.id, donnees);
        emit('modifie');
        emit('close');
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    } finally {
        occupe.value = false;
    }
}

async function associer(p: ProjetAsana) {
    if (lie.value && p.gid !== gidActuel.value) {
        const ok = await confirmer(
            `Remplacer le lien actuel de « ${props.rida.nom} » par le projet « ${p.nom} » ? Les éléments déjà publiés dans l'ancien projet y restent.`,
            'Remplacer',
            { danger: false }
        );
        if (!ok) return;
    }
    await ecrire({ asana_project_url: p.url, asana_project_gid: p.gid });
}

async function associerAdresse() {
    const url = adresse.value.trim();
    const gid = GID_URL.exec(url)?.[1];
    if (!gid) {
        emit('erreur', 'Adresse de projet ASANA non reconnue (attendu : https://app.asana.com/0/<identifiant>/…)');
        return;
    }
    await associer({ gid, nom: url, url });
}

async function rompre() {
    const ok = await confirmer(
        `Rompre le lien entre « ${props.rida.nom} » et son projet ASANA ? Le projet ASANA n'est pas modifié ; le RIDA ne pourra plus être publié tant qu'un nouveau projet n'est pas associé.`,
        'Rompre le lien'
    );
    if (ok) await ecrire({ asana_project_url: '', asana_project_gid: '' });
}
</script>

<template>
    <AppModal id="ridaAppariementModal" :opened="true" title="Projet ASANA du RIDA" @close="emit('close')">
        <div class="rida-appariement">
            <p class="rida-appariement__actuel" role="status">
                <template v-if="lie">
                    🔗 {{ rida.nom }} est lié au projet
                    <strong>{{ nomActuel || rida.asana_project_url }}</strong>
                    <a
                        v-if="/^https?:\/\//i.test(rida.asana_project_url ?? '')"
                        :href="rida.asana_project_url ?? ''"
                        target="_blank"
                        rel="noopener noreferrer"
                        >↗ ouvrir</a
                    >
                </template>
                <template v-else>⛓‍💥 {{ rida.nom }} n'est lié à aucun projet ASANA.</template>
            </p>

            <label class="rida-appariement__champ">
                Rechercher un projet ASANA
                <input v-model="recherche" type="search" placeholder="Nom du projet…" :disabled="!!indisponible" />
            </label>
            <p v-if="chargement" role="status">Chargement des projets ASANA…</p>
            <p v-else-if="indisponible" class="rida-rouge" role="alert">{{ indisponible }}</p>
            <ul v-else class="rida-appariement__liste" aria-label="Projets ASANA">
                <li v-for="p in filtres" :key="p.gid" :class="{ 'rida-appariement__courant': p.gid === gidActuel }">
                    <span>{{ p.nom }}</span>
                    <button v-if="p.gid === gidActuel" type="button" disabled>✓ Lié</button>
                    <button v-else type="button" :disabled="occupe" @click="associer(p)">Associer</button>
                </li>
                <li v-if="!filtres.length" class="rida-vide">Aucun projet trouvé.</li>
            </ul>

            <label class="rida-appariement__champ">
                … ou coller l'adresse du projet
                <span class="rida-appariement__adresse">
                    <input v-model="adresse" type="url" placeholder="https://app.asana.com/0/…" />
                    <button type="button" :disabled="occupe || !adresse.trim()" @click="associerAdresse">
                        Associer
                    </button>
                </span>
            </label>

            <div class="rida-export__actions">
                <button v-if="lie" type="button" class="rida-appariement__rompre" :disabled="occupe" @click="rompre">
                    ⛓‍💥 Rompre le lien
                </button>
                <button type="button" @click="emit('close')">Fermer</button>
            </div>
        </div>
    </AppModal>
</template>
