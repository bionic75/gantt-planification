<!-- Nouveautés de l'expert (pastille de la photo de profil) : nouvelles affectations, événements auxquels il est
     rattaché, affectations temporaires. Elles restent affichées (et comptées dans la pastille) jusqu'à ce qu'il les
     efface avec la poubelle de leur ligne ou « Tout effacer » ; la pastille de l'en-tête est relue à chaque effacement. -->
<script setup lang="ts">
import { ref } from 'vue';
import { apiNotifications, type NotificationExpert } from '@/api/notifications';
import AppModal from '@/composants/AppModal.vue';
import { surDemande } from '@/cadre/fenetres';
import { emettre } from '@/evenements';

const ouverte = ref(false);
const notifications = ref<NotificationExpert[]>([]);

surDemande(() => void ouvrir());

/** Notifications relues puis marquées lues une seule fois, à l'affichage */
async function ouvrir() {
    try {
        const { notifications: liste } = await apiNotifications.nouvellesAffectations();
        notifications.value = liste;
        ouverte.value = true;
    } catch {
        // Fenêtre non ouverte
    }
}

const erreur = ref('');

async function effacer(n: NotificationExpert) {
    erreur.value = '';
    try {
        await apiNotifications.effacer(n.id);
        notifications.value = notifications.value.filter(x => x.id !== n.id);
        emettre('notifications-lues');
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : String(e);
    }
}

async function toutEffacer() {
    erreur.value = '';
    try {
        await apiNotifications.toutEffacer();
        notifications.value = [];
        emettre('notifications-lues');
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : String(e);
    }
}

const TYPES: Record<string, string> = {
    'Nouvelle affectation': '🔔 Affectation',
    'Nouvel événement': '📅 Événement',
    'Affectation temporaire': '⏳ Affectation temporaire'
};
const typeDe = (n: NotificationExpert) => TYPES[n.action_type ?? ''] ?? n.action_type ?? 'Affectation';

function fermer() {
    ouverte.value = false;
    emettre('notifications-lues');
}

/** Date AAAA-MM-JJ → JJ/MM/AAAA */
const dateFr = (date: string) => {
    const [a, m, j] = date.split('-').map(Number) as [number, number, number];
    return new Date(a, m - 1, j).toLocaleDateString('fr-FR');
};
</script>

<template>
    <AppModal
        id="newAssignmentsModal"
        :opened="ouverte"
        title="🔔 Nouveautés depuis votre dernière connexion"
        class="gp-nouvelles"
        @close="fermer"
    >
        <div id="newAssignmentsContent" class="gp-nouvelles__contenu">
            <p v-if="notifications.length === 0" class="gp-nouvelles__vide">Aucune nouveauté</p>
            <template v-else>
                <p v-if="erreur" class="gp-nouvelles__erreur" role="alert">{{ erreur }}</p>
                <div class="gp-nouvelles__outils">
                    <button
                        type="button"
                        class="gp-nouvelles__tout"
                        data-testid="nouveautes-tout-effacer"
                        @click="toutEffacer"
                    >
                        🗑️ Tout effacer
                    </button>
                </div>
                <table class="gp-nouvelles__table">
                    <thead>
                        <tr>
                            <th>Type</th>
                            <th>Date</th>
                            <th>Période</th>
                            <th>Détail</th>
                            <th>Localisation</th>
                            <th>Auteur</th>
                            <th><span class="gp-nouvelles__sr">Effacer</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="n in notifications" :key="n.id">
                            <td>{{ typeDe(n) }}</td>
                            <td>{{ dateFr(n.date) }}</td>
                            <td>{{ n.period }}</td>
                            <td>{{ n.activity_name || 'Non défini' }}</td>
                            <td>{{ n.localisation || '-' }}</td>
                            <td>{{ n.requester_name || 'Système' }}</td>
                            <td>
                                <button
                                    type="button"
                                    class="gp-nouvelles__poubelle"
                                    title="Effacer cette nouveauté"
                                    :aria-label="`Effacer : ${n.activity_name || 'nouveauté'}`"
                                    data-testid="nouveaute-effacer"
                                    @click="effacer(n)"
                                >
                                    🗑️
                                </button>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </template>
        </div>
    </AppModal>
</template>

<style>
/* Fenêtre téléportée hors du composant : règles ciblées par sa classe */
.gp-modale.gp-nouvelles .gp-modale__boite {
    width: min(960px, 100%);
}
.gp-modale.gp-nouvelles .gp-modale__titre {
    color: #2c3e50;
    font-size: 1.5em;
}
.gp-nouvelles__contenu {
    margin-top: 20px;
}
.gp-nouvelles__vide {
    text-align: center;
    color: #7f8c8d;
}
.gp-nouvelles__outils {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 10px;
}
.gp-nouvelles__tout,
.gp-nouvelles__poubelle {
    border: 0;
    border-radius: 8px;
    background: #d9534f;
    color: #fff;
    cursor: pointer;
}
.gp-nouvelles__tout {
    padding: 6px 14px;
    font-weight: 600;
}
.gp-nouvelles__poubelle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    font-size: 16px;
    line-height: 1;
}
.gp-nouvelles__tout:hover,
.gp-nouvelles__poubelle:hover {
    filter: brightness(1.12);
}
.gp-nouvelles__erreur {
    color: #c0392b;
}
.gp-nouvelles__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
}
.gp-nouvelles__table {
    width: 100%;
    border-collapse: collapse;
}
.gp-nouvelles__table th {
    background-color: #34495e;
    color: white;
    padding: 10px;
    border: 1px solid #bdc3c7;
}
.gp-nouvelles__table td {
    padding: 8px;
    border: 1px solid #bdc3c7;
    background-color: white;
}
</style>
