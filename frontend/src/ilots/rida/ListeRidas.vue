<!-- RIDA › liste : un RIDA par projet de déploiement, chef de projet modifiable en place, synthèse (ouvertes, en retard,
     à diffuser), filtre par statut ; l'administrateur crée un RIDA. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiRida, type Rida, type ThemeRida } from '@/api/rida';
import { useConfirmation } from '@/composants/confirmation';
import { surReouverture } from '@/ilots/activation';
import { dateHeureFr, GROUPES } from './calculs';
import { consoliderParChef, etatAsana, LIBELLE_ETAT } from './consolidation';
import ExportRida from './ExportRida.vue';
import EnteteTri from './EnteteTri.vue';
import RubriqueRida from './RubriqueRida.vue';
import AppariementAsana from './AppariementAsana.vue';
import IconeRida from './IconeRida.vue';
import SynchroAsana from './SynchroAsana.vue';
import { basculerTriSimple, trierPar, type EtatTri } from './tri';

const props = defineProps<{ admin: boolean }>();
const confirmer = useConfirmation();
const emit = defineEmits<{ ouvrir: [Rida]; erreur: [string] }>();

const ridas = ref<Rida[]>([]);
const utilisateurs = ref<Array<{ id: number; nom: string }>>([]);
const themes = ref<ThemeRida[]>([]);
const selection = ref<number[]>([]);
const exportOuvert = ref(false);
const ongletExport = ref<'excel' | 'mail'>('excel');
const exportUnique = ref<Rida | null>(null);
const asanaPour = ref<Rida | null>(null);
const appariementPour = ref<Rida | null>(null);
const chefFiltre = ref('');
const filtre = ref<'tous' | Rida['statut']>('tous');
const nouveau = ref('');
const nouveauType = ref<Rida['type']>('samu');

// RIDA masqués de l'affichage (propre à ce navigateur) : rien n'est supprimé
const CLE_MASQUES = 'rida.liste.masques';
function lireMasques(): number[] {
    try {
        const v = JSON.parse(localStorage.getItem(CLE_MASQUES) ?? '[]');
        return Array.isArray(v) ? v.filter(x => Number.isInteger(x)) : [];
    } catch {
        return [];
    }
}
const masques = ref<number[]>(lireMasques());
function memoriserMasques() {
    try {
        localStorage.setItem(CLE_MASQUES, JSON.stringify(masques.value));
    } catch {
        /* stockage indisponible */
    }
}
function masquer(r: Rida) {
    masques.value = [...masques.value, r.id];
    selection.value = selection.value.filter(id => id !== r.id);
    memoriserMasques();
}
function toutAfficher() {
    masques.value = [];
    memoriserMasques();
}
const nbMasques = computed(() => ridas.value.filter(r => masques.value.includes(r.id)).length);

async function supprimerRida(r: Rida) {
    if (
        !(await confirmer(
            `Supprimer définitivement le RIDA « ${r.nom} » avec ses lignes, commentaires et historique ? Cette action est irréversible.`,
            'Supprimer'
        ))
    )
        return;
    try {
        await apiRida.supprimer(r.id);
        masques.value = masques.value.filter(id => id !== r.id);
        memoriserMasques();
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Suppression impossible');
    }
}

const filtrees = computed(() =>
    ridas.value.filter(
        r =>
            !masques.value.includes(r.id) &&
            (filtre.value === 'tous' || r.statut === filtre.value) &&
            (!chefFiltre.value || String(r.chef_projet_id ?? '') === chefFiltre.value)
    )
);
// Tri d'affichage de chaque tableau (clic sur l'entête)
const tri = ref<EtatTri | null>(null);
const triConsolide = ref<EtatTri | null>(null);
const nomTheme = (r: Rida) =>
    r.theme_id ? (themes.value.find(t => t.id === r.theme_id)?.nom ?? '') : 'Thème par défaut';
