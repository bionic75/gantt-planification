<!-- RIDA › panneau latéral d'une ligne : description, journal de commentaires (du plus récent au plus ancien, ajout en un
     clic, modification, suppression), mentions à traiter, notes internes ANS signalées « privé ». -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { apiRida, type CommentaireRida, type EntreeHistorique, type LigneRida } from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';
import { aujourdhui, dateFr } from './calculs';
import { LIBELLES_ACTIONS, LIBELLES_CHAMPS, horodatageFr, valeurHistorique } from './historique';
import { decouperMentions } from './tableau';

const props = defineProps<{ ridaId: number; ligne: LigneRida }>();
const emit = defineEmits<{
    fermer: [];
    erreur: [string];
    /** Un commentaire ou une mention a changé : le tableau relit ses compteurs */
    modifie: [];
    enregistrer: [champ: 'description' | 'notes_internes_ans', valeur: string];
}>();
const confirmer = useConfirmation();

const commentaires = ref<CommentaireRida[]>([]);
const nouveauTexte = ref('');
const nouvelleDate = ref(aujourdhui());
const enEdition = ref<number | null>(null);
const editTexte = ref('');
const editDate = ref('');

const historique = ref<EntreeHistorique[]>([]);
const historiqueOuvert = ref(false);

async function chargerHistorique() {
    try {
        historique.value = await apiRida.historique(props.ridaId, props.ligne.id);
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function annuler(h: EntreeHistorique) {
    if (
        !(await confirmer(
            'Annuler cette modification et rétablir les valeurs précédentes ?',
            'Annuler la modification'
        ))
    )
        return;
    try {
        await apiRida.annulerModification(props.ridaId, props.ligne.id, h.id);
        emit('modifie');
        await chargerHistorique();
    } catch (e) {
        emit('erreur', message(e));
        await chargerHistorique();
    }
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function charger() {
    try {
        commentaires.value = await apiRida.commentaires(props.ridaId, props.ligne.id);
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function ajouter() {
    const texte = nouveauTexte.value.trim();
    if (!texte) return;
    try {
        await apiRida.ajouterCommentaire(props.ridaId, props.ligne.id, { texte, date: nouvelleDate.value });
        nouveauTexte.value = '';
        nouvelleDate.value = aujourdhui();
        await charger();
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

function modifier(c: CommentaireRida) {
    enEdition.value = c.id;
    editTexte.value = c.texte;
    editDate.value = c.date ?? aujourdhui();
}

async function validerEdition(c: CommentaireRida) {
    try {
        await apiRida.modifierCommentaire(props.ridaId, props.ligne.id, c.id, {
            texte: editTexte.value,
            date: editDate.value
        });
        enEdition.value = null;
        await charger();
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function supprimer(c: CommentaireRida) {
    if (!(await confirmer('Supprimer ce commentaire ?', 'Supprimer'))) return;
    try {
        await apiRida.supprimerCommentaire(props.ridaId, props.ligne.id, c.id);
        await charger();
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function traiter(id: number, traitee: boolean) {
    try {
        await apiRida.traiterMention(id, traitee);
        await charger();
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

const saisie = (e: Event) => (e.target as HTMLTextAreaElement).value;

watch(
    () => props.ligne.id,
    () => {
        enEdition.value = null;
        void charger();
        void chargerHistorique();
    },
    { immediate: true }
);
// Une modification faite dans le tableau met à jour la date de la ligne : l'historique est relu
watch(
    () => props.ligne.updated_at,
    () => void chargerHistorique()
);

// Échap ferme le panneau, sauf pendant une saisie (une modification en cours ne doit pas être perdue)
function surEchap(e: KeyboardEvent) {
    const cible = e.target as HTMLElement | null;
    if (e.key !== 'Escape' || cible?.closest('input, textarea, select, [contenteditable]')) return;
    emit('fermer');
}
onMounted(() => document.addEventListener('keydown', surEchap));
onBeforeUnmount(() => document.removeEventListener('keydown', surEchap));
</script>

<template>
    <aside class="rida-panneau" :aria-label="`Détail de la ligne ${ligne.numero}`">
        <header class="rida-panneau__entete">
            <h3>Ligne n° {{ ligne.numero }} · {{ ligne.type }}</h3>
            <button
                type="button"
                class="rida-panneau__fermer"
                aria-label="Fermer le détail"
                title="Fermer (Échap)"
                @click="emit('fermer')"
            >
                ×
            </button>
        </header>

        <label class="rida-panneau__champ">
            Description
            <textarea
                rows="5"
                :value="ligne.description"
                @change="emit('enregistrer', 'description', saisie($event))"
            ></textarea>
        </label>

        <section class="rida-panneau__journal" aria-label="Journal de commentaires">
            <h4>Commentaires ({{ commentaires.length }})</h4>
            <form class="rida-panneau__ajout" @submit.prevent="ajouter">
                <input v-model="nouvelleDate" type="date" aria-label="Date du commentaire" />
                <textarea
                    v-model="nouveauTexte"
                    rows="2"
                    aria-label="Nouveau commentaire"
                    placeholder="Nouveau commentaire (@ES, @Philippe pour mentionner)"
                    @keydown.ctrl.enter.prevent="ajouter"
                ></textarea>
                <button type="submit" :disabled="!nouveauTexte.trim()">Ajouter</button>
            </form>
            <p v-if="!commentaires.length" class="rida-vide">Aucun commentaire.</p>
            <ul class="rida-commentaires">
                <li v-for="c in commentaires" :key="c.id" :class="{ 'rida-commentaire--revoir': c.a_revoir }">
                    <template v-if="enEdition === c.id">
                        <input v-model="editDate" type="date" aria-label="Date" />
                        <textarea v-model="editTexte" rows="3" aria-label="Texte du commentaire"></textarea>
                        <button type="button" @click="validerEdition(c)">Enregistrer</button>
                        <button type="button" @click="enEdition = null">Annuler</button>
                    </template>
                    <template v-else>
                        <div class="rida-commentaire__tete">
                            <strong>{{ dateFr(c.date) || 'sans date' }}</strong>
                            <span v-if="c.auteur_nom" class="rida-commentaire__auteur">{{ c.auteur_nom }}</span>
                            <span
                                v-if="c.a_revoir"
                                class="rida-badge rida-badge--revoir"
                                title="Date ou année incertaine à l'import : modifier le commentaire pour confirmer"
                            >
                                à revoir
                            </span>
                            <span class="rida-commentaire__actions">
                                <button
                                    type="button"
                                    :aria-label="`Modifier le commentaire du ${dateFr(c.date)}`"
                                    @click="modifier(c)"
                                >
                                    ✏️
                                </button>
                                <button
                                    type="button"
                                    :aria-label="`Supprimer le commentaire du ${dateFr(c.date)}`"
                                    @click="supprimer(c)"
                                >
                                    🗑
                                </button>
                            </span>
                        </div>
                        <p class="rida-commentaire__texte">
                            <template v-for="(m, i) in decouperMentions(c.texte)" :key="i">
                                <mark v-if="m.mention" class="rida-mention">{{ m.texte }}</mark>
                                <template v-else>{{ m.texte }}</template>
                            </template>
                        </p>
                        <ul v-if="c.mentions.length" class="rida-commentaire__mentions">
                            <li v-for="m in c.mentions" :key="m.id">
                                <label>
                                    <input
                                        type="checkbox"
                                        :checked="!!m.traitee"
                                        @change="traiter(m.id, ($event.target as HTMLInputElement).checked)"
                                    />
                                    @{{ m.mention }} : traitée
                                </label>
                            </li>
                        </ul>
                    </template>
                </li>
            </ul>
        </section>

        <details
            class="rida-historique"
            :open="historiqueOuvert"
            @toggle="historiqueOuvert = ($event.target as HTMLDetailsElement).open"
        >
            <summary>Historique des modifications ({{ historique.length }})</summary>
            <p class="rida-historique__aide">
                Qui, quand, quoi. Les 5 dernières modifications peuvent être annulées, de la plus récente à la plus
                ancienne.
            </p>
            <ol class="rida-historique__liste">
                <li
                    v-for="h in historique"
                    :key="h.id"
                    :class="{ 'rida-historique__annulee': h.annulee }"
                    :data-action="h.action"
                >
                    <div class="rida-historique__entete">
                        <strong>{{ LIBELLES_ACTIONS[h.action] }}</strong>
                        <span class="rida-historique__qui">{{ h.auteur_nom || 'Auteur inconnu' }}</span>
                        <time>{{ horodatageFr(h.date) }}</time>
                        <span v-if="h.annulee" class="rida-badge">annulée</span>
                    </div>
                    <p v-if="h.detail" class="rida-historique__detail">{{ h.detail }}</p>
                    <ul v-if="h.changements.length">
                        <li v-for="c in h.changements" :key="c.champ">
                            <span class="rida-historique__champ">{{ LIBELLES_CHAMPS[c.champ] ?? c.champ }}</span>
                            <del>{{ valeurHistorique(c.champ, c.avant) }}</del>
                            →
                            <ins>{{ valeurHistorique(c.champ, c.apres) }}</ins>
                        </li>
                    </ul>
                    <button v-if="h.annulable" type="button" class="rida-historique__annuler" @click="annuler(h)">
                        ↶ Annuler cette modification
                    </button>
                </li>
            </ol>
        </details>

        <label class="rida-panneau__champ rida-panneau__prive">
            <span class="rida-badge rida-badge--prive">🔒 Privé</span> Notes internes ANS
            <small>Jamais exportées, ni envoyées par mail ou vers ASANA.</small>
            <textarea
                rows="4"
                :value="ligne.notes_internes_ans"
                @change="emit('enregistrer', 'notes_internes_ans', saisie($event))"
            ></textarea>
        </label>
    </aside>
</template>
