<!-- Aide à l'affectation › onglet « Planning des déploiements » : légende (étapes masquables, trigrammes, SAMU déjà en
     service), tri, SAMU affichés, échelle, période affichée, lignes retirées, grille (colonne SAMU redimensionnable,
     affectation au clic sur une étape, rafraîchissement Asana d'une ligne), impression / export. Onglet de
     l'application (ApplicationAffectation.vue). -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { sansStyleEnLigne, vStylesEnLigne } from '@/outils/styles-en-ligne';
import type { Deploiement } from '@/api/affectation';
import { surReouverture } from '@/ilots/activation';
import FenetreMessage from '@/ilots/saisie/FenetreMessage.vue';
import { ecouter } from '@/evenements';
import { useSessionStore } from '@/stores/session';
import { useAsanaStore } from '../asana/magasin';
import FenetreAffectation from './FenetreAffectation.vue';
import FenetreImpression from './FenetreImpression.vue';
import FenetreReport from './FenetreReport.vue';
import FenetreEvenementsDeploiement from './FenetreEvenementsDeploiement.vue';
import FenetreRessourcesNecessaires from './FenetreRessourcesNecessaires.vue';
import {
    construireColonnes,
    contenuCellule,
    debutBorne,
    definitionEtape,
    deploiementsTries,
    fondEtape,
    finBorne,
    marqueAsana,
    periodeAffichee,
    periodeAutomatique,
    Trigrammes,
    typeBorne,
    valeurBorne,
    type CleTri,
    vignetteTypeDeploiement
} from './grille';
import { usePlanningAffectationStore } from './magasin';
import { erreurPeriode, esc, ETAPES, JALONS, PHASES, type Echelle } from './outils';
import './grille.css';
import './planning.css';
import './impression.css';

const magasin = usePlanningAffectationStore();
const asana = useAsanaStore();
const sessionStore = useSessionStore();
const admin = computed(() => sessionStore.estAdmin);
/** Profil « Chef de projet » : ses déploiements seulement (rafraîchissement Asana, ressources nécessaires) */
const estChef = (p: { chef_projet_id?: number | null }) =>
    sessionStore.profil === 'chef_projet' &&
    p.chef_projet_id != null &&
    p.chef_projet_id === sessionStore.session?.userId;
const message = ref('');
const annonce = ref<{ texte: string; erreur: boolean } | null>(null);

// ── Légende ──────────────────────────────────────────────────────────────────

const masquee = (k: string) => magasin.masquees.has(k);
const libelle = (k: string) => definitionEtape(magasin.contexte, k).label;
const fond = (k: string) => fondEtape(magasin.contexte, k);
const JALONS_LEGENDE = ['mise_en_service', 'mise_en_production', ...JALONS];

// ── Tri, échelle ─────────────────────────────────────────────────────────────

const TRIS: [CleTri, string][] = [
    ['samu', 'SAMU'],
    ['chef', 'Chef de projet'],
    ['mes', 'Mise en service'],
    ['mep', 'Mise en production']
];
const ECHELLES: [Echelle, string, string][] = [
    ['day', 'Jour', 'Afficher à la maille jour'],
    ['week', 'Semaine', 'Afficher à la maille semaine'],
    ['month', 'Mois', 'Afficher à la maille mois']
];

async function changerEchelle(z: Echelle) {
    magasin.zoom = z;
    await nextTick();
    centrageAuto = true;
    allerAujourdhui();
}

// ── SAMU affichés, lignes retirées ───────────────────────────────────────────

const choixSamuOuvert = ref(false);
const lignesRetireesOuvert = ref(false);
const tousSamu = computed(() =>
    [...magasin.deploiements].sort((a, b) =>
        String(a.samu_name || '').localeCompare(String(b.samu_name || ''), 'fr', { numeric: true })
    )
);
const samuAffiches = computed(() => tousSamu.value.filter(p => !magasin.retirees.has(p.id)).length);
const lignesRetirees = computed(() => magasin.deploiements.filter(p => magasin.retirees.has(p.id)));
const choixSamu = ref<HTMLElement | null>(null);
const listeRetirees = ref<HTMLElement | null>(null);

function clicAilleurs(e: MouseEvent) {
    const cible = e.target as Node;
    if (choixSamuOuvert.value && choixSamu.value && !choixSamu.value.contains(cible)) choixSamuOuvert.value = false;
    if (lignesRetireesOuvert.value && listeRetirees.value && !listeRetirees.value.contains(cible))
        lignesRetireesOuvert.value = false;
}

function retablir(id: number) {
    magasin.retablir(id);
    // La liste reste ouverte tant qu'il reste des lignes à rétablir
    lignesRetireesOuvert.value = lignesRetirees.value.length > 0;
}

// ── Période affichée ─────────────────────────────────────────────────────────

const typeChamp = computed(() => typeBorne(magasin.zoom));
const indication = computed(
    () => ({ date: 'calendrier', week: 'semaine et année', month: 'mois et année' })[typeChamp.value]
);
/** SAMU de la grille (lignes retirées et, selon la légende, SAMU déjà en service exclus) : eux seuls fixent la période */
const lignes = computed(() => deploiementsTries(magasin.contexte, magasin.tri, magasin.retirees));
const auto = computed(() => periodeAutomatique(lignes.value));
const valeurDebut = computed(() => valeurBorne(typeChamp.value, magasin.bornes?.from || auto.value.min));
const valeurFin = computed(() => valeurBorne(typeChamp.value, magasin.bornes?.to || auto.value.max));
const bornesPersonnalisees = computed(() => !!(magasin.bornes?.from || magasin.bornes?.to));
const erreurBornes = ref('');
const champDebut = ref<HTMLInputElement | null>(null);
const champFin = ref<HTMLInputElement | null>(null);

async function changerBornes() {
    const type = typeChamp.value;
    const a = auto.value;
    const vDebut = champDebut.value?.value ?? '';
    const vFin = champFin.value?.value ?? '';
    const from = vDebut === valeurBorne(type, a.min) ? null : debutBorne(type, vDebut);
    const to = vFin === valeurBorne(type, a.max) ? null : finBorne(type, vFin);
    const lo = from || a.min;
    const hi = to || a.max;
    const refus = lo > hi ? 'La borne de fin précède la borne de début.' : erreurPeriode(lo, hi, magasin.zoom);
    if (refus) {
        erreurBornes.value = refus;
        return;
    }
    erreurBornes.value = '';
    magasin.definirBornes(from || to ? { from, to } : null);
    await nextTick();
    // Nouvelle période : centrée sur la date du jour si elle en fait partie, sinon au début
    if (grille.value) grille.value.scrollLeft = 0;
    centrageAuto = true;
    allerAujourdhui();
}

function toutAfficher() {
    erreurBornes.value = '';
    magasin.definirBornes(null);
}

// ── Grille ───────────────────────────────────────────────────────────────────

const grille = ref<HTMLElement | null>(null);

const SVG_ASANA =
    '<svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14 4.5L20 16"/><path d="M20 20v-4h-4"/><circle cx="12" cy="9.4" r="1.35" fill="currentColor" stroke="none"/><circle cx="9.9" cy="13.1" r="1.35" fill="currentColor" stroke="none"/><circle cx="14.1" cy="13.1" r="1.35" fill="currentColor" stroke="none"/></svg>';
/** Icône « ressources nécessaires » : deux personnes et un curseur de réglage */
const SVG_RESSOURCES =
    '<svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M2.5 19v-1.5A4.5 4.5 0 0 1 7 13h2a4.5 4.5 0 0 1 4.5 4.5V19"/><circle cx="16.5" cy="9" r="2.4"/><path d="M15.5 13.2h1.6A3.9 3.9 0 0 1 21 17.1V19"/><path d="M3 22h18"/><circle cx="14" cy="22" r="1.4" fill="currentColor" stroke="none"/></svg>';
/** Icône « événements » : calendrier avec un maillon (événement relié au déploiement) */
const SVG_EVENEMENTS =
    '<svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M10.2 16.2l3.6-3.6M9.4 14.2l-.9.9a2 2 0 0 0 2.8 2.8l.9-.9M14.6 14.8l.9-.9a2 2 0 0 0-2.8-2.8l-.9.9"/></svg>';
const POIGNEE = '<span class="aff-rs" title="Glisser pour ajuster la largeur de la colonne"></span>';

/** Tableau de la grille (HTML commun avec les pages imprimées) */
const tableau = computed(() => {
    if (!magasin.charge) return '';
    const ctx = magasin.contexte;
    const tries = lignes.value;
    const { min, max } = periodeAffichee(tries, magasin.bornes);
    const { cols, rows } = construireColonnes(magasin.zoom, min, max);
    const tri = new Trigrammes(cols, magasin.zoom, 44);
    const tete = rows
        .map(
            (r, i) => `<tr>${i === 0 ? `<th class="corner" rowspan="${rows.length}">SAMU${POIGNEE}</th>` : ''}${r}</tr>`
        )
        .join('');
    let corps: string;
    if (!magasin.deploiements.length)
        corps = `<tr><td colspan="${cols.length + 1}" style="height:70px;text-align:center;color:#7a8799;">Aucun déploiement : créez-en dans l'onglet Administration.</td></tr>`;
    else if (!tries.length)
        corps = `<tr><td colspan="${cols.length + 1}" style="height:70px;text-align:center;color:#7a8799;">Toutes les lignes sont retirées de l'affichage : utilisez « Lignes retirées » pour les rétablir.</td></tr>`;
    else
        corps = tries
            .map(
                p =>
                    `<tr data-id="${p.id}"><th class="sam">${admin.value || estChef(p) ? `<button type="button" class="aff-rowsync" title="Rafraîchir depuis Asana : reprend les dates nouvelles ou modifiées du projet Asana de ce SAMU" data-asana="${p.id}">${SVG_ASANA}</button>` : ''}<button type="button" class="aff-rowhide" title="Retirer cette ligne de l'affichage (rétablissable en haut du planning)" data-retirer="${p.id}">−</button><div class="n">${esc(p.samu_name)}${vignetteTypeDeploiement(p.type_deploiement)}${marqueAsana(p)}</div><div class="c">${esc(p.chef_projet_nom || 'Chef de projet non défini')}</div>${estChef(p) ? `<button type="button" class="aff-rowneeded" title="Ressources nécessaires : modifier le nombre de ressources par activité (VFT, test des prérequis, formation, accompagnement, visite métier)" aria-label="Ressources nécessaires" data-needed="${p.id}">${SVG_RESSOURCES}</button><button type="button" class="aff-rowneeded aff-rowevents" title="Événements : créer un événement manquant ou raccrocher un événement existant à ce déploiement" aria-label="Événements du déploiement" data-events="${p.id}">${SVG_EVENEMENTS}</button>` : ''}${POIGNEE}</th>${cols.map(c => `<td class="${c.we ? 'we' : ''} ${c.today ? 'today' : ''}" data-k="${c.key}">${contenuCellule(ctx, tri, p, c)}</td>`).join('')}</tr>`
            )
            .join('');
    return `<table class="aff-plan-table"><thead>${tete}</thead><tbody>${corps}</tbody></table>`;
});

/** Position de défilement conservée d'un rendu à l'autre (tri, étape masquée, ligne retirée, rechargement) */
let defilement = { left: 0, top: 0 };
watch(
    tableau,
    () => {
        if (grille.value) defilement = { left: grille.value.scrollLeft, top: grille.value.scrollTop };
    },
    { flush: 'pre' }
);
watch(
    tableau,
    () => {
        const box = grille.value;
        if (!box) return;
        // En-têtes à plusieurs niveaux : position collante propre à chaque ligne
        box.querySelectorAll('thead tr').forEach((tr, i) =>
            tr.querySelectorAll<HTMLElement>('th:not(.corner)').forEach(c => (c.style.top = `${i * 24}px`))
        );
        const coin = box.querySelector<HTMLElement>('th.corner');
        if (coin) coin.style.top = '0px';
        // Tant que l'utilisateur n'a pas défilé lui-même, la grille reste centrée sur aujourd'hui (données arrivées
        // après le centrage, largeurs de colonnes qui changent) ; ensuite, sa position est conservée
        if (centrageAuto) allerAujourdhui();
        else {
            box.scrollLeft = defilement.left;
            box.scrollTop = defilement.top;
        }
        suivreTableau(box);
    },
    { flush: 'post' }
);

// ── Affichage favori ─────────────────────────────────────────────────────────

function memoriserFavori() {
    magasin.mettreEnFavori();
    annoncer('Affichage enregistré comme favori : il sera rouvert à chaque connexion.');
}
async function appliquerFavori() {
    magasin.afficherFavori();
    await nextTick();
    centrageAuto = true;
    allerAujourdhui();
}
async function reinitialiserAffichage() {
    magasin.reinitialiserAffichage();
    await nextTick();
    centrageAuto = true;
    allerAujourdhui();
}

/** Rubrique de la légende affichée ou masquée : la grille est redessinée (colonnes de largeurs différentes) et se replace sur aujourd'hui */
function basculerRubrique(cle: string) {
    centrageAuto = true;
    magasin.basculerEtape(cle);
}

/** La grille se recentre seule sur aujourd'hui (jusqu'au premier défilement de l'utilisateur) */
let centrageAuto = false;
const arreterCentrage = () => {
    centrageAuto = false;
};
/** Largeur du tableau modifiée (colonnes, polices) : recentrage tant que le centrage est automatique */
let observateurTableau: ResizeObserver | null = null;
function suivreTableau(box: HTMLElement) {
    observateurTableau?.disconnect();
    const table = box.querySelector('table');
    if (!table || typeof ResizeObserver === 'undefined') return;
    observateurTableau = new ResizeObserver(() => {
        if (centrageAuto) allerAujourdhui();
    });
    observateurTableau.observe(table);
}

/** Défilement sur la date du jour (centrée) */
function allerAujourdhui() {
    const box = grille.value;
    const cellule = box?.querySelector<HTMLElement>('thead th[data-today]');
    if (!box || !cellule) return;
    box.scrollLeft = Math.max(0, cellule.offsetLeft - box.clientWidth / 2 + cellule.offsetWidth / 2);
}

/**
 * Centre la grille sur la date du jour dès qu'elle est visible : à la réouverture de l'onglet, la grille est encore
 * masquée (largeur nulle) quand les données arrivent, et le défilement calculé serait faux
 */
let observateur: ResizeObserver | null = null;
function centrerQuandVisible() {
    const box = grille.value;
    if (!box) return;
    observateur?.disconnect();
    if (box.clientWidth > 0) {
        allerAujourdhui();
        return;
    }
    observateur = new ResizeObserver(() => {
        if (box.clientWidth === 0) return;
        observateur?.disconnect();
        allerAujourdhui();
    });
    observateur.observe(box);
}
onBeforeUnmount(() => {
    observateur?.disconnect();
    observateurTableau?.disconnect();
});

// Clics dans la grille : affectation (étape), retrait d'une ligne, rafraîchissement depuis Asana
const affectation = ref<{ id: number; etape: string } | null>(null);
/** Déploiement dont le chef de projet règle les ressources nécessaires */
const ressources = ref<Deploiement | null>(null);
/** Déploiement dont le chef de projet relie ou crée les événements */
const evenements = ref<Deploiement | null>(null);

function actionGrille(e: Event) {
    const cible = e.target as HTMLElement;
    const etape = cible.closest<HTMLElement>('[data-affecter]');
    if (etape) {
        const [id, k] = (etape.dataset.affecter ?? '').split('|');
        affectation.value = { id: Number(id), etape: k ?? '' };
        return;
    }
    const retrait = cible.closest<HTMLElement>('[data-retirer]');
    if (retrait) {
        magasin.retirer(Number(retrait.dataset.retirer));
        return;
    }
    const boutonRessources = cible.closest<HTMLElement>('[data-needed]');
    if (boutonRessources) {
        const dep = magasin.deploiements.find(d => d.id === Number(boutonRessources.dataset.needed));
        if (dep) ressources.value = dep;
        return;
    }
    const boutonEvenements = cible.closest<HTMLElement>('[data-events]');
    if (boutonEvenements) {
        const dep = magasin.deploiements.find(d => d.id === Number(boutonEvenements.dataset.events));
        if (dep) evenements.value = dep;
        return;
    }
    const boutonAsana = cible.closest<HTMLButtonElement>('[data-asana]');
    if (boutonAsana) void asana.rafraichir(Number(boutonAsana.dataset.asana), boutonAsana);
}

function toucheGrille(e: KeyboardEvent) {
    if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).closest('[data-affecter]')) {
        e.preventDefault();
        actionGrille(e);
    }
}

