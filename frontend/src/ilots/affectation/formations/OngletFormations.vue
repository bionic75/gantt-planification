<!-- Aide à l'affectation › « Planification des formations présentielles » : dimensionnement d'un SAMU, trois
     propositions de planning, planning retenu. Les étapes n'apparaissent qu'à la création ou à l'ouverture d'un plan ;
     paramétrage (couleurs) et inscriptions dans des fenêtres. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
    apiFormations,
    type CalculFormation,
    type CouleursFormation,
    type PlanFormation,
    type ResumePlanFormation,
    type TypeSequence,
    type VarianteFormation
} from '@/api/formations';
import AppModal from '@/composants/AppModal.vue';
import AppRubrique from '@/composants/AppRubrique.vue';
import { useRubriques } from '@/composants/rubriques';
import { useConfirmation } from '@/composants/confirmation';
import { surReouverture } from '@/ilots/activation';
import { useSessionStore } from '@/stores/session';
import IconeRubrique from '@/composants/IconeRubrique.vue';
import EtapeDimensionnement from './EtapeDimensionnement.vue';
import FenetreInscriptions from './FenetreInscriptions.vue';
import FenetrePlanning from './FenetrePlanning.vue';
import {
    dimensionnementDe,
    formulaireVide,
    LIBELLES_TYPES,
    LIBELLES_VARIANTES,
    parcoursPlan,
    pret,
    semaineProposee
} from './formations';
import IconeFormation from './IconeFormation.vue';
import ListePlans from './ListePlans.vue';
import ModeleFormations from './ModeleFormations.vue';
import ParametrageFormations from './ParametrageFormations.vue';
import ParcoursPlan from './ParcoursPlan.vue';
import PlanningEditable from './PlanningEditable.vue';
import './formations.css';

const confirmer = useConfirmation();
const sessionStore = useSessionStore();
const admin = computed(() => sessionStore.estAdmin);
const samus = ref<string[]>([]);
const experts = ref<string[]>([]);
const plans = ref<ResumePlanFormation[]>([]);
const misesEnService = ref<Record<string, string | null>>({});
const couleurs = ref<CouleursFormation | null>(null);
const samu = ref('');
const f = ref(formulaireVide());
const calcul = ref<CalculFormation | null>(null);
const plan = ref<PlanFormation | null>(null);
/** Planning affiché : celui enregistré ou une des propositions */
const vue = ref<'enregistre' | VarianteFormation>('court');
const erreur = ref('');
const message = ref('');
const ouvertes = useRubriques('fpRubriques', { liste: true, etape1: true, etape2: true });
/** Étape affichée : aucune (liste seule), 1 (dimensionnement) ou 2 (planning construit) */
const etape = ref<0 | 1 | 2>(0);
/** Nouveau plan : le choix du SAMU garde le formulaire vierge, sans reprendre son plan en cours */
const nouveau = ref(false);
const parametrage = ref(false);
const inscriptions = ref<ResumePlanFormation | null>(null);
const ouvert = ref<ResumePlanFormation | null>(null);
/** Plan dupliqué : rappel de la source, affiché dans l'étape 1 */
const repris = ref('');

async function creerPlan() {
    nouveau.value = true;
    repris.value = '';
    samu.value = '';
    plan.value = null;
    calcul.value = null;
    erreur.value = '';
    message.value = '';
    f.value = formulaireVide();
    vue.value = 'court';
    etape.value = 1;
    ouvertes.value.etape1 = true;
}

/** « Dupliquer » : nouveau plan dont le dimensionnement (effectifs, salles, experts) reprend celui de la ligne */
async function dupliquerPlan(ligne: ResumePlanFormation) {
    try {
        const source = ligne.id
            ? (await apiFormations.lireVersion(ligne.id)).parametres
            : (await apiFormations.lire(ligne.samu_name)).plan?.parametres;
        if (!source) throw new Error('Plan de formation introuvable');
        await creerPlan();
        f.value = dimensionnementDe(source);
        repris.value = `Dimensionnement repris du plan de ${ligne.samu_name} : choisissez le SAMU et la première semaine.`;
    } catch (e) {
        erreur.value = texte(e);
    }
}

const texte = (e: unknown) => (e instanceof Error ? e.message : 'Action impossible');

async function charger() {
    try {
        const meta = await apiFormations.meta();
        samus.value = meta.samus;
        experts.value = meta.experts;
        misesEnService.value = meta.misesEnService;
        couleurs.value = meta.couleurs;
        plans.value = (await apiFormations.liste()).plans;
    } catch (e) {
        erreur.value = texte(e);
    }
}

