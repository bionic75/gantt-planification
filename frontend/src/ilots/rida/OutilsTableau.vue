<!-- RIDA › barre d'outils du tableau : recherche plein texte, filtres, colonnes (visibles, ordre), vues enregistrées
     (privées ou partagées). La configuration est modifiée par copie : le parent la possède. -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ThemeRida, VueRida } from '@/api/rida';
import { CHAMPS_FILTRE, configParDefaut, defColonne, filtreActif, type ChampFiltre, type ConfigVue } from './tableau';

const props = defineProps<{
    config: ConfigVue;
    /** Valeurs présentes dans le RIDA, par champ filtrable */
    valeurs: Record<ChampFiltre, string[]>;
    vues: VueRida[];
    vueId: number | null;
    /** Thèmes proposés pour l'écran */
    themes: ThemeRida[];
}>();
const emit = defineEmits<{
    'update:config': [ConfigVue];
    appliquerVue: [number | null];
    enregistrerVue: [{ nom: string; partagee: boolean }];
    remplacerVue: [];
    supprimerVue: [];
    partagerVue: [boolean];
    exporter: [];
    envoyer: [];
    asana: [];
}>();

const TITRES: Record<ChampFiltre, string> = {
    statut: 'Statut',
    type: 'Type',
    thematique: 'Thématique',
    priorite: 'Priorité',
    origine: 'Origine',
    porteur: 'Porteur'
};

const vue = computed(() => props.vues.find(v => v.id === props.vueId) ?? null);
const nouveauNom = ref('');
const nouvellePartagee = ref(false);
const nommer = ref(false);
const nbFiltres = computed(
    () =>
        Object.keys(props.config.filtres).length +
        [props.config.retard, props.config.diffusable, props.config.masquerFermees].filter(Boolean).length
);

const maj = (modif: Partial<ConfigVue>) => emit('update:config', { ...props.config, ...modif });

function basculerValeur(champ: ChampFiltre, valeur: string, coche: boolean) {
    const courantes = props.config.filtres[champ] ?? [];
    const suivantes = coche ? [...courantes, valeur] : courantes.filter(v => v !== valeur);
    const filtres = { ...props.config.filtres };
    if (suivantes.length) filtres[champ] = suivantes;
    else delete filtres[champ];
    maj({ filtres });
}

function deplacer(index: number, sens: -1 | 1) {
    const cibles = [...props.config.colonnes];
    const j = index + sens;
    const a = cibles[index];
    const b = cibles[j];
    if (!a || !b) return;
    cibles[index] = b;
    cibles[j] = a;
    maj({ colonnes: cibles });
}

function basculerColonne(index: number, visible: boolean) {
    maj({ colonnes: props.config.colonnes.map((c, i) => (i === index ? { ...c, visible } : c)) });
}

function enregistrerSous() {
    const nom = nouveauNom.value.trim();
    if (!nom) return;
    emit('enregistrerVue', { nom, partagee: nouvellePartagee.value });
    nouveauNom.value = '';
    nommer.value = false;
}

const reinitialiser = () => emit('appliquerVue', null);
</script>

