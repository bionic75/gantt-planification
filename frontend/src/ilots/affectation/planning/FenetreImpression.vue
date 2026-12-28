<!-- Impression et exports du planning des déploiements : format (A4 / A3, portrait / paysage) ou modèle PowerPoint,
titre, période, échelle, largeur, mois non coupés, légende, rubriques et SAMU inclus ; aperçu page par page, impression
du navigateur, exports PDF et PowerPoint produits par le serveur -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { apiAffectation, type ApercuModele, type ModeleExport } from '@/api/affectation';
import AppModal from '@/composants/AppModal.vue';
import { ecrireDocument, sansStyleEnLigne, vStylesEnLigne } from '@/outils/styles-en-ligne';
import { deploiementsTries, periodeAffichee } from './grille';
import cssGrille from './grille.css?raw';
import {
    apercuAvecModele,
    apercuPages,
    htmlExport,
    mettreEnPage,
    NOM_EXPORT_DEFAUT,
    nomFichierExport,
    reglagesRoadmap,
    type MiseEnPage,
    type OptionsImpression
} from './impression';
import cssImpression from './impression.css?raw';
import PanneauTextes from './PanneauTextes.vue';
import { nouveauTexte, type TexteAjoute } from './textes';
import { usePlanningAffectationStore } from './magasin';
import { erreurPeriode, type Echelle } from './outils';

/** Roadmap : fenêtre ouverte avec des réglages préparés, modifiables ensuite */
/** sauvegarde : bouton « Sauvegarde de la roadmap », seulement depuis l'application Aide à l'affectation (pas depuis l'Accueil) */
const props = defineProps<{ roadmap?: boolean; sauvegarde?: boolean }>();
const emit = defineEmits<{ fermer: [] }>();
const magasin = usePlanningAffectationStore();

const ouverte = ref(false);
const modele = ref<ModeleExport>({ exists: false });
const apercuModele = ref<ApercuModele | null>(null);
const nomExport = ref(NOM_EXPORT_DEFAUT);

/** Textes ajoutés sur les pages (gardés tant que la fenêtre reste ouverte) */
const textes = ref<TexteAjoute[]>([]);
const panneauTextes = ref(false);
const texteChoisi = ref<number | null>(null);
const nbFeuilles = ref(1);
let dernierId = 0;
function ajouterTexte() {
    const t = nouveauTexte(++dernierId, 0);
    textes.value.push(t);
    texteChoisi.value = t.id;
    panneauTextes.value = true;
}
function supprimerTexte(id: number) {
    textes.value = textes.value.filter(t => t.id !== id);
    texteChoisi.value = textes.value.at(-1)?.id ?? null;
}

/** Déplacement d'un texte à la souris : écart rapporté à la taille de la feuille affichée */
let glisse: { t: TexteAjoute; x: number; y: number; x0: number; y0: number; l: number; h: number } | null = null;
function saisirTexte(e: PointerEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-texte]');
    const feuilleTexte = el?.closest<HTMLElement>('.pw');
    const t = textes.value.find(x => x.id === Number(el?.dataset.texte));
    if (!t || !feuilleTexte) return;
    e.preventDefault();
    texteChoisi.value = t.id;
    panneauTextes.value = true;
    const { width, height } = feuilleTexte.getBoundingClientRect();
    glisse = { t, x: e.clientX, y: e.clientY, x0: t.x, y0: t.y, l: width, h: height };
}
function deplacerTexte(e: PointerEvent) {
    if (!glisse || !glisse.l || !glisse.h) return;
    const borne = (v: number) => Math.min(0.97, Math.max(0, v));
    glisse.t.x = borne(glisse.x0 + (e.clientX - glisse.x) / glisse.l);
    glisse.t.y = borne(glisse.y0 + (e.clientY - glisse.y) / glisse.h);
}
const lacherTexte = () => (glisse = null);
onMounted(() => window.addEventListener('pointerup', lacherTexte));
onBeforeUnmount(() => window.removeEventListener('pointerup', lacherTexte));

