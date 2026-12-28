<!-- Réglages des textes ajoutés sur les pages de l'export : contenu, page, police, taille, couleurs, mise en forme -->
<script setup lang="ts">
import { computed } from 'vue';
import { POLICES, type TexteAjoute } from './textes';

const props = defineProps<{ textes: TexteAjoute[]; choisi: number | null; feuilles: number }>();
const emit = defineEmits<{ choisir: [id: number]; ajouter: []; supprimer: [id: number]; fermer: [] }>();

/** Texte en cours de réglage : objet de la liste, modifié en place */
const texte = computed(() => props.textes.find(t => t.id === props.choisi));
const ALIGNEMENTS: [TexteAjoute['alignement'], string][] = [
    ['left', 'Gauche'],
    ['center', 'Centre'],
    ['right', 'Droite']
];
const extrait = (t: TexteAjoute, i: number) => `${i + 1}. ${t.texte.split('\n')[0]!.slice(0, 24) || '(vide)'}`;
</script>

<template>
    <div id="affPanneauTextes" class="aff-textes">
        <div class="aff-textes__ligne">
            <button
                v-for="(t, i) in textes"
                :key="t.id"
                type="button"
                class="aff-btn"
                :class="{ 'aff-btn-primary': t.id === choisi }"
                @click="emit('choisir', t.id)"
            >
                {{ extrait(t, i) }}
            </button>
            <button type="button" class="aff-btn" @click="emit('ajouter')">+ Texte</button>
            <span class="aff-muted aff-textes__aide">Faites glisser un texte sur la page pour le placer.</span>
            <button type="button" class="aff-btn aff-textes__fermer" @click="emit('fermer')">Masquer</button>
        </div>
        <div v-if="texte" class="aff-textes__ligne">
            <textarea v-model="texte.texte" rows="2" maxlength="1000" aria-label="Texte"></textarea>
            <label>
                Page
                <select
                    :value="texte.page ?? ''"
                    @change="
                        texte.page =
                            ($event.target as HTMLSelectElement).value === ''
                                ? null
                                : Number(($event.target as HTMLSelectElement).value)
                    "
                >
                    <option value="">Toutes</option>
                    <option v-for="n in feuilles" :key="n" :value="n - 1">{{ n }}</option>
                </select>
            </label>
            <label>
                Police
                <select v-model="texte.police">
                    <option v-for="p in POLICES" :key="p">{{ p }}</option>
                </select>
            </label>
            <label>Taille <input v-model.number="texte.taille" type="number" min="6" max="96" /></label>
            <label>Couleur <input v-model="texte.couleur" type="color" /></label>
            <label>
                <input
                    type="checkbox"
                    :checked="!!texte.fond"
                    @change="texte.fond = ($event.target as HTMLInputElement).checked ? '#fff3b0' : null"
                />
                Fond
            </label>
            <input v-if="texte.fond" v-model="texte.fond" type="color" aria-label="Couleur du fond" />
            <label><input v-model="texte.gras" type="checkbox" /> <b>Gras</b></label>
            <label><input v-model="texte.italique" type="checkbox" /> <i>Italique</i></label>
            <label>
                Alignement
                <select v-model="texte.alignement">
                    <option v-for="[v, nom] in ALIGNEMENTS" :key="v" :value="v">{{ nom }}</option>
                </select>
            </label>
            <label>
                Largeur
                <input
                    type="range"
                    min="5"
                    max="100"
                    :value="Math.round(texte.w * 100)"
                    @input="texte.w = Number(($event.target as HTMLInputElement).value) / 100"
                />
            </label>
            <button type="button" class="aff-btn" @click="emit('supprimer', texte.id)">Supprimer</button>
        </div>
    </div>
</template>

<style>
.aff-textes {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 14px;
    background: #fff;
    border-bottom: 1px solid #cfd8e6;
    font-size: 13px;
}
.aff-textes__ligne {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
}
.aff-textes label {
    display: flex;
    align-items: center;
    gap: 5px;
    margin: 0;
    white-space: nowrap;
}
.aff-textes select,
.aff-textes input {
    width: auto;
    margin: 0;
}
.aff-textes textarea {
    width: 280px;
    resize: vertical;
}
.aff-textes input[type='number'] {
    width: 64px;
}
.aff-textes input[type='color'] {
    width: 42px;
    height: 28px;
    padding: 2px;
}
.aff-textes input[type='range'] {
    width: 130px;
}
.aff-textes__aide {
    flex: 1;
}
</style>
