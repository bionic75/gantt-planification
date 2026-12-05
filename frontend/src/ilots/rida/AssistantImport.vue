<!-- RIDA › assistant d'import du classeur Excel (administrateur) : 1) fichier, 2) onglets à importer et colonnes,
     3) valeurs à valider et anomalies, 4) import par lots avec rapport téléchargeable. L'import est rejouable : une
     ligne déjà importée n'est pas dupliquée ni écrasée sans choix explicite. -->
<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
    apiRida,
    type ApercuImport,
    type BilanFeuilleImport,
    type ChampImport,
    type DemandeFeuille,
    type FeuilleClasseur,
    type NatureImport,
    type ReglesImport,
    type Referentiels,
    type ProjetAsana,
    type Rida
} from '@/api/rida';
import { cleValeur, lots, rapportTexte, versBase64 } from './calculs';
import EnteteTri from './EnteteTri.vue';
import { basculerTriSimple, deplacerCle, memoriserOrdre, ordreMemorise, trierPar, type EtatTri } from './tri';

const emit = defineEmits<{ erreur: [string]; importe: [] }>();

const CHAMPS: Array<{ cle: ChampImport; libelle: string }> = [
    { cle: 'numero', libelle: 'N°' },
    { cle: 'tag', libelle: 'À diffuser' },
    { cle: 'origine', libelle: 'Origine' },
    { cle: 'type', libelle: 'Type' },
    { cle: 'thematique', libelle: 'Thématique' },
    { cle: 'description', libelle: 'Description' },
    { cle: 'date_ouverture', libelle: 'Ouverture' },
    { cle: 'date_cible', libelle: 'Cible' },
    { cle: 'date_cloture', libelle: 'Clôture' },
    { cle: 'statut', libelle: 'Statut' },
    { cle: 'priorite', libelle: 'Priorité' },
    { cle: 'porteur', libelle: 'Porteur' },
    { cle: 'commentaires', libelle: 'Commentaires' },
    { cle: 'notes', libelle: 'Notes ANS' }
];
const NATURES: Array<{ cle: NatureImport; titre: string }> = [
    { cle: 'statut', titre: 'Statuts' },
    { cle: 'priorite', titre: 'Priorités' },
    { cle: 'type', titre: 'Types' },
    { cle: 'thematique', titre: 'Thématiques' },
    { cle: 'origine', titre: 'Origines' }
];
/** Un onglet par requête : la jauge avance onglet après onglet */
const TAILLE_LOT = 1;

type Etape = 'fichier' | 'onglets' | 'valeurs' | 'resultat';
interface Ligne extends FeuilleClasseur {
    choisie: boolean;
    cible: string;
    mappingEdite: FeuilleClasseur['mapping'];
    asanaProjet: string;
}

const etape = ref<Etape>('fichier');
const occupe = ref('');
/** Avancement de l'injection en base (onglets traités / total) */
const progression = ref<{ total: number; faites: number; courante: string; derniere: string } | null>(null);
const pourcent = computed(() => {
    const p = progression.value;
    return p && p.total > 0 ? Math.round((p.faites / p.total) * 100) : 0;
});
const nomFichier = ref('');
const contenu = ref('');
const feuilles = ref<Ligne[]>([]);

