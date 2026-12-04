<!-- RIDA › fenêtre d'export : archive Excel (un onglet par RIDA) ou mails par chef de projet (aperçu, .eml, copie du
     tableau + ouverture du mail). Rien n'est envoyé par l'application. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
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
const portee = ref<'toutes' | 'filtrees'>(props.lignes ? 'filtrees' : 'toutes');
const themeId = ref<string>(props.themeId ? String(props.themeId) : '');
const themes = ref<ThemeRida[]>([]);
const modeles = ref<ModeleMail[]>([]);
const modeleId = ref('');
const objet = ref('');
const intro = ref('');
const destinataire = ref('');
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
        mails.value = (await apiRida.mails({ ...base(), destinataire: destinataire.value, eml: false })).mails;
        choisi.value = 0;
        if (!mails.value.length) info.value = 'Aucun mail : aucune ligne à diffuser (ou pas de chef de projet).';
    });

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
        await apiRida.mailsZip({ ...base(), destinataire: destinataire.value });
        info.value = 'Archive des brouillons .eml téléchargée.';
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
    <AppModal id="ridaExportModal" :opened="true" title="Exporter" @close="emit('close')">
        <div class="rida-export">
            <p class="rida-export__cible">
                {{ ridas.length }} RIDA :
                {{ ridas.map(r => r.nom).join(', ') }}
            </p>
            <div class="rida-export__onglets" role="tablist">
                <button
                    type="button"
                    role="tab"
                    :aria-selected="onglet === 'excel'"
                    :class="{ active: onglet === 'excel' }"
                    @click="onglet = 'excel'"
                >
                    Archive Excel
                </button>
                <button
                    type="button"
                    role="tab"
                    :aria-selected="onglet === 'mail'"
                    :class="{ active: onglet === 'mail' }"
                    @click="onglet = 'mail'"
                >
                    Mails aux chefs de projet
                </button>
            </div>

            <fieldset class="rida-export__colonnes">
                <legend>Colonnes</legend>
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
                <label>
                    Destinataire (vide : chef de projet du RIDA)
                    <input v-model="destinataire" type="email" placeholder="prenom.nom@exemple.fr" />
                </label>
                <p class="rida-export__aide">
                    Lignes présélectionnées : « À diffuser » et non closes. Un mail par chef de projet.
                </p>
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
                        <iframe
                            sandbox=""
                            title="Aperçu du mail"
                            class="rida-export__cadre"
                            :srcdoc="mailCourant.html"
                        ></iframe>
                        <div class="rida-export__actions">
                            <button
                                type="button"
                                :disabled="occupe || !mailCourant.destinataire"
                                @click="telechargerEml(mailCourant)"
                            >
                                ⬇ Brouillon .eml
                            </button>
                            <button
                                type="button"
                                :disabled="occupe || !mailCourant.destinataire"
                                @click="copierEtOuvrir(mailCourant)"
                            >
                                📋 Copier le tableau + ouvrir le mail
                            </button>
                        </div>
                    </div>
                </div>
            </template>
            <p v-if="info" class="rida-export__info" role="status">{{ info }}</p>
        </div>
    </AppModal>
</template>
