// Aide à l'affectation › planning des déploiements : déploiements, étapes et couleurs, ressources ; préférences
// d'affichage (échelle, tri, période, lignes retirées, étapes masquées, largeur de la colonne SAMU), mémorisées dans le
// navigateur sous les clés de l'ancien écran
import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { apiAffectation, type ConfigAffectation, type Deploiement, type RessourceAffectable } from '@/api/affectation';
import { apiAteliers } from '@/api/ateliers';
import { apiPlanification } from '@/api/planification';
import {
    bornesValides,
    type BornesGrille,
    type CleTri,
    type ContexteGrille,
    type Repos,
    type TriGrille
} from './grille';
import type { Echelle } from './outils';
import { useSessionStore } from '@/stores/session';
import { AFFICHAGE_DE_BASE, cleFavori, lireFavori, type AffichagePlanning } from './favori';

const lire = <T>(cle: string, defaut: T): T => {
    try {
        const v = localStorage.getItem(cle);
        return v === null ? defaut : (JSON.parse(v) as T);
    } catch {
        return defaut;
    }
};
const ecrire = (cle: string, valeur: unknown) => {
    try {
        if (valeur === null) localStorage.removeItem(cle);
        else localStorage.setItem(cle, typeof valeur === 'string' ? valeur : JSON.stringify(valeur));
    } catch {
        /* stockage indisponible */
    }
};

export const LARGEUR_SAMU_MIN = 140;
export const LARGEUR_SAMU_MAX = 700;

