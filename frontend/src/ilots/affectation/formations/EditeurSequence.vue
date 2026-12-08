<!-- Formations présentielles › contenu d'une cellule du planning -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import type { CouleursFormation, ParametresFormation, SequenceFormation } from '@/api/formations';
import AppModal from '@/composants/AppModal.vue';
import { estFiliere, LIBELLES_POPULATIONS } from './formations';

const props = defineProps<{
    sequence: SequenceFormation;
    salles: ParametresFormation['salles'];
    experts: string[];
    nomsRelais: string[];
    couleurs: CouleursFormation;
    erreur: string;
}>();
const emit = defineEmits<{
    close: [];
    enregistrer: [sequence: SequenceFormation, nomsRelais?: string[]];
    supprimer: [id: number];
}>();

const s = ref<SequenceFormation>({ ...props.sequence, formateurs: [...props.sequence.formateurs] });
while (s.value.formateurs.length < 2) s.value.formateurs.push('');
const perso = ref(!!props.sequence.couleur);
const couleur = ref(props.sequence.couleur || props.couleurs[props.sequence.type]);
const relais = Array.from(
    { length: Math.max(2, 2 * props.salles.length, props.nomsRelais.length) },
    (_, i) => props.nomsRelais[i] || `Relais ${i + 1}`
);

/** Valeur en place absente des listes (« ANS 1 », ancien expert) : elle reste proposée */
const autre = (n = '') => !!n && !props.experts.includes(n) && !relais.includes(n);

/** Formation des relais : place fixe */
const fixe = props.sequence.population === 'RELAIS';

/** Nom libre à la place d'une filière */
const AUTRE_NOM = '*';
const libre = ref(!estFiliere(props.sequence.population));
const choix = computed({
    get: () => (libre.value ? AUTRE_NOM : s.value.population),
    set: v => {
        libre.value = v === AUTRE_NOM;
        s.value.population = libre.value ? '' : v;
    }
});

/** Noms saisis pour les relais choisis (vide : « Relais n ») */
const noms = ref(relais.map((_, i) => props.nomsRelais[i] ?? ''));
const rangRelais = (nom = '') => relais.indexOf(nom);

const valider = (date = s.value.date) =>
    emit(
        'enregistrer',
        {
            ...s.value,
            date,
            formateurs: s.value.formateurs.filter(f => f.trim()),
            couleur: perso.value ? couleur.value : null
        },
        noms.value.some((n, i) => n.trim() !== (props.nomsRelais[i] ?? '')) ? noms.value.map(n => n.trim()) : undefined
    );
</script>

<template>
    <AppModal opened :title="sequence.id ? 'Modifier la séquence' : 'Ajouter une séquence'" @close="emit('close')">
        <form class="fp" @submit.prevent="valider()">
            <p v-if="sequence.reference" class="fp-aide">Référence : {{ sequence.reference }}</p>
            <p v-if="fixe" class="fp-aide">Séquence fixe : seuls les formateurs et la couleur se modifient.</p>
            <fieldset class="fp-champs fp-place" :disabled="fixe">
                <label>Date (vide : mise de côté) <input v-model="s.date" type="date" /></label>
                <label>Début <input v-model="s.debut" type="time" step="900" required /></label>
                <label>Fin <input v-model="s.fin" type="time" step="900" required /></label>
                <label>
                    Salle
                    <select v-model.number="s.salle">
                        <option v-for="(salle, i) in salles" :key="i" :value="i">{{ salle.nom }}</option>
                    </select>
                </label>
                <label>
                    Population formée
                    <select v-model="choix">
                        <option
                            v-for="(libelle, cle) in LIBELLES_POPULATIONS"
                            :key="cle"
                            :value="cle"
                            :disabled="!fixe && cle === 'RELAIS'"
                        >
                            {{ libelle }}
                        </option>
                        <option v-if="!fixe" :value="AUTRE_NOM">Nom personnalisé…</option>
                    </select>
                </label>
                <label v-if="libre">
                    Nom de la séquence
                    <input v-model="s.population" type="text" maxlength="60" required />
                </label>
            </fieldset>
            <div class="fp-champs">
                <label v-for="(_, i) in s.formateurs" :key="i">
                    Formateur {{ i + 1 }}
                    <select :id="`fpFormateur${i + 1}`" v-model="s.formateurs[i]">
                        <option value="">— Aucun —</option>
                        <option v-if="autre(s.formateurs[i])" :value="s.formateurs[i]">{{ s.formateurs[i] }}</option>
                        <optgroup label="Experts métier ANS">
                            <option v-for="n in experts" :key="n" :value="n">{{ n }}</option>
                        </optgroup>
                        <optgroup label="Formateurs relais">
                            <option v-for="n in relais" :key="n" :value="n">{{ n }}</option>
                        </optgroup>
                    </select>
                </label>
                <template v-for="(nom, i) in s.formateurs" :key="`nom${i}`">
                    <label v-if="rangRelais(nom) >= 0">
                        Nom du relais {{ rangRelais(nom) + 1 }} (tout le plan)
                        <input
                            :id="`fpNomRelais${i + 1}`"
                            v-model="noms[rangRelais(nom)]"
                            type="text"
                            maxlength="100"
                            placeholder="Nom (facultatif)"
                        />
                    </label>
                </template>
            </div>
            <div class="fp-champs">
                <label class="fp-case"><input v-model="perso" type="checkbox" /> Couleur particulière</label>
                <label v-if="perso">Couleur <input v-model="couleur" type="color" /></label>
            </div>
            <p v-if="erreur" class="fp-alerte" role="alert">{{ erreur }}</p>
            <div class="fp-vues">
                <button type="submit" class="fp-bouton fp-bouton--principal">Enregistrer</button>
                <button v-if="sequence.date && !fixe" type="button" class="fp-bouton" @click="valider('')">
                    Mettre de côté
                </button>
                <button
                    v-if="sequence.id && !fixe"
                    type="button"
                    class="fp-bouton"
                    @click="emit('supprimer', sequence.id)"
                >
                    Supprimer
                </button>
                <button type="button" class="fp-bouton" @click="emit('close')">Annuler</button>
            </div>
        </form>
    </AppModal>
</template>
