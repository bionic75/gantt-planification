<!-- RIDA › fenêtre d'export : archive Excel (un onglet par RIDA) ou envoi des mails aux chefs de projet (aperçu,
     destinataires multiples, confirmation puis mise en file d'envoi ; brouillons .eml possibles). -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
    apiRida,
    enregistrerFichier,
    type CleExport,
    type DemandeExport,
    type DemandeMail,
    type MailRida,
    type ModeleMail,
    type ThemeRida
} from '@/api/rida';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';
import { questionEnvoi } from '@/outils/courriels';
import ChampDestinataires from './ChampDestinataires.vue';
import { suivreEnvoiMail } from './suiviEnvoiMail';
import {
    colonnesInitiales,
    COLONNES_EXPORT,
    copierTableau,
    demandeMail,
    emlVersBlob,
    lienMailto,
    nomEml
} from './exports';

const props = defineProps<{
    ridas: Array<{ id: number; nom: string }>;
    /** Lignes retenues (filtre à l'écran) par RIDA ; absent : tout le RIDA */
    lignes?: Record<number, number[]>;
    /** Colonnes visibles à l'écran, cochées au départ */
    visibles?: string[];
    themeId?: number | null;
    ongletInitial?: 'excel' | 'mail';
}>();
const emit = defineEmits<{ close: []; erreur: [string] }>();

const onglet = ref<'excel' | 'mail'>(props.ongletInitial ?? 'excel');
const colonnes = ref<CleExport[]>(colonnesInitiales(props.visibles));
const inclureNotes = ref(false);
const inclureCloses = ref(false);
const portee = ref<'toutes' | 'filtrees'>(props.lignes ? 'filtrees' : 'toutes');
const themeId = ref<string>(props.themeId ? String(props.themeId) : '');
const themes = ref<ThemeRida[]>([]);
const modeles = ref<ModeleMail[]>([]);
const modeleId = ref('');
const objet = ref('');
const intro = ref('');
const adresses = ref<string[]>([]);
const premiereAdresse = computed(() => adresses.value[0] ?? '');
const confirmer = useConfirmation();
const mails = ref<MailRida[]>([]);
const choisi = ref(0);
const occupe = ref(false);
const info = ref('');

const themesAffiches = computed(() =>
    themes.value.filter(t => t.usage === 'tous' || t.usage === (onglet.value === 'excel' ? 'excel' : 'mail'))
);
const mailCourant = computed(() => mails.value[choisi.value] ?? null);
const ridaIds = computed(() => props.ridas.map(r => r.id));

const message = (e: unknown) => (e instanceof Error ? e.message : 'Export impossible');

/** Corps commun aux demandes : colonnes, thème, notes, lignes (sauf « tout le RIDA ») */
function demandeExcel(): DemandeExport {
    return {
        rida_ids: ridaIds.value,
        colonnes: colonnes.value.filter(c => inclureNotes.value || c !== 'notes_internes_ans'),
        inclure_notes: inclureNotes.value,
        ...(themeId.value ? { theme_id: Number(themeId.value) } : {}),
        ...(props.lignes && portee.value === 'filtrees' ? { lignes: props.lignes } : {})
    };
}

const base = (): DemandeMail => ({
    ...demandeExcel(),
    ...(inclureCloses.value ? { inclure_closes: true } : {}),
    ...(modeleId.value ? { modele_id: Number(modeleId.value) } : {}),
    ...(objet.value.trim() ? { objet: objet.value } : {}),
    ...(intro.value.trim() ? { intro: intro.value } : {})
});

async function envelopper(action: () => Promise<void>) {
    occupe.value = true;
    info.value = '';
    try {
        await action();
    } catch (e) {
        emit('erreur', message(e));
    } finally {
        occupe.value = false;
    }
}

const exporterExcel = () =>
    envelopper(async () => {
        await apiRida.exporterExcel(demandeExcel());
        info.value = 'Classeur téléchargé.';
    });

const apercu = () =>
    envelopper(async () => {
        mails.value = (await apiRida.mails({ ...base(), destinataire: premiereAdresse.value, eml: false })).mails;
        choisi.value = 0;
        perime.value = false;
        if (!mails.value.length) info.value = 'Aucun mail : aucune ligne à diffuser (ou pas de chef de projet).';
    });

