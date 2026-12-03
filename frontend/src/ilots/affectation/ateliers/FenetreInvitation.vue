<!-- Invitation à un atelier planifié : organisateur, destinataires (repris pour ce SAMU), lien Teams, horaire, objet,
     message ; envoi d'un courriel avec invitation (.ics). Invitation déjà envoyée : lecture seule, « Replanifier »
     (mise à jour du rendez-vous) ou « Annuler le rendez-vous » -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { apiAteliers, type Envoi, type JalonSimule, type UtilisateurAteliers } from '@/api/ateliers';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';
import { messageEnvoi, questionEnvoi } from '@/outils/courriels';
import { dateCourte, dateLongue, nomPersonne, objetCourriel, uneHeureApres, type Pastille } from './ateliers';
import IconeAtelier from './IconeAtelier.vue';
import SaisieDestinataires from './SaisieDestinataires.vue';

const props = defineProps<{
    retroplanningId: number;
    ligne: JalonSimule;
    samu: string;
    /** Heure retenue pour l'atelier ; vide : journée entière */
    heure: string;
    teams: string;
    utilisateurs: UtilisateurAteliers[];
    destinataires: Pastille[];
    /** Destinataires repris (rétroplanning ou dernier sondage) */
    repris: boolean;
    organisateur: number | null;
    /** Invitation en cours : la fenêtre s'ouvre en lecture seule */
    envoye?: Envoi;
}>();
const emit = defineEmits<{
    fermer: [];
    envoi: [];
    envoye: [bilan: string, alerte?: string];
    erreur: [message: string];
}>();

const choixOrganisateur = ref('');
const choisies = ref<Pastille[]>([]);
const lienTeams = ref('');
const jour = ref('');
const debut = ref('');
const fin = ref('');
const objet = ref('');
const message = ref('');
const motAnnulation = ref('');
const envoi = ref(false);
const etape = ref<'lecture' | 'saisie' | 'annulation'>('saisie');

/** Valeurs de l'ouverture : l'invitation envoyée, sinon les propositions pour ce SAMU */
function reinitialiser() {
    const e = props.envoye;
    const orga = e ? e.organisateur_id : props.organisateur;
    choixOrganisateur.value = orga ? String(orga) : '';
    choisies.value = [...props.destinataires];
    lienTeams.value = e ? e.teams : props.teams;
    jour.value = e?.jour ?? '';
    debut.value = e?.heure ?? '';
    fin.value = e ? (e.heure_fin ?? '') : props.heure ? uneHeureApres(props.heure) : '';
    objet.value = e ? e.subject : objetCourriel(props.samu, props.ligne);
    message.value = e?.message ?? '';
    motAnnulation.value = '';
    etape.value = e ? 'lecture' : 'saisie';
}
reinitialiser();

watch(debut, d => {
    if (d && fin.value <= d) fin.value = uneHeureApres(d);
});

const replanification = computed(() => !!props.envoye && etape.value === 'saisie');
const jourAffiche = computed(() => (props.envoye ? props.envoye.jour : props.ligne.planifiee));
const heureAffichee = computed(() => (props.envoye ? props.envoye.heure : props.heure));

const confirmer = useConfirmation();
const bilan = (n: number) => messageEnvoi({ envoyes: n, total: n }).texte;

/** Appel au serveur, fenêtre bloquée pendant l'envoi des courriels */
async function transmettre(action: () => Promise<[bilan: string, alerte?: string]>) {
    envoi.value = true;
    emit('envoi');
    try {
        emit('envoye', ...(await action()));
    } catch (e) {
        envoi.value = false;
        emit('erreur', (e as Error).message);
    }
}

async function envoyer() {
    if (!choisies.value.length) {
        emit('erreur', 'Choisissez au moins un destinataire.');
        return;
    }
    if (replanification.value && !jour.value) {
        emit('erreur', 'Renseignez la date du rendez-vous.');
        return;
    }
    const question = questionEnvoi(
        choisies.value.map(p => p.label),
        objet.value
    );
    if (!(await confirmer(question, 'Envoyer', { danger: false }))) return;
    const corps = {
        userIds: choisies.value.filter(p => p.uid).map(p => p.uid!),
        emails: choisies.value.filter(p => !p.uid).map(p => p.email),
        organisateur_id: Number(choixOrganisateur.value) || null,
        teams: lienTeams.value,
        subject: objet.value,
        message: message.value
    };
    void transmettre(async () => {
        if (!props.envoye) {
            const r = await apiAteliers.inviter(props.retroplanningId, props.ligne.key, {
                ...corps,
                heure_fin: props.heure ? fin.value : null
            });
            return [`Invitation envoyée. ${bilan(r.sent)}`];
        }
        const r = await apiAteliers.replanifier(props.retroplanningId, props.ligne.key, {
            ...corps,
            jour: jour.value,
            heure: debut.value,
            heure_fin: debut.value ? fin.value : null
        });
        return [
            `Atelier replanifié. ${bilan(r.sent)}`,
            r.nonPrevenus.length
                ? `Annulation non envoyée, à prévenir vous-même : ${r.nonPrevenus.join(', ')}`
                : undefined
        ];
    });
}

async function annulerRendezVous() {
    const prevenus = (props.envoye?.userIds.length ?? 0) + (props.envoye?.emails.length ?? 0);
    if (!(await confirmer(questionEnvoi(prevenus, 'Annulation du rendez-vous'), 'Envoyer', { danger: false }))) return;
    void transmettre(async () => {
        const r = await apiAteliers.annulerInvitation(props.retroplanningId, props.ligne.key, motAnnulation.value);
        return [`Rendez-vous annulé. ${bilan(r.sent)}`];
    });
}
</script>