/** « Ouvrir » : fenêtre du planning ; les étapes sont refermées, une seule grille modifiable à la fois */
function ouvrirPlan(ligne: ResumePlanFormation) {
    etape.value = 0;
    samu.value = '';
    plan.value = null;
    ouvert.value = ligne;
}

async function rafraichirListe() {
    try {
        plans.value = (await apiFormations.liste()).plans;
    } catch (e) {
        erreur.value = texte(e);
    }
}

async function supprimerPlan(ligne: ResumePlanFormation) {
    const nom = ligne.samu_name;
    const question = ligne.id
        ? `Attention : ce planning enregistré de ${nom} sera définitivement supprimé. Cette action est irréversible.`
        : `Attention : le plan de formation de ${nom} et toutes ses séquences seront définitivement supprimés. Cette action est irréversible.`;
    if (!(await confirmer(question, 'Supprimer définitivement'))) return;
    try {
        if (ligne.id) await apiFormations.supprimerVersion(ligne.id);
        else await apiFormations.supprimer(nom);
        if (samu.value === nom) {
            etape.value = 0;
            samu.value = '';
            plan.value = null;
        }
        plans.value = (await apiFormations.liste()).plans;
    } catch (e) {
        erreur.value = texte(e);
    }
}

async function validerPlan(id: number, valide: boolean) {
    try {
        await apiFormations.validerVersion(id, valide);
        erreur.value = '';
    } catch (e) {
        erreur.value = texte(e);
    }
    // Relue même après un échec : les cases reflètent ce qui est enregistré
    plans.value = (await apiFormations.liste()).plans;
}

/** « Enregistrer le planning » : la proposition affichée devient d'abord le plan en cours */
async function enregistrerPlanning() {
    if (vue.value !== 'enregistre' && !(await retenir())) return;
    try {
        await apiFormations.enregistrerVersion(samu.value);
        await relire();
        erreur.value = '';
        message.value = `Planning enregistré pour ${samu.value}.`;
        ouvertes.value.liste = true;
    } catch (e) {
        erreur.value = texte(e);
    }
}

async function choisirSamu(nom: string) {
    // Une saisie faite avant de choisir le SAMU est conservée
    const avaitUnSamu = !!samu.value;
    samu.value = nom;
    message.value = '';
    plan.value = null;
    if (nouveau.value) {
        if (nom && !f.value.lundi)
            f.value.lundi = semaineProposee(misesEnService.value[nom], new Date().toLocaleDateString('sv-SE'));
        return;
    }
    try {
        const lu = nom ? (await apiFormations.lire(nom)).plan : null;
        if (samu.value !== nom) return; // un autre SAMU a été choisi entre-temps
        plan.value = lu;
        // Plan enregistré : son dimensionnement est repris ; en quittant un autre SAMU, formulaire neuf
        if (lu) f.value = structuredClone(lu.parametres);
        else {
            if (avaitUnSamu) f.value = formulaireVide();
            if (nom && !f.value.lundi) {
                const aujourdhui = new Date().toLocaleDateString('sv-SE');
                f.value.lundi = semaineProposee(misesEnService.value[nom], aujourdhui);
            }
        }
        vue.value = lu?.sequences.length ? 'enregistre' : 'court';
    } catch (e) {
        erreur.value = texte(e);
    }
}

let minuteur: ReturnType<typeof setTimeout> | undefined;
let demande = 0;
watch(
    f,
    () => {
        clearTimeout(minuteur);
        const n = ++demande;
        if (!pret(f.value)) {
            calcul.value = null;
            return;
        }
        minuteur = setTimeout(async () => {
            try {
                const r = await apiFormations.calculer(f.value, samu.value);
                if (n !== demande) return;
                calcul.value = r;
                erreur.value = '';
            } catch (e) {
                if (n !== demande) return;
                calcul.value = null;
                erreur.value = texte(e);
            }
        }, 400);
    },
    { deep: true }
);
onBeforeUnmount(() => clearTimeout(minuteur));

/** Fil d'étapes d'un nouveau plan (création ou duplication) */
const parcours = computed(() =>
    nouveau.value && etape.value >= 1
        ? parcoursPlan({
              samu: !!samu.value,
              pret: pret(f.value),
              etape: etape.value >= 2 ? 2 : 1,
              enregistre: !!plan.value?.enregistre
          })
        : null
);