// Options modifiées après l'aperçu : il est recalculé, sinon « Copier le tableau » reprendrait l'ancien contenu
const perime = ref(false);
let minuterie: ReturnType<typeof setTimeout> | undefined;
watch(
    () => JSON.stringify([base(), premiereAdresse.value]),
    () => {
        if (!mails.value.length) return;
        perime.value = true;
        clearTimeout(minuterie);
        minuterie = setTimeout(() => void apercu(), 400);
    }
);
onBeforeUnmount(() => clearTimeout(minuterie));

/** Un mail à la fois : le serveur reconstruit le message avec le destinataire saisi dans l'aperçu */
async function messageEml(m: MailRida) {
    const r = await apiRida.mails({ ...demandeMail(base(), m.rida_ids, m.destinataire), eml: true });
    const eml = r.mails[0]?.eml;
    if (!eml) throw new Error('Message non généré');
    return eml;
}

const telechargerEml = (m: MailRida) =>
    envelopper(async () => {
        enregistrerFichier(emlVersBlob(await messageEml(m)), nomEml(m.rida_noms, m.chef_projet));
        info.value = 'Brouillon .eml téléchargé : double-clic pour l’ouvrir dans le logiciel de messagerie.';
    });

const copierEtOuvrir = (m: MailRida) =>
    envelopper(async () => {
        const ok = await copierTableau(m.html, m.texte);
        info.value = ok
            ? 'Tableau copié : collez-le dans le corps du mail (Ctrl/Cmd + V).'
            : 'Copie refusée par le navigateur : utilisez le .eml.';
        window.location.href = lienMailto(m.destinataire, m.objet);
    });

const telechargerZip = () =>
    envelopper(async () => {
        await apiRida.mailsZip({ ...base(), destinataire: premiereAdresse.value });
        info.value = 'Archive des brouillons .eml téléchargée.';
    });

/** Confirmation, mise en file d'envoi par le serveur, fermeture de la fenêtre, puis suivi de l'envoi en bas de page */
const envoyer = () =>
    envelopper(async () => {
        const sujet = objet.value.trim() || undefined;
        const question = adresses.value.length
            ? questionEnvoi(adresses.value, sujet)
            : `${sujet ? `Un courriel « ${sujet} »` : 'Un courriel'} sera envoyé au chef de projet de chaque RIDA.`;
        if (!(await confirmer(question, 'Envoyer', { danger: false }))) return;
        const bilan = await apiRida.envoyerMails({ ...base(), destinataires: adresses.value });
        const remarque = bilan.sansDestinataire.length
            ? `Sans destinataire (aucun e-mail de chef de projet) : ${bilan.sansDestinataire.join(' ; ')}.`
            : '';
        suivreEnvoiMail(bilan.batchId, bilan.enqueued, bilan.destinataires, remarque);
        emit('close');
    });

function appliquerModele() {
    const m = modeles.value.find(x => x.id === Number(modeleId.value));
    objet.value = m?.objet ?? '';
    intro.value = m?.intro ?? '';
}

onMounted(async () => {
    try {
        const [t, m] = await Promise.all([apiRida.themes(), apiRida.modelesMail()]);
        themes.value = t.themes;
        modeles.value = m;
        const defaut = m.find(x => x.defaut) ?? m[0];
        if (defaut) {
            modeleId.value = String(defaut.id);
            appliquerModele();
        }
    } catch (e) {
        emit('erreur', message(e));
    }
});
</script>

