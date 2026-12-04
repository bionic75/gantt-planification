<!-- RIDA › éditeur de thèmes (administrateur) : liste, édition avec aperçu en direct, thème par défaut, import / export JSON.
     Un thème s'applique à l'écran, à l'archive Excel et aux mails. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
    apiRida,
    enregistrerFichier,
    type Alignement,
    type CleExport,
    type ThemeConfig,
    type ThemeRida
} from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';
import { COLONNES_EXPORT } from './exports';
import { BORDURES, bordureCss, lireThemeJson, POLICES, styleColonneTheme, THEME_ORIGINE, themeVersCss } from './themes';

const emit = defineEmits<{ erreur: [string] }>();
const confirmer = useConfirmation();

const themes = ref<ThemeRida[]>([]);
const defaut = ref<number | null>(null);
const choisi = ref<number | 'nouveau' | null>(null);
const nom = ref('');
const usage = ref<ThemeRida['usage']>('tous');
const config = ref<ThemeConfig>(structuredClone(THEME_ORIGINE));
const info = ref('');

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');
const css = computed(() => themeVersCss(config.value));
const ALIGNEMENTS: Array<{ cle: Alignement; titre: string }> = [
    { cle: 'left', titre: 'Gauche' },
    { cle: 'center', titre: 'Centré' },
    { cle: 'right', titre: 'Droite' }
];
const EXEMPLE = [
    ['1', 'Ouvert', 'Basculer les postes sur la nouvelle version'],
    ['2', 'En cours', 'Valider la recette avec le SAMU'],
    ['3', 'Clos', 'Former les assistants de régulation']
];
const COLS_APERCU: CleExport[] = ['numero', 'statut', 'description'];

async function charger() {
    try {
        const r = await apiRida.themes();
        themes.value = r.themes;
        defaut.value = r.defaut;
    } catch (e) {
        emit('erreur', message(e));
    }
}

function ouvrir(t: ThemeRida) {
    choisi.value = t.id;
    nom.value = t.nom;
    usage.value = t.usage;
    config.value = structuredClone(t.config);
    info.value = '';
}

function nouveau(depuis?: ThemeRida) {
    choisi.value = 'nouveau';
    nom.value = depuis ? `${depuis.nom} (copie)` : '';
    usage.value = depuis?.usage ?? 'tous';
    config.value = structuredClone(depuis?.config ?? THEME_ORIGINE);
    info.value = '';
}