const valeurListe = (r: Rida, cle: string) => {
    switch (cle) {
        case 'selection':
            return selection.value.includes(r.id) ? 1 : 0;
        case 'theme':
            return nomTheme(r);
        case 'etat_asana':
            return LIBELLE_ETAT[etatAsana(r)];
        case 'derniere_maj':
            return r.derniere_maj;
        case 'asana_project_url':
            return r.asana_project_url;
        default: {
            const v = (r as unknown as Record<string, string | number | null>)[cle];
            return typeof v === 'string' ? v.toLowerCase() : v;
        }
    }
};
const affiches = computed(() => trierPar(filtrees.value, tri.value, valeurListe));
const consolideBrut = computed(() => consoliderParChef(ridas.value));
const consolide = computed(() =>
    trierPar(consolideBrut.value, triConsolide.value, (c, cle) =>
        cle === 'asana'
            ? c.asanaErreurs * 1e6 + c.asanaAEnvoyer
            : cle === 'chef'
              ? c.chef.toLowerCase()
              : (c as never)[cle]
    )
);
const COLONNES_LISTE = [
    { cle: 'nom', titre: 'RIDA' },
    { cle: 'chef_projet_nom', titre: 'Chef de projet' },
    { cle: 'statut', titre: 'Statut' },
    { cle: 'theme', titre: 'Thème' },
    { cle: 'asana_project_url', titre: 'Projet ASANA' },
    { cle: 'nb_ouvertes', titre: 'Lignes ouvertes' },
    { cle: 'nb_en_retard', titre: 'En retard' },
    { cle: 'nb_a_diffuser', titre: 'À diffuser' },
    { cle: 'derniere_maj', titre: 'Dernière mise à jour' },
    { cle: 'etat_asana', titre: 'ASANA' }
];
const COLONNES_CONSOLIDE = [
    { cle: 'chef', titre: 'Chef de projet' },
    { cle: 'nbRida', titre: 'RIDA' },
    { cle: 'ouvertes', titre: 'Ouvertes' },
    { cle: 'enRetard', titre: 'En retard' },
    { cle: 'aDiffuser', titre: 'À diffuser' },
    { cle: 'derniereMaj', titre: 'Dernière mise à jour' },
    { cle: 'asana', titre: 'ASANA' }
];
const exporter = (r: Rida | null, onglet: 'excel' | 'mail') => {
    exportUnique.value = r;
    ongletExport.value = onglet;
    exportOuvert.value = true;
};
const total = computed(() => ({
    ouvertes: affiches.value.reduce((n, r) => n + r.nb_ouvertes, 0),
    retard: affiches.value.reduce((n, r) => n + r.nb_en_retard, 0),
    diffuser: affiches.value.reduce((n, r) => n + r.nb_a_diffuser, 0)
}));

async function charger() {
    try {
        const [r, u, t] = await Promise.all([apiRida.liste(), apiRida.utilisateurs(), apiRida.themes()]);
        ridas.value = r;
        // Ordre alphabétique du libellé affiché (prénom puis nom)
        utilisateurs.value = [...u].sort((x, y) => x.nom.localeCompare(y.nom, 'fr', { sensitivity: 'base' }));
        themes.value = t.themes;
        selection.value = selection.value.filter(id => r.some(x => x.id === id));
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Chargement impossible');
    }
}

async function changerChef(r: Rida, valeur: string) {
    try {
        await apiRida.modifier(r.id, { chef_projet_id: valeur ? Number(valeur) : null });
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    }
}

async function changerTheme(r: Rida, valeur: string) {
    try {
        await apiRida.modifier(r.id, { theme_id: valeur ? Number(valeur) : null });
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    }
}

const selectionnes = computed(() => ridas.value.filter(r => selection.value.includes(r.id)));
const toutCoche = computed(
    () => affiches.value.length > 0 && affiches.value.every(r => selection.value.includes(r.id))
);
function basculerTout(coche: boolean) {
    const ids = affiches.value.map(r => r.id);
    selection.value = coche
        ? [...new Set([...selection.value, ...ids])]
        : selection.value.filter(id => !ids.includes(id));
}

async function changerProjetAsana(r: Rida, valeur: string) {
    try {
        // Le projet se retrouve depuis l'adresse : l'ancien identifiant (et la section « RIDA » mémorisée) sont écartés
        await apiRida.modifier(r.id, { asana_project_url: valeur.trim(), asana_project_gid: '' });
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    }
}

async function changerStatut(r: Rida, valeur: string) {
    try {
        await apiRida.modifier(r.id, { statut: valeur as Rida['statut'] });
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Modification impossible');
    }
}