// Tris d'affichage (les données et l'ordre de l'import ne changent pas)
const triOnglets = ref<EtatTri | null>(null);
const triValeurs = reactive<Record<string, EtatTri | null>>({});
const triBilan = ref<EtatTri | null>(null);
const COLS_ONGLETS = [
    { cle: 'choisie', titre: '✓' },
    { cle: 'nom', titre: 'Onglet' },
    { cle: 'format', titre: 'Format' },
    { cle: 'nbLignes', titre: 'Lignes' },
    { cle: 'cible', titre: 'RIDA cible' }
];
const COLS_BILAN = [
    { cle: 'feuille', titre: 'Onglet' },
    { cle: 'lues', titre: 'Lues' },
    { cle: 'importees', titre: 'Importées' },
    { cle: 'dejaPresentes', titre: 'Déjà présentes' },
    { cle: 'renumerotees', titre: 'Renumérotées' },
    { cle: 'nbAnomalies', titre: 'Anomalies' }
];
const COLS_VALEURS = [
    { cle: 'source', titre: 'Valeur du classeur' },
    { cle: 'nb', titre: 'Occurrences' },
    { cle: 'cible', titre: 'Valeur cible' }
];
const CLE_ORDRE_VALEURS = 'rida.import.valeurs.colonnes';
const ordreValeurs = ref(
    ordreMemorise(
        CLE_ORDRE_VALEURS,
        COLS_VALEURS.map(c => c.cle)
    )
);
const colonnesValeurs = computed(() => ordreValeurs.value.map(k => COLS_VALEURS.find(c => c.cle === k)!));
function deplacerValeurs(de: string, vers: string) {
    ordreValeurs.value = deplacerCle(ordreValeurs.value, de, vers);
    memoriserOrdre(CLE_ORDRE_VALEURS, ordreValeurs.value);
}
function decalerValeurs(cle: string, sens: -1 | 1) {
    const cible = ordreValeurs.value[ordreValeurs.value.indexOf(cle) + sens];
    if (cible) deplacerValeurs(cle, cible);
}
const minuscule = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : (v as number | null | undefined));
const ridas = ref<Rida[]>([]);
// Projets ASANA proposés pour relier chaque RIDA (vide si ASANA n'est pas configuré)
const projetsAsana = ref<ProjetAsana[]>([]);
const asanaIndisponible = ref('');
const referentiels = ref<Referentiels | null>(null);
const apercu = ref<ApercuImport | null>(null);
const regles = reactive<Record<NatureImport, Record<string, string>>>({
    statut: {},
    priorite: {},
    type: {},
    thematique: {},
    origine: {}
});
const sauvegardeFaite = ref(false);
const ecraser = ref(false);
const bilans = ref<BilanFeuilleImport[]>([]);

const message = (e: unknown) => (e instanceof Error ? e.message : 'Opération impossible');
const ongletsAffiches = computed(() =>
    trierPar(feuilles.value, triOnglets.value, (f, cle) =>
        cle === 'choisie' ? (f.choisie ? 1 : 0) : cle === 'cible' ? f.cible : minuscule((f as never)[cle])
    )
);
const bilansAffiches = computed(() =>
    trierPar(bilans.value, triBilan.value, (b, cle) =>
        cle === 'nbAnomalies' ? b.anomalies.length : minuscule((b as never)[cle])
    )
);
const valeursAffichees = (nature: string) =>
    trierPar(apercu.value?.valeurs[nature as NatureImport] ?? [], triValeurs[nature] ?? null, (v, cle) =>
        cle === 'cible' ? (regles[nature as NatureImport]?.[cleValeur(v.source)] ?? '') : minuscule((v as never)[cle])
    );
const choisies = computed(() => feuilles.value.filter(f => f.choisie));
// Case d'en-tête : tout cocher / tout décocher parmi les onglets importables (hors périmètre exclus)
const importables = computed(() => feuilles.value.filter(f => f.format !== 'hors'));
const toutesChoisies = computed(() => importables.value.length > 0 && importables.value.every(f => f.choisie));
const quelquesUnes = computed(() => importables.value.some(f => f.choisie) && !toutesChoisies.value);
function toutCocher(e: Event) {
    const coche = (e.target as HTMLInputElement).checked;
    for (const f of importables.value) f.choisie = coche;
}
const totalLignes = computed(() => choisies.value.reduce((n, f) => n + f.nbLignes, 0));

/** Valeur à choisir : liste du référentiel, ou saisie libre pour thématique et origine */
const options = (nature: NatureImport) => (referentiels.value?.[nature] ?? []).filter(v => v.actif).map(v => v.valeur);
const libreAutorise = (nature: NatureImport) => nature === 'thematique' || nature === 'origine';

async function choisirFichier(e: Event) {
    const fichier = (e.target as HTMLInputElement).files?.[0];
    if (!fichier) return;
    occupe.value = 'Analyse du classeur…';
    try {
        nomFichier.value = fichier.name;
        contenu.value = await versBase64(fichier);
        const [analyse, liste, ref] = await Promise.all([
            apiRida.importAnalyser(contenu.value),
            apiRida.liste(),
            apiRida.referentiels()
        ]);
        ridas.value = liste;
        referentiels.value = ref;
        try {
            projetsAsana.value = await apiRida.asanaProjets();
            asanaIndisponible.value = '';
        } catch (err) {
            projetsAsana.value = [];
            asanaIndisponible.value = message(err);
        }
        feuilles.value = analyse.feuilles.map(f => ({
            ...f,
            choisie: f.format !== 'hors' && f.nbLignes > 0 && f.type !== 'modele',
            cible: f.ridaExistant ? String(f.ridaExistant) : '',
            asanaProjet: gidExistant(f.ridaExistant),
            mappingEdite: { ...f.mapping }
        }));
        etape.value = 'onglets';
    } catch (err) {
        emit('erreur', message(err));
    } finally {
        occupe.value = '';
    }
}

