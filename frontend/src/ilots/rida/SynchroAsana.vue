<!-- RIDA › « Mettre à jour ASANA » : aperçu obligatoire avant l'envoi (créations, mises à jour, ignorées, orphelines),
     envoi manuel et jamais automatique, journal des envois. Sens unique : application → ASANA. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
    apiRida,
    type EntreeJournalAsana,
    type LigneSynchro,
    type PorteeAsana,
    type ProgressionAsana,
    type RapportAsana
} from '@/api/rida';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';
import { horodatageFr } from './calculs';

const props = defineProps<{
    ridaId: number;
    nom: string;
    /** Lignes affichées à l'écran quand un filtre est actif : proposées comme portée « sélection » */
    lignesAffichees?: number[];
}>();
const emit = defineEmits<{ close: []; erreur: [string]; envoye: [] }>();

const portee = ref<PorteeAsana>('modifiees');
// Contenu publié : le tableau seul (défaut), le tableau et les tâches, ou les tâches seules
const contenu = ref<'tableau' | 'mixte' | 'taches'>('tableau');
// Tableau dans le brief du projet (onglet Aperçu d'ASANA) et classeur Excel en pièce jointe (onglet Connaissances)
const ecrireBrief = ref(true);
const pieceJointe = ref(true);
const avecTableau = computed(() => contenu.value !== 'taches');
const avecTaches = computed(() => contenu.value !== 'tableau');
// Envoi en cours : avancement lu sur le serveur, affiché dans un panneau animé
const progression = ref<ProgressionAsana | null>(null);
const envoiEnCours = ref(false);
let minuteur: ReturnType<typeof setInterval> | undefined;
const rapport = ref<RapportAsana | null>(null);
const occupe = ref(false);
const journal = ref<EntreeJournalAsana[]>([]);
const detail = ref<LigneSynchro[] | null>(null);
const detailId = ref<number | null>(null);

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');
const porteeEnvoi = computed<PorteeAsana>(() => (avecTaches.value ? portee.value : 'tout'));
const corps = () => ({
    portee: porteeEnvoi.value,
    ...(porteeEnvoi.value === 'selection' ? { lignes: props.lignesAffichees ?? [] } : {})
});
const LIBELLE = { creation: 'Création', maj: 'Mise à jour', ignoree: 'Ignorée' } as const;
const aEnvoyer = computed(() => !!rapport.value && rapport.value.totaux.creees + rapport.value.totaux.maj > 0);
// Raison pour laquelle l'envoi est indisponible (infobulle du bouton grisé et phrase d'aide)
const raisonBlocage = computed(() => {
    const tableau = avecTableau.value && (ecrireBrief.value || pieceJointe.value);
    if (!avecTaches.value)
        return tableau ? '' : "Cochez le brief du projet ou la pièce jointe Excel : rien d'autre n'est publié.";
    if (!rapport.value) return "Lancez d'abord l'aperçu des tâches.";
    if (rapport.value.mode === 'envoi') return "Relancez l'aperçu pour envoyer à nouveau.";
    if (!aEnvoyer.value && !tableau)
        return 'Rien à envoyer : choisissez « Tout le RIDA » ou cochez le tableau (brief ou pièce jointe).';
    return '';
});

async function agir(action: () => Promise<void>) {
    occupe.value = true;
    try {
        await action();
    } catch (e) {
        emit('erreur', message(e));
    } finally {
        occupe.value = false;
    }
}

const apercu = () =>
    agir(async () => {
        rapport.value = await apiRida.asanaApercu(props.ridaId, corps());
    });

function suivre() {
    minuteur = setInterval(() => {
        void apiRida
            .asanaProgression(props.ridaId)
            .then(p => {
                if (p) progression.value = p;
            })
            .catch(() => undefined);
    }, 600);
}
const arreterSuivi = () => {
    if (minuteur) clearInterval(minuteur);
    minuteur = undefined;
};
onBeforeUnmount(arreterSuivi);