// Largeur de la colonne SAMU : poignée glissée à la souris, mémorisée
/** Appui dans la grille (aussi sur sa barre de défilement) : l'utilisateur reprend la main sur le défilement */
function pointeurGrille(ev: PointerEvent) {
    arreterCentrage();
    redimensionner(ev);
}
function redimensionner(ev: PointerEvent) {
    const poignee = (ev.target as HTMLElement).closest('.aff-rs');
    if (!poignee) return;
    ev.preventDefault();
    const x0 = ev.clientX;
    const w0 = magasin.largeurSamu;
    let w = w0;
    document.body.classList.add('aff-resizing');
    const deplacer = (e: PointerEvent) => {
        w = w0 + e.clientX - x0;
        magasin.definirLargeurSamu(w, false);
    };
    const relacher = () => {
        document.removeEventListener('pointermove', deplacer);
        document.removeEventListener('pointerup', relacher);
        document.removeEventListener('pointercancel', relacher);
        document.body.classList.remove('aff-resizing');
        magasin.definirLargeurSamu(w, true);
    };
    document.addEventListener('pointermove', deplacer);
    document.addEventListener('pointerup', relacher);
    document.addEventListener('pointercancel', relacher);
}

// ── Affectation, report, impression ──────────────────────────────────────────

const report = ref<{ id: number; etape: string; auto: boolean } | null>(null);
const impression = ref(false);
/** Fenêtre d'impression ouverte avec les réglages de la Roadmap */
const roadmap = ref(false);