/** Projet ASANA déjà relié au RIDA existant, pour ne pas le perdre */
function gidExistant(ridaId: number | null) {
    const r = ridas.value.find(x => x.id === ridaId);
    return r?.asana_project_gid || /\/(?:0|project)\/(\d{5,})/.exec(r?.asana_project_url ?? '')?.[1] || '';
}

const demandes = (): DemandeFeuille[] =>
    choisies.value.map(f => ({
        nom: f.nom,
        mapping: f.mappingEdite,
        ridaId: f.cible ? Number(f.cible) : null,
        asanaProjetGid: f.asanaProjet || null,
        creer: { nom: f.nom, type: f.type, statut: f.statut }
    }));

const reglesEnvoyees = (): ReglesImport =>
    Object.fromEntries(NATURES.map(n => [n.cle, { ...regles[n.cle] }])) as ReglesImport;

async function voirApercu() {
    occupe.value = 'Calcul de l’aperçu…';
    try {
        apercu.value = await apiRida.importApercu(contenu.value, demandes(), reglesEnvoyees());
        // Cibles proposées : pré-remplies, modifiables
        for (const n of NATURES)
            for (const v of apercu.value.valeurs[n.cle]) {
                const k = cleValeur(v.source);
                if (regles[n.cle][k] === undefined) regles[n.cle][k] = v.cible;
            }
        etape.value = 'valeurs';
    } catch (e) {
        emit('erreur', message(e));
    } finally {
        occupe.value = '';
    }
}

async function lancer() {
    bilans.value = [];
    try {
        const toutes = demandes();
        progression.value = { total: toutes.length, faites: 0, courante: '', derniere: '' };
        occupe.value = 'Injection en base…';
        for (const lot of lots(toutes, TAILLE_LOT)) {
            progression.value.courante = lot.map(l => l.nom).join(', ');
            const r = await apiRida.importExecuter({
                contenu: contenu.value,
                fichier: nomFichier.value,
                feuilles: lot,
                regles: reglesEnvoyees(),
                ecraser: ecraser.value
            });
            bilans.value.push(...r.feuilles);
            progression.value.faites += lot.length;
            progression.value.derniere = r.feuilles.map(f => `${f.feuille} : ${f.importees} ligne(s)`).join(' ; ');
        }
        etape.value = 'resultat';
        emit('importe');
    } catch (e) {
        emit('erreur', `${message(e)} (les lots déjà importés restent en place ; relancer l'import est sans danger)`);
    } finally {
        occupe.value = '';
        progression.value = null;
    }
}

const totalImporte = computed(() => bilans.value.reduce((n, b) => n + b.importees, 0));
const totalLues = computed(() => bilans.value.reduce((n, b) => n + b.lues, 0));

function telechargerRapport() {
    const blob = new Blob([rapportTexte(nomFichier.value, bilans.value)], { type: 'text/plain;charset=utf-8' });
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(blob);
    lien.download = `rapport-import-rida.txt`;
    lien.click();
    URL.revokeObjectURL(lien.href);
}

function recommencer() {
    etape.value = 'fichier';
    feuilles.value = [];
    apercu.value = null;
    contenu.value = '';
    sauvegardeFaite.value = false;
}
</script>

