<!-- Rubrique « Historique des Roadmap » : Roadmap sauvegardées depuis la fenêtre Roadmap (PDF et PowerPoint rangés sur le
     serveur). Tableau triable (nom du fichier, date, propriétaire) ; le nom ouvre le PDF en grand format ; à droite, les
     deux fichiers à télécharger et la suppression de la ligne avec ses fichiers -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiAffectation, type RoadmapSauvegardee } from '@/api/affectation';
import AppModal from '@/composants/AppModal.vue';
import { useConfirmation } from '@/composants/confirmation';
import { surReouverture } from '@/ilots/activation';
import { dateRoadmap, trierRoadmaps, type ColonneRoadmap } from './administration';
import CarteAdministration from './CarteAdministration.vue';

const confirmer = useConfirmation();
const lignes = ref<RoadmapSauvegardee[]>([]);
const charge = ref(false);
const message = ref<{ texte: string; erreur: boolean } | null>(null);
const ouverte = ref<RoadmapSauvegardee | null>(null);

const colonne = ref<ColonneRoadmap>('date');
const sens = ref<'asc' | 'desc'>('desc');
const COLONNES: Array<{ cle: ColonneRoadmap; titre: string }> = [
    { cle: 'nom', titre: 'Nom du fichier' },
    { cle: 'date', titre: 'Date' },
    { cle: 'auteur', titre: 'Propriétaires' }
];
const triees = computed(() => trierRoadmaps(lignes.value, colonne.value, sens.value));

function trier(cle: ColonneRoadmap) {
    if (colonne.value === cle) sens.value = sens.value === 'asc' ? 'desc' : 'asc';
    else {
        colonne.value = cle;
        sens.value = cle === 'date' ? 'desc' : 'asc';
    }
}
const ariaTri = (cle: ColonneRoadmap) =>
    colonne.value !== cle ? 'none' : sens.value === 'asc' ? 'ascending' : 'descending';

const url = (r: RoadmapSauvegardee, type: 'pdf' | 'pptx', telecharger = false) =>
    `/api/affectation/roadmaps/${r.id}/${type}${telecharger ? '?download=1' : ''}`;

async function charger() {
    try {
        lignes.value = (await apiAffectation.roadmaps()).roadmaps;
    } catch (e) {
        message.value = { texte: (e as Error).message, erreur: true };
    }
    charge.value = true;
}

async function supprimer(r: RoadmapSauvegardee) {
    if (
        !(await confirmer(`Supprimer la Roadmap « ${r.nom_fichier} » et ses fichiers PDF et PowerPoint ?`, 'Supprimer'))
    )
        return;
    try {
        await apiAffectation.supprimerRoadmap(r.id);
        lignes.value = lignes.value.filter(l => l.id !== r.id);
        if (ouverte.value?.id === r.id) ouverte.value = null;
        message.value = { texte: 'Roadmap supprimée.', erreur: false };
    } catch (e) {
        message.value = { texte: (e as Error).message, erreur: true };
    }
}

onMounted(() => void charger());
surReouverture(() => void charger());
</script>

<template>
    <CarteAdministration
        id="affCardRoadmaps"
        titre="Historique des Roadmap"
        icone="roadmap"
        sous-titre="Roadmap sauvegardées depuis la fenêtre Roadmap (PDF et PowerPoint)"
    >
        <p v-if="message" :class="message.erreur ? 'aff-msg-ko2' : 'aff-msg-ok2'" role="status">{{ message.texte }}</p>
        <p v-if="charge && !lignes.length" class="aff-muted">
            Aucune Roadmap sauvegardée : utilisez le bouton « Sauvegarde de la roadmap » de la fenêtre Roadmap.
        </p>
        <div v-else-if="lignes.length" class="aff-corr-defile">
            <table id="affRoadmaps" class="aff-corr aff-rm">
                <thead>
                    <tr>
                        <th v-for="c in COLONNES" :key="c.cle" scope="col" :aria-sort="ariaTri(c.cle)">
                            <button
                                type="button"
                                class="aff-rm__tri"
                                :title="`Trier par ${c.titre}`"
                                @click="trier(c.cle)"
                            >
                                {{ c.titre }}
                                <span aria-hidden="true">{{
                                    colonne === c.cle ? (sens === 'asc' ? '▲' : '▼') : '⇅'
                                }}</span>
                            </button>
                        </th>
                        <th scope="col"><span class="aff-rm__sr">Fichiers et suppression</span></th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="r in triees" :key="r.id">
                        <td>
                            <button
                                type="button"
                                class="aff-rm__nom"
                                title="Ouvrir la Roadmap en grand format"
                                @click="ouverte = r"
                            >
                                {{ r.nom_fichier }}
                            </button>
                        </td>
                        <td>{{ dateRoadmap(r.generated_at) }}</td>
                        <td>{{ r.auteur }}</td>
                        <td class="aff-rm__actions">
                            <a
                                class="aff-icon-btn aff-rm__fichier aff-rm__fichier--pdf"
                                :href="url(r, 'pdf', true)"
                                :title="`Télécharger ${r.nom_fichier}.pdf`"
                                :aria-label="`Télécharger le PDF de ${r.nom_fichier}`"
                            >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M6 2h8l5 5v15H6z" />
                                    <path d="M14 2v5h5" />
                                    <text x="12.5" y="17" text-anchor="middle">PDF</text>
                                </svg>
                            </a>
                            <a
                                class="aff-icon-btn aff-rm__fichier aff-rm__fichier--ppt"
                                :href="url(r, 'pptx')"
                                :title="`Télécharger ${r.nom_fichier}.pptx`"
                                :aria-label="`Télécharger le PowerPoint de ${r.nom_fichier}`"
                            >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M6 2h8l5 5v15H6z" />
                                    <path d="M14 2v5h5" />
                                    <text x="12.5" y="17" text-anchor="middle">PPT</text>
                                </svg>
                            </a>
                            <button
                                type="button"
                                class="aff-icon-btn aff-icon-btn--supprimer aff-rm__poubelle"
                                title="Supprimer la ligne et les fichiers"
                                :aria-label="`Supprimer ${r.nom_fichier}`"
                                @click="supprimer(r)"
                            >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                        d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"
                                    />
                                </svg>
                            </button>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </CarteAdministration>

    <AppModal
        v-if="ouverte"
        id="affRoadmapModal"
        :opened="!!ouverte"
        :title="`Roadmap : ${ouverte.nom_fichier}`"
        class="aff-rm-fenetre"
        fermer-sur-fond
        @close="ouverte = null"
    >
        <iframe
            class="aff-rm-fenetre__pdf"
            :src="`${url(ouverte, 'pdf')}#view=FitH`"
            :title="ouverte.nom_fichier"
        ></iframe>
        <template #footer>
            <a class="aff-btn" :href="url(ouverte, 'pdf', true)">Télécharger le PDF</a>
            <a class="aff-btn" :href="url(ouverte, 'pptx')">Télécharger le PowerPoint</a>
            <button type="button" class="aff-btn" @click="ouverte = null">Fermer</button>
        </template>
    </AppModal>
</template>