async function enregistrer() {
    try {
        const corps = { nom: nom.value.trim(), usage: usage.value, config: config.value };
        if (choisi.value === 'nouveau') {
            const { id } = await apiRida.ajouterTheme(corps);
            await charger();
            choisi.value = id;
        } else if (choisi.value !== null) {
            await apiRida.modifierTheme(choisi.value, corps);
            await charger();
        }
        info.value = '✅ Thème enregistré';
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function supprimer(t: ThemeRida) {
    if (
        !(await confirmer(
            `Supprimer le thème « ${t.nom} » ? Les RIDA qui l'utilisent reprennent le thème par défaut.`,
            'Supprimer'
        ))
    )
        return;
    try {
        await apiRida.supprimerTheme(t.id);
        if (choisi.value === t.id) choisi.value = null;
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function definirDefaut(t: ThemeRida) {
    try {
        await apiRida.themeParDefaut(t.id);
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

function exporterJson(t: ThemeRida) {
    const contenu = JSON.stringify({ nom: t.nom, usage: t.usage, config: t.config }, null, 2);
    enregistrerFichier(
        new Blob([contenu], { type: 'application/json' }),
        `theme_${t.nom.replace(/[^\w-]+/g, '_')}.json`
    );
}

async function importerJson(e: Event) {
    const entree = e.target as HTMLInputElement;
    const fichier = entree.files?.[0];
    entree.value = '';
    if (!fichier) return;
    try {
        const t = lireThemeJson(await fichier.text());
        const { id } = await apiRida.ajouterTheme({
            nom: t.nom || fichier.name.replace(/\.json$/i, ''),
            usage: t.usage,
            config: t.config as ThemeConfig
        });
        await charger();
        const cree = themes.value.find(x => x.id === id);
        if (cree) ouvrir(cree);
        info.value = '✅ Thème importé (valeurs hors limites corrigées par le serveur)';
    } catch (err) {
        emit('erreur', message(err));
    }
}

/** Réglage par colonne : champ vide = on garde le thème */
function colonne(cle: CleExport) {
    return (config.value.colonnes[cle] ??= {});
}
function effacerColonne(cle: CleExport) {
    delete config.value.colonnes[cle];
}

const origine = () => (config.value = structuredClone(THEME_ORIGINE));
const nombre = (e: Event) => Number((e.target as HTMLInputElement).value);

onMounted(() => void charger());
</script>

<template>
    <section class="rida-themes" aria-label="Thèmes">
        <h3>Thèmes (écran, Excel, mail)</h3>
        <div class="rida-themes__corps">
            <div class="rida-themes__liste">
                <ul>
                    <li v-for="t in themes" :key="t.id" :class="{ actif: choisi === t.id }">
                        <button type="button" class="rida-lien" @click="ouvrir(t)">{{ t.nom }}</button>
                        <small>{{ t.usage }}</small>
                        <span v-if="defaut === t.id" class="rida-badge">par défaut</span>
                        <button v-else type="button" title="Définir comme thème par défaut" @click="definirDefaut(t)">
                            ★
                        </button>
                        <button type="button" :aria-label="`Dupliquer ${t.nom}`" @click="nouveau(t)">⧉</button>
                        <button type="button" :aria-label="`Exporter ${t.nom} en JSON`" @click="exporterJson(t)">
                            ⬇
                        </button>
                        <button
                            v-if="defaut !== t.id"
                            type="button"
                            :aria-label="`Supprimer ${t.nom}`"
                            @click="supprimer(t)"
                        >
                            🗑
                        </button>
                    </li>
                </ul>
                <button type="button" @click="nouveau()">➕ Nouveau thème</button>
                <label class="rida-themes__import">
                    ⬆ Importer un thème (JSON)
                    <input type="file" accept="application/json,.json" @change="importerJson" />
                </label>
            </div>

            <form v-if="choisi !== null" class="rida-themes__edition" @submit.prevent="enregistrer">
                <label> Nom <input v-model="nom" required maxlength="80" aria-label="Nom du thème" /> </label>
                <label>
                    Usage
                    <select v-model="usage">
                        <option value="tous">Écran, Excel et mail</option>
                        <option value="ecran">Écran</option>
                        <option value="excel">Excel</option>
                        <option value="mail">Mail</option>
                    </select>
                </label>

                <fieldset>
                    <legend>Texte</legend>
                    <label>
                        Police
                        <select v-model="config.police">
                            <option v-for="p in POLICES" :key="p" :value="p">{{ p }}</option>
                        </select>
                    </label>
                    <label>
                        Taille en-tête (pt)
                        <input
                            type="number"
                            min="6"
                            max="32"
                            :value="config.tailleEntete"
                            @input="config.tailleEntete = nombre($event)"
                        />
                    </label>
                    <label>
                        Taille corps (pt)
                        <input
                            type="number"
                            min="6"
                            max="32"
                            :value="config.tailleCorps"
                            @input="config.tailleCorps = nombre($event)"
                        />
                    </label>
                </fieldset>

                <fieldset>
                    <legend>En-tête</legend>
                    <label>Fond <input v-model="config.entete.fond" type="color" /></label>
                    <label>Texte <input v-model="config.entete.texte" type="color" /></label>
                    <label><input v-model="config.entete.gras" type="checkbox" /> Gras</label>
                    <label><input v-model="config.entete.italique" type="checkbox" /> Italique</label>
                    <label>
                        Alignement
                        <select v-model="config.entete.alignement">
                            <option v-for="a in ALIGNEMENTS" :key="a.cle" :value="a.cle">{{ a.titre }}</option>
                        </select>
                    </label>
                </fieldset>

                <fieldset>
                    <legend>Lignes</legend>
                    <label>Texte <input v-model="config.corps.texte" type="color" /></label>
                    <label>Lignes paires <input v-model="config.corps.fondPair" type="color" /></label>
                    <label>Lignes impaires <input v-model="config.corps.fondImpair" type="color" /></label>
                    <label><input v-model="config.corps.gras" type="checkbox" /> Gras</label>
                    <label><input v-model="config.corps.italique" type="checkbox" /> Italique</label>
                    <label><input v-model="config.corps.retourLigne" type="checkbox" /> Retour à la ligne</label>
                    <label>
                        Alignement
                        <select v-model="config.corps.alignement">
                            <option v-for="a in ALIGNEMENTS" :key="a.cle" :value="a.cle">{{ a.titre }}</option>
                        </select>
                    </label>
                    <label>
                        Hauteur (pt, 0 = auto)
                        <input
                            type="number"
                            min="0"
                            max="400"
                            :value="config.hauteurLigne"
                            @input="config.hauteurLigne = nombre($event)"
                        />
                    </label>
                    <label>
                        Densité
                        <select v-model="config.densite">
                            <option value="compact">Compacte</option>
                            <option value="confort">Confortable</option>
                        </select>
                    </label>
                </fieldset>

                <fieldset>
                    <legend>Bordures</legend>
                    <label>
                        Style
                        <select v-model="config.bordures.style">
                            <option v-for="b in BORDURES" :key="b.cle" :value="b.cle">{{ b.titre }}</option>
                        </select>
                    </label>
                    <label>Couleur <input v-model="config.bordures.couleur" type="color" /></label>
                    <label><input v-model="config.bordures.lignes" type="checkbox" /> Entre les lignes</label>
                    <label><input v-model="config.bordures.colonnes" type="checkbox" /> Entre les colonnes</label>
                </fieldset>

                <fieldset>
                    <legend>Volets figés</legend>
                    <label><input v-model="config.figerEntete" type="checkbox" /> Figer l'en-tête</label>
                    <label>
                        Colonnes figées (0 à 5)
                        <input
                            type="number"
                            min="0"
                            max="5"
                            :value="config.colonnesFigees"
                            @input="config.colonnesFigees = nombre($event)"
                        />
                    </label>
                </fieldset>

                <details>
                    <summary>Réglages par colonne</summary>
                    <table class="rida-themes__colonnes" aria-label="Réglages par colonne">
                        <thead>
                            <tr>
                                <th scope="col">Colonne</th>
                                <th scope="col">Fond</th>
                                <th scope="col">Texte</th>
                                <th scope="col">Alignement</th>
                                <th scope="col">Largeur</th>
                                <th scope="col"></th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="c in COLONNES_EXPORT" :key="c.cle">
                                <td>{{ c.titre }}</td>
                                <td>
                                    <input v-model="colonne(c.cle).fond" type="color" :aria-label="`Fond ${c.titre}`" />
                                </td>
                                <td>
                                    <input
                                        v-model="colonne(c.cle).texte"
                                        type="color"
                                        :aria-label="`Texte ${c.titre}`"
                                    />
                                </td>
                                <td>
                                    <select v-model="colonne(c.cle).alignement" :aria-label="`Alignement ${c.titre}`">
                                        <option :value="undefined">Thème</option>
                                        <option v-for="a in ALIGNEMENTS" :key="a.cle" :value="a.cle">
                                            {{ a.titre }}
                                        </option>
                                    </select>
                                </td>
                                <td>
                                    <input
                                        type="number"
                                        min="4"
                                        max="120"
                                        placeholder="auto"
                                        :value="colonne(c.cle).largeur"
                                        :aria-label="`Largeur ${c.titre}`"
                                        @input="colonne(c.cle).largeur = nombre($event) || undefined"
                                    />
                                </td>
                                <td>
                                    <button
                                        type="button"
                                        :aria-label="`Effacer ${c.titre}`"
                                        @click="effacerColonne(c.cle)"
                                    >
                                        ×
                                    </button>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                    <small
                        >Largeur en caractères Excel. Les couleurs de statut, priorité et type viennent des règles de
                        mise en forme.</small
                    >
                </details>

                <div class="rida-themes__actions">
                    <button type="submit" :disabled="!nom.trim()">Enregistrer</button>
                    <button type="button" @click="origine">Revenir au thème d'origine</button>
                    <span v-if="info" role="status">{{ info }}</span>
                </div>

                <div class="rida-themes__apercu" aria-label="Aperçu du thème">
                    <h4>Aperçu</h4>
                    <table class="rida-table rida-themable" :style="css" aria-label="Aperçu du thème">
                        <thead>
                            <tr>
                                <th scope="col">N°</th>
                                <th scope="col">Statut</th>
                                <th scope="col">Description</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(l, i) in EXEMPLE" :key="i">
                                <td
                                    v-for="(v, j) in l"
                                    :key="j"
                                    :style="styleColonneTheme(config, COLS_APERCU[j] ?? '')"
                                >
                                    {{ v }}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                    <small>Bordure : {{ bordureCss(config, true) }}</small>
                </div>
            </form>
        </div>
    </section>
</template>