function annoncer(texte: string, erreur = false, duree = 6000) {
    annonce.value = { texte, erreur };
    setTimeout(() => {
        if (annonce.value?.texte === texte) annonce.value = null;
    }, duree);
}

// ── Ouverture ────────────────────────────────────────────────────────────────

async function ouvrir() {
    centrageAuto = true;
    await sessionStore.charger();
    await magasin.charger();
    await nextTick();
    centrerQuandVisible();
}

let arreterEcoute: (() => void) | null = null;
onMounted(() => {
    void ouvrir();
    document.addEventListener('click', clicAilleurs);
    // Déploiements modifiés par l'administration : grille relue
    arreterEcoute = ecouter('deploiements-modifies', () => void magasin.relireDeploiements());
});
onBeforeUnmount(() => {
    document.removeEventListener('click', clicAilleurs);
    arreterEcoute?.();
});
surReouverture(() => void ouvrir());
</script>

<template>
    <div id="affLegendBar" class="aff-legendbar" :class="{ 'aff-legendbar--repliee': magasin.legendeRepliee }">
        <template v-if="magasin.config">
            <button
                type="button"
                class="aff-legendbar__bascule"
                :aria-expanded="magasin.legendeRepliee ? 'false' : 'true'"
                aria-controls="affLegendCorps"
                data-testid="planning-legende-bascule"
                :title="magasin.legendeRepliee ? 'Déplier la légende' : 'Replier la légende'"
                @click="magasin.definirLegendeRepliee(!magasin.legendeRepliee)"
            >
                <svg class="aff-legendbar__chevron" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                </svg>
                <span class="t">Légende</span>
            </button>
            <div v-show="!magasin.legendeRepliee" id="affLegendCorps" class="aff-legendbar__corps">
                <button
                    v-for="k in PHASES"
                    :key="k"
                    type="button"
                    class="chip"
                    :class="{ off: masquee(k) }"
                    :title="`${masquee(k) ? 'Afficher' : 'Masquer'} : ${libelle(k)}`"
                    @click="basculerRubrique(k)"
                >
                    <i :style="fond(k)"></i>{{ libelle(k) }}
                </button>
                <span class="sep"></span>
                <button
                    v-for="k in JALONS_LEGENDE"
                    :key="k"
                    type="button"
                    class="chip"
                    :class="{ off: masquee(k) }"
                    :title="`${masquee(k) ? 'Afficher' : 'Masquer'} : ${libelle(k)}`"
                    @click="basculerRubrique(k)"
                >
                    <i class="dot" :style="fond(k)"></i>{{ libelle(k) }}
                </button>
                <span class="sep"></span>
                <button
                    v-for="k in ETAPES"
                    :key="k"
                    type="button"
                    class="chip"
                    :class="{ off: masquee(k) }"
                    :title="`${masquee(k) ? 'Afficher' : 'Masquer'} : ${libelle(k)}`"
                    @click="basculerRubrique(k)"
                >
                    <i :style="fond(k)"></i>{{ libelle(k) }}
                </button>
                <span class="sep"></span>
                <button
                    type="button"
                    class="chip tri-sw"
                    :class="{ off: masquee('_tri') }"
                    role="switch"
                    :aria-checked="masquee('_tri') ? 'false' : 'true'"
                    :title="`${masquee('_tri') ? 'Afficher' : 'Masquer'} les trigrammes des experts dans les étapes (VFT, formation, accompagnement, prérequis, visite métier)`"
                    @click="basculerRubrique('_tri')"
                >
                    <span class="sw"><i></i></span>Trigrammes des experts
                </button>
                <span class="sep"></span>
                <button
                    type="button"
                    class="chip"
                    :class="{ off: masquee('_past') }"
                    :title="`${masquee('_past') ? 'Afficher' : 'Masquer'} les SAMU dont la date de mise en service est passée`"
                    @click="basculerRubrique('_past')"
                >
                    <i class="dot aff-plan__passe"></i>SAMU déjà en service
                </button>
                <span class="sep"></span>
                <button
                    type="button"
                    class="chip"
                    :class="{ off: masquee('_conges') }"
                    :title="`${masquee('_conges') ? 'Afficher' : 'Masquer'} la ligne des congés scolaires de la zone de chaque SAMU (A, B ou C)`"
                    @click="basculerRubrique('_conges')"
                >
                    <span class="aff-plan__zones"
                        ><i class="zone-A"></i><i class="zone-B"></i><i class="zone-C"></i></span
                    >Congés scolaires
                </button>
                <button
                    type="button"
                    class="chip"
                    :class="{ off: masquee('_feries') }"
                    :title="`${masquee('_feries') ? 'Afficher' : 'Masquer'} la ligne des jours fériés`"
                    @click="basculerRubrique('_feries')"
                >
                    <i class="aff-plan__ferie"></i>Jours fériés
                </button>
                <span class="aff-muted aff-plan__aide">Cliquer sur une rubrique pour l'afficher / la masquer</span>
            </div>
        </template>
    </div>

    <div class="aff-plan-bar">
        <h2 class="aff-plan__titre">Planning des déploiements</h2>
        <div class="aff-plan-ctrl">
            <span class="aff-muted aff-plan__trier">Trier par</span>
            <div class="aff-seg aff-sort" role="group" aria-label="Tri">
                <button
                    v-for="[k, nom] in TRIS"
                    :key="k"
                    type="button"
                    :class="{ on: magasin.tri.key === k }"
                    @click="magasin.trier(k)"
                >
                    {{ nom }}<template v-if="magasin.tri.key === k">{{ magasin.tri.dir > 0 ? ' ▲' : ' ▼' }}</template>
                </button>
            </div>
            <span id="affSamuDd" ref="choixSamu" class="aff-dd">
                <button
                    type="button"
                    class="aff-btn"
                    title="Choisir les SAMU affichés dans le planning"
                    :aria-expanded="choixSamuOuvert"
                    @click.stop="choixSamuOuvert = !choixSamuOuvert"
                >
                    <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <path d="M16 2v4M8 2v4M3 10h18" />
                        <path d="M8 14h5M11 18h5" /></svg
                    >SAMU affichés ({{ samuAffiches }}/{{ tousSamu.length }}) ▾
                </button>
                <div v-if="choixSamuOuvert" class="aff-dd-pop">
                    <div class="hd">
                        <button type="button" class="aff-btn" @click="magasin.afficherTous(true)">Tous</button>
                        <button type="button" class="aff-btn" @click="magasin.afficherTous(false)">Aucun</button>
                    </div>
                    <label v-for="p in tousSamu" :key="p.id">
                        <input
                            type="checkbox"
                            :checked="!magasin.retirees.has(p.id)"
                            @change="magasin.afficherSamu(p.id, ($event.target as HTMLInputElement).checked)"
                        />{{ p.samu_name }}
                    </label>
                </div>
            </span>
            <div class="aff-seg" role="group" aria-label="Échelle de temps">
                <button
                    v-for="[z, nom, titre] in ECHELLES"
                    :key="z"
                    type="button"
                    :class="{ on: magasin.zoom === z }"
                    :title="titre"
                    @click="changerEchelle(z)"
                >
                    {{ nom }}
                </button>
            </div>
            <button
                type="button"
                class="aff-btn"
                title="Roadmap : année en cours et suivante, par mois, jalons clés et congés scolaires de chaque SAMU"
                :disabled="!magasin.charge"
                data-testid="planning-roadmap"
                @click="roadmap = true"
            >
                <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 17c4 0 4-10 9-10s5 10 9 10" />
                    <circle cx="3" cy="17" r="1.6" />
                    <circle cx="12" cy="7" r="1.6" />
                    <circle cx="21" cy="17" r="1.6" />
                    <path d="M12 7V2.5l4 1.5-4 1.5" /></svg
                >Roadmap
            </button>
            <button
                type="button"
                class="aff-btn"
                title="Mettre en page, imprimer ou exporter en PDF / PowerPoint"
                :disabled="!magasin.charge"
                @click="impression = true"
            >
                <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 9V2h12v7" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" rx="1" /></svg
                >Imprimer / Exporter
            </button>
            <div class="aff-seg aff-favori" role="group" aria-label="Affichage favori">
                <button
                    type="button"
                    title="Enregistrer l'affichage actuel (échelle, tri, période, SAMU et rubriques affichés) comme favori : il se rouvre à chaque connexion"
                    data-testid="planning-favori-memoriser"
                    @click="memoriserFavori"
                >
                    ★ Mettre en favori
                </button>
                <button
                    type="button"
                    :disabled="!magasin.favori"
                    title="Réafficher l'affichage favori"
                    data-testid="planning-favori-afficher"
                    @click="appliquerFavori"
                >
                    Afficher le favori
                </button>
                <button
                    type="button"
                    title="Revenir à l'affichage de base (le favori enregistré est conservé)"
                    data-testid="planning-favori-reinitialiser"
                    @click="reinitialiserAffichage"
                >
                    ↺ Affichage de base
                </button>
            </div>
            <button type="button" class="aff-btn" title="Se placer sur la date du jour" @click="allerAujourdhui">
                <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <path d="M16 2v4M8 2v4M3 10h18" />
                    <path d="M8 14h5M11 18h5" /></svg
                >Aujourd'hui
            </button>
        </div>
    </div>

    <div id="affRangeCtl" class="aff-range">
        <template v-if="magasin.charge">
            <span class="lbl">Période affichée</span> du
            <input
                id="affRgFrom"
                ref="champDebut"
                :key="`d-${typeChamp}-${valeurDebut}`"
                :type="typeChamp"
                :value="valeurDebut"
                :class="{ bad: !!erreurBornes }"
                :title="`Borne inférieure (${indication})`"
                @change="changerBornes"
            />
            au
            <input
                id="affRgTo"
                ref="champFin"
                :key="`f-${typeChamp}-${valeurFin}`"
                :type="typeChamp"
                :value="valeurFin"
                :class="{ bad: !!erreurBornes }"
                :title="`Borne supérieure (${indication})`"
                @change="changerBornes"
            />
            <span class="aff-muted aff-plan__indication">({{ indication }})</span>
            <button
                v-if="bornesPersonnalisees"
                type="button"
                class="aff-btn"
                title="Revenir à l'affichage automatique de toute la période"
                @click="toutAfficher"
            >
                Tout afficher
            </button>
            <span id="affRgErr" class="aff-error">{{ erreurBornes }}</span>
            <span v-if="lignesRetirees.length" ref="listeRetirees" class="aff-hid-wrap aff-plan__retirees">
                <button
                    type="button"
                    class="aff-btn"
                    title="Rétablir les lignes retirées"
                    :aria-expanded="lignesRetireesOuvert"
                    @click.stop="lignesRetireesOuvert = !lignesRetireesOuvert"
                >
                    <svg class="aff-ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <path d="M16 2v4M8 2v4M3 10h18" />
                        <path d="M8 14h5M11 18h5" /></svg
                    >Lignes retirées ({{ lignesRetirees.length }}) ▾
                </button>
                <div v-if="lignesRetireesOuvert" id="affHidPop" class="aff-hid-pop">
                    <div class="hd">
                        <b>Lignes retirées de l'affichage</b
                        ><button type="button" class="aff-btn" @click="magasin.toutRetablir()">Tout rétablir</button>
                    </div>
                    <div v-for="p in lignesRetirees" :key="p.id" class="row">
                        <span>{{ p.samu_name }}</span
                        ><button type="button" class="aff-btn" @click.stop="retablir(p.id)">Rétablir</button>
                    </div>
                </div>
            </span>
        </template>
    </div>

    <div
        id="affPlan"
        ref="grille"
        class="aff-plan"
        :style="{ '--aff-samw': `${magasin.largeurSamu}px` }"
        @click="actionGrille"
        @keydown="toucheGrille"
        @pointerdown="pointeurGrille"
        @wheel.passive="arreterCentrage"
        @touchstart.passive="arreterCentrage"
    >
        <p v-if="magasin.erreur" class="aff-error aff-plan__erreur">Chargement impossible : {{ magasin.erreur }}</p>
        <p v-else-if="!magasin.charge" class="aff-muted aff-plan__chargement">Chargement…</p>
        <!-- Tableau produit par grille.ts (textes échappés), commun avec les pages imprimées -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-else v-styles-en-ligne class="aff-plan__contenu" v-html="sansStyleEnLigne(tableau)"></div>
    </div>

    <div v-if="annonce" class="aff-toast" :class="{ err: annonce.erreur }" role="status">{{ annonce.texte }}</div>

    <FenetreAffectation
        v-if="affectation"
        :deploiement-id="affectation.id"
        :etape="affectation.etape"
        :admin="admin"
        @fermer="affectation = null"
        @annonce="annoncer"
        @message="message = $event"
        @report="(id, etape, auto) => (report = { id, etape, auto })"
    />
    <FenetreReport
        v-if="report"
        :deploiement-id="report.id"
        :etape="report.etape"
        :auto="report.auto"
        :admin="admin"
        @fermer="report = null"
        @message="message = $event"
    />
    <FenetreRessourcesNecessaires
        v-if="ressources"
        :deploiement="ressources"
        @fermer="ressources = null"
        @enregistre="annoncer($event)"
    />
    <FenetreEvenementsDeploiement
        v-if="evenements"
        :deploiement="evenements"
        @fermer="evenements = null"
        @annonce="annoncer($event)"
    />
    <FenetreImpression v-if="impression" @fermer="impression = false" />
    <FenetreImpression v-if="roadmap" roadmap sauvegarde @fermer="roadmap = false" />
    <FenetreMessage :message="message" @fermer="message = ''" />
</template>

<style>
.aff-plan__zones {
    display: inline-flex;
    gap: 1px;
}
.aff-plan__zones i {
    width: 8px !important;
    height: 4px !important;
    border-radius: 1px !important;
}
.aff-plan__zones .zone-A {
    background: #e91e63;
}
.aff-plan__zones .zone-B {
    background: #2196f3;
}
.aff-plan__zones .zone-C {
    background: #ff9800;
}
.aff-plan__ferie {
    height: 4px !important;
    background: #2e7d32;
}
.aff-plan__passe {
    background: #7a8799;
}
.aff-plan__aide {
    margin-left: auto;
    font-size: 11px;
}
.aff-plan__titre {
    margin: 0;
}
.aff-plan__trier {
    font-weight: 700;
}
.aff-plan__indication {
    font-size: 12px;
}
.aff-plan__retirees {
    position: relative;
    margin-left: auto;
}
.aff-plan__erreur,
.aff-plan__chargement {
    padding: 18px;
}
</style>
