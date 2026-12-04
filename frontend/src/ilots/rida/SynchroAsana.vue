<!-- RIDA › « Mettre à jour ASANA » : aperçu obligatoire avant l'envoi (créations, mises à jour, ignorées, orphelines),
     envoi manuel et jamais automatique, journal des envois. Sens unique : application → ASANA. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiRida, type EntreeJournalAsana, type LigneSynchro, type PorteeAsana, type RapportAsana } from '@/api/rida';
import AppModal from '@/composants/AppModal.vue';
import { dateHeureFr } from './calculs';

const props = defineProps<{
    ridaId: number;
    nom: string;
    /** Lignes affichées à l'écran quand un filtre est actif : proposées comme portée « sélection » */
    lignesAffichees?: number[];
}>();
const emit = defineEmits<{ close: []; erreur: [string]; envoye: [] }>();

const portee = ref<PorteeAsana>('modifiees');
// Écrire aussi le tableau du RIDA dans le brief du projet (onglet Aperçu d'ASANA)
const ecrireBrief = ref(false);
const rapport = ref<RapportAsana | null>(null);
const occupe = ref(false);
const journal = ref<EntreeJournalAsana[]>([]);
const detail = ref<LigneSynchro[] | null>(null);
const detailId = ref<number | null>(null);

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');
const corps = () => ({
    portee: portee.value,
    ...(portee.value === 'selection' ? { lignes: props.lignesAffichees ?? [] } : {})
});
const LIBELLE = { creation: 'Création', maj: 'Mise à jour', ignoree: 'Ignorée' } as const;
const aEnvoyer = computed(() => !!rapport.value && rapport.value.totaux.creees + rapport.value.totaux.maj > 0);
// Raison pour laquelle l'envoi est indisponible (infobulle du bouton grisé et phrase d'aide)
const raisonBlocage = computed(() => {
    if (!rapport.value) return "Lancez d'abord l'aperçu.";
    if (rapport.value.mode === 'envoi') return "Relancez l'aperçu pour envoyer à nouveau.";
    if (!aEnvoyer.value && !ecrireBrief.value)
        return "Rien à envoyer : choisissez « Tout le RIDA » ou cochez l'écriture dans le brief.";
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

const envoyer = () =>
    agir(async () => {
        rapport.value = await apiRida.asanaEnvoyer(props.ridaId, { ...corps(), brief: ecrireBrief.value });
        emit('envoye');
        await chargerJournal();
    });

async function chargerJournal() {
    journal.value = await apiRida.asanaJournal(props.ridaId);
}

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
            <details class="rida-asana__onglet">
                <summary>Afficher les lignes dans un onglet « RIDA » d'ASANA</summary>
                <p>
                    ASANA ne permet pas de créer un onglet par programme : à faire une fois par projet, à la main. Les
                    tâches arrivent dans la section « RIDA », l'onglet les affiche.
                </p>
                <ol>
                    <li>
                        Dans le projet ASANA, cliquer sur <strong>+</strong> à droite des onglets, puis choisir
                        <strong>Liste</strong>.
                    </li>
                    <li>Renommer l'onglet en <strong>RIDA</strong> (clic droit sur l'onglet › Renommer).</li>
                    <li>
                        Replier les autres sections, ou ajouter un filtre <strong>Section</strong> sur « RIDA » : par
                        défaut la liste montre tout le projet.
                    </li>
                    <li>
                        Afficher les colonnes utiles (<strong>Options › Colonnes</strong>) : Type, Statut, Priorité,
                        Thématique, N° RIDA, échéance, assigné.
                    </li>
                </ol>
                <p>Le lien vers l'application figure dans la description du projet (« Lien RIDA : … »).</p>
            </details>
            <label>
                Lignes à envoyer
                <select v-model="portee" @change="changerPortee">
                    <option value="modifiees">Lignes nouvelles ou modifiées depuis la dernière synchro</option>
                    <option value="tout">Tout le RIDA (les lignes inchangées sont ignorées)</option>
                    <option v-if="lignesAffichees" value="selection">
                        Les {{ lignesAffichees.length }} ligne(s) affichées à l'écran (mise à jour forcée)
                    </option>
                </select>
            </label>
            <label class="rida-asana__brief">
                <input v-model="ecrireBrief" type="checkbox" />
                Écrire aussi le tableau du RIDA dans le brief du projet (onglet Aperçu d'ASANA)
            </label>
            <small v-if="ecrireBrief" class="rida-asana__brief-aide">
                Le brief est remplacé sous le titre « Tableau RIDA » ; le reste du brief est conservé. Ne rien écrire
                sous ce titre.
            </small>
            <div class="rida-export__actions">
                <button type="button" :disabled="occupe" @click="apercu">👁 Aperçu</button>
                <button
                    type="button"
                    class="rida-export__action"
                    :disabled="occupe || !!raisonBlocage"
                    :title="raisonBlocage || 'Envoyer vers ASANA'"
                    @click="envoyer"
                >
                    ⬆ Envoyer vers ASANA
                </button>
            </div>
            <small class="rida-asana__etapes">
                <template v-if="raisonBlocage">{{ raisonBlocage }}</template>
                <template v-else>Aperçu prêt : vous pouvez envoyer vers ASANA.</template>
                L'envoi se fait toujours en deux temps : 1. Aperçu (rien n'est écrit), 2. Envoyer vers ASANA.
            </small>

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
                <ul v-if="rapport.avertissements.length" class="rida-asana__avert">
                    <li v-for="a in rapport.avertissements" :key="a">⚠ {{ a }}</li>
                </ul>
                <table class="rida-table" aria-label="Lignes à synchroniser">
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
                            v-for="l in rapport.lignes"
                            :key="l.ligne_id"
                            :class="{ 'rida-asana__ignoree': l.action === 'ignoree' }"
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
                            <th scope="col"></th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="e in journal" :key="e.id">
                            <td>{{ dateHeureFr(e.debut) }}</td>
                            <td>{{ e.auteur_nom }}</td>
                            <td>{{ e.nb_creees }}</td>
                            <td>{{ e.nb_maj }}</td>
                            <td :class="{ 'rida-rouge': e.nb_erreurs }">{{ e.nb_erreurs }}</td>
                            <td>{{ e.nb_orphelines }}</td>
                            <td><button type="button" @click="voirDetail(e)">Détail</button></td>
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