const propositions = computed(
    () => calcul.value?.plannings.filter(p => !calcul.value!.identiques.includes(p.variante)) ?? []
);
const masquees = computed(() => (calcul.value?.identiques ?? []).map(x => LIBELLES_VARIANTES[x]).join(', '));
const affiche = computed(() => {
    if (vue.value === 'enregistre' && plan.value)
        return { sequences: plan.value.sequences, salles: plan.value.parametres.salles };
    const p = propositions.value.find(x => x.variante === vue.value) ?? propositions.value[0];
    return p ? { sequences: p.sequences, salles: f.value.salles } : null;
});
const planAffiche = computed(() => {
    if (vue.value === 'enregistre' && plan.value) return plan.value;
    return affiche.value ? { parametres: f.value, sequences: affiche.value.sequences } : null;
});
const varianteAffichee = computed(
    () => propositions.value.find(x => x.variante === vue.value)?.variante ?? propositions.value[0]?.variante
);
const typesPresents = computed(() => [...new Set(affiche.value?.sequences.map(s => s.type) ?? [])] as TypeSequence[]);

/** Enregistre la proposition affichée ; renvoie ses séquences, null si abandon ou échec */
async function retenir() {
    const variante = varianteAffichee.value;
    if (!variante || !samu.value) return null;
    if (
        plan.value?.sequences.length &&
        !plan.value.enregistre &&
        !(await confirmer(`Remplacer le planning en cours, non enregistré, de ${samu.value} ?`, 'Remplacer'))
    )
        return null;
    try {
        await apiFormations.enregistrer(samu.value, f.value, variante);
        plan.value = (await apiFormations.lire(samu.value)).plan;
        vue.value = 'enregistre';
        plans.value = (await apiFormations.liste()).plans;
        message.value = '';
        return plan.value?.sequences ?? null;
    } catch (e) {
        erreur.value = texte(e);
        return null;
    }
}

async function relire() {
    plan.value = (await apiFormations.lire(samu.value)).plan;
    plans.value = (await apiFormations.liste()).plans;
}

async function renommerRelais(nomsRelais: string[]) {
    if (!plan.value) return;
    try {
        await apiFormations.enregistrer(samu.value, { ...plan.value.parametres, nomsRelais });
        f.value.nomsRelais = [...nomsRelais];
        await relire();
    } catch (e) {
        erreur.value = texte(e);
    }
}

/** « Construire le planning » : le dimensionnement est enregistré, puis l'étape 2 présente les propositions */
async function construirePlanning() {
    message.value = '';
    try {
        if (nouveau.value) {
            const enCours = (await apiFormations.lire(samu.value)).plan;
            const question = `Le planning en cours de ${samu.value} a des modifications non enregistrées : le nouveau dimensionnement le remplacera.`;
            if (enCours?.sequences.length && !enCours.enregistre && !(await confirmer(question, 'Remplacer'))) return;
        }
        await apiFormations.enregistrer(samu.value, f.value);
        await relire();
        erreur.value = '';
        if (nouveau.value) vue.value = 'court';
        etape.value = 2;
        ouvertes.value.etape2 = true;
    } catch (e) {
        erreur.value = texte(e);
    }
}

async function changerCouleur(type: TypeSequence, valeur: string) {
    try {
        couleurs.value = (await apiFormations.couleurs({ [type]: valeur })).couleurs;
    } catch (e) {
        erreur.value = texte(e);
    }
}

onMounted(() => void charger());
surReouverture(() => void charger());
</script>

