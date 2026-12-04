<!-- RIDA › tableau d'un RIDA : lignes éditables en place (liste déroulante pour les référentiels, sélecteur de date),
     enregistrement à chaque modification avec indicateur d'état, ajout et suppression confirmée. -->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { apiRida, type LigneRida, type NatureReferentiel, type Referentiels } from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';
import { surReouverture } from '@/ilots/activation';
import { aujourdhui, classeLigne, enRetard } from './calculs';

const props = defineProps<{ ridaId: number; nom: string }>();
const emit = defineEmits<{ erreur: [string]; modifie: [] }>();
const confirmer = useConfirmation();

const lignes = ref<LigneRida[]>([]);
const referentiels = ref<Referentiels | null>(null);
const etat = ref<'' | 'enregistrement' | 'enregistre' | 'erreur'>('');
const jour = aujourdhui();

const valeurs = (nature: NatureReferentiel, courante: string) => {
    const actives = (referentiels.value?.[nature] ?? []).filter(v => v.actif).map(v => v.valeur);
    return courante && !actives.includes(courante) ? [courante, ...actives] : actives;
};
const porteurs = computed(() =>
    [...new Set(lignes.value.flatMap(l => l.porteur.split('/')).map(p => p.trim()))].filter(Boolean).sort()
);

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function charger() {
    try {
        [lignes.value, referentiels.value] = await Promise.all([apiRida.lignes(props.ridaId), apiRida.referentiels()]);
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function enregistrer(l: LigneRida, champ: keyof LigneRida, valeur: unknown) {
    etat.value = 'enregistrement';
    try {
        const maj = await apiRida.modifierLigne(props.ridaId, l.id, { [champ]: valeur } as Partial<LigneRida>);
        Object.assign(l, maj, { en_retard: enRetard(maj, jour) });
        etat.value = 'enregistre';
        emit('modifie');
    } catch (e) {
        etat.value = 'erreur';
        emit('erreur', message(e));
        await charger();
    }
}

const saisie = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value;

async function ajouter() {
    try {
        lignes.value.push(await apiRida.ajouterLigne(props.ridaId, { date_ouverture: jour }));
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function supprimer(l: LigneRida) {
    if (!(await confirmer(`Supprimer la ligne n° ${l.numero} ?`, 'Supprimer'))) return;
    try {
        await apiRida.supprimerLigne(props.ridaId, l.id);
        lignes.value = lignes.value.filter(x => x.id !== l.id);
        emit('modifie');
    } catch (e) {
        emit('erreur', message(e));
    }
}

onMounted(() => void charger());
watch(
    () => props.ridaId,
    () => void charger()
);
surReouverture(() => void charger());
</script>

<template>
    <section class="rida-tableau" :data-rida="nom">
        <div class="rida-tableau__barre">
            <button type="button" class="rida-tableau__ajout" @click="ajouter">➕ Ajouter une ligne</button>
            <span class="rida-etat" role="status" aria-live="polite">
                <template v-if="etat === 'enregistrement'">Enregistrement…</template>
                <template v-else-if="etat === 'enregistre'">✅ Enregistré</template>
                <template v-else-if="etat === 'erreur'">❌ Erreur d'enregistrement</template>
            </span>
            <span class="rida-tableau__compte">{{ lignes.length }} ligne(s)</span>
        </div>
        <datalist :id="`ridaPorteurs${ridaId}`">
            <option v-for="p in porteurs" :key="p" :value="p" />
        </datalist>
        <div class="rida-tableau__defilement">
            <table class="rida-table rida-table--edition">
                <thead>
                    <tr>
                        <th>N°</th>
                        <th title="À diffuser">Dif.</th>
                        <th>Origine</th>
                        <th>Type</th>
                        <th>Thématique</th>
                        <th>Description</th>
                        <th>Ouverture</th>
                        <th>Cible</th>
                        <th>Clôture</th>
                        <th>Statut</th>
                        <th>Priorité</th>
                        <th>Porteur</th>
                        <th title="Privé : jamais exporté ni envoyé">Notes ANS (privé)</th>
                        <th></th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="l in lignes" :key="l.id" :class="classeLigne(l)">
                        <td class="rida-num">{{ l.numero }}</td>
                        <td>
                            <input
                                type="checkbox"
                                :checked="!!l.diffusable"
                                :aria-label="`À diffuser, ligne ${l.numero}`"
                                @change="enregistrer(l, 'diffusable', ($event.target as HTMLInputElement).checked)"
                            />
                        </td>
                        <td>
                            <select
                                :value="l.origine"
                                aria-label="Origine"
                                @change="enregistrer(l, 'origine', saisie($event))"
                            >
                                <option value="">—</option>
                                <option v-for="v in valeurs('origine', l.origine)" :key="v" :value="v">{{ v }}</option>
                            </select>
                        </td>
                        <td>
                            <select :value="l.type" aria-label="Type" @change="enregistrer(l, 'type', saisie($event))">
                                <option v-for="v in valeurs('type', l.type)" :key="v" :value="v">{{ v }}</option>
                            </select>
                        </td>
                        <td>
                            <select
                                :value="l.thematique"
                                aria-label="Thématique"
                                @change="enregistrer(l, 'thematique', saisie($event))"
                            >
                                <option value="">—</option>
                                <option v-for="v in valeurs('thematique', l.thematique)" :key="v" :value="v">
                                    {{ v }}
                                </option>
                            </select>
                        </td>
                        <td>
                            <textarea
                                class="rida-description"
                                rows="2"
                                :value="l.description"
                                aria-label="Description"
                                @change="enregistrer(l, 'description', saisie($event))"
                            ></textarea>
                        </td>
                        <td>
                            <input
                                type="date"
                                :value="l.date_ouverture ?? ''"
                                aria-label="Date d'ouverture"
                                @change="enregistrer(l, 'date_ouverture', saisie($event))"
                            />
                        </td>
                        <td :class="{ 'rida-retard': l.en_retard }">
                            <input
                                type="date"
                                :value="l.date_cible ?? ''"
                                aria-label="Date cible"
                                @change="enregistrer(l, 'date_cible', saisie($event))"
                            />
                        </td>
                        <td>
                            <input
                                type="date"
                                :value="l.date_cloture ?? ''"
                                aria-label="Date de clôture"
                                @change="enregistrer(l, 'date_cloture', saisie($event))"
                            />
                        </td>
                        <td>
                            <select
                                :value="l.statut"
                                aria-label="Statut"
                                @change="enregistrer(l, 'statut', saisie($event))"
                            >
                                <option v-for="v in valeurs('statut', l.statut)" :key="v" :value="v">{{ v }}</option>
                            </select>
                        </td>
                        <td :class="{ 'rida-haute': l.priorite === 'Haute' }">
                            <select
                                :value="l.priorite"
                                aria-label="Priorité"
                                @change="enregistrer(l, 'priorite', saisie($event))"
                            >
                                <option value="">—</option>
                                <option v-for="v in valeurs('priorite', l.priorite)" :key="v" :value="v">
                                    {{ v }}
                                </option>
                            </select>
                        </td>
                        <td>
                            <input
                                :value="l.porteur"
                                :list="`ridaPorteurs${ridaId}`"
                                aria-label="Porteur"
                                @change="enregistrer(l, 'porteur', saisie($event))"
                            />
                        </td>
                        <td>
                            <textarea
                                class="rida-description rida-prive"
                                rows="2"
                                :value="l.notes_internes_ans"
                                aria-label="Notes internes ANS (privé)"
                                @change="enregistrer(l, 'notes_internes_ans', saisie($event))"
                            ></textarea>
                        </td>
                        <td>
                            <button
                                type="button"
                                class="rida-supprimer"
                                :aria-label="`Supprimer la ligne ${l.numero}`"
                                @click="supprimer(l)"
                            >
                                🗑
                            </button>
                        </td>
                    </tr>
                    <tr v-if="!lignes.length">
                        <td colspan="14" class="rida-vide">Aucune ligne : « Ajouter une ligne ».</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </section>
</template>