export const usePlanningAffectationStore = defineStore('affectation-planning', () => {
    const deploiements = shallowRef<Deploiement[]>([]);
    const config = shallowRef<ConfigAffectation | null>(null);
    const ressources = shallowRef<RessourceAffectable[]>([]);
    const externes = shallowRef<RessourceAffectable[]>([]);
    const charge = ref(false);
    const erreur = ref('');
    /** Nombre de rechargements (grille redessinée à position de défilement conservée) */
    const version = ref(0);

    const zoom = ref<Echelle>('day');
    const tri = ref<TriGrille>({ key: 'samu', dir: 1 });
    const bornes = ref<BornesGrille | null>(bornesValides(lire<BornesGrille | null>('affPlanRange', null)));
    const retirees = ref(new Set<number>(lire<number[]>('affHiddenRows', [])));
    const masquees = ref(new Set<string>(lire<string[]>('affHiddenStages', [])));
    const largeurSamu = ref(
        Math.max(
            LARGEUR_SAMU_MIN,
            Math.min(LARGEUR_SAMU_MAX, parseInt(String(lire<number | string>('affSamW', 280)), 10) || 280)
        )
    );

    /** Légende repliée (rubrique dépliable) */
    const legendeRepliee = ref(lire<boolean>('affLegendeRepliee', false));
    const sessionStore = useSessionStore();
    const cle = () => cleFavori(sessionStore.session?.userId);
    const favori = ref<AffichagePlanning | null>(null);
    let favoriApplique = false;

    /** Affichage courant (ce que « Mettre en favori » enregistre) */
    const affichageCourant = (): AffichagePlanning => ({
        zoom: zoom.value,
        tri: { ...tri.value },
        bornes: bornes.value ? { ...bornes.value } : null,
        retirees: [...retirees.value],
        masquees: [...masquees.value],
        largeurSamu: largeurSamu.value,
        legendeRepliee: legendeRepliee.value
    });

    /** Applique un affichage complet, et le mémorise comme dernier affichage du navigateur */
    function appliquerAffichage(a: AffichagePlanning) {
        zoom.value = a.zoom;
        tri.value = { ...a.tri };
        definirBornes(a.bornes ? { ...a.bornes } : null);
        definirRetirees(new Set(a.retirees));
        masquees.value = new Set(a.masquees);
        ecrire('affHiddenStages', a.masquees);
        definirLargeurSamu(a.largeurSamu, true);
        definirLegendeRepliee(a.legendeRepliee);
        version.value++;
    }

    function lireFavoriMemorise() {
        try {
            favori.value = lireFavori(localStorage.getItem(cle()));
        } catch {
            favori.value = null;
        }
    }

    function mettreEnFavori() {
        const a = affichageCourant();
        ecrire(cle(), a);
        favori.value = a;
    }
    function afficherFavori() {
        if (favori.value) appliquerAffichage(favori.value);
    }
    function reinitialiserAffichage() {
        appliquerAffichage(AFFICHAGE_DE_BASE);
    }
    function supprimerFavori() {
        ecrire(cle(), null);
        favori.value = null;
    }
    function definirLegendeRepliee(oui: boolean) {
        legendeRepliee.value = oui;
        ecrire('affLegendeRepliee', oui);
    }

    /** Congés scolaires (par zone) et jours fériés de l'administration ; zone de chaque SAMU (par déploiement) */
    const repos = shallowRef<Repos | null>(null);

    const contexte = computed<ContexteGrille>(() => ({
        repos: repos.value ?? undefined,
        deploiements: deploiements.value,
        config: config.value,
        ressources: ressources.value,
        externes: externes.value,
        masquees: masquees.value
    }));

    async function relireDeploiements() {
        deploiements.value = (await apiAffectation.deploiements()).projects;
        version.value++;
    }

    /**
     * Étapes, couleurs, déploiements et ressources ; puis participants des événements repris comme ressources affectées
     * (si quelque chose a changé, les déploiements sont relus)
     */
    async function charger(synchroniser = true) {
        erreur.value = '';
        try {
            const [cfg, proj, res] = await Promise.all([
                apiAffectation.config(),
                apiAffectation.deploiements(),
                apiAffectation.ressources().catch(() => null)
            ]);
            if (res) {
                ressources.value = res.resources;
                externes.value = res.externals ?? [];
            }
            deploiements.value = proj.projects;
            config.value = cfg;
            if (!favoriApplique) {
                favoriApplique = true;
                lireFavoriMemorise();
                if (favori.value) appliquerAffichage(favori.value);
            }
            charge.value = true;
            version.value++;
            void chargerRepos();
        } catch (e) {
            erreur.value = e instanceof Error ? e.message : String(e);
            return;
        }
        if (!synchroniser) return;
        apiAffectation
            .synchroniserDepuisEvenements()
            .then(async sy => {
                if ((sy.changes ?? []).length) await relireDeploiements();
            })
            .catch(() => {
                /* ignoré */
            });
    }

    /** Congés scolaires et jours fériés : facultatifs, la grille s'affiche sans eux s'ils ne sont pas lisibles */
    async function chargerRepos() {
        const [conges, dates, meta] = await Promise.all([
            apiPlanification.congesDesFichiers().catch(() => null),
            apiPlanification.datesParticulieres().catch(() => null),
            apiAteliers.meta().catch(() => null)
        ]);
        const zones = new Map((meta?.samus ?? []).map(x => [x.project_id, x.zone]));
        const parZone: Repos['conges'] = {};
        for (const z of ['A', 'B', 'C'] as const) parZone[z] = conges?.periods?.[`zone${z}`] ?? [];
        repos.value = {
            zoneDe: id => zones.get(id) ?? null,
            conges: parZone,
            feries: (dates?.dates ?? [])
                .filter(d => /f[ée]ri[ée]/i.test(d.config?.label ?? ''))
                .map(d => ({ date: d.date, endDate: d.endDate, libelle: d.summary || d.config?.label || 'Jour férié' }))
        };
        version.value++;
    }

    /** Ressources (affectation) : relues si elles n'ont pas encore été chargées */
    async function chargerRessources() {
        if (ressources.value.length || externes.value.length) return;
        const r = await apiAffectation.ressources();
        ressources.value = r.resources;
        externes.value = r.externals ?? [];
    }

    function trier(key: CleTri) {
        tri.value = tri.value.key === key ? { key, dir: tri.value.dir === 1 ? -1 : 1 } : { key, dir: 1 };
    }

    function basculerEtape(k: string) {
        const s = new Set(masquees.value);
        if (s.has(k)) s.delete(k);
        else s.add(k);
        masquees.value = s;
        ecrire('affHiddenStages', [...s]);
    }

    function definirRetirees(s: Set<number>) {
        retirees.value = s;
        ecrire('affHiddenRows', [...s]);
    }
    const retirer = (id: number) => definirRetirees(new Set([...retirees.value, id]));
    const retablir = (id: number) => definirRetirees(new Set([...retirees.value].filter(x => x !== id)));
    const toutRetablir = () => definirRetirees(new Set());
    const afficherSamu = (id: number, oui: boolean) => (oui ? retablir(id) : retirer(id));
    const afficherTous = (oui: boolean) =>
        definirRetirees(oui ? new Set() : new Set(deploiements.value.map(p => p.id)));

    function definirBornes(b: BornesGrille | null) {
        bornes.value = b;
        ecrire('affPlanRange', b);
    }

    function definirLargeurSamu(w: number, memoriser: boolean) {
        largeurSamu.value = Math.max(LARGEUR_SAMU_MIN, Math.min(LARGEUR_SAMU_MAX, Math.round(w)));
        if (memoriser) ecrire('affSamW', String(largeurSamu.value));
    }

    /** Déploiement modifié par l'affectation (ressources et journées d'une étape) */
    function mettreAJour(p: Deploiement) {
        deploiements.value = deploiements.value.map(x => (x.id === p.id ? p : x));
        version.value++;
    }

    return {
        deploiements,
        config,
        ressources,
        externes,
        charge,
        erreur,
        version,
        zoom,
        tri,
        bornes,
        retirees,
        masquees,
        largeurSamu,
        legendeRepliee,
        favori,
        mettreEnFavori,
        afficherFavori,
        reinitialiserAffichage,
        supprimerFavori,
        definirLegendeRepliee,
        contexte,
        charger,
        relireDeploiements,
        chargerRessources,
        trier,
        basculerEtape,
        retirer,
        retablir,
        toutRetablir,
        afficherSamu,
        afficherTous,
        definirBornes,
        definirLargeurSamu,
        mettreAJour
    };
});
