<!-- Formations présentielles › étape 1 : effectifs, durées, salles et experts ; résultats du calcul -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { CalculFormation, ParametresFormation } from '@/api/formations';
import { aFormer, lundiDe, nombreRelais, relaisPrevus } from './formations';

const f = defineModel<ParametresFormation>({ required: true });
const props = defineProps<{
    samus: string[];
    experts: string[];
    samu: string;
    miseEnService: string | null;
    calcul: CalculFormation | null;
    erreur: string;
}>();
const emit = defineEmits<{ samu: [string] }>();

const EFFECTIFS = [
    ['arm', 'ARM'],
    ['mru', 'MRU'],
    ['mrl', 'MRL'],
    ['osnp', 'OSNP'],
    ['divers', 'Divers']
] as const;

const entier = (v: string) => Math.max(0, Math.round(Number(v) || 0));
const amu = computed(() => f.value.effectifs.arm + f.value.effectifs.mru);
const autres = computed(() => f.value.effectifs.mrl + f.value.effectifs.osnp + f.value.effectifs.divers);
/** Agents à former, formateurs relais retirés de leur filière */
const formes = computed(() => aFormer(f.value));
const relais = computed(() => relaisPrevus(f.value));
/** Un champ par formateur relais prévu, et au moins deux par salle */
const nbRelais = computed(() => nombreRelais(f.value));
function nommerRelais(i: number, nom: string) {
    const noms = (f.value.nomsRelais ??= []);
    while (noms.length < i) noms.push('');
    noms[i] = nom;
}
const court = computed(() => props.calcul?.plannings[0] ?? null);

const champLundi = ref<HTMLInputElement | null>(null);
/** Ouvre le calendrier du navigateur, positionné sur la semaine proposée */
function ouvrirCalendrier() {
    champLundi.value?.focus();
    champLundi.value?.showPicker?.();
}
const dateFr = (d: string) => d.slice(0, 10).split('-').reverse().join('/');

function retirerSalle(i: number) {
    f.value.salles.splice(i, 1);
    f.value.experts.splice(i, 1);
    f.value.experts2?.splice(i, 1);
}

function ajouterSalle() {
    f.value.salles.push({ nom: `Salle ${f.value.salles.length + 1}`, positions: 12 });
}
// Un expert métier par salle en semaine 1
watch(
    () => f.value.salles.length,
    n => {
        for (const cle of ['experts', 'experts2'] as const) {
            const liste = (f.value[cle] ??= []);
            while (liste.length < n) liste.push('');
            liste.length = n;
        }
    },
    { immediate: true }
);

/** Experts proposés ; un nom déjà enregistré mais absent de la liste reste sélectionnable */
const choix = (actuel: string | undefined) =>
    actuel && !props.experts.includes(actuel) ? [actuel, ...props.experts] : props.experts;

function choisirExpert(cle: 'experts' | 'experts2', i: number, nom: string) {
    (f.value[cle] ??= [])[i] = nom;
}
</script>