<template>
    <AppModal
        id="ridaExportModal"
        :opened="true"
        :title="onglet === 'excel' ? 'Exporter en Excel' : 'Envoyer par mail'"
        @close="emit('close')"
    >
        <div class="rida-export">
            <p class="rida-export__cible">
                {{ ridas.length }} RIDA :
                {{ ridas.map(r => r.nom).join(', ') }}
            </p>
            <fieldset class="rida-export__colonnes">
                <legend>{{ onglet === 'mail' ? 'Colonnes à afficher dans le mail' : 'Colonnes' }}</legend>
                <label v-for="c in COLONNES_EXPORT" :key="c.cle">
                    <input
                        v-model="colonnes"
                        type="checkbox"
                        :value="c.cle"
                        :disabled="c.cle === 'notes_internes_ans' && !inclureNotes"
                    />
                    {{ c.titre }}
                </label>
            </fieldset>
            <label class="rida-export__notes">
                <input v-model="inclureNotes" type="checkbox" />
                Inclure les notes internes ANS
                <small v-if="inclureNotes" class="rida-rouge">⚠ Contenu privé : à ne pas transmettre au SAMU.</small>
            </label>

            <label v-if="lignes">
                Lignes
                <select v-model="portee">
                    <option value="filtrees">Celles affichées à l'écran (filtre appliqué)</option>
                    <option value="toutes">Tout le RIDA</option>
                </select>
            </label>
            <label>
                Thème
                <select v-model="themeId">
                    <option value="">Automatique (thème du RIDA, sinon par défaut)</option>
                    <option v-for="t in themesAffiches" :key="t.id" :value="t.id">{{ t.nom }}</option>
                </select>
            </label>

            <template v-if="onglet === 'excel'">
                <p class="rida-export__aide">
                    Un onglet par RIDA, mise en forme du thème, règles conditionnelles, filtres automatiques et volets
                    figés.
                </p>
                <button type="button" class="rida-export__action" :disabled="occupe" @click="exporterExcel">
                    ⬇ Télécharger le classeur
                </button>
            </template>

            <template v-else>
                <label>
                    Modèle de mail
                    <select v-model="modeleId" @change="appliquerModele">
                        <option v-for="m in modeles" :key="m.id" :value="m.id">{{ m.nom }}</option>
                    </select>
                </label>
                <label>
                    Objet
                    <input v-model="objet" placeholder="{samu} : points ouverts au {date}" />
                </label>
                <label>
                    Introduction
                    <textarea v-model="intro" rows="3"></textarea>
                </label>
                <small>Variables : {samu} {chef_projet} {date} {nb_actions}</small>
                <label class="rida-export__notes">
                    <input v-model="inclureCloses" type="checkbox" />
                    Inclure les lignes closes ou annulées
                </label>
                <ChampDestinataires v-model="adresses" libelle="Destinataire(s)" />
                <div class="rida-export__actions">
                    <button type="button" :disabled="occupe" @click="apercu">👁 Aperçu</button>
                    <button type="button" :disabled="occupe || !mails.length" @click="telechargerZip">
                        ⬇ Tous les .eml (zip)
                    </button>
                </div>

                <div v-if="mails.length" class="rida-export__mails">
                    <ul class="rida-export__liste">
                        <li v-for="(m, i) in mails" :key="i">
                            <button type="button" :class="{ active: i === choisi }" @click="choisi = i">
                                {{ m.chef_projet || 'Sans chef de projet' }}
                                <small>{{ m.rida_noms.join(', ') }} · {{ m.nb_lignes }} ligne(s)</small>
                            </button>
                        </li>
                    </ul>
                    <div v-if="mailCourant" class="rida-export__apercu">
                        <label>
                            À
                            <input v-model="mailCourant.destinataire" type="email" aria-label="Destinataire du mail" />
                        </label>
                        <p><strong>Objet :</strong> {{ mailCourant.objet }}</p>
                        <p v-if="mailCourant.nb_closes_ecartees" class="rida-rouge" role="status">
                            {{ mailCourant.nb_closes_ecartees }} ligne(s) cochée(s) « Dif. » non reprise(s) car close(s)
                            ou annulée(s) : cochez « Inclure les lignes closes ou annulées » pour les ajouter.
                        </p>
                        <iframe
                            sandbox=""
                            title="Aperçu du mail"
                            class="rida-export__cadre"
                            :srcdoc="mailCourant.html"
                        ></iframe>
                        <div class="rida-export__actions">
                            <button
                                type="button"
                                :disabled="occupe || perime || !mailCourant.destinataire"
                                @click="telechargerEml(mailCourant)"
                            >
                                ⬇ Brouillon .eml
                            </button>
                            <button
                                type="button"
                                :disabled="occupe || perime || !mailCourant.destinataire"
                                @click="copierEtOuvrir(mailCourant)"
                            >
                                📋 Copier le tableau + ouvrir le mail
                            </button>
                        </div>
                    </div>
                </div>
            </template>
            <p v-if="info" class="rida-export__info" role="status">{{ info }}</p>
            <div v-if="onglet === 'mail'" class="rida-export__pied">
                <button type="button" class="rida-export__action" :disabled="occupe" @click="envoyer">
                    ✉ Mails au(x) chef(s) de projet
                </button>
            </div>
        </div>
    </AppModal>
</template>
