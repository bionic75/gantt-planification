<!-- RIDA › éditeur des règles de mise en forme conditionnelle (administrateur) : condition simple sur un champ, cible
     (ligne ou cellule) et style. Les règles sont appliquées dans l'ordre : la dernière qui s'applique l'emporte. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRida, type RegleFormat } from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';

const emit = defineEmits<{ erreur: [string] }>();
const confirmer = useConfirmation();

const CHAMPS = [
    { cle: 'statut', titre: 'Statut' },
    { cle: 'type', titre: 'Type' },
    { cle: 'priorite', titre: 'Priorité' },
    { cle: 'porteur', titre: 'Porteur' },
    { cle: 'thematique', titre: 'Thématique' },
    { cle: 'origine', titre: 'Origine' },
    { cle: 'date_cible', titre: 'Date cible' },
    { cle: 'en_retard', titre: 'En retard' },
    { cle: 'diffusable', titre: 'À diffuser' }
];
const OPERATEURS: Array<{ cle: RegleFormat['operateur']; titre: string; valeur: boolean }> = [
    { cle: 'egal', titre: 'est égal à', valeur: true },
    { cle: 'different', titre: 'est différent de', valeur: true },
    { cle: 'contient', titre: 'contient', valeur: true },
    { cle: 'vide', titre: 'est vide', valeur: false },
    { cle: 'non_vide', titre: "n'est pas vide", valeur: false },
    { cle: 'vrai', titre: 'est vrai', valeur: false }
];

const regles = ref<RegleFormat[]>([]);
const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');
const avecValeur = (op: string) => OPERATEURS.find(o => o.cle === op)?.valeur ?? false;

async function charger() {
    try {
        regles.value = await apiRida.regles();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function modifier(r: RegleFormat, corps: Partial<RegleFormat>) {
    try {
        await apiRida.modifierRegle(r.id, corps);
        Object.assign(r, corps);
    } catch (e) {
        emit('erreur', message(e));
        await charger();
    }
}

async function ajouter() {
    try {
        await apiRida.ajouterRegle({
            nom: 'Nouvelle règle',
            champ: 'statut',
            operateur: 'egal',
            valeur: '',
            cible: 'ligne',
            couleur_fond: '#FFE699'
        });
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function supprimer(r: RegleFormat) {
    if (!(await confirmer(`Supprimer la règle « ${r.nom || r.champ} » ?`, 'Supprimer'))) return;
    try {
        await apiRida.supprimerRegle(r.id);
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

async function deplacer(index: number, sens: -1 | 1) {
    const autre = regles.value[index + sens];
    const r = regles.value[index];
    if (!autre || !r) return;
    try {
        await Promise.all([
            apiRida.modifierRegle(r.id, { ordre: autre.ordre }),
            apiRida.modifierRegle(autre.id, { ordre: r.ordre })
        ]);
        await charger();
    } catch (e) {
        emit('erreur', message(e));
    }
}

const saisie = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;
const coche = (e: Event) => ((e.target as HTMLInputElement).checked ? 1 : 0);
const couleur = (v: string | null) => v ?? '#ffffff';

onMounted(() => void charger());
</script>

<template>
    <section class="rida-regles">
        <h3>Mise en forme conditionnelle</h3>
        <p class="rida-regles__aide">
            Règles appliquées dans l'ordre ; la dernière qui s'applique l'emporte, propriété par propriété.
        </p>
        <table class="rida-table" aria-label="Règles de mise en forme">
            <thead>
                <tr>
                    <th scope="col">Actif</th>
                    <th scope="col">Nom</th>
                    <th scope="col">Champ</th>
                    <th scope="col">Condition</th>
                    <th scope="col">Valeur</th>
                    <th scope="col">Cible</th>
                    <th scope="col">Texte</th>
                    <th scope="col">Fond</th>
                    <th scope="col">Barré</th>
                    <th scope="col">Gras</th>
                    <th scope="col"></th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="(r, i) in regles" :key="r.id" :data-regle="r.nom">
                    <td>
                        <input
                            type="checkbox"
                            :checked="!!r.actif"
                            aria-label="Règle active"
                            @change="modifier(r, { actif: coche($event) })"
                        />
                    </td>
                    <td>
                        <input
                            :value="r.nom"
                            aria-label="Nom de la règle"
                            @change="modifier(r, { nom: saisie($event) })"
                        />
                    </td>
                    <td>
                        <select :value="r.champ" aria-label="Champ" @change="modifier(r, { champ: saisie($event) })">
                            <option v-for="c in CHAMPS" :key="c.cle" :value="c.cle">{{ c.titre }}</option>
                        </select>
                    </td>
                    <td>
                        <select
                            :value="r.operateur"
                            aria-label="Condition"
                            @change="modifier(r, { operateur: saisie($event) as RegleFormat['operateur'] })"
                        >
                            <option v-for="o in OPERATEURS" :key="o.cle" :value="o.cle">{{ o.titre }}</option>
                        </select>
                    </td>
                    <td>
                        <input
                            v-if="avecValeur(r.operateur)"
                            :value="r.valeur"
                            aria-label="Valeur"
                            @change="modifier(r, { valeur: saisie($event) })"
                        />
                    </td>
                    <td>
                        <select
                            :value="r.cible"
                            aria-label="Cible"
                            @change="modifier(r, { cible: saisie($event) as RegleFormat['cible'] })"
                        >
                            <option value="ligne">Ligne</option>
                            <option value="cellule">Cellule</option>
                        </select>
                    </td>
                    <td>
                        <input
                            type="color"
                            :value="couleur(r.couleur_texte)"
                            aria-label="Couleur du texte"
                            @change="modifier(r, { couleur_texte: saisie($event) })"
                        />
                        <button
                            type="button"
                            aria-label="Retirer la couleur du texte"
                            :disabled="!r.couleur_texte"
                            @click="modifier(r, { couleur_texte: '' as unknown as null })"
                        >
                            ∅
                        </button>
                    </td>
                    <td>
                        <input
                            type="color"
                            :value="couleur(r.couleur_fond)"
                            aria-label="Couleur de fond"
                            @change="modifier(r, { couleur_fond: saisie($event) })"
                        />
                        <button
                            type="button"
                            aria-label="Retirer la couleur de fond"
                            :disabled="!r.couleur_fond"
                            @click="modifier(r, { couleur_fond: '' as unknown as null })"
                        >
                            ∅
                        </button>
                    </td>
                    <td>
                        <input
                            type="checkbox"
                            :checked="!!r.barre"
                            aria-label="Texte barré"
                            @change="modifier(r, { barre: coche($event) })"
                        />
                    </td>
                    <td>
                        <input
                            type="checkbox"
                            :checked="!!r.gras"
                            aria-label="Texte en gras"
                            @change="modifier(r, { gras: coche($event) })"
                        />
                    </td>
                    <td class="rida-actions">
                        <button type="button" :disabled="i === 0" aria-label="Monter la règle" @click="deplacer(i, -1)">
                            ▲
                        </button>
                        <button
                            type="button"
                            :disabled="i === regles.length - 1"
                            aria-label="Descendre la règle"
                            @click="deplacer(i, 1)"
                        >
                            ▼
                        </button>
                        <button type="button" aria-label="Supprimer la règle" @click="supprimer(r)">🗑</button>
                    </td>
                </tr>
                <tr v-if="!regles.length">
                    <td colspan="11" class="rida-vide">Aucune règle.</td>
                </tr>
            </tbody>
        </table>
        <button type="button" @click="ajouter">➕ Ajouter une règle</button>
    </section>
</template>
