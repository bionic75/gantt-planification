<!-- RIDA › page « Par porteur / mentionné » : actions ouvertes (RIDA non historiques) et mentions non traitées, groupées par
     porteur. Relance par mail : bouton « Relancer ». -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiRida, type GroupePorteur } from '@/api/rida';
import { surReouverture } from '@/ilots/activation';
import { dateFr } from './calculs';
import RelanceRida from './RelanceRida.vue';
import { decouperMentions } from './tableau';

const emit = defineEmits<{ erreur: [string]; ouvrir: [ridaId: number, ligneId: number] }>();

const groupes = ref<GroupePorteur[]>([]);
const recherche = ref('');
const seulementRetard = ref(false);
const relance = ref<string | null>(null);

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function charger() {
    try {
        groupes.value = await apiRida.parPorteur();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function traiter(id: number) {
    try {
        await apiRida.traiterMention(id, true);
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

const visibles = computed(() => {
    const q = recherche.value.trim().toLowerCase();
    return groupes.value
        .map(g => ({ ...g, actions: seulementRetard.value ? g.actions.filter(a => a.en_retard) : g.actions }))
        .filter(
            g =>
                (!q || g.porteur.toLowerCase().includes(q)) &&
                (g.actions.length || (!seulementRetard.value && g.mentions.length))
        );
});

defineExpose({ charger });
onMounted(() => void charger());
surReouverture(() => void charger());
</script>

<template>
    <section class="rida-porteurs">
        <div class="rida-tableau__barre">
            <input
                v-model="recherche"
                type="search"
                placeholder="Filtrer par porteur…"
                aria-label="Filtrer par porteur"
            />
            <label><input v-model="seulementRetard" type="checkbox" /> En retard seulement</label>
            <span class="rida-tableau__compte">{{ visibles.length }} porteur(s)</span>
        </div>
        <p v-if="!visibles.length" class="rida-vide">Aucune action ouverte ni mention à traiter.</p>
        <details v-for="g in visibles" :key="g.porteur" class="rida-porteur" :data-porteur="g.porteur" open>
            <summary>
                <strong>{{ g.porteur }}</strong> · {{ g.actions.length }} action(s) ouverte(s)
                <span v-if="g.nb_en_retard" class="rida-rouge">dont {{ g.nb_en_retard }} en retard</span>
                <button
                    v-if="g.actions.length && g.porteur !== '(sans porteur)'"
                    type="button"
                    class="rida-porteur__relance"
                    :aria-label="`Relancer ${g.porteur}`"
                    @click.prevent="relance = g.porteur"
                >
                    ✉ Relancer
                </button>
                <span v-if="g.mentions.length" class="rida-badge rida-badge--mention"
                    >{{ g.mentions.length }} mention(s)</span
                >
            </summary>
            <table v-if="g.actions.length" class="rida-table" :aria-label="`Actions ouvertes de ${g.porteur}`">
                <thead>
                    <tr>
                        <th scope="col">RIDA</th>
                        <th scope="col">N°</th>
                        <th scope="col">Type</th>
                        <th scope="col">Description</th>
                        <th scope="col">Statut</th>
                        <th scope="col">Priorité</th>
                        <th scope="col">Cible</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="a in g.actions" :key="a.ligne_id">
                        <td>
                            <button type="button" class="rida-lien" @click="emit('ouvrir', a.rida_id, a.ligne_id)">
                                {{ a.rida }}
                            </button>
                        </td>
                        <td class="rida-num">{{ a.numero }}</td>
                        <td>{{ a.type }}</td>
                        <td>{{ a.description }}</td>
                        <td>{{ a.statut }}</td>
                        <td>{{ a.priorite }}</td>
                        <td :class="{ 'rida-rouge': a.en_retard }">{{ dateFr(a.date_cible) }}</td>
                    </tr>
                </tbody>
            </table>
            <ul v-if="g.mentions.length" class="rida-mentions">
                <li v-for="m in g.mentions" :key="m.id">
                    <button type="button" class="rida-lien" @click="emit('ouvrir', m.rida_id, m.ligne_id)">
                        {{ m.rida }} n° {{ m.numero }}
                    </button>
                    · {{ dateFr(m.date) }}<template v-if="m.auteur"> · {{ m.auteur }}</template> :
                    <template v-for="(p, i) in decouperMentions(m.texte)" :key="i">
                        <mark v-if="p.mention" class="rida-mention">{{ p.texte }}</mark>
                        <template v-else>{{ p.texte }}</template>
                    </template>
                    <button
                        type="button"
                        :aria-label="`Marquer la mention de ${m.mention} comme traitée`"
                        @click="traiter(m.id)"
                    >
                        ✔ Traitée
                    </button>
                </li>
            </ul>
        </details>
        <RelanceRida
            v-if="relance"
            :porteur="relance"
            :retard="seulementRetard"
            @close="relance = null"
            @erreur="emit('erreur', $event)"
        />
    </section>
</template>