const envoyer = () =>
    agir(async () => {
        rapport.value = null;
        progression.value = { etape: 'Connexion à ASANA', total: 0, faites: 0, derniere: '' };
        envoiEnCours.value = true;
        suivre();
        try {
            // Durée minimale d'affichage : un envoi très court montre quand même l'animation
            const [resultat] = await Promise.all([
                apiRida.asanaEnvoyer(props.ridaId, {
                    ...corps(),
                    taches: avecTaches.value,
                    brief: avecTableau.value && ecrireBrief.value,
                    piece_jointe: avecTableau.value && pieceJointe.value
                }),
                new Promise(r => setTimeout(r, 1500))
            ]);
            rapport.value = resultat;
        } finally {
            arreterSuivi();
            envoiEnCours.value = false;
            progression.value = null;
        }
        emit('envoye');
        await chargerJournal();
    });
const pourcent = computed(() => {
    const p = progression.value;
    return p && p.total > 0 ? Math.round((p.faites / p.total) * 100) : 0;
});

async function chargerJournal() {
    journal.value = await apiRida.asanaJournal(props.ridaId);
}

const confirmer = useConfirmation();

/** Efface une entrée du journal, ou tout l'historique ; les tâches déjà créées dans ASANA ne sont pas touchées */
const effacerJournal = (e?: EntreeJournalAsana) =>
    agir(async () => {
        const question = e
            ? `Effacer cette entrée du journal (${horodatageFr(e.debut)}) ?`
            : `Effacer tout l'historique des synchronisations (${journal.value.length} entrée(s)) ? Les tâches déjà créées dans ASANA ne sont pas touchées.`;
        if (!(await confirmer(question, 'Effacer'))) return;
        await apiRida.asanaSupprimerJournal(props.ridaId, e?.id);
        detail.value = null;
        detailId.value = null;
        await chargerJournal();
        emit('envoye');
    });

async function voirDetail(e: EntreeJournalAsana) {
    await agir(async () => {
        detail.value = (await apiRida.asanaJournalDetail(props.ridaId, e.id)).detail.lignes ?? [];
        detailId.value = e.id;
    });
}

const changerPortee = () => {
    rapport.value = null;
};

onMounted(() => void chargerJournal().catch(e => emit('erreur', message(e))));
</script>

