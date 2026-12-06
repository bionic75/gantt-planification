<!-- Application « RIDA » (menu Applications), à l'adresse /rida (#ridaContainer) : en-tête commun, pastilles, onglets
     façon classeur (liste des RIDA, un onglet par RIDA ouvert, paramétrage pour l'administrateur). L'application n'est
     proposée qu'aux comptes autorisés (Administration › Configuration des accès aux applications). -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiRida, type Rida } from '@/api/rida';
import type { Session } from '@/api/types';
import AppConfirmation from '@/composants/AppConfirmation.vue';
import AppModal from '@/composants/AppModal.vue';
import { fournirConfirmation } from '@/composants/confirmation';
import EnTeteApplication from '@/ilots/applications/EnTeteApplication.vue';
import PastillesApplication from '@/ilots/applications/PastillesApplication.vue';
import ZoneOnglet from '@/ilots/applications/ZoneOnglet.vue';
import { surReouverture } from '@/ilots/activation';
import { deconnecterDepuisApplication, quitterDeplacementsVersPlanification } from '@/ilots/navigation/navigation';
import FenetreMessage from '@/ilots/saisie/FenetreMessage.vue';
import { useSessionStore } from '@/stores/session';
import BandeauEnvoiMail from './BandeauEnvoiMail.vue';
import ListeRidas from './ListeRidas.vue';
import ParametrageRida from './ParametrageRida.vue';
import ParPorteur from './ParPorteur.vue';
import TableauRida from './TableauRida.vue';
import './rida.css';
import IconeRida from './IconeRida.vue';

type Onglet = 'liste' | 'porteurs' | 'param' | number;

const sessionStore = useSessionStore();
const session = ref<Session | null>(null);
const admin = computed(() => session.value?.activeProfile === 'admin');
const { demande, repondre } = fournirConfirmation();

const onglet = ref<Onglet>('liste');
const ouverts = ref<Rida[]>([]);
const message = ref('');
const deconnexion = ref(false);
const pastilles = ref<InstanceType<typeof PastillesApplication> | null>(null);
const liste = ref<InstanceType<typeof ListeRidas> | null>(null);
const porteurs = ref<InstanceType<typeof ParPorteur> | null>(null);

function ouvrir(r: Rida) {
    if (!ouverts.value.some(o => o.id === r.id)) ouverts.value.push(r);
    onglet.value = r.id;
}

/** Depuis « Par porteur » : ouvre le RIDA de la ligne dans son onglet */
async function ouvrirLigne(ridaId: number) {
    try {
        const rida = (await apiRida.liste()).find(r => r.id === ridaId);
        if (rida) ouvrir(rida);
    } catch (e) {
        message.value = e instanceof Error ? e.message : 'Opération impossible';
    }
}

function fermer(id: number) {
    ouverts.value = ouverts.value.filter(o => o.id !== id);
    if (onglet.value === id) onglet.value = 'liste';
}

async function lireSession() {
    sessionStore.oublier();
    session.value = await sessionStore.charger();
}

function allerPlanification() {
    deconnexion.value = false;
    quitterDeplacementsVersPlanification();
}
function seDeconnecter() {
    deconnexion.value = false;
    void deconnecterDepuisApplication();
}

onMounted(() => void lireSession());
surReouverture(() => {
    void lireSession();
    void pastilles.value?.relire();
});
</script>

<template>
    <PastillesApplication ref="pastilles" prefixe="rida" />
    <BandeauEnvoiMail />
    <EnTeteApplication titre="RIDA" prefixe="rida" :session="session" @deconnexion="deconnexion = true">
        <template #onglets>
            <button
                id="ridaTabListe"
                type="button"
                class="tab-btn"
                :class="{ active: onglet === 'liste' }"
                @click="((onglet = 'liste'), liste?.charger())"
            >
                <IconeRida nom="liste" />Liste des RIDA
            </button>
            <button
                id="ridaTabPorteurs"
                type="button"
                class="tab-btn"
                :class="{ active: onglet === 'porteurs' }"
                @click="((onglet = 'porteurs'), porteurs?.charger())"
            >
                <IconeRida nom="porteurs" />Par porteur
            </button>
            <span v-for="o in ouverts" :key="o.id" class="rida-onglet">
                <button
                    type="button"
                    class="tab-btn"
                    :class="{ active: onglet === o.id }"
                    :data-onglet-rida="o.nom"
                    @click="onglet = o.id"
                >
                    <IconeRida nom="tableau" />{{ o.nom }}
                </button>
                <button type="button" class="rida-onglet__fermer" :aria-label="`Fermer ${o.nom}`" @click="fermer(o.id)">
                    ×
                </button>
            </span>
            <button
                v-if="admin"
                id="ridaTabParam"
                type="button"
                class="tab-btn"
                :class="{ active: onglet === 'param' }"
                @click="onglet = 'param'"
            >
                <IconeRida nom="param" />Paramétrage
            </button>
        </template>
    </EnTeteApplication>

    <ZoneOnglet id="ridaListeTab" :actif="onglet === 'liste'" :ouvert="true" :ouvertures="0">
        <ListeRidas ref="liste" :admin="admin" @ouvrir="ouvrir" @erreur="message = $event" />
    </ZoneOnglet>
    <ZoneOnglet id="ridaPorteursTab" :actif="onglet === 'porteurs'" :ouvert="true" :ouvertures="0">
        <ParPorteur ref="porteurs" @erreur="message = $event" @ouvrir="ouvrirLigne" />
    </ZoneOnglet>
    <ZoneOnglet v-if="admin" id="ridaParamTab" :actif="onglet === 'param'" :ouvert="onglet === 'param'" :ouvertures="0">
        <ParametrageRida @erreur="message = $event" />
    </ZoneOnglet>
    <ZoneOnglet
        v-for="o in ouverts"
        :id="`ridaTab${o.id}`"
        :key="o.id"
        :actif="onglet === o.id"
        :ouvert="true"
        :ouvertures="0"
    >
        <TableauRida :rida-id="o.id" :nom="o.nom" :actif="onglet === o.id" @erreur="message = $event" />
    </ZoneOnglet>

    <AppModal
        id="ridaLogoutModal"
        :opened="deconnexion"
        title="Que souhaitez-vous faire ?"
        @close="deconnexion = false"
    >
        <div class="rida-deconnexion">
            <button type="button" @click="allerPlanification">📅 Aller sur la Plateforme de planification</button>
            <button type="button" @click="seDeconnecter">🚪 Se déconnecter</button>
            <button type="button" @click="deconnexion = false">Annuler</button>
        </div>
    </AppModal>
    <AppConfirmation
        :opened="!!demande"
        :message="demande?.message ?? ''"
        :label-confirmer="demande?.labelConfirmer"
        @confirm="repondre(true)"
        @cancel="repondre(false)"
    />
    <FenetreMessage :message="message" @fermer="message = ''" />
</template>