<template>
    <div class="fp-champs">
        <label>
            SAMU
            <select id="fpSamu" :value="samu" @change="emit('samu', ($event.target as HTMLSelectElement).value)">
                <option value="">— Choisir —</option>
                <option v-for="s in samus" :key="s" :value="s">{{ s }}</option>
            </select>
        </label>
        <label>
            Première semaine (lundi)
            <span class="fp-date-champ">
                <input
                    id="fpLundi"
                    ref="champLundi"
                    type="date"
                    :value="f.lundi"
                    @change="f.lundi = lundiDe(($event.target as HTMLInputElement).value)"
                />
                <button
                    type="button"
                    class="fp-calendrier"
                    title="Afficher le calendrier"
                    aria-label="Afficher le calendrier"
                    @click.prevent="ouvrirCalendrier"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <path d="M16 2v4M8 2v4M3 10h18M8 14h2M14 14h2M8 18h2" />
                    </svg>
                </button>
            </span>
        </label>
        <span v-if="samu" class="fp-aide">
            {{
                miseEnService
                    ? `Mise en service : ${dateFr(miseEnService)} (semaine proposée un mois avant)`
                    : 'Mise en service non renseignée : semaine du jour proposée'
            }}
        </span>
    </div>

    <fieldset class="fp-bloc-saisie">
        <legend>Dimensionnement RH</legend>
        <div class="fp-champs">
            <label v-for="[cle, libelle] in EFFECTIFS" :key="cle">
                Nombre de {{ libelle }}
                <input
                    :id="`fp-${cle}`"
                    type="number"
                    min="0"
                    :value="f.effectifs[cle]"
                    @input="f.effectifs[cle] = entier(($event.target as HTMLInputElement).value)"
                />
            </label>
            <span class="fp-egal" aria-hidden="true">=</span>
            <output class="fp-total">
                Total des agents à former
                <strong>{{ formes.AMU + formes.AUTRES }}</strong>
                <small>AMU {{ formes.AMU }} · Autres {{ formes.AUTRES }}</small>
                <small>hors formateurs relais ({{ relais.AMU }} AMU · {{ relais.AUTRES }} Autres)</small>
            </output>
        </div>
        <div class="fp-champs">
            <label>
                Durée séquence AMU (minutes)
                <input v-model.number="f.dureeAmu" type="number" min="30" max="300" step="15" />
            </label>
            <label>
                Durée séquence Autres (minutes)
                <input v-model.number="f.dureeAutres" type="number" min="30" max="300" step="15" />
            </label>
            <label>
                Apprenants par formateur (maximum)
                <input v-model.number="f.ratio" type="number" min="1" max="50" />
            </label>
            <label>
                Formateurs relais AMU
                <input
                    type="number"
                    min="0"
                    :value="f.relaisAmu ?? ''"
                    :placeholder="`${Math.ceil(amu / 50)} (calculé)`"
                    @input="
                        f.relaisAmu =
                            ($event.target as HTMLInputElement).value === ''
                                ? null
                                : entier(($event.target as HTMLInputElement).value)
                    "
                />
            </label>
            <label>
                Formateurs relais Autres
                <input
                    type="number"
                    min="0"
                    :value="f.relaisAutres ?? ''"
                    :placeholder="`${Math.ceil(autres / 50)} (calculé)`"
                    @input="
                        f.relaisAutres =
                            ($event.target as HTMLInputElement).value === ''
                                ? null
                                : entier(($event.target as HTMLInputElement).value)
                    "
                />
            </label>
        </div>
    </fieldset>

    <fieldset class="fp-bloc-saisie">
        <legend>Dimensionnement logistique et experts métier</legend>
        <div v-for="(salle, i) in f.salles" :key="i" class="fp-champs">
            <label>Salle {{ i + 1 }} <input v-model="salle.nom" type="text" maxlength="100" /></label>
            <label>
                Positions apprenants
                <input
                    :id="`fpPositions${i}`"
                    type="number"
                    min="0"
                    :value="salle.positions"
                    @input="salle.positions = entier(($event.target as HTMLInputElement).value)"
                />
            </label>
            <label v-for="(cle, rang) in ['experts', 'experts2'] as const" :key="cle">
                {{ rang ? 'Second expert ANS (facultatif, en alternance)' : 'Expert métier ANS' }}
                <select
                    :id="`fpExpert${i}-${rang + 1}`"
                    :value="f[cle]?.[i] ?? ''"
                    @change="choisirExpert(cle, i, ($event.target as HTMLSelectElement).value)"
                >
                    <option value="">{{ rang ? '— Aucun —' : 'À identifier' }}</option>
                    <option v-for="e in choix(f[cle]?.[i])" :key="e" :value="e">{{ e }}</option>
                </select>
            </label>
            <button v-if="f.salles.length > 1" type="button" class="fp-bouton" @click="retirerSalle(i)">
                Retirer la salle {{ i + 1 }}
            </button>
        </div>
        <button v-if="f.salles.length < 3" type="button" class="fp-bouton" @click="ajouterSalle">
            Ajouter une salle
        </button>
    </fieldset>

    <fieldset class="fp-bloc-saisie">
        <legend>Formateurs relais</legend>
        <div class="fp-champs">
            <label v-for="n in nbRelais" :key="n">
                Relais {{ n }}
                <input
                    :id="`fpRelais${n}`"
                    type="text"
                    maxlength="100"
                    placeholder="Nom (facultatif)"
                    :value="f.nomsRelais?.[n - 1] ?? ''"
                    @input="nommerRelais(n - 1, ($event.target as HTMLInputElement).value)"
                />
            </label>
        </div>
    </fieldset>

    <fieldset class="fp-bloc-saisie">
        <legend>Résultats</legend>
        <p v-if="erreur" class="fp-alerte" role="alert">{{ erreur }}</p>
        <p v-else-if="!calcul || !court">Choisissez la première semaine pour lancer le calcul.</p>
        <template v-else>
            <ul class="fp-resultats" role="status">
                <li>
                    <strong>{{ court.nbAmu }}</strong> séquences AMU ({{ formes.AMU }} apprenants)
                </li>
                <li>
                    <strong>{{ court.nbAutres }}</strong> séquences Autres ({{ formes.AUTRES }} apprenants)
                </li>
                <li>
                    <strong>{{ court.semaines }}</strong> semaine(s)
                </li>
                <li>
                    <strong>{{ calcul.experts }}</strong> expert(s) ANS en semaine 1
                </li>
                <li>
                    <strong>{{ calcul.relais.necessaires }}</strong> formateurs relais nécessaires au minimum
                </li>
            </ul>
            <p v-for="a in calcul.alertes" :key="a" class="fp-alerte">⚠ {{ a }}</p>
        </template>
    </fieldset>
</template>