<template>
    <AppModal id="ridaAsanaModal" :opened="true" title="Mettre à jour ASANA" @close="emit('close')">
        <div class="rida-asana">
            <p class="rida-asana__aide">
                {{ nom }} → section « RIDA » du projet ASANA. Envoi manuel, sens unique : rien n'est lu depuis ASANA, et
                une ligne supprimée ici n'est pas supprimée là-bas. Les notes internes ANS ne sont jamais envoyées.
            </p>
            <label>
                Contenu à publier
                <select v-model="contenu" @change="changerPortee">
                    <option value="tableau">Le tableau du RIDA seul (brief et pièce jointe, aucune tâche)</option>
                    <option value="mixte">Le tableau et une tâche par ligne (section « RIDA »)</option>
                    <option value="taches">Les tâches seules (une tâche par ligne)</option>
                </select>
            </label>
            <template v-if="avecTableau">
                <label class="rida-asana__brief">
                    <input v-model="ecrireBrief" type="checkbox" />
                    Écrire le tableau dans le brief du projet (onglet Aperçu d'ASANA)
                </label>
                <label class="rida-asana__brief">
                    <input v-model="pieceJointe" type="checkbox" />
                    Joindre le classeur Excel du RIDA au projet (onglet Connaissances d'ASANA)
                </label>
                <small class="rida-asana__brief-aide">
                    Le brief est remplacé sous le titre « Tableau RIDA » ; le reste du brief est conservé. Ne rien
                    écrire sous ce titre. Le classeur remplace la version précédente.
                </small>
            </template>
            <label v-if="avecTaches">
                Lignes à envoyer
                <select v-model="portee" @change="changerPortee">
                    <option value="modifiees">Lignes nouvelles ou modifiées depuis la dernière synchro</option>
                    <option value="tout">Tout le RIDA (les lignes inchangées sont ignorées)</option>
                    <option v-if="lignesAffichees" value="selection">
                        Les {{ lignesAffichees.length }} ligne(s) affichées à l'écran (mise à jour forcée)
                    </option>
                </select>
            </label>
            <div class="rida-export__actions">
                <button v-if="avecTaches" type="button" :disabled="occupe" @click="apercu">👁 Aperçu</button>
                <button
                    type="button"
                    class="rida-export__action"
                    :disabled="occupe || !!raisonBlocage"
                    :title="raisonBlocage || 'Envoyer vers ASANA'"
                    @click="envoyer"
                >
                    <img class="rida-logo-asana" src="/img/asana-logo.png" alt="" aria-hidden="true" /> Envoyer vers
                    ASANA
                </button>
            </div>
            <small class="rida-asana__etapes">
                <template v-if="raisonBlocage">{{ raisonBlocage }}</template>
                <template v-else>Prêt : vous pouvez envoyer vers ASANA.</template>
                <template v-if="avecTaches">
                    L'envoi des tâches se fait en deux temps : 1. Aperçu (rien n'est écrit), 2. Envoyer vers ASANA.
                </template>
            </small>

            <section v-if="envoiEnCours && progression" class="rida-asana__envoi" role="status" aria-live="polite">
                <div class="rida-asana__envoi-titre">
                    <span class="rida-asana__plume" aria-hidden="true">✎</span>
                    <strong>Écriture dans ASANA…</strong>
                </div>
                <div
                    class="rida-asana__barre"
                    :class="{ 'rida-asana__barre--indeterminee': progression.total === 0 }"
                    role="progressbar"
                    :aria-valuenow="pourcent"
                    aria-valuemin="0"
                    aria-valuemax="100"
                >
                    <div class="rida-asana__barre-remplie" :style="{ width: `${pourcent}%` }"></div>
                </div>
                <p class="rida-asana__envoi-etape">
                    {{ progression.etape }}<span class="rida-asana__points" aria-hidden="true"></span>
                    <template v-if="progression.total > 0">
                        · {{ progression.faites }} / {{ progression.total }}</template
                    >
                </p>
                <p v-if="progression.derniere" class="rida-asana__envoi-derniere">
                    Dernière écrite : <em :key="progression.derniere">{{ progression.derniere }}</em>
                </p>
            </section>

            <section v-if="rapport" class="rida-asana__rapport" aria-live="polite">
                <h4>{{ rapport.mode === 'apercu' ? 'Aperçu (rien n’a été envoyé)' : 'Résultat de l’envoi' }}</h4>
                <p>
                    <strong>{{ rapport.totaux.creees }}</strong> création(s) ·
                    <strong>{{ rapport.totaux.maj }}</strong> mise(s) à jour ·
                    <strong>{{ rapport.totaux.ignorees }}</strong> ignorée(s) ·
                    <strong :class="{ 'rida-rouge': rapport.totaux.erreurs }">{{ rapport.totaux.erreurs }}</strong>
                    erreur(s) · {{ rapport.totaux.commentaires }} commentaire(s)
                    <template v-if="rapport.section === 'a_creer'"> · la section « RIDA » sera créée</template>
                    <template v-else-if="rapport.section === 'creee'"> · section « RIDA » créée</template>
                </p>
                <p v-if="rapport.brief" role="status">
                    <template v-if="rapport.brief.etat === 'tableau'"
                        >✅ Tableau écrit dans le brief du projet.</template
                    >
                    <template v-else-if="rapport.brief.etat === 'liste'">
                        ✅ Écrit dans le brief sous forme de liste (ASANA a refusé la table).
                    </template>
                    <template v-else-if="rapport.brief.etat === 'texte'">
                        ✅ Écrit dans le brief sous forme de lignes de texte (ASANA a refusé table et liste).
                    </template>
                    <template v-else>
                        <span class="rida-rouge">⚠ Brief non mis à jour : {{ rapport.brief.message }}</span>
                    </template>
                </p>
                <p v-if="rapport.piece_jointe" role="status">
                    <template v-if="rapport.piece_jointe.etat === 'ok'">
                        ✅ Classeur « {{ rapport.piece_jointe.nom }} » joint au projet (onglet Connaissances).
                    </template>
                    <span v-else class="rida-rouge"
                        >⚠ Pièce jointe non envoyée : {{ rapport.piece_jointe.message }}</span
                    >
                </p>
                <ul v-if="rapport.avertissements.length" class="rida-asana__avert">
                    <li v-for="a in rapport.avertissements" :key="a">⚠ {{ a }}</li>
                </ul>
                <table v-if="avecTaches" class="rida-table" aria-label="Lignes à synchroniser">
                    <thead>
                        <tr>
                            <th scope="col">N°</th>
                            <th scope="col">Tâche</th>
                            <th scope="col">Action</th>
                            <th scope="col">Commentaires</th>
                            <th scope="col">Détail</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="(l, i) in rapport.lignes"
                            :key="l.ligne_id"
                            :class="{
                                'rida-asana__ignoree': l.action === 'ignoree',
                                'rida-asana__ecrite': rapport.mode === 'envoi'
                            }"
                            :style="{ animationDelay: `${Math.min(i, 30) * 45}ms` }"
                        >
                            <td>{{ l.numero }}</td>
                            <td>{{ l.titre }}</td>
                            <td>{{ LIBELLE[l.action] }}</td>
                            <td>{{ l.commentaires }}</td>
                            <td>
                                <span v-if="l.resultat === 'ok'">✅</span>
                                <span v-else-if="l.resultat === 'erreur'" class="rida-rouge">❌ {{ l.message }}</span>
                                <template v-if="l.raison"> {{ l.raison }}</template>
                            </td>
                        </tr>
                        <tr v-if="!rapport.lignes.length">
                            <td colspan="5" class="rida-vide">Aucune ligne.</td>
                        </tr>
                    </tbody>
                </table>
                <div v-if="rapport.orphelines.length">
                    <h4>Tâches ASANA sans ligne dans le RIDA ({{ rapport.orphelines.length }})</h4>
                    <small>Signalées seulement : elles ne sont pas supprimées dans ASANA.</small>
                    <ul>
                        <li v-for="o in rapport.orphelines" :key="o.gid">{{ o.nom }}</li>
                    </ul>
                </div>
            </section>

            <details class="rida-asana__journal">
                <summary>Journal des synchronisations ({{ journal.length }})</summary>
                <table class="rida-table" aria-label="Journal des synchronisations">
                    <thead>
                        <tr>
                            <th scope="col">Date</th>
                            <th scope="col">Par</th>
                            <th scope="col">Créées</th>
                            <th scope="col">Mises à jour</th>
                            <th scope="col">Erreurs</th>
                            <th scope="col">Orphelines</th>
                            <th scope="col" class="rida-asana__colonne-actions">
                                <button
                                    type="button"
                                    class="rida-actions__suppression"
                                    :disabled="occupe || !journal.length"
                                    aria-label="Effacer tout l'historique"
                                    title="Effacer tout l'historique"
                                    @click="effacerJournal()"
                                >
                                    🗑
                                </button>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="e in journal" :key="e.id">
                            <td>{{ horodatageFr(e.debut) }}</td>
                            <td>{{ e.auteur_nom }}</td>
                            <td>{{ e.nb_creees }}</td>
                            <td>{{ e.nb_maj }}</td>
                            <td :class="{ 'rida-rouge': e.nb_erreurs }">{{ e.nb_erreurs }}</td>
                            <td>{{ e.nb_orphelines }}</td>
                            <td class="rida-asana__colonne-actions">
                                <button type="button" @click="voirDetail(e)">Détail</button>
                                <button
                                    type="button"
                                    class="rida-actions__suppression"
                                    :disabled="occupe"
                                    :aria-label="`Effacer l'entrée du ${horodatageFr(e.debut)}`"
                                    title="Effacer cette entrée"
                                    @click="effacerJournal(e)"
                                >
                                    🗑
                                </button>
                            </td>
                        </tr>
                        <tr v-if="!journal.length">
                            <td colspan="7" class="rida-vide">Aucun envoi pour l'instant.</td>
                        </tr>
                    </tbody>
                </table>
                <ul v-if="detail" :aria-label="`Détail de l'envoi ${detailId}`">
                    <li v-for="l in detail" :key="l.ligne_id">
                        n° {{ l.numero }} · {{ LIBELLE[l.action] }} ·
                        <span :class="{ 'rida-rouge': l.resultat === 'erreur' }">{{
                            l.resultat === 'ok' ? 'réussi' : (l.message ?? l.resultat)
                        }}</span>
                    </li>
                </ul>
            </details>
        </div>
    </AppModal>
</template>