const RUBRIQUES: [string, string][] = [
    ['cadrage', 'Cadrage'],
    ['deploiement', 'Déploiement opérationnel'],
    ['gel', 'Période(s) de gel'],
    ['mise_en_service', 'Mise en service'],
    ['mise_en_production', 'Mise en production'],
    ['reunion_lancement', 'Réunion de lancement stratégique'],
    ['visite_metier', 'Visite métier'],
    ['visite_ob', 'Visite OB'],
    ['test_prerequis', 'Test des prérequis'],
    ['vft', 'VFT'],
    ['formation_utilisateurs', 'Formation « Utilisateurs »'],
    ['accompagnement', 'Accompagnement'],
    ['_tri', 'Trigrammes des experts (dans les étapes)'],
    ['_conges', 'Congés scolaires (ligne par zone)'],
    ['_feries', 'Jours fériés (ligne)']
];
const ECHELLES: [Echelle, string][] = [
    ['day', 'Jours'],
    ['week', 'Semaines'],
    ['month', 'Mois'],
    ['quarter', 'Trimestres'],
    ['year', 'Années']
];

const deploiements = deploiementsTries(magasin.contexte, magasin.tri, magasin.retirees, true);
const inclus = deploiements.filter(p => !magasin.retirees.has(p.id));
/** Période d'après les SAMU inclus (ou les bornes choisies sur la grille) */
const periodeDe = (liste: typeof deploiements) => periodeAffichee(liste, magasin.bornes);
let proposee = periodeDe(inclus);
const options = ref({
    title: 'Planning des déploiements des SAMU',
    from: proposee.min,
    to: proposee.max,
    zoom: magasin.zoom as Echelle,
    paper: 'A4' as 'A4' | 'A3',
    orient: 'landscape' as 'landscape' | 'portrait',
    fit: 'split' as 'split' | 'fit',
    keepMonths: false,
    legend: true,
    bande: false,
    tpl: false,
    cover: false,
    end: false,
    samu: new Set(inclus.map(p => p.id)),
    tri: (magasin.tri.key === 'mep' ? 'samu' : magasin.tri.key) as 'samu' | 'chef' | 'mes',
    parAnnee: false,
    annees: [] as number[],
    hidden: new Set(RUBRIQUES.map(([k]) => k).filter(k => magasin.masquees.has(k)))
});

if (props.roadmap)
    Object.assign(
        options.value,
        reglagesRoadmap(
            new Date().getFullYear(),
            RUBRIQUES.map(([k]) => k)
        )
    );

function basculer<T>(ensemble: Set<T>, valeur: T, oui: boolean) {
    const s = new Set(ensemble);
    if (oui) s.add(valeur);
    else s.delete(valeur);
    return s;
}

// Sélection modifiée : la période suit, sauf une date saisie à la main
watch(
    () => options.value.samu,
    samu => {
        const suivante = periodeDe(deploiements.filter(p => samu.has(p.id)));
        if (options.value.from === proposee.min) options.value.from = suivante.min;
        if (options.value.to === proposee.max) options.value.to = suivante.max;
        proposee = suivante;
    }
);

/** Années civiles proposées ; cochées : seules ces années sont imprimées, la période couvre de la première à la dernière */
const ANNEES = [2026, 2027, 2028, 2029, 2030];
function basculerAnnee(annee: number, cochee: boolean) {
    const choisies = new Set(options.value.annees);
    if (cochee) choisies.add(annee);
    else choisies.delete(annee);
    const liste = [...choisies].sort();
    options.value.annees = liste;
    if (liste.length) {
        options.value.from = `${liste[0]}-01-01`;
        options.value.to = `${liste[liste.length - 1]}-12-31`;
    }
}
// Dates modifiées à la main : les années cochées ne correspondent plus, la sélection est abandonnée
watch(
    () => [options.value.from, options.value.to],
    ([du, au]) => {
        const liste = options.value.annees;
        if (liste.length && (du !== `${liste[0]}-01-01` || au !== `${liste[liste.length - 1]}-12-31`))
            options.value.annees = [];
    }
);
/** SAMU proposés à l'inclusion, dans l'ordre d'impression choisi */
const listeSamu = computed(() =>
    deploiementsTries(magasin.contexte, { key: options.value.tri, dir: 1 }, magasin.retirees, true)
);

