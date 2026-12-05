<!-- RIDA › Paramétrage › « Format de fichier » (administrateur) : nom des classeurs Excel exportés (téléchargement et
     pièce jointe ASANA) composé de blocs ordonnés ; aperçu en direct pour un RIDA et pour plusieurs. -->
<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { apiRida, type FormatFichier, type TypeBlocFichier } from '@/api/rida';

const emit = defineEmits<{ erreur: [string] }>();

const PAR_DEFAUT: FormatFichier = {
    blocs: [
        { type: 'texte', texte: 'SI-SAMU' },
        { type: 'texte', texte: 'RIDA' },
        { type: 'nom' },
        { type: 'date' },
        { type: 'heure' },
        { type: 'chef' }
    ],
    separateur: '_',
    plusieurs: 'agreger'
};
const LIBELLES: Record<TypeBlocFichier, string> = {
    texte: 'Texte',
    nom: 'Nom du SAMU / du RIDA',
    date: 'Date (JJMMAAAA)',
    heure: 'Horodatage (HHMM)',
    chef: 'Trigramme du chef de projet',
    type: 'Type de RIDA'
};
const AJOUTS: TypeBlocFichier[] = ['texte', 'nom', 'date', 'heure', 'chef', 'type'];
const SEPARATEURS = [
    { v: '_', l: 'Tiret bas ( _ )' },
    { v: '-', l: 'Tiret ( - )' },
    { v: ' ', l: 'Espace' },
    { v: '.', l: 'Point ( . )' },
    { v: '', l: 'Aucun' }
];

const format = ref<FormatFichier>(structuredClone(PAR_DEFAUT));
const exemple = ref<{ un: string; plusieurs: string } | null>(null);
const enregistre = ref(false);
const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function apercevoir() {
    try {
        exemple.value = await apiRida.apercuFormatFichier(format.value);
    } catch {
        exemple.value = null; // configuration incomplète (ex. bloc de texte vide)
    }
}
let minuteur: ReturnType<typeof setTimeout> | undefined;
watch(
    format,
    () => {
        enregistre.value = false;
        clearTimeout(minuteur);
        minuteur = setTimeout(() => void apercevoir(), 250);
    },
    { deep: true }
);

onMounted(async () => {
    try {
        format.value = await apiRida.formatFichier();
    } catch (e) {
        emit('erreur', message(e));
    }
    enregistre.value = true;
    await apercevoir();
});

const ajouter = (type: TypeBlocFichier) =>
    format.value.blocs.push(type === 'texte' ? { type, texte: 'Texte' } : { type });
const retirer = (i: number) => format.value.blocs.splice(i, 1);
function deplacer(i: number, sens: -1 | 1) {
    const j = i + sens;
    const b = format.value.blocs;
    if (j < 0 || j >= b.length) return;
    const [bloc] = b.splice(i, 1);
    if (bloc) b.splice(j, 0, bloc);
}

const remettreDefaut = () => {
    format.value = structuredClone(PAR_DEFAUT);
};

async function enregistrer() {
    try {
        format.value = await apiRida.enregistrerFormatFichier(format.value);
        enregistre.value = true;
    } catch (e) {
        emit('erreur', message(e));
    }
}
</script>

<template>
    <section class="rida-format" aria-label="Format du nom de fichier">
        <p class="rida-format__aide">
            Le nom des classeurs Excel RIDA (téléchargement et pièce jointe ASANA) est composé des blocs ci-dessous,
            dans cet ordre. Un bloc sans valeur (ex. RIDA sans chef de projet) est omis.
        </p>

        <ol class="rida-format__blocs" aria-label="Blocs du nom de fichier">
            <li
                v-for="(b, i) in format.blocs"
                :key="i"
                class="rida-format__bloc"
                :class="`rida-format__bloc--${b.type}`"
            >
                <span class="rida-format__bloc-type">{{ LIBELLES[b.type] }}</span>
                <input
                    v-if="b.type === 'texte'"
                    v-model="b.texte"
                    type="text"
                    maxlength="40"
                    :aria-label="`Texte du bloc ${i + 1}`"
                />
                <span class="rida-format__bloc-actions">
                    <button
                        type="button"
                        :disabled="i === 0"
                        title="Avancer"
                        aria-label="Avancer"
                        @click="deplacer(i, -1)"
                    >
                        ◀
                    </button>
                    <button
                        type="button"
                        :disabled="i === format.blocs.length - 1"
                        title="Reculer"
                        aria-label="Reculer"
                        @click="deplacer(i, 1)"
                    >
                        ▶
                    </button>
                    <button
                        type="button"
                        :disabled="format.blocs.length === 1"
                        title="Retirer ce bloc"
                        aria-label="Retirer ce bloc"
                        @click="retirer(i)"
                    >
                        ✕
                    </button>
                </span>
            </li>
        </ol>

        <div class="rida-format__ajouts" role="group" aria-label="Ajouter un bloc">
            <span>Ajouter :</span>
            <button v-for="t in AJOUTS" :key="t" type="button" @click="ajouter(t)">+ {{ LIBELLES[t] }}</button>
        </div>

        <div class="rida-format__options">
            <label>
                Séparateur
                <select v-model="format.separateur">
                    <option v-for="s in SEPARATEURS" :key="s.v" :value="s.v">{{ s.l }}</option>
                </select>
            </label>
            <label>
                Plusieurs RIDA exportés ensemble
                <select v-model="format.plusieurs">
                    <option value="agreger">Agréger les noms (GLOBAL au-delà de 4)</option>
                    <option value="global">Toujours « GLOBAL »</option>
                </select>
            </label>
        </div>

        <dl v-if="exemple" class="rida-format__exemple" aria-live="polite">
            <dt>Aperçu, un RIDA</dt>
            <dd>{{ exemple.un }}</dd>
            <dt>Aperçu, plusieurs RIDA</dt>
            <dd>{{ exemple.plusieurs }}</dd>
        </dl>

        <div class="rida-export__actions">
            <button type="button" @click="remettreDefaut">Valeurs par défaut</button>
            <button type="button" class="rida-export__action" :disabled="enregistre" @click="enregistrer">
                Enregistrer le format
            </button>
        </div>
    </section>
</template>