<template>
    <div class="fp">
        <div class="fp-entete">
            <h2 class="fp-titre"><IconeFormation />Planification des formations présentielles</h2>
            <button
                type="button"
                class="fp-reglages"
                title="Paramétrage"
                aria-label="Paramétrage"
                @click="parametrage = true"
            >
                <IconeRubrique nom="curseurs" />
            </button>
        </div>

        <AppRubrique
            v-model:ouverte="ouvertes.liste"
            titre="Plans de formation enregistrés"
            id-corps="fpListe"
            icone="archive"
            description="Versions enregistrées par SAMU"
        >
            <ListePlans
                :plans="plans"
                :samu="samu"
                :admin="admin"
                @ouvrir="ouvrirPlan"
                @inscriptions="inscriptions = $event"
                @dupliquer="dupliquerPlan"
                @supprimer="supprimerPlan"
                @valider="validerPlan"
            />
        </AppRubrique>
        <button type="button" class="fp-bouton fp-bouton--principal fp-creer" @click="creerPlan">
            Créer un nouveau plan de formation
        </button>

        <ParcoursPlan v-if="parcours" :etapes="parcours" />

        <AppRubrique
            v-if="etape >= 1"
            v-model:ouverte="ouvertes.etape1"
            titre="Étape 1 : dimensionnement"
            id-corps="fpEtape1"
            icone="mesure"
            description="Effectifs, salles et première semaine"
        >
            <p v-if="repris" class="fp-aide" role="status">{{ repris }}</p>
            <EtapeDimensionnement
                v-model="f"
                :samus="samus"
                :experts="experts"
                :samu="samu"
                :mise-en-service="misesEnService[samu] ?? null"
                :calcul="calcul"
                :erreur="erreur"
                @samu="choisirSamu"
            />
            <div class="fp-vues">
                <button
                    type="button"
                    class="fp-bouton fp-bouton--principal"
                    :disabled="!samu || !pret(f)"
                    @click="construirePlanning"
                >
                    Construire le planning
                </button>
                <span v-if="!samu || !pret(f)" class="fp-aide">Choisissez un SAMU et la première semaine.</span>
            </div>
        </AppRubrique>

        <AppRubrique
            v-if="etape >= 2"
            v-model:ouverte="ouvertes.etape2"
            titre="Étape 2 : planning"
            id-corps="fpEtape2"
            icone="calendrier"
            description="Propositions et planning en cours"
        >
            <div class="fp-barre">
                <div class="fp-vues" role="group" aria-label="Planning affiché">
                    <button
                        v-if="plan?.sequences.length"
                        type="button"
                        class="fp-bouton"
                        :aria-pressed="vue === 'enregistre'"
                        @click="vue = 'enregistre'"
                    >
                        Planning en cours
                    </button>
                    <button
                        v-for="p in propositions"
                        :key="p.variante"
                        type="button"
                        class="fp-bouton"
                        :aria-pressed="vue !== 'enregistre' && varianteAffichee === p.variante"
                        @click="vue = p.variante"
                    >
                        {{ LIBELLES_VARIANTES[p.variante] }} · {{ p.semaines }} sem.
                    </button>
                </div>
                <button
                    v-if="planAffiche && couleurs"
                    type="button"
                    class="fp-bouton fp-bouton--retenir"
                    :disabled="!samu"
                    @click="enregistrerPlanning"
                >
                    Enregistrer le planning
                </button>
            </div>
            <p v-if="calcul?.identiques.length" class="fp-aide">
                Non affichées car identiques à une autre :
                {{ masquees }}.
            </p>
            <p v-if="message" class="fp-succes" role="status">{{ message }}</p>
            <template v-if="planAffiche && couleurs">
                <p v-if="vue !== 'enregistre' && !samu" class="fp-aide">
                    Choisissez un SAMU pour l'enregistrer ou le modifier.
                </p>
                <PlanningEditable
                    :samu="samu"
                    :plan="planAffiche"
                    :experts="experts"
                    :couleurs="couleurs"
                    :retenir="vue === 'enregistre' ? undefined : retenir"
                    @change="relire"
                    @renommer="renommerRelais"
                />
                <ul class="fp-legende" aria-label="Légende">
                    <li v-for="t in typesPresents" :key="t">
                        <span class="fp-pastille" :style="{ background: couleurs[t] }"></span>
                        {{ LIBELLES_TYPES[t] }}
                    </li>
                </ul>
            </template>
            <p v-else>Renseignez le dimensionnement (étape 1) pour obtenir les propositions.</p>
        </AppRubrique>

        <FenetrePlanning
            v-if="ouvert && couleurs"
            :ligne="ouvert"
            :experts="experts"
            :couleurs="couleurs"
            @change="rafraichirListe"
            @close="
                ouvert = null;
                rafraichirListe();
            "
        />
        <AppModal id="fpReglages" :opened="parametrage" title="Paramétrage des formations" @close="parametrage = false">
            <h3>Couleurs des séquences</h3>
            <ParametrageFormations v-if="couleurs" :couleurs="couleurs" @couleur="changerCouleur" />
            <h3>Modèle d’export (PowerPoint et PDF)</h3>
            <ModeleFormations v-if="parametrage" :admin="admin" />
        </AppModal>
        <FenetreInscriptions
            v-if="inscriptions"
            :samu="inscriptions.samu_name"
            :admin="admin"
            @close="inscriptions = null"
        />
    </div>
</template>