const avecModele = computed(() => options.value.tpl && modele.value.exists);

// ── Aperçu ───────────────────────────────────────────────────────────────────

const apercu = ref<HTMLElement | null>(null);
const pagesHtml = ref('');
const info = ref('');
const erreur = ref('');
/** Message de réussite (sauvegarde de la Roadmap) */
const succes = ref('');
const enCours = ref(false);
let miseEnPage: MiseEnPage | null = null;
let optionsMisesEnPage: OptionsImpression | null = null;
let jeton = 0;
let minuterie: ReturnType<typeof setTimeout> | undefined;

async function rafraichir() {
    erreur.value = '';
    const o: OptionsImpression = {
        ...options.value,
        samu: new Set(options.value.samu),
        hidden: new Set(options.value.hidden)
    };
    if (!o.from || !o.to || o.to < o.from) {
        erreur.value = 'Période invalide : la date de fin doit suivre la date de début.';
        return;
    }
    const refus = erreurPeriode(o.from, o.to, o.zoom);
    if (refus) {
        erreur.value = refus;
        return;
    }
    const n = ++jeton;
    info.value = 'Mise en page…';
    await new Promise(r => setTimeout(r, 30));
    // Fenêtre fermée ou environnement détruit pendant la pause : plus rien à mettre en page
    if (typeof document === 'undefined') return;
    const hote = document.getElementById('affectationContainer') ?? document.body;
    let lay: MiseEnPage;
    try {
        lay = mettreEnPage(o, magasin.contexte, magasin.tri, magasin.retirees, modele.value, hote);
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : String(e);
        return;
    }
    // Une option a changé entre-temps
    if (n !== jeton) return;
    miseEnPage = lay;
    optionsMisesEnPage = o;
    composer();
}

/** Aperçu recomposé (mise en page inchangée) : utilisé aussi quand seuls les textes ajoutés changent */
function composer() {
    const lay = miseEnPage;
    const o = optionsMisesEnPage;
    if (!lay || !o) return;
    const largeur = apercu.value?.clientWidth ?? 900;
    const rendu =
        lay.tpl && apercuModele.value?.slides
            ? apercuAvecModele(apercuModele.value, lay, o, largeur, textes.value)
            : apercuPages(lay, largeur, textes.value);
    pagesHtml.value = rendu.html;
    info.value = rendu.info;
    nbFeuilles.value = (rendu.html.match(/class="pw"/g) ?? []).length;
}
watch(textes, composer, { deep: true });

// ── Plein écran : une page à la fois, ajustée à l'écran ─────────────────────

const plein = ref(false);
const page = ref(0);
const nbPages = ref(0);
const echelle = ref(1);
const pleinEl = ref<HTMLElement | null>(null);
const scene = ref<HTMLElement | null>(null);
const feuille = ref<HTMLElement | null>(null);

/** Affiche la page courante seule et l'agrandit au maximum dans l'écran */
function cadrerPage() {
    const pages = [...(feuille.value?.querySelectorAll<HTMLElement>(':scope > .pw') ?? [])];
    nbPages.value = pages.length;
    if (page.value > pages.length - 1) page.value = Math.max(0, pages.length - 1);
    pages.forEach((p, i) => (p.style.display = i === page.value ? '' : 'none'));
    const active = pages[page.value];
    const w = active?.offsetWidth ?? 0;
    const h = active?.offsetHeight ?? 0;
    const zone = scene.value;
    echelle.value = w && h && zone ? Math.min((zone.clientWidth - 40) / w, (zone.clientHeight - 40) / h) : 1;
}

async function ouvrirPleinEcran(debut = 0) {
    page.value = debut;
    plein.value = true;
    await nextTick();
    cadrerPage();
    pleinEl.value?.focus();
}

function allerA(i: number) {
    page.value = Math.min(Math.max(0, i), Math.max(0, nbPages.value - 1));
    cadrerPage();
}