<template>
    <section class="rida-import" aria-label="Import du classeur Excel">
        <h3>Import du classeur Excel</h3>
        <section v-if="progression" class="rida-asana__envoi" role="status" aria-live="polite">
            <div class="rida-asana__envoi-titre">
                <span class="rida-asana__plume" aria-hidden="true">✎</span>
                <strong>Injection en base…</strong>
            </div>
            <div
                class="rida-asana__barre"
                role="progressbar"
                aria-label="Progression de l'import"
                :aria-valuenow="pourcent"
                aria-valuemin="0"
                aria-valuemax="100"
            >
                <div class="rida-asana__barre-remplie" :style="{ width: `${pourcent}%` }"></div>
            </div>
            <p class="rida-asana__envoi-etape">
                Onglet « {{ progression.courante }} »<span class="rida-asana__points" aria-hidden="true"></span> ·
                {{ progression.faites }} / {{ progression.total }} ({{ pourcent }} %)
            </p>
            <p v-if="progression.derniere" class="rida-asana__envoi-derniere">
                Dernier terminé : <em :key="progression.derniere">{{ progression.derniere }}</em>
            </p>
        </section>
        <p v-else-if="occupe" role="status" class="rida-import__occupe">{{ occupe }}</p>

        <div v-if="etape === 'fichier'" class="rida-import__bloc">
            <p>
                Choisissez le classeur de suivi (<code>.xlsx</code>) : chaque onglet devient un RIDA. Le fichier n'est
                jamais modifié.
            </p>
            <input
                id="ridaImportFichier"
                type="file"
                aria-label="Classeur Excel à importer"
                accept=".xlsx"
                :disabled="!!occupe"
                @change="choisirFichier"
            />
        </div>

        <div v-else-if="etape === 'onglets'" class="rida-import__bloc">
            <p>
                <strong>{{ nomFichier }}</strong> : {{ choisies.length }} onglet(s) choisi(s), {{ totalLignes }}
                ligne(s). Les onglets d'avancement, de risques, de charges… ne sont pas importables.
            </p>
            <table id="ridaImportOnglets" class="rida-table" aria-label="Onglets du classeur">
                <thead>
                    <tr>
                        <th scope="col" class="rida-import__tout">
                            <input
                                type="checkbox"
                                aria-label="Tout sélectionner ou désélectionner"
                                title="Tout sélectionner / désélectionner"
                                :checked="toutesChoisies"
                                :indeterminate.prop="quelquesUnes"
                                @change="toutCocher"
                            />
                        </th>
                        <EnteteTri
                            v-for="c in COLS_ONGLETS.filter(x => x.cle !== 'choisie')"
                            :key="c.cle"
                            :cle="c.cle"
                            :titre="c.titre"
                            :tri="triOnglets"
                            @trier="triOnglets = basculerTriSimple(triOnglets, $event)"
                        />
                        <th scope="col">Projet ASANA</th>
                        <th scope="col">Colonnes</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="f in ongletsAffiches" :key="f.nom" :class="{ 'rida-import__hors': f.format === 'hors' }">
                        <td>
                            <input
                                v-model="f.choisie"
                                type="checkbox"
                                :disabled="f.format === 'hors'"
                                :aria-label="`Importer ${f.nom}`"
                            />
                        </td>
                        <td>
                            {{ f.nom }} <small v-if="f.cache">(masqué → historique)</small>
                            <small v-if="f.type === 'modele'">(modèle)</small>
                        </td>
                        <td>
                            {{
                                f.format === 'standard'
                                    ? 'Standard'
                                    : f.format === 'herite'
                                      ? 'Ancien format'
                                      : 'Hors périmètre'
                            }}
                        </td>
                        <td>{{ f.nbLignes }}</td>
                        <td>
                            <select v-if="f.format !== 'hors'" v-model="f.cible" :aria-label="`RIDA cible de ${f.nom}`">
                                <option value="">Créer « {{ f.nom }} »</option>
                                <option v-for="r in ridas" :key="r.id" :value="String(r.id)">{{ r.nom }}</option>
                            </select>
                        </td>
                        <td>
                            <select
                                v-if="f.format !== 'hors' && projetsAsana.length"
                                v-model="f.asanaProjet"
                                :aria-label="`Projet ASANA de ${f.nom}`"
                            >
                                <option value="">Aucun projet</option>
                                <option v-for="p in projetsAsana" :key="p.gid" :value="p.gid">{{ p.nom }}</option>
                            </select>
                            <small v-else-if="f.format !== 'hors' && asanaIndisponible">ASANA indisponible</small>
                        </td>
                        <td>
                            <details v-if="f.format === 'herite'">
                                <summary>Ajuster</summary>
                                <label v-for="c in CHAMPS" :key="c.cle" class="rida-import__colonne">
                                    {{ c.libelle }}
                                    <select v-model="f.mappingEdite[c.cle]">
                                        <option :value="undefined">—</option>
                                        <option v-for="(e, i) in f.entetes" :key="i" :value="i">
                                            {{ i + 1 }} · {{ e || '(vide)' }}
                                        </option>
                                    </select>
                                </label>
                            </details>
                        </td>
                    </tr>
                </tbody>
            </table>
            <div class="rida-import__actions">
                <button type="button" @click="recommencer">← Autre fichier</button>
                <button
                    id="ridaImportApercu"
                    type="button"
                    :disabled="!choisies.length || !!occupe"
                    @click="voirApercu"
                >
                    Aperçu des valeurs et anomalies →
                </button>
            </div>
        </div>

        <div v-else-if="etape === 'valeurs' && apercu" class="rida-import__bloc">
            <p>
                Vérifiez les valeurs : celles à arbitrer sont à choisir (vide = laissée vide ou valeur par défaut). Les
                nouvelles thématiques et origines sont ajoutées aux référentiels.
            </p>
            <div v-for="n in NATURES" :key="n.cle" class="rida-import__nature" :data-nature="n.cle">
                <h4>{{ n.titre }}</h4>
                <table class="rida-table" :aria-label="`Valeurs à arbitrer : ${n.titre}`">
                    <thead>
                        <tr>
                            <EnteteTri
                                v-for="c in colonnesValeurs"
                                :key="c.cle"
                                :cle="c.cle"
                                :titre="c.titre"
                                :tri="triValeurs[n.cle] ?? null"
                                :data-col="c.cle"
                                deplacable
                                @trier="triValeurs[n.cle] = basculerTriSimple(triValeurs[n.cle] ?? null, $event)"
                                @deposer="deplacerValeurs"
                                @decaler="decalerValeurs"
                            />
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="v in valeursAffichees(n.cle)"
                            :key="v.source"
                            :class="`rida-import__etat--${v.etat}`"
                        >
                            <template v-for="c in ordreValeurs" :key="c">
                                <td v-if="c === 'source'" data-col="source">{{ v.source }}</td>
                                <td v-else-if="c === 'nb'" data-col="nb">{{ v.nb }}</td>
                                <td v-else data-col="cible">
                                    <input
                                        v-if="libreAutorise(n.cle)"
                                        v-model="regles[n.cle][cleValeur(v.source)]"
                                        :list="`ridaOptions-${n.cle}`"
                                        :aria-label="`Valeur cible de ${v.source}`"
                                    />
                                    <select
                                        v-else
                                        v-model="regles[n.cle][cleValeur(v.source)]"
                                        :aria-label="`Valeur cible de ${v.source}`"
                                    >
                                        <option value="">—</option>
                                        <option v-for="o in options(n.cle)" :key="o" :value="o">{{ o }}</option>
                                    </select>
                                </td>
                            </template>
                        </tr>
                    </tbody>
                </table>
                <datalist :id="`ridaOptions-${n.cle}`">
                    <option v-for="o in options(n.cle)" :key="o" :value="o" />
                </datalist>
            </div>
            <h4>Anomalies ({{ apercu.nbAnomalies }}) — sans blocage</h4>
            <ul class="rida-import__anomalies">
                <li v-for="(a, i) in apercu.anomalies.slice(0, 200)" :key="i">
                    {{ a.feuille }} · ligne {{ a.ligne }} : {{ a.message }}
                </li>
            </ul>
            <label class="rida-import__confirmation">
                <input id="ridaImportSauvegarde" v-model="sauvegardeFaite" type="checkbox" />
                La sauvegarde de la base de données est faite
            </label>
            <label class="rida-import__confirmation">
                <input v-model="ecraser" type="checkbox" />
                Remplacer les lignes déjà importées (sinon elles sont laissées telles quelles)
            </label>
            <div class="rida-import__actions">
                <button type="button" @click="etape = 'onglets'">← Onglets</button>
                <button id="ridaImportLancer" type="button" :disabled="!sauvegardeFaite || !!occupe" @click="lancer">
                    Importer {{ totalLignes }} ligne(s)
                </button>
            </div>
        </div>

        <div v-else-if="etape === 'resultat'" id="ridaImportResultat" class="rida-import__bloc">
            <p>✅ {{ totalImporte }} ligne(s) importée(s) sur {{ totalLues }} lue(s) dans {{ bilans.length }} RIDA.</p>
            <table class="rida-table" aria-label="Bilan de l'import">
                <thead>
                    <tr>
                        <EnteteTri
                            v-for="c in COLS_BILAN"
                            :key="c.cle"
                            :cle="c.cle"
                            :titre="c.titre"
                            :tri="triBilan"
                            @trier="triBilan = basculerTriSimple(triBilan, $event)"
                        />
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="b in bilansAffiches" :key="b.feuille">
                        <td>{{ b.feuille }}</td>
                        <td>{{ b.lues }}</td>
                        <td>{{ b.importees }}</td>
                        <td>{{ b.dejaPresentes }}</td>
                        <td>{{ b.renumerotees }}</td>
                        <td>{{ b.anomalies.length }}</td>
                    </tr>
                </tbody>
            </table>
            <div class="rida-import__actions">
                <button type="button" @click="telechargerRapport">⬇ Télécharger le rapport</button>
                <button type="button" @click="recommencer">Nouvel import</button>
            </div>
        </div>
    </section>
</template>