async function creer() {
    if (!nouveau.value.trim()) return;
    try {
        await apiRida.creer({ nom: nouveau.value.trim(), type: nouveauType.value });
        nouveau.value = '';
        await charger();
    } catch (e) {
        emit('erreur', e instanceof Error ? e.message : 'Création impossible');
    }
}

onMounted(() => void charger());
surReouverture(() => void charger());
defineExpose({ charger });
</script>

<template>
    <section class="rida-liste">
        <h2 class="rida-onglet-titre"><IconeRida nom="liste" tuile />Liste des RIDA</h2>
        <RubriqueRida
            id="liste-filtres"
            icone="filtre"
            description="Recherche, filtres et création"
            titre="Filtres et actions"
            ouvert-par-defaut
        >
            <div class="rida-liste__barre">
                <label>
                    Afficher
                    <select id="ridaFiltreStatut" v-model="filtre">
                        <option value="tous">Tous les RIDA</option>
                        <option v-for="g in GROUPES" :key="g.cle" :value="g.cle">{{ g.titre }}</option>
                    </select>
                </label>
                <label>
                    Chef de projet
                    <select v-model="chefFiltre" aria-label="Filtrer par chef de projet">
                        <option value="">Tous</option>
                        <option v-for="u in utilisateurs" :key="u.id" :value="String(u.id)">{{ u.nom }}</option>
                    </select>
                </label>
                <span id="ridaTotaux" class="rida-liste__totaux">
                    {{ affiches.length }} RIDA · {{ total.ouvertes }} ligne(s) ouverte(s) ·
                    <strong :class="{ 'rida-rouge': total.retard }">{{ total.retard }} en retard</strong> ·
                    {{ total.diffuser }} à diffuser
                </span>
                <button
                    v-if="nbMasques"
                    type="button"
                    class="rida-liste__masques"
                    :title="`Réafficher les ${nbMasques} RIDA masqué(s)`"
                    @click="toutAfficher"
                >
                    👁 Afficher les RIDA masqués ({{ nbMasques }})
                </button>
                <button
                    id="ridaExporter"
                    type="button"
                    :title="selection.length ? '' : 'Cochez les RIDA à exporter, ou exportez tous les RIDA affichés'"
                    @click="exporter(null, 'excel')"
                >
                    ⬇ Exporter {{ selection.length ? `la sélection (${selection.length})` : 'les RIDA affichés' }}…
                </button>
                <form v-if="props.admin" class="rida-liste__creation" @submit.prevent="creer">
                    <input
                        id="ridaNouveauNom"
                        v-model="nouveau"
                        aria-label="Nom du nouveau RIDA"
                        placeholder="Nouveau RIDA (ex. 49_Angers)"
                    />
                    <select v-model="nouveauType" aria-label="Type de RIDA">
                        <option value="samu">SAMU</option>
                        <option value="transverse">Transverse</option>
                        <option value="modele">Modèle</option>
                    </select>
                    <button id="ridaCreer" type="submit">Créer</button>
                </form>
            </div>
        </RubriqueRida>
        <RubriqueRida
            id="liste-consolide"
            icone="equipe"
            description="Indicateurs par chef de projet"
            :titre="`Vue consolidée des RIDA actifs (${consolide.length} chef(s) de projet)`"
            ouvert-par-defaut
        >
            <table class="rida-table rida-consolide__table" aria-label="Vue consolidée par chef de projet">
                <thead>
                    <tr>
                        <EnteteTri
                            v-for="c in COLONNES_CONSOLIDE"
                            :key="c.cle"
                            :cle="c.cle"
                            :titre="c.titre"
                            :tri="triConsolide"
                            @trier="triConsolide = basculerTriSimple(triConsolide, $event)"
                        />
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="c in consolide" :key="c.chef">
                        <th scope="row" class="rida-consolide__chef">{{ c.chef }}</th>
                        <td class="rida-consolide__nombre">
                            <span class="rida-pastille-nb">{{ c.nbRida }}</span>
                        </td>
                        <td class="rida-consolide__nombre">
                            <span class="rida-pastille-nb">{{ c.ouvertes }}</span>
                        </td>
                        <td class="rida-consolide__nombre">
                            <span class="rida-pastille-nb" :class="{ 'rida-pastille-nb--retard': c.enRetard }">{{
                                c.enRetard
                            }}</span>
                        </td>
                        <td class="rida-consolide__nombre">
                            <span class="rida-pastille-nb" :class="{ 'rida-pastille-nb--diffuser': c.aDiffuser }">{{
                                c.aDiffuser
                            }}</span>
                        </td>
                        <td>{{ dateHeureFr(c.derniereMaj) }}</td>
                        <td>
                            <span v-if="c.asanaErreurs" class="rida-etat-asana rida-etat-asana--erreur"
                                >⚠ {{ c.asanaErreurs }} erreur(s)</span
                            >
                            <span v-else-if="c.asanaAEnvoyer" class="rida-etat-asana rida-etat-asana--envoyer"
                                >{{ c.asanaAEnvoyer }} ligne(s) à envoyer</span
                            >
                            <span v-else class="rida-etat-asana rida-etat-asana--jour">✓ À jour</span>
                        </td>
                    </tr>
                </tbody>
            </table>
        </RubriqueRida>
        <RubriqueRida
            id="liste-ridas"
            icone="liste"
            description="Ouvrir, archiver ou supprimer un RIDA"
            titre="RIDA"
            ouvert-par-defaut
        >
            <table id="ridaTableListe" class="rida-table" aria-label="Liste des RIDA">
                <thead>
                    <tr>
                        <th scope="col">
                            <input
                                type="checkbox"
                                aria-label="Sélectionner tous les RIDA affichés"
                                :checked="toutCoche"
                                @change="basculerTout(($event.target as HTMLInputElement).checked)"
                            />
                        </th>
                        <EnteteTri
                            v-for="c in COLONNES_LISTE"
                            :key="c.cle"
                            :cle="c.cle"
                            :titre="c.titre"
                            :tri="tri"
                            @trier="tri = basculerTriSimple(tri, $event)"
                        />
                        <th scope="col">Actions</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="r in affiches" :key="r.id" :data-rida="r.nom">
                        <td>
                            <input
                                v-model="selection"
                                type="checkbox"
                                :value="r.id"
                                :aria-label="`Sélectionner ${r.nom}`"
                            />
                        </td>
                        <td>
                            <button type="button" class="rida-lien" @click="emit('ouvrir', r)">{{ r.nom }}</button>
                        </td>
                        <td>
                            <select
                                :value="r.chef_projet_id ?? ''"
                                :aria-label="`Chef de projet de ${r.nom}`"
                                @change="changerChef(r, ($event.target as HTMLSelectElement).value)"
                            >
                                <option value="">—</option>
                                <option v-for="u in utilisateurs" :key="u.id" :value="u.id">{{ u.nom }}</option>
                            </select>
                        </td>
                        <td>
                            <select
                                :value="r.statut"
                                :aria-label="`Statut de ${r.nom}`"
                                @change="changerStatut(r, ($event.target as HTMLSelectElement).value)"
                            >
                                <option v-for="g in GROUPES" :key="g.cle" :value="g.cle">
                                    {{
                                        g.cle === 'actif'
                                            ? 'Actif'
                                            : g.cle === 'transverse'
                                              ? 'Transverse'
                                              : 'Historique'
                                    }}
                                </option>
                            </select>
                        </td>
                        <td>
                            <select
                                :value="r.theme_id ?? ''"
                                :aria-label="`Thème de ${r.nom}`"
                                @change="changerTheme(r, ($event.target as HTMLSelectElement).value)"
                            >
                                <option value="">Thème par défaut</option>
                                <option v-for="t in themes" :key="t.id" :value="t.id">{{ t.nom }}</option>
                            </select>
                        </td>
                        <td class="rida-liste__asana">
                            <input
                                type="url"
                                :value="r.asana_project_url ?? ''"
                                :aria-label="`Projet ASANA de ${r.nom}`"
                                placeholder="https://app.asana.com/0/…"
                                @change="changerProjetAsana(r, ($event.target as HTMLInputElement).value)"
                            />
                            <button
                                type="button"
                                class="rida-liste__asana-chaine"
                                :title="
                                    r.asana_project_url
                                        ? 'Modifier ou rompre le lien ASANA'
                                        : 'Associer à un projet ASANA'
                                "
                                :aria-label="`Associer ${r.nom} à un projet ASANA`"
                                @click="appariementPour = r"
                            >
                                <svg
                                    v-if="r.asana_project_url"
                                    class="rida-liste__chaine rida-liste__chaine--liee"
                                    viewBox="0 0 24 24"
                                    width="18"
                                    height="18"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    aria-hidden="true"
                                >
                                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                                </svg>
                                <svg
                                    v-else
                                    class="rida-liste__chaine rida-liste__chaine--libre"
                                    viewBox="0 0 24 24"
                                    width="18"
                                    height="18"
                                    fill="none"
                                    stroke="currentColor"
                                    stroke-width="2"
                                    stroke-linecap="round"
                                    stroke-linejoin="round"
                                    aria-hidden="true"
                                >
                                    <path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                                    <path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                                    <path d="M8 2v3M2 8h3M16 22v-3M22 16h-3" />
                                </svg>
                            </button>
                            <a
                                v-if="/^https?:\/\//i.test(r.asana_project_url ?? '')"
                                class="rida-liste__asana-lien"
                                :href="r.asana_project_url ?? ''"
                                target="_blank"
                                rel="noopener noreferrer"
                                :title="`Ouvrir le projet ASANA de ${r.nom}`"
                                :aria-label="`Ouvrir le projet ASANA de ${r.nom} (nouvel onglet)`"
                                >↗</a
                            >
                        </td>
                        <td>{{ r.nb_ouvertes }}</td>
                        <td :class="{ 'rida-rouge': r.nb_en_retard }">{{ r.nb_en_retard }}</td>
                        <td>{{ r.nb_a_diffuser }}</td>
                        <td>{{ dateHeureFr(r.derniere_maj) }}</td>
                        <td :class="{ 'rida-rouge': etatAsana(r) === 'erreurs' }">
                            {{ LIBELLE_ETAT[etatAsana(r)]
                            }}<template v-if="etatAsana(r) === 'a-envoyer'"> ({{ r.asana_a_envoyer }})</template>
                        </td>
                        <td class="rida-actions">
                            <button type="button" class="rida-lien" @click="emit('ouvrir', r)">Ouvrir</button>
                            <button
                                type="button"
                                :aria-label="`Masquer ${r.nom}`"
                                title="Masquer ce RIDA de la liste"
                                @click="masquer(r)"
                            >
                                👁
                            </button>
                            <button type="button" :aria-label="`Exporter ${r.nom}`" @click="exporter(r, 'excel')">
                                ⬇
                            </button>
                            <button type="button" :aria-label="`Mail de ${r.nom}`" @click="exporter(r, 'mail')">
                                ✉
                            </button>
                            <button
                                type="button"
                                :aria-label="`Mettre à jour ASANA pour ${r.nom}`"
                                :disabled="etatAsana(r) === 'sans-projet'"
                                title="Mettre à jour ASANA"
                                @click="asanaPour = r"
                            >
                                <img class="rida-logo-asana" src="/img/asana-logo.png" alt="" aria-hidden="true" />
                            </button>
                            <button
                                v-if="props.admin"
                                type="button"
                                class="rida-actions__suppression"
                                :aria-label="`Supprimer ${r.nom}`"
                                title="Supprimer ce RIDA (définitif)"
                                @click="supprimerRida(r)"
                            >
                                🗑
                            </button>
                        </td>
                    </tr>
                    <tr v-if="!affiches.length">
                        <td colspan="12" class="rida-vide">Aucun RIDA.</td>
                    </tr>
                </tbody>
            </table>
        </RubriqueRida>
        <ExportRida
            v-if="exportOuvert"
            :ridas="exportUnique ? [exportUnique] : selectionnes.length ? selectionnes : affiches"
            :onglet-initial="ongletExport"
            @close="exportOuvert = false"
            @erreur="emit('erreur', $event)"
        />
        <AppariementAsana
            v-if="appariementPour"
            :rida="appariementPour"
            @close="appariementPour = null"
            @erreur="emit('erreur', $event)"
            @modifie="charger"
        />
        <SynchroAsana
            v-if="asanaPour"
            :rida-id="asanaPour.id"
            :nom="asanaPour.nom"
            @close="asanaPour = null"
            @erreur="emit('erreur', $event)"
            @envoye="charger"
        />
    </section>
</template>