function touchePlein(e: KeyboardEvent) {
    const actions: Record<string, () => void> = {
        ArrowRight: () => allerA(page.value + 1),
        ArrowDown: () => allerA(page.value + 1),
        PageDown: () => allerA(page.value + 1),
        ' ': () => allerA(page.value + 1),
        ArrowLeft: () => allerA(page.value - 1),
        ArrowUp: () => allerA(page.value - 1),
        PageUp: () => allerA(page.value - 1),
        Home: () => allerA(0),
        End: () => allerA(nbPages.value - 1),
        Escape: () => (plein.value = false)
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action();
}

/** Clic sur une page de l'aperçu : plein écran sur cette page */
function clicApercu(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('[data-texte]')) return;
    const pw = (e.target as HTMLElement).closest('.pw');
    if (!pw || !apercu.value) return;
    void ouvrirPleinEcran([...apercu.value.querySelectorAll(':scope > .pw')].indexOf(pw));
}

const recadrer = () => plein.value && cadrerPage();
onMounted(() => window.addEventListener('resize', recadrer));
onBeforeUnmount(() => window.removeEventListener('resize', recadrer));
// Aperçu refait pendant le plein écran : nouvelle page courante cadrée
watch(pagesHtml, () => plein.value && void nextTick(cadrerPage));

/** Options modifiées : aperçu refait après une courte pause (saisie au clavier) */
watch(
    options,
    () => {
        clearTimeout(minuterie);
        minuterie = setTimeout(() => void rafraichir(), 300);
    },
    { deep: true }
);
onBeforeUnmount(() => clearTimeout(minuterie));

// ── Impression, exports ──────────────────────────────────────────────────────

const css = `${cssGrille}${cssImpression}`;

function imprimer() {
    if (!miseEnPage) return;
    const cadre = document.createElement('iframe');
    cadre.className = 'aff-cadre-impression';
    document.body.appendChild(cadre);
    const doc = cadre.contentDocument;
    if (!doc) return;
    ecrireDocument(doc, htmlExport(miseEnPage, css, textes.value));
    setTimeout(() => {
        cadre.contentWindow?.focus();
        cadre.contentWindow?.print();
        setTimeout(() => cadre.remove(), 60000);
    }, 500);
}

/** Mise en page envoyée au serveur pour produire les fichiers (page, modèle PowerPoint éventuel) */
function corpsExport(lay: MiseEnPage, o: OptionsImpression | null) {
    return {
        html: htmlExport(lay, css, textes.value),
        textes: textes.value,
        wMm: lay.mmW,
        hMm: lay.mmH,
        name: 'planning-deploiements',
        tpl: lay.tpl
            ? {
                  use: true,
                  title: o?.title || 'Planning des déploiements des SAMU',
                  subtitles: lay.subtitles,
                  cover: !!o?.cover,
                  end: !!o?.end
              }
            : undefined
    };
}

/** Sauvegarde de la Roadmap sur le serveur : PDF et PowerPoint, sous le nom horodaté du modèle de nom des fichiers */
async function sauvegarder() {
    const lay = miseEnPage;
    const o = optionsMisesEnPage;
    if (!lay) return;
    enCours.value = true;
    succes.value = '';
    erreur.value = 'Sauvegarde de la roadmap en cours (PDF et PowerPoint)…';
    try {
        const r = await apiAffectation.sauvegarderRoadmap({
            ...corpsExport(lay, o),
            fileName: nomFichierExport(nomExport.value, o)
        });
        erreur.value = '';
        succes.value = `Roadmap sauvegardée : ${r.nom_fichier} (PDF et PowerPoint). Historique : Administration.`;
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : String(e);
    } finally {
        enCours.value = false;
    }
}

