<!-- Dimensionnement d'un plan ouvert : effectifs, durées et logistique en lecture seule ; seuls les noms des salles,
     des formateurs relais et des experts ANS se modifient (enregistrés aussitôt dans le plan en cours) -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ParametresFormation } from '@/api/formations';
import { aFormer, nombreRelais } from './formations';

const props = defineProps<{ parametres: ParametresFormation; experts: string[] }>();
const emit = defineEmits<{ modifier: [parametres: ParametresFormation] }>();

/** Copie profonde ; structuredClone refuse les objets réactifs */
const copie = (p: ParametresFormation): ParametresFormation => JSON.parse(JSON.stringify(p));
const brouillon = ref<ParametresFormation>(copie(props.parametres));
watch(
    () => props.parametres,
    p => (brouillon.value = copie(p))
);

const EFFECTIFS = [
    ['arm', 'ARM'],
    ['mru', 'MRU'],
    ['mrl', 'MRL'],
    ['osnp', 'OSNP'],
    ['divers', 'Divers']
] as const;

const e = computed(() => props.parametres.effectifs);
const amu = computed(() => e.value.arm + e.value.mru);
const autres = computed(() => e.value.mrl + e.value.osnp + e.value.divers);
const formes = computed(() => aFormer(props.parametres));
const relaisAmu = computed(() => props.parametres.relaisAmu ?? Math.ceil(amu.value / 50));
const relaisAutres = computed(() => props.parametres.relaisAutres ?? Math.ceil(autres.value / 50));
const nbRelais = computed(() => nombreRelais(props.parametres));
const dateFr = (d: string) => (d ? d.split('-').reverse().join('/') : '—');

/** Experts proposés ; un nom déjà enregistré mais absent de la liste reste sélectionnable */
const choix = (actuel: string | undefined) =>
    actuel && !props.experts.includes(actuel) ? [actuel, ...props.experts] : props.experts;

function nommerRelais(i: number, nom: string) {
    const noms = (brouillon.value.nomsRelais ??= []);
    while (noms.length < i) noms.push('');
    noms[i] = nom;
}
function choisirExpert(cle: 'experts' | 'experts2', i: number, nom: string) {
    const liste = (brouillon.value[cle] ??= []);
    while (liste.length <= i) liste.push('');
    liste[i] = nom;
}
const enregistrer = () => emit('modifier', copie(brouillon.value));
</script>

<template>
    <div class="fp-dimensionnement">
        <fieldset class="fp-bloc-saisie">
            <legend>Dimensionnement RH</legend>
            <dl class="fp-fiche">
                <div>
                    <dt>Première semaine (lundi)</dt>
                    <dd>{{ dateFr(parametres.lundi) }}</dd>
                </div>
                <div v-for="[cle, libelle] in EFFECTIFS" :key="cle">
                    <dt>{{ libelle }}</dt>
                    <dd>{{ e[cle] }}</dd>
                </div>
                <div>
                    <dt>Total des agents à former</dt>
                    <dd>
                        {{ formes.AMU + formes.AUTRES }}
                        <small>(AMU {{ formes.AMU }} · Autres {{ formes.AUTRES }}, hors formateurs relais)</small>
                    </dd>
                </div>
                <div>
                    <dt>Durée séquence AMU</dt>
                    <dd>{{ parametres.dureeAmu }} min</dd>
                </div>
                <div>
                    <dt>Durée séquence Autres</dt>
                    <dd>{{ parametres.dureeAutres }} min</dd>
                </div>
                <div>
                    <dt>Apprenants par formateur (maximum)</dt>
                    <dd>{{ parametres.ratio }}</dd>
                </div>
                <div>
                    <dt>Formateurs relais AMU</dt>
                    <dd>{{ relaisAmu }}</dd>
                </div>
                <div>
                    <dt>Formateurs relais Autres</dt>
                    <dd>{{ relaisAutres }}</dd>
                </div>
            </dl>
        </fieldset>

        <fieldset class="fp-bloc-saisie">
            <legend>Dimensionnement logistique et experts métier</legend>
            <div v-for="(salle, i) in brouillon.salles" :key="i" class="fp-champs">
                <label>
                    Nom de la salle {{ i + 1 }}
                    <input v-model="salle.nom" type="text" maxlength="100" @change="enregistrer" />
                </label>
                <span class="fp-fixe">
                    Positions apprenants <strong>{{ parametres.salles[i]?.positions }}</strong>
                </span>
                <label v-for="(cle, rang) in ['experts', 'experts2'] as const" :key="cle">
                    {{ rang ? 'Second expert ANS (en alternance)' : 'Expert métier ANS' }}
                    <select
                        :value="brouillon[cle]?.[i] ?? ''"
                        @change="
                            choisirExpert(cle, i, ($event.target as HTMLSelectElement).value);
                            enregistrer();
                        "
                    >
                        <option value="">{{ rang ? '— Aucun —' : 'À identifier' }}</option>
                        <option v-for="x in choix(brouillon[cle]?.[i])" :key="x" :value="x">{{ x }}</option>
                    </select>
                </label>
            </div>
        </fieldset>

        <fieldset class="fp-bloc-saisie">
            <legend>Formateurs relais</legend>
            <div class="fp-champs">
                <label v-for="n in nbRelais" :key="n">
                    Relais {{ n }}
                    <input
                        type="text"
                        maxlength="100"
                        placeholder="Nom (facultatif)"
                        :value="brouillon.nomsRelais?.[n - 1] ?? ''"
                        @input="nommerRelais(n - 1, ($event.target as HTMLInputElement).value)"
                        @change="enregistrer"
                    />
                </label>
            </div>
        </fieldset>
    </div>
</template>

<style scoped>
.fp-fiche {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin: 0;
}
.fp-fiche div {
    display: flex;
    flex-direction: column;
}
.fp-fiche dt {
    font-size: 12px;
    color: #556;
}
.fp-fiche dd {
    margin: 0;
    font-weight: 700;
}
.fp-fixe {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 13px;
    font-weight: 600;
}
</style>
