<!-- RIDA › tableau d'un RIDA : édition en ligne façon tableur (liste déroulante pour les référentiels, sélecteur de date,
     navigation au clavier), enregistrement à chaque modification, recherche, filtres, tri multi-colonnes, colonnes
     masquables / réordonnables / redimensionnables, vues enregistrées, règles de mise en forme conditionnelle, bandeau de
     synthèse, duplication, glisser-déposer des lignes, panneau de détail avec journal de commentaires. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
    apiRida,
    type LigneRida,
    type NatureReferentiel,
    type ThemeRida,
    type Referentiels,
    type RegleFormat,
    type VueRida
} from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';
import { surReouverture } from '@/ilots/activation';
import { aujourdhui, enRetard } from './calculs';
import ExportRida from './ExportRida.vue';
import OutilsTableau from './OutilsTableau.vue';
import PanneauLigne from './PanneauLigne.vue';
import RubriqueRida from './RubriqueRida.vue';
import SyntheseRida from './SyntheseRida.vue';
import SynchroAsana from './SynchroAsana.vue';
import { fenetreVisible, HAUTEUR_LIGNE, scrollPourLigne, SEUIL_FENETRE } from './fenetre';
import { styleColonneTheme, THEME_ORIGINE, themeVersCss } from './themes';
import IconeRida from './IconeRida.vue';
import {
    appliquerRaccourciSynthese,
    appliquerRegles,
    basculerTri,
    CHAMPS_FILTRE,
    configParDefaut,
    defColonne,
    filtrer,
    filtreActif,
    normaliserConfig,
    raccourciActif,
    synthese,
    trier,
    type ChampFiltre,
    type CleColonne,
    type ConfigVue,
    type RaccourciSynthese
} from './tableau';

const props = defineProps<{ ridaId: number; nom: string; actif?: boolean }>();
const emit = defineEmits<{ erreur: [string]; modifie: [] }>();
const confirmer = useConfirmation();

const lignes = ref<LigneRida[]>([]);
const referentiels = ref<Referentiels | null>(null);
const regles = ref<RegleFormat[]>([]);
const vues = ref<VueRida[]>([]);
const config = ref<ConfigVue>(configParDefaut());
const vueId = ref<number | null>(null);
const themes = ref<ThemeRida[]>([]);
const themeDefaut = ref<number | null>(null);
const themeRida = ref<number | null>(null);
const exportOuvert = ref(false);
const ongletExport = ref<'excel' | 'mail'>('excel');
function ouvrirExport(onglet: 'excel' | 'mail') {
    ongletExport.value = onglet;
    exportOuvert.value = true;
}
const asanaOuvert = ref(false);
const panneauId = ref<number | null>(null);
const syntheseOuverte = ref(false);
const etat = ref<'' | 'enregistrement' | 'enregistre' | 'erreur'>('');
const jour = aujourdhui();
const racine = ref<HTMLElement | null>(null);
const defilement = ref<HTMLElement | null>(null);
const zone = ref({ haut: 0, hauteur: 600 });

// Affichage fenêtré : au-delà du seuil, seules les lignes visibles (et un tampon) sont dans le DOM
const virtuel = computed(() => affichees.value.length > SEUIL_FENETRE);
const fenetre = computed(() =>
    virtuel.value
        ? fenetreVisible(zone.value.haut, zone.value.hauteur, affichees.value.length)
        : { debut: 0, fin: affichees.value.length }
);
const visibles = computed(() =>
    virtuel.value ? affichees.value.slice(fenetre.value.debut, fenetre.value.fin) : affichees.value
);
function lireZone() {
    if (!defilement.value) return;
    zone.value = { haut: defilement.value.scrollTop, hauteur: defilement.value.clientHeight || 600 };
}
function surDefilement() {
    if (virtuel.value) lireZone();
}
const apresImage = () => new Promise<void>(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok())));