async function exporter(type: 'pdf' | 'pptx') {
    const lay = miseEnPage;
    const o = optionsMisesEnPage;
    if (!lay) return;
    enCours.value = true;
    succes.value = '';
    const generation = 'Génération du fichier…';
    erreur.value = generation;
    try {
        const r = await fetch(`/api/affectation/export/${type}`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(corpsExport(lay, o))
        });
        if (!r.ok) {
            const d = (await r.json().catch(() => ({}))) as { error?: string };
            throw new Error(d.error || `Erreur ${r.status}`);
        }
        const blob = await r.blob();
        const lien = document.createElement('a');
        lien.href = URL.createObjectURL(blob);
        lien.download = `${nomFichierExport(nomExport.value, o)}.${type}`;
        document.body.appendChild(lien);
        lien.click();
        lien.remove();
        setTimeout(() => URL.revokeObjectURL(lien.href), 30000);
        if (erreur.value === generation) erreur.value = '';
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : String(e);
    } finally {
        enCours.value = false;
    }
}

// ── Ouverture ────────────────────────────────────────────────────────────────

async function ouvrir() {
    try {
        modele.value = await apiAffectation.modele();
    } catch {
        modele.value = { exists: false };
    }
    try {
        const n = await apiAffectation.nomExport();
        nomExport.value = n.pattern || n.defaultPattern || NOM_EXPORT_DEFAUT;
    } catch {
        /* valeur par défaut */
    }
    if (modele.value.exists) {
        try {
            apercuModele.value = await apiAffectation.apercuModele();
        } catch {
            apercuModele.value = null;
        }
        // Modèle présent : utilisé par défaut, pages de garde et de fin comprises
        options.value.tpl = true;
        // (Roadmap : sans page de garde ni de fin, case à cocher si on les veut)
        options.value.cover = !props.roadmap && !!modele.value.info?.cover;
        options.value.end = !props.roadmap && !!modele.value.info?.end;
    }
    ouverte.value = true;
    setTimeout(() => void rafraichir(), 50);
}
onMounted(() => void ouvrir());
</script>

