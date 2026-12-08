<!-- RIDA › paramétrage (administrateur) : valeurs des listes de choix ; une valeur retirée reste affichée sur les
     lignes qui l'utilisent mais n'est plus proposée. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AssistantImport from './AssistantImport.vue';
import CorrespondancesAsana from './CorrespondancesAsana.vue';
import FormatFichier from './FormatFichier.vue';
import ModelesMail from './ModelesMail.vue';
import ReglesFormat from './ReglesFormat.vue';
import RubriqueRida from './RubriqueRida.vue';
import ThemesRida from './ThemesRida.vue';
import { apiRida, type NatureReferentiel, type Referentiels } from '@/api/rida';
import IconeRida from './IconeRida.vue';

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
        <h2 class="rida-onglet-titre"><IconeRida nom="param" tuile />Paramétrage</h2>
        <RubriqueRida
            id="listes"
            icone="liste"
            description="Valeurs proposées dans les tableaux"
            titre="Listes de valeurs"
        >
            <div class="rida-param__listes">
                <div v-for="n in NATURES" :key="n.cle" class="rida-param__bloc" :data-nature="n.cle">
                    <h3>{{ n.titre }}</h3>
                    <ul>
                        <li
                            v-for="v in referentiels?.[n.cle] ?? []"
                            :key="v.id"
                            :class="{ 'rida-param__inactif': !v.actif }"
                        >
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
            </div>
        </RubriqueRida>
        <RubriqueRida
            id="regles"
            icone="regles"
            description="Couleurs appliquées selon le contenu"
            titre="Mise en forme conditionnelle"
            class="rida-rubrique--sans-sous-titre"
        >
            <ReglesFormat class="rida-param__regles" @erreur="emit('erreur', $event)" />
        </RubriqueRida>
        <RubriqueRida
            id="themes"
            icone="palette"
            description="Apparence à l’écran, dans Excel et par mail"
            titre="Thèmes (écran, Excel, mail)"
            class="rida-rubrique--sans-sous-titre"
        >
            <ThemesRida class="rida-param__themes" @erreur="emit('erreur', $event)" />
        </RubriqueRida>
        <RubriqueRida
            id="modeles"
            icone="courriel"
            description="Objet et texte des envois"
            titre="Modèles de mail"
            class="rida-rubrique--sans-sous-titre"
        >
            <ModelesMail class="rida-param__modeles" @erreur="emit('erreur', $event)" />
        </RubriqueRida>
        <RubriqueRida id="asana" icone="synchro" description="Champs et porteurs" titre="Intégration ASANA">
            <CorrespondancesAsana class="rida-param__asana" @erreur="emit('erreur', $event)" />
        </RubriqueRida>
        <RubriqueRida
            id="fichier"
            icone="fichier"
            description="Nom du fichier Excel exporté"
            titre="Format de fichier"
            class="rida-rubrique--sans-sous-titre"
        >
            <FormatFichier @erreur="emit('erreur', $event)" />
        </RubriqueRida>
        <RubriqueRida
            id="import"
            icone="import"
            description="Reprise d’un classeur existant"
            titre="Import du classeur Excel"
            class="rida-rubrique--sans-sous-titre"
        >
            <AssistantImport class="rida-param__import" @erreur="emit('erreur', $event)" @importe="emit('importe')" />
        </RubriqueRida>
    </section>
</template>
