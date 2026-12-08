<!-- Séquences et apprenants inscrits : même saisie sur la page du SAMU et dans la plateforme -->
<script setup lang="ts">
import { computed, ref } from 'vue';
import {
    PROFILS,
    type ActionsInscription,
    type Apprenant,
    type EtatInscriptions,
    type Inscrit,
    type SequenceInscriptions
} from '@/api/inscriptions';
import { libellePopulation } from './formations';

const props = defineProps<{
    etat: EtatInscriptions;
    actions: ActionsInscription;
    /** Plateforme : adresse de la feuille d'émargement d'une séquence */
    emargement?: (reference: string) => string;
    /** Administrateur : effacement définitif d'un apprenant, historique compris */
    effacer?: (i: Inscrit) => void;
}>();
const emit = defineEmits<{ change: [] }>();

const vide = (): Apprenant => ({ nom: '', prenom: '', profil: 'ARM', email: '' });
/** Saisie ouverte : un ajout (référence) ou une modification (identifiant) */
const saisie = ref<{ reference: string; id?: number; a: Apprenant } | null>(null);
const aRetirer = ref<number | null>(null);
const erreur = ref('');

const doublons = computed(() => {
    const vus = new Map<string, number>();
    const cle = (i: Inscrit) => `${i.prenom} ${i.nom}`.toLocaleLowerCase('fr');
    for (const s of props.etat.sequences) for (const i of s.inscrits) vus.set(cle(i), (vus.get(cle(i)) ?? 0) + 1);
    return [...vus].filter(([, n]) => n > 1).map(([nom]) => nom);
});
const quand = (s: SequenceInscriptions) =>
    `${new Date(`${s.date}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}, ${s.debut} - ${s.fin}`;

function ouvrir(reference: string, i?: Inscrit) {
    erreur.value = '';
    const a = i ? { nom: i.nom, prenom: i.prenom, profil: i.profil, email: i.email } : vide();
    saisie.value = { reference, id: i?.id, a };
}

async function executer(action: () => Promise<unknown>) {
    erreur.value = '';
    try {
        await action();
        saisie.value = null;
        aRetirer.value = null;
    } catch (e) {
        erreur.value = e instanceof Error ? e.message : 'Action impossible';
    }
    // Relu aussi après un échec : places prises entre-temps
    emit('change');
}
const valider = () => {
    const s = saisie.value!;
    return executer(() => (s.id ? props.actions.modifier(s.id, s.a) : props.actions.ajouter(s.reference, s.a)));
};
</script>

<template>
    <div class="fi">
        <p v-if="erreur" class="fi-alerte" role="alert">{{ erreur }}</p>
        <p v-if="doublons.length" class="fi-alerte">Inscrits plusieurs fois : {{ doublons.join(', ') }}.</p>
        <div v-if="etat.orphelins.length" class="fi-alerte">
            <p>Séquence supprimée du planning, à réinscrire :</p>
            <ul>
                <li v-for="i in etat.orphelins" :key="i.id">
                    {{ i.prenom }} {{ i.nom }} (inscription du {{ i.avant }})
                    <button type="button" class="fi-lien" @click="executer(() => actions.retirer(i.id))">
                        Retirer
                    </button>
                </li>
            </ul>
        </div>
        <section v-for="s in etat.sequences" :key="s.reference" class="fi-sequence">
            <header>
                <div>
                    <strong>{{ quand(s) }}</strong>
                    <span>{{ s.salle }} · {{ libellePopulation(s.population) }} · {{ s.formateurs.join(' + ') }}</span>
                </div>
                <span class="fi-places" :class="{ 'fi-complet': s.inscrits.length >= s.capacite }">
                    {{ s.inscrits.length }} / {{ s.capacite }}
                </span>
                <a v-if="emargement" class="fi-lien" :href="emargement(s.reference)" download>Émargement</a>
            </header>
            <ul>
                <li v-for="i in s.inscrits" :key="i.id">
                    <span>
                        <strong>{{ i.nom }}</strong> {{ i.prenom }} · {{ i.profil }}
                        <template v-if="i.email"> · {{ i.email }}</template>
                        <em v-if="i.avant" class="fi-alerte"> Séquence déplacée (était le {{ i.avant }})</em>
                    </span>
                    <button type="button" class="fi-lien" @click="ouvrir(s.reference, i)">Modifier</button>
                    <button v-if="aRetirer !== i.id" type="button" class="fi-lien" @click="aRetirer = i.id">
                        Retirer
                    </button>
                    <button
                        v-else
                        type="button"
                        class="fi-lien fi-alerte"
                        @click="executer(() => actions.retirer(i.id))"
                    >
                        Confirmer le retrait
                    </button>
                    <button v-if="effacer" type="button" class="fi-lien fi-alerte" @click="effacer(i)">Effacer</button>
                </li>
            </ul>
            <form v-if="saisie?.reference === s.reference" class="fi-saisie" @submit.prevent="valider">
                <input v-model="saisie.a.nom" aria-label="Nom" placeholder="Nom" required maxlength="100" />
                <input v-model="saisie.a.prenom" aria-label="Prénom" placeholder="Prénom" required maxlength="100" />
                <select v-model="saisie.a.profil" aria-label="Profil">
                    <option v-for="p in PROFILS" :key="p">{{ p }}</option>
                </select>
                <input
                    v-model="saisie.a.email"
                    type="email"
                    aria-label="Mail (facultatif)"
                    placeholder="Mail (facultatif)"
                />
                <button type="submit">{{ saisie.id ? 'Enregistrer' : 'Inscrire' }}</button>
                <button type="button" class="fi-lien" @click="saisie = null">Annuler</button>
            </form>
            <button
                v-else-if="s.inscrits.length < s.capacite"
                type="button"
                class="fi-lien"
                @click="ouvrir(s.reference)"
            >
                + Inscrire un apprenant
            </button>
        </section>
    </div>
</template>

<style>
.fi-sequence {
    margin: 12px 0;
    padding: 12px 14px;
    border: 1px solid #c9d4ea;
    border-radius: 10px;
    background: #fff;
    color: #1f2d3d;
}
.fi-sequence header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}
.fi-sequence header > div {
    display: flex;
    flex: 1;
    flex-direction: column;
}
.fi-sequence ul {
    margin: 8px 0;
    padding: 0;
    list-style: none;
}
.fi-sequence li {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding: 4px 0;
    border-top: 1px solid #eef1f6;
}
.fi-sequence li > span {
    flex: 1;
}
.fi-places {
    padding: 2px 10px;
    border-radius: 999px;
    background: #e3f0fc;
    font-weight: 700;
}
.fi-complet {
    background: #f8e1dc;
}
.fi button.fi-lien,
.fi a.fi-lien {
    width: auto;
    margin: 0;
    padding: 2px 4px;
    border: 0;
    background: none;
    color: #2f62b5;
    text-decoration: underline;
    cursor: pointer;
}
.fi .fi-alerte {
    color: #a8412f;
}
.fi-saisie {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
}
.fi .fi-saisie input,
.fi .fi-saisie select {
    width: auto;
    margin: 0;
    padding: 6px 8px;
}
.fi .fi-saisie button[type='submit'] {
    width: auto;
    margin: 0;
    padding: 6px 14px;
}
</style>