<template>
    <AppModal
        id="affPrintModal"
        :opened="ouverte"
        :title="props.roadmap ? 'Roadmap des déploiements' : 'Imprimer / Exporter le planning'"
        class="aff-impression"
        @close="emit('fermer')"
    >
        <div class="aff-impression__corps">
            <div id="affPrintCtl" class="aff-print-ctl">
                <div class="g">
                    <span class="lbl">Format de page</span>
                    <div id="prFormat" class="aff-fmt" :class="{ 'aff-impression__inactif': avecModele }">
                        <button
                            type="button"
                            :class="{ on: options.orient === 'portrait' }"
                            title="Portrait (vertical)"
                            :disabled="avecModele"
                            @click="options.orient = 'portrait'"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="30"
                                height="30"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="1.8"
                                stroke-linejoin="round"
                                aria-hidden="true"
                            >
                                <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
                                <path d="M9 8h6M9 12h6M9 16h4" stroke-linecap="round" /></svg
                            ><span>Portrait</span>
                        </button>
                        <button
                            type="button"
                            :class="{ on: options.orient === 'landscape' }"
                            title="Paysage (horizontal)"
                            :disabled="avecModele"
                            @click="options.orient = 'landscape'"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="30"
                                height="30"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="1.8"
                                stroke-linejoin="round"
                                aria-hidden="true"
                            >
                                <rect x="2.5" y="6" width="19" height="12" rx="1.5" />
                                <path d="M6 10h12M6 13h8" stroke-linecap="round" /></svg
                            ><span>Paysage</span>
                        </button>
                        <span class="sep"></span>
                        <button
                            v-for="f in ['A4', 'A3'] as const"
                            :key="f"
                            type="button"
                            :data-p="f"
                            :class="{ on: options.paper === f }"
                            :title="`Papier ${f}`"
                            :disabled="avecModele"
                            @click="options.paper = f"
                        >
                            <b>{{ f }}</b>
                        </button>
                    </div>
                </div>
                <div class="g">
                    <label class="lbl" for="prTitle">Titre</label
                    ><input id="prTitle" v-model="options.title" type="text" />
                </div>
                <div v-if="modele.exists" class="g aff-impression__modele">
                    <label class="chk"
                        ><input id="prTpl" v-model="options.tpl" type="checkbox" />
                        <b>Utiliser le modèle PowerPoint</b></label
                    >
                    <div class="aff-muted aff-impression__aide">
                        {{ modele.name }} — titre, logo et pied de page du modèle ; planning et légende centrés. Format
                        de page imposé par le modèle.
                    </div>
                    <label v-if="modele.info?.cover" class="chk aff-impression__garde"
                        ><input id="prCover" v-model="options.cover" type="checkbox" /> Page de garde du modèle</label
                    >
                    <label v-if="modele.info?.end" class="chk"
                        ><input id="prEnd" v-model="options.end" type="checkbox" /> Page de fin du modèle</label
                    >
                </div>
                <div class="g two">
                    <div>
                        <label class="lbl" for="prFrom">Début</label
                        ><input id="prFrom" v-model="options.from" type="date" min="2000-01-01" max="2100-12-31" />
                    </div>
                    <div>
                        <label class="lbl" for="prTo">Fin</label
                        ><input id="prTo" v-model="options.to" type="date" min="2000-01-01" max="2100-12-31" />
                    </div>
                </div>
                <div class="g">
                    <span class="lbl">Années (une ou plusieurs)</span>
                    <div id="prAnnee" class="aff-impression__annees">
                        <label v-for="a in ANNEES" :key="a" class="chk"
                            ><input
                                type="checkbox"
                                :value="a"
                                :checked="options.annees.includes(a)"
                                @change="basculerAnnee(a, ($event.target as HTMLInputElement).checked)"
                            />
                            {{ a }}</label
                        >
                    </div>
                </div>
                <div class="g">
                    <label class="lbl" for="prTri">Trier les SAMU par</label>
                    <select id="prTri" v-model="options.tri">
                        <option value="mes">Date de mise en service</option>
                        <option value="chef">Chef de projet</option>
                        <option value="samu">Nom du SAMU</option>
                    </select>
                </div>
                <div class="g">
                    <label class="chk"
                        ><input id="prParAnnee" v-model="options.parAnnee" type="checkbox" /> Une page par année</label
                    >
                </div>
                <div class="g">
                    <label class="lbl" for="prZoom">Échelle de temps</label>
                    <select id="prZoom" v-model="options.zoom">
                        <option v-for="[z, nom] in ECHELLES" :key="z" :value="z">{{ nom }}</option>
                    </select>
                </div>
                <div class="g">
                    <label class="lbl" for="prFit">Largeur</label>
                    <select id="prFit" v-model="options.fit">
                        <option value="split">Répartir sur plusieurs pages (colonnes lisibles)</option>
                        <option value="fit">Tout sur une page en largeur</option>
                    </select>
                </div>
                <div class="g">
                    <label
                        class="chk"
                        title="Échelle jour ou semaine : chaque page se termine en fin de mois (les colonnes sont resserrées si un mois est plus large qu'une page)"
                        ><input id="prMonths" v-model="options.keepMonths" type="checkbox" /> Ne pas couper un mois sur
                        deux pages</label
                    >
                </div>
                <div class="g">
                    <label class="chk"
                        ><input id="prLegend" v-model="options.legend" type="checkbox" /> Afficher la légende</label
                    >
                </div>
                <div class="g">
                    <label
                        class="chk"
                        title="Phases et étapes à leurs dates sur une même ligne, l'étape par-dessus la phase ; sans trigrammes des experts"
                        ><input id="prBande" v-model="options.bande" type="checkbox" /> Une seule bande par SAMU</label
                    >
                </div>
                <div class="g">
                    <span class="lbl">Rubriques affichées</span>
                    <div id="prStages" class="box">
                        <label v-for="[k, nom] in RUBRIQUES" :key="k" class="chk"
                            ><input
                                type="checkbox"
                                :value="k"
                                :checked="!options.hidden.has(k)"
                                @change="
                                    options.hidden = basculer(
                                        options.hidden,
                                        k,
                                        !($event.target as HTMLInputElement).checked
                                    )
                                "
                            />
                            {{ nom }}</label
                        >
                    </div>
                </div>
                <div class="g">
                    <span class="lbl"
                        >SAMU à inclure
                        <a
                            href="#"
                            class="aff-impression__lien"
                            @click.prevent="options.samu = new Set(deploiements.map(p => p.id))"
                            >tous</a
                        >
                        ·
                        <a href="#" class="aff-impression__lien" @click.prevent="options.samu = new Set()"
                            >aucun</a
                        ></span
                    >
                    <div id="prSamu" class="box aff-impression__samu">
                        <label v-for="p in listeSamu" :key="p.id" class="chk"
                            ><input
                                type="checkbox"
                                :value="p.id"
                                :checked="options.samu.has(p.id)"
                                @change="
                                    options.samu = basculer(
                                        options.samu,
                                        p.id,
                                        ($event.target as HTMLInputElement).checked
                                    )
                                "
                            />
                            {{ p.samu_name
                            }}<span v-if="magasin.retirees.has(p.id)" class="aff-muted">
                                (retiré de l'affichage)</span
                            ></label
                        >
                    </div>
                </div>
            </div>
            <div class="aff-impression__zone">
                <div class="aff-impression__entete">
                    <div id="affPrintInfo" class="aff-muted aff-impression__info" role="status">{{ info }}</div>
                    <button
                        id="prPleinEcran"
                        type="button"
                        class="aff-btn aff-impression__plein"
                        title="Voir les pages en plein écran (flèches pour naviguer, Échap pour quitter)"
                        :disabled="!pagesHtml"
                        @click="ouvrirPleinEcran()"
                    >
                        <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg
                        >Plein écran
                    </button>
                </div>
                <PanneauTextes
                    v-if="panneauTextes"
                    :textes="textes"
                    :choisi="texteChoisi"
                    :feuilles="nbFeuilles"
                    @choisir="texteChoisi = $event"
                    @ajouter="ajouterTexte"
                    @supprimer="supprimerTexte"
                    @fermer="panneauTextes = false"
                />
                <!-- Pages produites par impression.ts (textes échappés) -->
                <!-- eslint-disable vue/no-v-html -->
                <div
                    id="affPrintPreview"
                    ref="apercu"
                    v-styles-en-ligne
                    class="aff-print-root aff-print-preview"
                    title="Cliquer sur une page pour la voir en plein écran"
                    @click="clicApercu"
                    @pointerdown="saisirTexte"
                    @pointermove="deplacerTexte"
                    v-html="sansStyleEnLigne(pagesHtml)"
                ></div>
                <!-- eslint-enable vue/no-v-html -->
            </div>
        </div>
        <Teleport to="body">
            <div
                v-if="plein"
                ref="pleinEl"
                class="aff-plein"
                role="dialog"
                aria-modal="true"
                aria-label="Aperçu en plein écran"
                tabindex="-1"
                @keydown="touchePlein"
            >
                <div class="aff-plein__barre">
                    <button type="button" class="aff-btn" :disabled="page === 0" @click="allerA(page - 1)">
                        ‹ Précédente
                    </button>
                    <span class="aff-plein__num" aria-live="polite">Page {{ page + 1 }} / {{ nbPages }}</span>
                    <button type="button" class="aff-btn" :disabled="page >= nbPages - 1" @click="allerA(page + 1)">
                        Suivante ›
                    </button>
                    <button type="button" class="aff-btn aff-plein__quitter" @click="plein = false">
                        ✕ Quitter le plein écran
                    </button>
                </div>
                <div ref="scene" class="aff-plein__scene">
                    <!-- eslint-disable vue/no-v-html -->
                    <div
                        ref="feuille"
                        v-styles-en-ligne
                        class="aff-print-root aff-plein__feuille"
                        :style="{ transform: `scale(${echelle})` }"
                        v-html="sansStyleEnLigne(pagesHtml)"
                    ></div>
                    <!-- eslint-enable vue/no-v-html -->
                </div>
            </div>
        </Teleport>
        <template #footer>
            <span id="affPrintErr" class="aff-error">{{ erreur }}</span>
            <span v-if="succes" id="affPrintOk" class="aff-succes" role="status">{{ succes }}</span>
            <button
                id="affTextes"
                type="button"
                class="aff-btn"
                title="Ajouter des textes sur les pages ; repris dans l'impression, le PDF et le PowerPoint"
                @click="textes.length ? (panneauTextes = !panneauTextes) : ajouterTexte()"
            >
                Ajouter du texte
            </button>
            <button type="button" class="aff-btn" @click="emit('fermer')">Fermer</button>
            <button
                type="button"
                class="aff-btn"
                :disabled="avecModele || enCours"
                :title="avecModele ? 'Avec le modèle PowerPoint, utilisez l\'export PDF ou PowerPoint' : ''"
                @click="imprimer"
            >
                <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 9V2h12v7" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" rx="1" /></svg
                >Imprimer
            </button>
            <button type="button" class="aff-btn" :disabled="enCours" @click="exporter('pdf')">Exporter en PDF</button>
            <button type="button" class="aff-btn aff-btn-primary" :disabled="enCours" @click="exporter('pptx')">
                Exporter en PowerPoint
            </button>
            <button
                v-if="props.roadmap && props.sauvegarde"
                id="affRoadmapSave"
                type="button"
                class="aff-btn aff-btn-primary"
                :disabled="enCours"
                title="Enregistrer la Roadmap (PDF et PowerPoint) sur le serveur ; consultable dans Administration › Historique des Roadmap"
                @click="sauvegarder"
            >
                <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                    <path d="M17 21v-8H7v8M7 3v5h8" /></svg
                >Sauvegarde de la roadmap
            </button>
        </template>
    </AppModal>
</template>

<style>
/* Sauvegarde de la Roadmap réussie */
.aff-succes {
    color: #2e7d32;
    font-weight: 600;
    margin-right: auto;
}
/* Cadre invisible de l'impression */
.aff-cadre-impression {
    position: fixed;
    right: 0;
    bottom: 0;
    width: 0;
    height: 0;
    border: 0;
}
.gp-modale.aff-impression .gp-modale__boite {
    width: min(1900px, 98vw);
    height: 94vh;
    display: flex;
    flex-direction: column;
}
.aff-impression__annees {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
}
.aff-impression__corps {
    display: flex;
    flex: 1;
    min-height: 0;
}
.aff-impression__zone {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: #e9edf3;
}
.aff-impression__entete {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-right: 14px;
}
.aff-impression__entete .aff-impression__info {
    flex: 1;
}
.aff-impression__plein {
    flex: none;
}
.aff-print-preview .pw {
    cursor: zoom-in;
}
.aff-print-preview [data-texte] {
    cursor: move;
    outline: 1px dashed #6b7a99;
    touch-action: none;
    user-select: none;
}
.aff-plein {
    position: fixed;
    inset: 0;
    z-index: 3000;
    display: flex;
    flex-direction: column;
    background: rgba(20, 24, 31, 0.94);
    outline: none;
}
.aff-plein__barre {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 10px;
}
.aff-plein__num {
    color: #fff;
    font-weight: 600;
    min-width: 110px;
    text-align: center;
}
.aff-plein__quitter {
    position: absolute;
    right: 14px;
}
.aff-plein__scene {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
}
.aff-plein__feuille {
    flex: none;
    transform-origin: center center;
}
.aff-plein__feuille .pw {
    box-shadow: 0 6px 30px rgba(0, 0, 0, 0.5);
}
.aff-impression__info {
    padding: 8px 14px;
    font-size: 12px;
}
.aff-impression__inactif {
    opacity: 0.4;
    pointer-events: none;
}
.aff-impression__modele {
    background: #eef6ff;
    border: 1px solid #cfe0f5;
    border-radius: 10px;
    padding: 8px 10px;
}
.aff-impression__aide {
    font-size: 11px;
    margin-top: 3px;
}
.aff-impression__garde {
    margin-top: 6px;
}
.aff-impression__lien {
    font-weight: 400;
}
.aff-print-ctl .box.aff-impression__samu {
    max-height: 220px;
}
</style>
