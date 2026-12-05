<!-- RIDA › saisie de plusieurs adresses e-mail : propositions parmi les comptes de l'application dès les premières
     lettres du nom ou de l'adresse, adresses extérieures acceptées (Entrée, virgule, point-virgule ou sortie du champ). -->
<script setup lang="ts">
import { ref, watch } from 'vue';
import { apiRida, type DestinatairePropose } from '@/api/rida';

const adresses = defineModel<string[]>({ required: true });
defineProps<{ libelle: string }>();

const saisie = ref('');
const propositions = ref<DestinatairePropose[]>([]);
const actif = ref(-1);
const invalide = ref(false);
const MAX = 20;

const valide = (a: string) => /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(a);

function ajouter(adresse: string) {
    const a = adresse.trim();
    if (!a) return true;
    if (!valide(a)) {
        invalide.value = true;
        return false;
    }
    invalide.value = false;
    if (!adresses.value.some(x => x.toLowerCase() === a.toLowerCase()) && adresses.value.length < MAX)
        adresses.value = [...adresses.value, a];
    saisie.value = '';
    propositions.value = [];
    actif.value = -1;
    return true;
}

let minuteur: ReturnType<typeof setTimeout> | undefined;
watch(saisie, v => {
    invalide.value = false;
    clearTimeout(minuteur);
    const q = v.trim();
    if (q.length < 2) {
        propositions.value = [];
        return;
    }
    minuteur = setTimeout(() => {
        void apiRida
            .destinatairesMail(q)
            .then(r => {
                if (saisie.value.trim() === q)
                    propositions.value = r.filter(
                        p => !adresses.value.some(a => a.toLowerCase() === p.email.toLowerCase())
                    );
                actif.value = -1;
            })
            .catch(() => (propositions.value = []));
    }, 200);
});

function touche(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' && propositions.value.length) {
        e.preventDefault();
        actif.value = (actif.value + 1) % propositions.value.length;
    } else if (e.key === 'ArrowUp' && propositions.value.length) {
        e.preventDefault();
        actif.value = (actif.value - 1 + propositions.value.length) % propositions.value.length;
    } else if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
        const choix = propositions.value[actif.value];
        if (e.key === 'Enter') e.preventDefault();
        if (choix) {
            e.preventDefault();
            ajouter(choix.email);
        } else if (saisie.value.trim()) {
            e.preventDefault();
            ajouter(saisie.value);
        }
    } else if (e.key === 'Backspace' && !saisie.value && adresses.value.length) {
        adresses.value = adresses.value.slice(0, -1);
    } else if (e.key === 'Escape') {
        propositions.value = [];
    }
}

const retirer = (a: string) => (adresses.value = adresses.value.filter(x => x !== a));
// Sortie du champ : une adresse tapée est conservée ; le clic sur une proposition passe avant (mousedown)
const sortie = () => setTimeout(() => ((propositions.value = []), saisie.value.trim() && ajouter(saisie.value)), 150);
</script>

<template>
    <div class="rida-destinataires">
        <label class="rida-destinataires__etiquette" for="ridaDestinataires">{{ libelle }}</label>
        <div class="rida-destinataires__champ" :class="{ 'rida-destinataires__champ--invalide': invalide }">
            <span v-for="a in adresses" :key="a" class="rida-destinataires__puce">
                {{ a }}
                <button type="button" :aria-label="`Retirer ${a}`" @click="retirer(a)">✕</button>
            </span>
            <input
                id="ridaDestinataires"
                v-model="saisie"
                type="text"
                autocomplete="off"
                role="combobox"
                aria-autocomplete="list"
                :aria-expanded="propositions.length > 0"
                placeholder="Nom ou adresse e-mail…"
                @keydown="touche"
                @blur="sortie"
            />
        </div>
        <ul v-if="propositions.length" class="rida-destinataires__liste" role="listbox">
            <li
                v-for="(p, i) in propositions"
                :key="p.email"
                role="option"
                :aria-selected="i === actif"
                :class="{ 'rida-destinataires__option--active': i === actif }"
                @mousedown.prevent="ajouter(p.email)"
            >
                <strong>{{ p.nom }}</strong> <small>{{ p.email }}</small>
            </li>
        </ul>
        <small v-if="invalide" class="rida-rouge">Adresse e-mail invalide.</small>
        <small v-else class="rida-destinataires__aide">
            Vide : chaque mail part au chef de projet du RIDA. Adresses extérieures acceptées (Entrée pour valider).
        </small>
    </div>
</template>
