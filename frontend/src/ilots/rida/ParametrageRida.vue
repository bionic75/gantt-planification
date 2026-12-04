<!-- RIDA › paramétrage (administrateur) : valeurs des listes de choix ; une valeur retirée reste affichée sur les
     lignes qui l'utilisent mais n'est plus proposée. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AssistantImport from './AssistantImport.vue';
import CorrespondancesAsana from './CorrespondancesAsana.vue';
import ModelesMail from './ModelesMail.vue';
import ReglesFormat from './ReglesFormat.vue';
import ThemesRida from './ThemesRida.vue';
import { apiRida, type NatureReferentiel, type Referentiels } from '@/api/rida';

const emit = defineEmits<{ erreur: [string]; importe: [] }>();

const NATURES: Array<{ cle: NatureReferentiel; titre: string }> = [
    { cle: 'origine', titre: 'Origines' },
    { cle: 'type', titre: 'Types' },
    { cle: 'thematique', titre: 'Thématiques' },
    { cle: 'statut', titre: 'Statuts' },
    { cle: 'priorite', titre: 'Priorités' }
];

const referentiels = ref<Referentiels | null>(null);
const ajouts = ref<Record<string, string>>({});
const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');

async function charger() {
    try {
        referentiels.value = await apiRida.referentiels();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function ajouter(nature: NatureReferentiel) {
    const valeur = (ajouts.value[nature] ?? '').trim();
    if (!valeur) return;
    try {
        await apiRida.ajouterValeur(nature, valeur);
        ajouts.value[nature] = '';
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function basculer(id: number, actif: boolean) {
    try {
        await apiRida.modifierValeur(id, { actif: actif ? 1 : 0 });
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

onMounted(() => void charger());
</script>

<template>
    <section class="rida-param">
        <div v-for="n in NATURES" :key="n.cle" class="rida-param__bloc" :data-nature="n.cle">
            <h3>{{ n.titre }}</h3>
            <ul>
                <li v-for="v in referentiels?.[n.cle] ?? []" :key="v.id" :class="{ 'rida-param__inactif': !v.actif }">
                    <label>
                        <input
                            type="checkbox"
                            :checked="!!v.actif"
                            @change="basculer(v.id, ($event.target as HTMLInputElement).checked)"
                        />
                        {{ v.valeur }}
                    </label>
                </li>
            </ul>
            <form @submit.prevent="ajouter(n.cle)">
                <input
                    v-model="ajouts[n.cle]"
                    :aria-label="`Nouvelle valeur : ${n.titre}`"
                    placeholder="Nouvelle valeur"
                />
                <button type="submit">Ajouter</button>
            </form>
        </div>
        <ReglesFormat class="rida-param__regles" @erreur="emit('erreur', $event)" />
        <ThemesRida class="rida-param__themes" @erreur="emit('erreur', $event)" />
        <ModelesMail class="rida-param__modeles" @erreur="emit('erreur', $event)" />
        <CorrespondancesAsana class="rida-param__asana" @erreur="emit('erreur', $event)" />
        <AssistantImport class="rida-param__import" @erreur="emit('erreur', $event)" @importe="emit('importe')" />
    </section>
</template>
