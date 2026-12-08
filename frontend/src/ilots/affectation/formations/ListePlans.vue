<!-- Plans de formation enregistrés, tous SAMU confondus -->
<script setup lang="ts">
import type { ResumePlanFormation } from '@/api/formations';
import { etatPlan, LIBELLES_VARIANTES } from './formations';

defineProps<{ plans: ResumePlanFormation[]; samu: string; admin: boolean }>();
defineEmits<{ ouvrir: [samu: string]; supprimer: [samu: string]; valider: [samu: string, valide: boolean] }>();

const aujourdhui = new Date().toLocaleDateString('sv-SE');
const jour = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—');
</script>

<template>
    <p v-if="!plans.length">Aucun plan de formation enregistré.</p>
    <div v-else class="fp-liste">
        <table>
            <thead>
                <tr>
                    <th>SAMU</th>
                    <th>Du</th>
                    <th>Au</th>
                    <th>État</th>
                    <th>Séquences</th>
                    <th>Apprenants</th>
                    <th>Proposition retenue</th>
                    <th><span class="fp-cache">Action</span></th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="p in plans" :key="p.samu_name" :class="{ 'fp-courant': p.samu_name === samu }">
                    <td>{{ p.samu_name }}</td>
                    <td>{{ jour(p.debut) }}</td>
                    <td>{{ jour(p.fin) }}</td>
                    <td>{{ etatPlan(p, aujourdhui) }}</td>
                    <td>{{ p.sequences }}</td>
                    <td>{{ p.apprenants }}</td>
                    <td>
                        <label v-if="p.variante" class="fp-validation">
                            <input
                                type="checkbox"
                                :checked="p.valide"
                                :aria-label="`Planning validé pour ${p.samu_name}`"
                                @change="$emit('valider', p.samu_name, ($event.target as HTMLInputElement).checked)"
                            />
                            {{ LIBELLES_VARIANTES[p.variante] }}
                            <strong v-if="p.valide" class="fp-succes">Validé</strong>
                        </label>
                        <template v-else>—</template>
                    </td>
                    <td>
                        <button
                            type="button"
                            class="fp-bouton"
                            :aria-label="`Ouvrir le plan de ${p.samu_name}`"
                            @click="$emit('ouvrir', p.samu_name)"
                        >
                            Ouvrir
                        </button>
                        <button
                            v-if="admin"
                            type="button"
                            class="fp-bouton fp-bouton--danger"
                            :aria-label="`Supprimer le plan de ${p.samu_name}`"
                            @click="$emit('supprimer', p.samu_name)"
                        >
                            Supprimer
                        </button>
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>