/** Amène la ligne de rang donné dans la zone visible (et donc dans le DOM) */
async function allerALigne(rang: number) {
    if (!defilement.value || rang < 0) return;
    if (virtuel.value) {
        defilement.value.scrollTop = scrollPourLigne(rang, defilement.value.clientHeight);
        lireZone();
    }
    await nextTick();
    await apresImage();
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');
const cleStockage = () => `rida.config.${props.ridaId}`;

// ---------- Données dérivées ----------

const affichees = computed(() => trier(filtrer(lignes.value, config.value, jour), config.value.tri));
const colonnes = computed(() => config.value.colonnes.filter(c => c.visible));
const syn = computed(() => synthese(lignes.value, jour));
const ordonnable = computed(() => !filtreActif(config.value) && !config.value.tri.length);
const styles = computed(() => new Map(lignes.value.map(l => [l.id, appliquerRegles(l, regles.value, jour)])));
const themesEcran = computed(() => themes.value.filter(t => t.usage === 'tous' || t.usage === 'ecran'));
/** Thème appliqué : celui de la vue, sinon celui du RIDA, sinon le thème par défaut, sinon celui du classeur d'origine */
const theme = computed(() => {
    const cherche = (id: number | null) => themesEcran.value.find(t => t.id === id)?.config;
    return cherche(config.value.themeId) ?? cherche(themeRida.value) ?? cherche(themeDefaut.value) ?? THEME_ORIGINE;
});
const variablesTheme = computed(() => themeVersCss(theme.value));
const lignesExportees = computed(() =>
    filtreActif(config.value) ? { [props.ridaId]: affichees.value.map(l => l.id) } : undefined
);
const colonnesVisibles = computed(() => colonnes.value.map(c => c.cle));
const ligneOuverte = computed(() => lignes.value.find(l => l.id === panneauId.value) ?? null);
const largeurTotale = computed(() => 30 + 92 + colonnes.value.reduce((s, c) => s + c.largeur, 0));

const valeurs = (nature: NatureReferentiel, courante: string) => {
    const actives = (referentiels.value?.[nature] ?? []).filter(v => v.actif).map(v => v.valeur);
    return courante && !actives.includes(courante) ? [courante, ...actives] : actives;
};
const porteurs = computed(() =>
    [...new Set(lignes.value.flatMap(l => l.porteur.split('/')).map(p => p.trim()))].filter(Boolean).sort()
);
/** Valeurs proposées au filtre : celles du référentiel et celles réellement présentes (valeurs retirées comprises) */
const valeursFiltre = computed(() => {
    const res = {} as Record<ChampFiltre, string[]>;
    for (const champ of CHAMPS_FILTRE) {
        const presentes = new Set<string>();
        for (const l of lignes.value) {
            const vals =
                champ === 'porteur'
                    ? l.porteur
                          .split('/')
                          .map(p => p.trim())
                          .filter(Boolean)
                    : [l[champ]];
            for (const v of vals.length ? vals : ['']) presentes.add(v);
        }
        const reference =
            champ === 'porteur' ? [] : (referentiels.value?.[champ] ?? []).filter(v => v.actif).map(v => v.valeur);
        const horsReference = [...presentes].filter(v => v !== '' && !reference.includes(v));
        if (champ === 'porteur') horsReference.sort((a, b) => a.localeCompare(b, 'fr'));
        res[champ] = [...reference, ...horsReference, ...(presentes.has('') ? [''] : [])];
    }
    return res;
});

// ---------- Chargement ----------

async function rechargerLignes() {
    try {
        lignes.value = await apiRida.lignes(props.ridaId);
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function rechargerVues() {
    try {
        vues.value = await apiRida.vues(props.ridaId);
        if (vueId.value !== null && !vues.value.some(v => v.id === vueId.value)) vueId.value = null;
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function charger() {
    try {
        const [l, ref_, r, v, t, d] = await Promise.all([
            apiRida.lignes(props.ridaId),
            apiRida.referentiels(),
            apiRida.regles(),
            apiRida.vues(props.ridaId),
            apiRida.themes(),
            apiRida.detail(props.ridaId)
        ]);
        lignes.value = l;
        referentiels.value = ref_;
        regles.value = r;
        vues.value = v;
        themes.value = t.themes;
        themeDefaut.value = t.defaut;
        themeRida.value = d.theme_id;
    } catch (e) {
        emit('erreur', message(e));
    }
}

// Référentiels, règles de mise en forme et thèmes se modifient dans « Paramétrage » : on les relit quand l'onglet redevient actif
async function rechargerParametres() {
    try {
        const [ref_, r, t, d] = await Promise.all([
            apiRida.referentiels(),
            apiRida.regles(),
            apiRida.themes(),
            apiRida.detail(props.ridaId)
        ]);
        referentiels.value = ref_;
        regles.value = r;
        themes.value = t.themes;
        themeDefaut.value = t.defaut;
        themeRida.value = d.theme_id;
    } catch (e) {
        emit('erreur', message(e));
    }
}

function lireConfigLocale() {
    vueId.value = null;
    panneauId.value = null;
    try {
        const brut = localStorage.getItem(cleStockage());
        config.value = brut ? normaliserConfig(JSON.parse(brut)) : configParDefaut();
    } catch {
        config.value = configParDefaut();
    }
}

watch(
    config,
    c => {
        try {
            localStorage.setItem(cleStockage(), JSON.stringify(c));
        } catch {
            // Stockage local indisponible : la configuration reste seulement en mémoire
        }
    },
    { deep: true }
);

// ---------- Édition des lignes ----------

async function enregistrer(l: LigneRida, champ: keyof LigneRida, valeur: unknown) {
    etat.value = 'enregistrement';
    try {
        const maj = await apiRida.modifierLigne(props.ridaId, l.id, { [champ]: valeur } as Partial<LigneRida>);
        Object.assign(l, maj, { en_retard: enRetard(maj, jour) });
        etat.value = 'enregistre';
        emit('modifie');
    } catch (e) {
        etat.value = 'erreur';
        emit('erreur', message(e));
        await rechargerLignes();
    }
}

const saisie = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;

async function ajouter() {
    try {
        const nouvelle = await apiRida.ajouterLigne(props.ridaId, { date_ouverture: jour });
        lignes.value.push(nouvelle);
        emit('modifie');
        await nextTick();
        await allerALigne(affichees.value.findIndex(l => l.id === nouvelle.id));
        racine.value?.querySelector<HTMLElement>(`[data-cell="${nouvelle.id}:description"]`)?.focus();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function dupliquer(l: LigneRida) {
    try {
        await apiRida.dupliquerLigne(props.ridaId, l.id);
        await rechargerLignes();
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function supprimer(l: LigneRida) {
    const avec = l.nb_commentaires ? ` Ses ${l.nb_commentaires} commentaire(s) seront supprimés aussi.` : '';
    if (!(await confirmer(`Supprimer la ligne n° ${l.numero} ?${avec}`, 'Supprimer'))) return;
    try {
        await apiRida.supprimerLigne(props.ridaId, l.id);
        lignes.value = lignes.value.filter(x => x.id !== l.id);
        if (panneauId.value === l.id) panneauId.value = null;
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

// ---------- Glisser-déposer ----------

const glissee = ref<number | null>(null);
const survolee = ref<number | null>(null);

function lacher(cible: LigneRida) {
    const source = glissee.value;
    glissee.value = survolee.value = null;
    if (source === null || source === cible.id || !ordonnable.value) return;
    const avant = [...lignes.value];
    const ordre = avant.filter(l => l.id !== source);
    const depart = avant.findIndex(l => l.id === source);
    const arrivee = ordre.findIndex(l => l.id === cible.id);
    const deplacee = avant[depart];
    if (!deplacee) return;
    ordre.splice(depart < avant.findIndex(l => l.id === cible.id) ? arrivee + 1 : arrivee, 0, deplacee);
    lignes.value = ordre;
    apiRida
        .ordonner(
            props.ridaId,
            ordre.map(l => l.id)
        )
        .catch(async e => {
            emit('erreur', message(e));
            await rechargerLignes();
        });
}

// ---------- Clavier : Entrée / Maj+Entrée verticalement, Alt + flèches dans les quatre sens ----------

function naviguer(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    const repere = el.dataset?.cell;
    if (!repere) return;
    const [idTexte, cle] = repere.split(':');
    const dansTexte = el.tagName === 'TEXTAREA';
    const dansChampSimple = el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'checkbox';
    let dy = 0;
    let dx = 0;
    if (e.key === 'Enter' && !e.altKey && (dansChampSimple || (dansTexte && e.ctrlKey))) dy = e.shiftKey ? -1 : 1;
    else if (e.altKey && e.key === 'ArrowDown') dy = 1;
    else if (e.altKey && e.key === 'ArrowUp') dy = -1;
    else if (e.altKey && e.key === 'ArrowRight') dx = 1;
    else if (e.altKey && e.key === 'ArrowLeft') dx = -1;
    else return;
    e.preventDefault();
    const rang = affichees.value.findIndex(l => l.id === Number(idTexte));
    const col = colonnes.value.findIndex(c => c.cle === cle);
    const cible = affichees.value[rang + dy];
    const colCible = colonnes.value[col + dx];
    if (rang < 0 || col < 0 || !cible || !colCible) return;
    const chercher = () => racine.value?.querySelector<HTMLElement>(`[data-cell="${cible.id}:${colCible.cle}"]`);
    const aller = async () => {
        // Ligne hors fenêtre : on défile jusqu'à elle avant de prendre le focus
        if (!chercher()) await allerALigne(rang + dy);
        const suivant = chercher();
        suivant?.focus();
        if (suivant instanceof HTMLInputElement && suivant.type !== 'date') suivant.select();
    };
    void aller();
}

// ---------- Colonnes : tri, largeur, figement ----------

const triDe = (cle: CleColonne) => config.value.tri.find(t => t.champ === cle);
const rangTri = (cle: CleColonne) => config.value.tri.findIndex(t => t.champ === cle) + 1;

function trierPar(cle: CleColonne) {
    config.value = { ...config.value, tri: basculerTri(config.value.tri, cle) };
}

function redimensionner(cle: CleColonne, e: PointerEvent) {
    const cible = e.currentTarget as HTMLElement;
    cible.setPointerCapture(e.pointerId);
    const depart = e.clientX;
    const largeur0 = config.value.colonnes.find(c => c.cle === cle)?.largeur ?? 100;
    const deplacer = (m: PointerEvent) => {
        const largeur = Math.min(1200, Math.max(40, Math.round(largeur0 + m.clientX - depart)));
        config.value = {
            ...config.value,
            colonnes: config.value.colonnes.map(c => (c.cle === cle ? { ...c, largeur } : c))
        };
    };
    const fin = () => {
        cible.removeEventListener('pointermove', deplacer);
        cible.removeEventListener('pointerup', fin);
    };
    cible.addEventListener('pointermove', deplacer);
    cible.addEventListener('pointerup', fin);
}

/** Première colonne affichée et poignée de ligne : figées à gauche */
const styleFige = (index: number) => (index === 0 ? { position: 'sticky' as const, left: '30px', zIndex: 2 } : {});

// ---------- Vues enregistrées ----------

function appliquerVue(id: number | null) {
    vueId.value = id;
    const vue = vues.value.find(v => v.id === id);
    config.value = vue ? normaliserConfig(vue.config) : configParDefaut();
}

async function enregistrerVue(corps: { nom: string; partagee: boolean }) {
    try {
        const { id } = await apiRida.ajouterVue({
            nom: corps.nom,
            rida_id: props.ridaId,
            config: config.value,
            partagee: corps.partagee
        });
        await rechargerVues();
        vueId.value = id;
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function remplacerVue() {
    if (vueId.value === null) return;
    try {
        await apiRida.modifierVue(vueId.value, { config: config.value });
        await rechargerVues();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function partagerVue(partagee: boolean) {
    if (vueId.value === null) return;
    try {
        await apiRida.modifierVue(vueId.value, { partagee });
        await rechargerVues();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function supprimerVue() {
    const vue = vues.value.find(v => v.id === vueId.value);
    if (!vue || !(await confirmer(`Supprimer la vue « ${vue.nom} » ?`, 'Supprimer'))) return;
    try {
        await apiRida.supprimerVue(vue.id);
        vueId.value = null;
        await rechargerVues();
    } catch (e) {
        emit('erreur', message(e));
    }
}

// ---------- Raccourcis du bandeau de synthèse ----------

// Un seul filtre à la fois depuis la synthèse : le raccourci remplace les autres, un second clic le retire
const raccourci = (r: RaccourciSynthese) => {
    config.value = appliquerRaccourciSynthese(config.value, r);
};
const filtrerSur = (champ: ChampFiltre, valeur: string) => raccourci({ type: 'valeur', champ, valeur });
const statutFiltre = computed(() => {
    const s = config.value.filtres.statut;
    return s?.length === 1 && raccourciActif(config.value, { type: 'valeur', champ: 'statut', valeur: s[0] ?? '' })
        ? s[0]
        : undefined;
});

function ouvrirLigne(id: number) {
    panneauId.value = id;
    config.value = {
        ...config.value,
        recherche: '',
        filtres: {},
        retard: false,
        diffusable: false,
        masquerFermees: false
    };
    void nextTick(async () => {
        await allerALigne(affichees.value.findIndex(l => l.id === id));
        racine.value?.querySelector(`[data-ligne="${id}"]`)?.scrollIntoView({ block: 'center' });
    });
}

onMounted(() => {
    lireZone();
    window.addEventListener('resize', lireZone);
    lireConfigLocale();
    void charger();
});
onBeforeUnmount(() => {
    window.removeEventListener('resize', lireZone);
});
watch(
    () => affichees.value.length,
    () => void nextTick(lireZone)
);
watch(
    () => props.ridaId,
    () => {
        lireConfigLocale();
        void charger();
    }
);
watch(
    () => props.actif,
    actif => {
        if (actif) void rechargerParametres();
    }
);
surReouverture(() => void charger());
</script>

<template>
    <section ref="racine" class="rida-tableau" :data-rida="nom" @keydown="naviguer">
        <h2 class="rida-onglet-titre"><IconeRida nom="tableau" tuile />RIDA {{ nom }}</h2>
        <RubriqueRida
            id="tableau-synthese"
            icone="graphique"
            description="Indicateurs du RIDA"
            titre="Synthèse"
            ouvert-par-defaut
        >
            <SyntheseRida
                :synthese="syn"
                :ouvert="syntheseOuverte"
                :retard-actif="config.retard"
                :diffuser-actif="config.diffusable"
                :statut-actif="statutFiltre"
                @basculer="syntheseOuverte = !syntheseOuverte"
                @filtrer-statut="filtrerSur('statut', $event)"
                @filtrer-porteur="filtrerSur('porteur', $event)"
                @filtrer-thematique="filtrerSur('thematique', $event)"
                @filtrer-retard="raccourci({ type: 'retard' })"
                @filtrer-diffuser="raccourci({ type: 'diffusable' })"
                @ouvrir-ligne="ouvrirLigne"
            />
        </RubriqueRida>
        <RubriqueRida
            id="tableau-outils"
            icone="outils"
            description="Filtres, export et synchronisation"
            titre="Outils et filtres"
            ouvert-par-defaut
        >
            <div class="rida-tableau__barre">
                <OutilsTableau
                    v-model:config="config"
                    :valeurs="valeursFiltre"
                    :vues="vues"
                    :vue-id="vueId"
                    :themes="themesEcran"
                    @exporter="ouvrirExport('excel')"
                    @envoyer="ouvrirExport('mail')"
                    @asana="asanaOuvert = true"
                    @appliquer-vue="appliquerVue"
                    @enregistrer-vue="enregistrerVue"
                    @remplacer-vue="remplacerVue"
                    @supprimer-vue="supprimerVue"
                    @partager-vue="partagerVue"
                >
                    <template #ajout>
                        <button type="button" class="rida-tableau__ajout" @click="ajouter">➕ Ajouter une ligne</button>
                    </template>
                    <template #etat>
                        <span class="rida-etat" role="status" aria-live="polite">
                            <template v-if="etat === 'enregistrement'">Enregistrement…</template>
                            <template v-else-if="etat === 'enregistre'">✅ Enregistré</template>
                            <template v-else-if="etat === 'erreur'">❌ Erreur d'enregistrement</template>
                        </span>
                        <span class="rida-tableau__compte">
                            {{ affichees.length
                            }}<template v-if="affichees.length !== lignes.length"> / {{ lignes.length }}</template>
                            ligne(s)
                        </span>
                    </template>
                </OutilsTableau>
            </div>
        </RubriqueRida>
        <datalist :id="`ridaPorteurs${ridaId}`">
            <option v-for="p in porteurs" :key="p" :value="p" />
        </datalist>
        <RubriqueRida
            id="tableau-lignes"
            icone="tableau"
            description="Risques, informations, décisions, actions"
            titre="Lignes du RIDA"
            ouvert-par-defaut
        >
            <p v-if="config.tri.length" class="rida-tri-actif" role="status">
                Tri :
                <span v-for="(t, i) in config.tri" :key="t.champ" class="rida-tri-actif__critere">
                    {{ i + 1 }}. {{ defColonne(t.champ)?.titre }} {{ t.sens === 'asc' ? '▲' : '▼' }}
                </span>
                <button type="button" @click="config = { ...config, tri: [] }">Effacer le tri</button>
            </p>
            <div class="rida-tableau__corps">
                <div ref="defilement" class="rida-tableau__defilement" @scroll.passive="surDefilement">
                    <table
                        class="rida-table rida-table--edition rida-themable"
                        :class="{ 'rida-table--virtuelle': virtuel }"
                        :aria-rowcount="affichees.length + 1"
                        :aria-label="`Lignes du RIDA ${nom}`"
                        :style="{ ...variablesTheme, width: `${largeurTotale}px` }"
                    >
                        <colgroup>
                            <col style="width: 30px" />
                            <col v-for="c in colonnes" :key="c.cle" :style="{ width: `${c.largeur}px` }" />
                            <col style="width: 92px" />
                        </colgroup>
                        <thead>
                            <tr>
                                <th
                                    scope="col"
                                    class="rida-fige"
                                    style="position: sticky; left: 0; z-index: 4"
                                    aria-label="Déplacer"
                                ></th>
                                <th
                                    v-for="(c, i) in colonnes"
                                    :key="c.cle"
                                    scope="col"
                                    :class="{ 'rida-fige': i === 0 }"
                                    :style="i === 0 ? { ...styleFige(i), zIndex: 4 } : {}"
                                    :aria-sort="
                                        triDe(c.cle)
                                            ? triDe(c.cle)?.sens === 'asc'
                                                ? 'ascending'
                                                : 'descending'
                                            : 'none'
                                    "
                                >
                                    <button
                                        type="button"
                                        class="rida-tri"
                                        :title="
                                            c.cle === 'notes_internes_ans'
                                                ? 'Privé : jamais exporté ni envoyé'
                                                : 'Trier : s’ajoute aux tris déjà posés (re-clic : inverser, puis retirer)'
                                        "
                                        @click="trierPar(c.cle)"
                                    >
                                        {{ defColonne(c.cle)?.titre }}
                                        <span v-if="triDe(c.cle)" aria-hidden="true">
                                            {{ triDe(c.cle)?.sens === 'asc' ? '▲' : '▼'
                                            }}<sub v-if="config.tri.length > 1">{{ rangTri(c.cle) }}</sub>
                                        </span>
                                    </button>
                                    <span
                                        class="rida-redim"
                                        role="separator"
                                        aria-label="Largeur de la colonne"
                                        @pointerdown.prevent="redimensionner(c.cle, $event)"
                                    ></span>
                                </th>
                                <th scope="col"></th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-if="virtuel && fenetre.debut" class="rida-espace" aria-hidden="true">
                                <td
                                    :colspan="colonnes.length + 2"
                                    :style="{ height: `${fenetre.debut * HAUTEUR_LIGNE}px` }"
                                ></td>
                            </tr>
                            <tr
                                v-for="(l, ir) in visibles"
                                :key="l.id"
                                :data-ligne="l.id"
                                :aria-rowindex="fenetre.debut + ir + 2"
                                :style="styles.get(l.id)?.ligne"
                                :class="{
                                    'rida-ligne--ouverte': panneauId === l.id,
                                    'rida-ligne--survol': survolee === l.id && glissee !== l.id
                                }"
                                @dragover.prevent="ordonnable && (survolee = l.id)"
                                @drop.prevent="lacher(l)"
                            >
                                <td class="rida-fige" style="position: sticky; left: 0; z-index: 2">
                                    <span
                                        class="rida-poignee"
                                        :class="{ 'rida-poignee--inactive': !ordonnable }"
                                        :draggable="ordonnable"
                                        :title="
                                            ordonnable
                                                ? 'Glisser pour déplacer la ligne'
                                                : 'Déplacement possible sans filtre ni tri'
                                        "
                                        aria-hidden="true"
                                        @dragstart="glissee = l.id"
                                        @dragend="glissee = survolee = null"
                                    >
                                        ⠿
                                    </span>
                                </td>
                                <template v-for="(c, i) in colonnes" :key="c.cle">
                                    <td
                                        :class="{ 'rida-fige': i === 0, 'rida-num': c.cle === 'numero' }"
                                        :style="{
                                            ...styleFige(i),
                                            ...styleColonneTheme(theme, c.cle),
                                            ...styles.get(l.id)?.cellules[c.cle]
                                        }"
                                    >
                                        <template v-if="c.cle === 'numero'">{{ l.numero }}</template>
                                        <input
                                            v-else-if="c.cle === 'diffusable'"
                                            type="checkbox"
                                            :data-cell="`${l.id}:diffusable`"
                                            :checked="!!l.diffusable"
                                            :aria-label="`À diffuser, ligne ${l.numero}`"
                                            @change="
                                                enregistrer(
                                                    l,
                                                    'diffusable',
                                                    ($event.target as HTMLInputElement).checked
                                                )
                                            "
                                        />
                                        <select
                                            v-else-if="
                                                c.cle === 'origine' || c.cle === 'thematique' || c.cle === 'priorite'
                                            "
                                            :data-cell="`${l.id}:${c.cle}`"
                                            :value="l[c.cle]"
                                            :aria-label="`${defColonne(c.cle)?.titre}, ligne ${l.numero}`"
                                            @change="enregistrer(l, c.cle, saisie($event))"
                                        >
                                            <option value="">—</option>
                                            <option v-for="v in valeurs(c.cle, l[c.cle])" :key="v" :value="v">
                                                {{ v }}
                                            </option>
                                        </select>
                                        <select
                                            v-else-if="c.cle === 'type' || c.cle === 'statut'"
                                            :data-cell="`${l.id}:${c.cle}`"
                                            :value="l[c.cle]"
                                            :aria-label="`${defColonne(c.cle)?.titre}, ligne ${l.numero}`"
                                            @change="enregistrer(l, c.cle, saisie($event))"
                                        >
                                            <option v-for="v in valeurs(c.cle, l[c.cle])" :key="v" :value="v">
                                                {{ v }}
                                            </option>
                                        </select>
                                        <textarea
                                            v-else-if="c.cle === 'description' || c.cle === 'notes_internes_ans'"
                                            class="rida-description"
                                            :class="{ 'rida-prive': c.cle === 'notes_internes_ans' }"
                                            rows="2"
                                            :data-cell="`${l.id}:${c.cle}`"
                                            :value="l[c.cle]"
                                            :aria-label="
                                                c.cle === 'notes_internes_ans'
                                                    ? `Notes internes ANS (privé), ligne ${l.numero}`
                                                    : `Description, ligne ${l.numero}`
                                            "
                                            @change="enregistrer(l, c.cle, saisie($event))"
                                        ></textarea>
                                        <input
                                            v-else-if="
                                                c.cle === 'date_ouverture' ||
                                                c.cle === 'date_cible' ||
                                                c.cle === 'date_cloture'
                                            "
                                            type="date"
                                            :data-cell="`${l.id}:${c.cle}`"
                                            :value="l[c.cle] ?? ''"
                                            :aria-label="`${defColonne(c.cle)?.titre}, ligne ${l.numero}`"
                                            @change="enregistrer(l, c.cle, saisie($event))"
                                        />
                                        <input
                                            v-else-if="c.cle === 'porteur'"
                                            :data-cell="`${l.id}:porteur`"
                                            :value="l.porteur"
                                            :list="`ridaPorteurs${ridaId}`"
                                            :aria-label="`Porteur, ligne ${l.numero}`"
                                            @change="enregistrer(l, 'porteur', saisie($event))"
                                        />
                                    </td>
                                </template>
                                <td class="rida-actions">
                                    <button
                                        type="button"
                                        class="rida-bouton-ligne"
                                        :aria-label="`Détail et commentaires de la ligne ${l.numero}`"
                                        :title="l.a_revoir ? 'Commentaires à revoir' : 'Détail et commentaires'"
                                        @click="panneauId = panneauId === l.id ? null : l.id"
                                    >
                                        💬<small v-if="l.nb_commentaires">{{ l.nb_commentaires }}</small
                                        ><span v-if="l.nb_mentions" class="rida-point" title="Mentions à traiter"></span
                                        ><span v-if="l.a_revoir" aria-hidden="true">⚠</span>
                                    </button>
                                    <button
                                        type="button"
                                        class="rida-bouton-ligne"
                                        :aria-label="`Dupliquer la ligne ${l.numero}`"
                                        title="Dupliquer"
                                        @click="dupliquer(l)"
                                    >
                                        ⧉
                                    </button>
                                    <button
                                        type="button"
                                        class="rida-supprimer"
                                        :aria-label="`Supprimer la ligne ${l.numero}`"
                                        @click="supprimer(l)"
                                    >
                                        🗑
                                    </button>
                                </td>
                            </tr>
                            <tr v-if="virtuel && fenetre.fin < affichees.length" class="rida-espace" aria-hidden="true">
                                <td
                                    :colspan="colonnes.length + 2"
                                    :style="{ height: `${(affichees.length - fenetre.fin) * HAUTEUR_LIGNE}px` }"
                                ></td>
                            </tr>
                            <tr v-if="!affichees.length">
                                <td :colspan="colonnes.length + 2" class="rida-vide">
                                    {{
                                        lignes.length
                                            ? 'Aucune ligne ne correspond aux filtres.'
                                            : 'Aucune ligne : « Ajouter une ligne ».'
                                    }}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <PanneauLigne
                    v-if="ligneOuverte"
                    :rida-id="ridaId"
                    :ligne="ligneOuverte"
                    @fermer="panneauId = null"
                    @erreur="emit('erreur', $event)"
                    @modifie="rechargerLignes"
                    @enregistrer="(champ, valeur) => ligneOuverte && enregistrer(ligneOuverte, champ, valeur)"
                />
            </div>
        </RubriqueRida>
        <SynchroAsana
            v-if="asanaOuvert"
            :rida-id="ridaId"
            :nom="nom"
            @close="asanaOuvert = false"
            @erreur="emit('erreur', $event)"
            @envoye="rechargerLignes"
        />
        <ExportRida
            v-if="exportOuvert"
            :ridas="[{ id: ridaId, nom }]"
            :lignes="lignesExportees"
            :visibles="colonnesVisibles"
            :onglet-initial="ongletExport"
            :theme-id="config.themeId ?? themeRida"
            @close="exportOuvert = false"
            @erreur="emit('erreur', $event)"
        />
    </section>
</template>
