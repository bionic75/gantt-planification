<!-- Plannings de formation enregistrés, tous SAMU confondus ; une seule ligne validée par SAMU -->
<script setup lang="ts">
import IconeRubrique from '@/composants/IconeRubrique.vue';
import type { ResumePlanFormation } from '@/api/formations';
import { etatPlan, LIBELLES_VARIANTES } from './formations';

defineProps<{ plans: ResumePlanFormation[]; samu: string; admin: boolean }>();
defineEmits<{
    ouvrir: [ligne: ResumePlanFormation];
    supprimer: [ligne: ResumePlanFormation];
    inscriptions: [ligne: ResumePlanFormation];
    dupliquer: [ligne: ResumePlanFormation];
    valider: [id: number, valide: boolean];
}>();

const aujourdhui = new Date().toLocaleDateString('sv-SE');
const jour = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—');
/** Horodatage enregistré en temps universel, affiché à l'heure locale */
const horodatage = (d: string | null) =>
    d
        ? new Date(`${d.replace(' ', 'T')}Z`).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
        : 'Non enregistré';
</script>

<template>
    <p v-if="!plans.length">Aucun plan de formation enregistré.</p>
    <div v-else class="fp-liste">
        <table>
            <thead>
                <tr>
                    <th>SAMU</th>
                    <th>Enregistré le</th>
                    <th>Par</th>
                    <th>Du</th>
                    <th>Au</th>
                    <th>État</th>
                    <th>Semaines</th>
                    <th>Séquences</th>
                    <th title="Jours avec au moins une séquence, hors formation des formateurs relais">
                        Jours de formation
                    </th>
                    <th>Formateurs relais</th>
                    <th>Agents formés</th>
                    <th>Salles</th>
                    <th>Proposition</th>
                    <th>Validé</th>
                    <th><span class="fp-cache">Action</span></th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="p in plans" :key="p.id ?? p.samu_name" :class="{ 'fp-courant': p.samu_name === samu }">
                    <td>{{ p.samu_name }}</td>
                    <td>{{ horodatage(p.created_at) }}</td>
                    <td>{{ p.auteur || '—' }}</td>
                    <td>{{ jour(p.debut) }}</td>
                    <td>{{ jour(p.fin) }}</td>
                    <td>{{ etatPlan(p, aujourdhui) }}</td>
                    <td>{{ p.semaines }}</td>
                    <td>{{ p.sequences }}</td>
                    <td>{{ p.jours }}</td>
                    <td>{{ p.relais }}</td>
                    <td>{{ p.formes }} / {{ p.apprenants }}</td>
                    <td>{{ p.salles }}</td>
                    <td>{{ LIBELLES_VARIANTES[p.variante] ?? '—' }}</td>
                    <td>
                        <input
                            v-if="p.id"
                            type="checkbox"
                            class="fp-validation"
                            :checked="p.valide"
                            :aria-label="`Planning validé pour ${p.samu_name}, enregistré le ${horodatage(p.created_at)}`"
                            @change="$emit('valider', p.id, ($event.target as HTMLInputElement).checked)"
                        />
                        <template v-else>—</template>
                    </td>
                    <td class="fp-actions">
                        <button
                            type="button"
                            class="fp-icone"
                            title="Ouvrir"
                            :aria-label="`Ouvrir le plan de ${p.samu_name}`"
                            @click="$emit('ouvrir', p)"
                        >
                            <IconeRubrique nom="oeil" />
                        </button>
                        <button
                            type="button"
                            class="fp-icone"
                            title="Inscriptions"
                            :aria-label="`Inscriptions du plan de ${p.samu_name}`"
                            @click="$emit('inscriptions', p)"
                        >
                            <IconeRubrique nom="inscription" />
                        </button>
                        <button
                            type="button"
                            class="fp-icone"
                            title="Dupliquer : nouveau plan avec ce dimensionnement"
                            :aria-label="`Dupliquer le plan de ${p.samu_name}`"
                            @click="$emit('dupliquer', p)"
                        >
                            <IconeRubrique nom="dupliquer" />
                        </button>
                        <button
                            v-if="admin"
                            type="button"
                            class="fp-icone fp-icone--danger"
                            title="Supprimer"
                            :aria-label="`Supprimer le plan de ${p.samu_name}`"
                            @click="$emit('supprimer', p)"
                        >
                            <IconeRubrique nom="corbeille" />
                        </button>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>