<template>
    <div class="rida-outils">
        <div class="rida-outils__rangee rida-outils__rangee--affichage">
            <slot name="ajout" />
            <input
                type="search"
                class="rida-outils__recherche"
                :value="config.recherche"
                placeholder="Rechercher…"
                aria-label="Recherche plein texte"
                @input="maj({ recherche: ($event.target as HTMLInputElement).value })"
            />

            <details class="rida-menu">
                <summary>
                    🔎 Filtres<template v-if="nbFiltres"> ({{ nbFiltres }})</template>
                </summary>
                <div class="rida-menu__corps rida-menu__filtres">
                    <label>
                        <input
                            type="checkbox"
                            :checked="config.retard"
                            @change="maj({ retard: ($event.target as HTMLInputElement).checked })"
                        />
                        En retard seulement
                    </label>
                    <label>
                        <input
                            type="checkbox"
                            :checked="config.diffusable"
                            @change="maj({ diffusable: ($event.target as HTMLInputElement).checked })"
                        />
                        À diffuser seulement
                    </label>
                    <label>
                        <input
                            type="checkbox"
                            :checked="config.masquerFermees"
                            @change="maj({ masquerFermees: ($event.target as HTMLInputElement).checked })"
                        />
                        Masquer Clos et Annulé
                    </label>
                    <fieldset v-for="champ in CHAMPS_FILTRE" :key="champ">
                        <legend>{{ TITRES[champ] }}</legend>
                        <label v-for="v in valeurs[champ]" :key="v">
                            <input
                                type="checkbox"
                                :checked="config.filtres[champ]?.includes(v)"
                                @change="basculerValeur(champ, v, ($event.target as HTMLInputElement).checked)"
                            />
                            {{ v || '(vide)' }}
                        </label>
                    </fieldset>
                    <button
                        type="button"
                        :disabled="!filtreActif(config)"
                        @click="
                            maj({ recherche: '', filtres: {}, retard: false, diffusable: false, masquerFermees: false })
                        "
                    >
                        Effacer les filtres
                    </button>
                </div>
            </details>

            <details class="rida-menu">
                <summary>▦ Colonnes</summary>
                <div class="rida-menu__corps">
                    <ul class="rida-menu__colonnes">
                        <li v-for="(c, i) in config.colonnes" :key="c.cle">
                            <label>
                                <input
                                    type="checkbox"
                                    :checked="c.visible"
                                    @change="basculerColonne(i, ($event.target as HTMLInputElement).checked)"
                                />
                                {{ defColonne(c.cle)?.titre }}
                            </label>
                            <button
                                type="button"
                                :aria-label="`Monter ${defColonne(c.cle)?.titre}`"
                                :disabled="i === 0"
                                @click="deplacer(i, -1)"
                            >
                                ▲
                            </button>
                            <button
                                type="button"
                                :aria-label="`Descendre ${defColonne(c.cle)?.titre}`"
                                :disabled="i === config.colonnes.length - 1"
                                @click="deplacer(i, 1)"
                            >
                                ▼
                            </button>
                        </li>
                    </ul>
                    <button type="button" @click="maj({ colonnes: configParDefaut().colonnes })">
                        Colonnes par défaut
                    </button>
                    <small
                        >Largeur : tirer le bord droit d'un en-tête. Tri : clic sur l'en-tête, Maj + clic pour ajouter
                        un tri.</small
                    >
                </div>
            </details>

            <label class="rida-outils__theme">
                Thème
                <select
                    :value="config.themeId ?? ''"
                    aria-label="Thème de la vue"
                    @change="
                        maj({
                            themeId: ($event.target as HTMLSelectElement).value
                                ? Number(($event.target as HTMLSelectElement).value)
                                : null
                        })
                    "
                >
                    <option value="">Celui du RIDA</option>
                    <option v-for="t in themes" :key="t.id" :value="t.id">{{ t.nom }}</option>
                </select>
            </label>
        </div>
        <div class="rida-outils__rangee rida-outils__rangee--vues">
            <span class="rida-vues">
                <label>
                    Vue
                    <select
                        :value="vueId ?? ''"
                        aria-label="Vue enregistrée"
                        @change="
                            emit(
                                'appliquerVue',
                                ($event.target as HTMLSelectElement).value
                                    ? Number(($event.target as HTMLSelectElement).value)
                                    : null
                            )
                        "
                    >
                        <option value="">Vue par défaut</option>
                        <option v-for="v in vues" :key="v.id" :value="v.id">
                            {{ v.nom }}{{ v.partagee ? ' (partagée)' : '' }}
                        </option>
                    </select>
                </label>
                <template v-if="vue">
                    <button
                        v-if="vue.mienne"
                        type="button"
                        title="Enregistrer le filtre, le tri et les colonnes actuels dans cette vue"
                        @click="emit('remplacerVue')"
                    >
                        💾 Mettre à jour
                    </button>
                    <label v-if="vue.mienne">
                        <input
                            type="checkbox"
                            :checked="!!vue.partagee"
                            @change="emit('partagerVue', ($event.target as HTMLInputElement).checked)"
                        />
                        Partagée
                    </label>
                    <button v-if="vue.mienne" type="button" aria-label="Supprimer la vue" @click="emit('supprimerVue')">
                        🗑
                    </button>
                    <small v-else>de {{ vue.auteur_nom }}</small>
                </template>
                <button v-if="!nommer" type="button" @click="nommer = true">➕ Nouvelle vue</button>
                <form v-else class="rida-vues__nouvelle" @submit.prevent="enregistrerSous">
                    <input
                        v-model="nouveauNom"
                        aria-label="Nom de la vue"
                        placeholder="Nom de la vue"
                        maxlength="120"
                    />
                    <label><input v-model="nouvellePartagee" type="checkbox" /> Partagée</label>
                    <button type="submit" :disabled="!nouveauNom.trim()">Enregistrer</button>
                    <button type="button" @click="nommer = false">Annuler</button>
                </form>
            </span>
            <button type="button" class="rida-outils__raz" title="Revenir à la vue par défaut" @click="reinitialiser">
                ↺ Réinitialiser
            </button>
        </div>
        <div class="rida-outils__rangee rida-outils__rangee--actions">
            <button type="button" class="rida-outils__export" @click="emit('exporter')">⬇ Exporter…</button>
            <button type="button" class="rida-outils__export" @click="emit('envoyer')">✉ Envoyer par mail…</button>
            <button type="button" class="rida-outils__asana" @click="emit('asana')">
                <img class="rida-logo-asana" src="/img/asana-logo.png" alt="" aria-hidden="true" /> Mettre à jour ASANA
            </button>

            <span class="rida-outils__etat"><slot name="etat" /></span>
        </div>
    </div>
</template>