<template>
    <AppModal
        id="atMailModal"
        opened
        :title="`Invitation — ${ligne.jalon} · ${samu}`"
        class="at-fenetre"
        @close="emit('fermer')"
    >
        <p class="aff-muted at-fenetre__resume">
            {{ ligne.contenu }}<br /><b
                >{{ dateLongue(jourAffiche)
                }}{{ heureAffichee ? ` à ${heureAffichee}` : ' (journée entière : aucune heure retenue)' }}</b
            >
        </p>
        <p v-if="envoye" class="at-fenetre__etat">
            Invitation envoyée le {{ dateCourte(envoye.sent_at.slice(0, 10)) }}.
            <template v-if="envoye.ancien">
                Envoyée avant la mise à jour de l’application : destinataires et horaire à vérifier, ils sont repris du
                rétroplanning.
            </template>
        </p>
        <fieldset class="at-fenetre__champs" :disabled="etape !== 'saisie' || envoi">
            <label for="atMailOrg">Identité (organisateur)</label>
            <select id="atMailOrg" v-model="choixOrganisateur" class="at-fenetre__liste">
                <option value="">— Choisir —</option>
                <option v-for="u in utilisateurs" :key="u.id" :value="String(u.id)">{{ nomPersonne(u) }}</option>
            </select>
            <p v-if="etape === 'saisie'" class="aff-muted at-fenetre__precision">
                L’organisateur reçoit une copie de l’invitation.
            </p>
            <label
                >Destinataires
                <span v-if="!envoye" class="aff-muted at-fenetre__precision">{{
                    repris ? '(repris pour ce SAMU, modifiables)' : '(nom ou adresse e-mail)'
                }}</span></label
            >
            <SaisieDestinataires
                id="atMailTo"
                v-model="choisies"
                :utilisateurs="utilisateurs"
                :lecture-seule="etape !== 'saisie'"
                libre
                indication="Nom ou adresse e-mail…"
            />
            <label for="atMailTeams"
                >Lien de la réunion Teams
                <span v-if="!envoye" class="aff-muted at-fenetre__precision">{{
                    props.teams
                        ? '(repris de ce SAMU, modifiable)'
                        : '(à renseigner une fois : proposé pour les autres ateliers de ce SAMU)'
                }}</span></label
            >
            <input
                id="atMailTeams"
                v-model="lienTeams"
                type="text"
                placeholder="https://teams.microsoft.com/l/meetup-join/…"
            />
            <p v-if="etape === 'saisie'" class="aff-muted at-fenetre__precision">
                À régler dans Teams (Options de réunion) avant l’envoi : enregistrement et transcription automatiques,
                co-organisateurs, accès sans salle d’attente. Un rappel est ajouté à l’invitation.
            </p>
            <template v-if="envoye">
                <label for="atMailDay">Date de l’atelier</label>
                <input id="atMailDay" v-model="jour" type="date" class="at-fenetre__heure" />
                <label for="atMailStart">Début (vide : journée entière)</label>
                <input id="atMailStart" v-model="debut" type="time" class="at-fenetre__heure" />
            </template>
            <template v-if="envoye ? debut : heure">
                <label for="atMailEnd">Fin de l’atelier</label>
                <input id="atMailEnd" v-model="fin" type="time" class="at-fenetre__heure" />
            </template>
            <label for="atMailSubject">Objet</label>
            <input id="atMailSubject" v-model="objet" type="text" />
            <label for="atMailMessage">Message (facultatif)</label>
            <textarea id="atMailMessage" v-model="message" rows="3"></textarea>
        </fieldset>
        <div v-if="etape === 'annulation'" class="at-fenetre__annulation">
            <p>
                <b>Annuler ce rendez-vous ?</b> Un courriel d’annulation est envoyé aux destinataires ; l’atelier est
                retiré de leur agenda.
            </p>
            <label for="atMailCancelMessage">Message d’annulation (facultatif)</label>
            <textarea id="atMailCancelMessage" v-model="motAnnulation" rows="2" :disabled="envoi"></textarea>
        </div>
        <template #footer>
            <template v-if="etape === 'lecture'">
                <button type="button" class="aff-btn" @click="emit('fermer')">Fermer</button>
                <button type="button" class="aff-btn at-btn-annuler" @click="etape = 'annulation'">
                    Annuler le rendez-vous
                </button>
                <button type="button" class="aff-btn aff-btn-primary" @click="etape = 'saisie'">Replanifier</button>
            </template>
            <template v-else-if="etape === 'annulation'">
                <button type="button" class="aff-btn" :disabled="envoi" @click="reinitialiser">Retour</button>
                <button type="button" class="aff-btn at-btn-annuler" :disabled="envoi" @click="annulerRendezVous">
                    Confirmer l’annulation
                </button>
            </template>
            <template v-else>
                <button v-if="envoye" type="button" class="aff-btn" :disabled="envoi" @click="reinitialiser">
                    Retour
                </button>
                <button v-else type="button" class="aff-btn" @click="emit('fermer')">Annuler</button>
                <button
                    id="atMailSend"
                    type="button"
                    class="aff-btn aff-btn-primary"
                    :disabled="envoi"
                    @click="envoyer"
                >
                    <IconeAtelier nom="mail" classe="at-ico-sm" />{{
                        envoye ? 'Envoyer la mise à jour' : 'Envoyer l’invitation'
                    }}
                </button>
            </template>
        </template>
    </AppModal>
</template>
