// Formations présentielles : formulaire du dimensionnement et mise en grille des séquences (même présentation que le
// classeur Excel de référence : une semaine par tableau, une colonne par jour et par salle occupée)
import type { ParametresFormation, SequenceFormation, TypeSequence, VarianteFormation } from '@/api/formations';

export const LIBELLES_VARIANTES: Record<VarianteFormation, string> = {
    court: 'Au plus court',
    equilibree: 'Équilibrée',
    ans: 'Maximum avec l’ANS'
};
export const LIBELLES_TYPES: Record<TypeSequence, string> = {
    relais: 'Formation des formateurs relais',
    ans_amu: 'Filière AMU : formateur ANS et relais',
    ans_autres: 'Filière Autres : formateur ANS et relais',
    seuls_amu: 'Filière AMU : relais en autonomie',
    seuls_autres: 'Filière Autres : relais en autonomie'
};
export const LIBELLES_POPULATIONS = {
    RELAIS: 'Formation des relais',
    AMU: 'Filière AMU',
    AUTRES: 'Filière Autres'
};

/** Une séquence ajoutée porte soit une filière, soit un nom libre */
export const estFiliere = (population: string): population is keyof typeof LIBELLES_POPULATIONS =>
    Object.hasOwn(LIBELLES_POPULATIONS, population);
export const libellePopulation = (population: string) =>
    estFiliere(population) ? LIBELLES_POPULATIONS[population] : population;

export const formulaireVide = (): ParametresFormation => ({
    lundi: '',
    effectifs: { arm: 0, mru: 0, mrl: 0, osnp: 0, divers: 0 },
    dureeAmu: 180,
    dureeAutres: 90,
    ratio: 6,
    relaisAmu: null,
    relaisAutres: null,
    salles: [{ nom: 'Salle 1', positions: 12 }],
    experts: [''],
    experts2: ['']
});

/** Dimensionnement repris par un nouveau plan : effectifs, durées, salles et experts ; ni première semaine ni noms de relais */
export const dimensionnementDe = (p: ParametresFormation): ParametresFormation => ({
    ...formulaireVide(),
    effectifs: { ...p.effectifs },
    dureeAmu: p.dureeAmu,
    dureeAutres: p.dureeAutres,
    ratio: p.ratio,
    relaisAmu: p.relaisAmu,
    relaisAutres: p.relaisAutres,
    salles: p.salles.map(s => ({ ...s })),
    experts: [...p.experts],
    experts2: [...(p.experts2 ?? p.salles.map(() => ''))]
});

type Relais = Pick<ParametresFormation, 'effectifs' | 'relaisAmu' | 'relaisAutres'>;

/** Formateurs relais prévus par filière (1 pour 50 agents par défaut) */
export function relaisPrevus(p: Relais) {
    const e = p.effectifs;
    return {
        AMU: p.relaisAmu ?? Math.ceil((e.arm + e.mru) / 50),
        AUTRES: p.relaisAutres ?? Math.ceil((e.mrl + e.osnp + e.divers) / 50)
    };
}

/**
 * Agents à former par filière : les formateurs relais, issus des métiers, sont formés à part (formation des relais) et
 * retirés de leur filière (même règle que le calcul du serveur)
 */
export function aFormer(p: Relais) {
    const e = p.effectifs;
    const r = relaisPrevus(p);
    return {
        AMU: Math.max(0, e.arm + e.mru - r.AMU),
        AUTRES: Math.max(0, e.mrl + e.osnp + e.divers - r.AUTRES)
    };
}

/** Un champ par formateur relais prévu, et au moins deux par salle (1 relais pour 50 apprenants par défaut) */
export function nombreRelais(p: ParametresFormation) {
    const r = relaisPrevus(p);
    const prevus = r.AMU + r.AUTRES;
    return Math.min(100, Math.max(prevus, 2 * p.salles.length));
}

/** Assez renseigné pour lancer le calcul */
export const pret = (p: ParametresFormation) => !!p.lundi && p.salles.some(s => s.positions > 0);

const MS_JOUR = 86400000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const ajouterJours = (d: string, n: number) => iso(utc(d) + n * MS_JOUR);

export function lundiDe(date: string) {
    if (!date) return '';
    const jour = new Date(utc(date)).getUTCDay() || 7;
    return ajouterJours(date, 1 - jour);
}

/** Première semaine proposée : un mois avant la mise en service du SAMU, sinon la semaine du jour */
export function semaineProposee(miseEnService: string | null | undefined, aujourdhui: string) {
    if (!miseEnService || !/^\d{4}-\d{2}-\d{2}/.test(miseEnService)) return lundiDe(aujourdhui);
    const [a, m, j] = miseEnService.slice(0, 10).split('-').map(Number) as [number, number, number];
    // Le 31 mars moins un mois donne le dernier jour de février
    const dernier = new Date(Date.UTC(a, m - 1, 0)).getUTCDate();
    return lundiDe(iso(Date.UTC(a, m - 2, Math.min(j, dernier))));
}

export const PREMIERE_HEURE = 8;
export const DERNIERE_HEURE = 19;
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const PLAGE = (DERNIERE_HEURE - PREMIERE_HEURE) * 60;

/** @param edition modification : toutes les salles affichées, semaines continues jusqu'à `jusqua` au moins */
export function grille(
    sequences: SequenceFormation[],
    edition?: { salles: number[]; lundi: string; jusqua?: string; retirees?: string[] }
) {
    const placees = sequences.filter(s => s.date);
    let lundis = [...new Set(placees.map(s => lundiDe(s.date)))].sort();
    if (edition) {
        const premier = [lundiDe(edition.lundi), ...lundis].sort()[0]!;
        const dernier = [premier, ...lundis, edition.jusqua ?? premier].sort().at(-1)!;
        lundis = [];
        for (let l = premier; l <= dernier; l = ajouterJours(l, 7))
            if (!edition.retirees?.includes(l) || placees.some(s => lundiDe(s.date) === l)) lundis.push(l);
    }
    return lundis.map(lundi => ({
        lundi,
        jours: [0, 1, 2, 3, 4].map(n => {
            const date = ajouterJours(lundi, n);
            const duJour = placees.filter(s => s.date === date);
            // La formation des relais n'occupe qu'une salle : les autres ne sont pas affichées ces jours-là
            const relaisSeuls = duJour.length > 0 && duJour.every(s => s.population === 'RELAIS');
            const proposees = relaisSeuls ? [] : (edition?.salles ?? []);
            const salles = [...new Set([...proposees, ...duJour.map(s => s.salle)])].sort((a, b) => a - b);
            return {
                date,
                colonnes: salles.map(salle => ({
                    salle,
                    blocs: duJour
                        .filter(s => s.salle === salle)
                        .map(sequence => ({
                            sequence,
                            haut: ((minutes(sequence.debut) - PREMIERE_HEURE * 60) / PLAGE) * 100,
                            hauteur: ((minutes(sequence.fin) - minutes(sequence.debut)) / PLAGE) * 100
                        }))
                }))
            };
        })
    }));
}

const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Séquence déplacée : même durée, début calé à la demi-heure et maintenu dans la plage affichée */
export function deposer(s: SequenceFormation, date: string, salle: number, debutVise: number): SequenceFormation {
    const duree = minutes(s.fin) - minutes(s.debut);
    const cale = Math.round(debutVise / 30) * 30;
    const debut = Math.max(PREMIERE_HEURE * 60, Math.min(cale, DERNIERE_HEURE * 60 - duree));
    return { ...s, date, salle, debut: heure(debut), fin: heure(debut + duree) };
}

type Creneau = { debut: string; fin: string };

/** 30 minutes entre deux séquences d'une salle ; 1 heure libre entre 11h30 et 14h30 (mêmes règles côté serveur) */
export function pauseManquante(s: Creneau, autres: Creneau[]) {
    const proches = autres.some(a => minutes(a.debut) < minutes(s.fin) + 30 && minutes(s.debut) < minutes(a.fin) + 30);
    if (proches) return 'moins de 30 minutes entre deux séquences';
    const jour = [s, ...autres];
    const libre = [690, 720, 750, 780, 810].some(t =>
        jour.every(x => minutes(x.fin) <= t || minutes(x.debut) >= t + 60)
    );
    return libre ? null : 'pause méridienne de moins d’une heure';
}

/** Dépôt d'une séquence : horaire conforme le plus proche de celui visé, null s'il n'y en a pas ce jour-là */
export function placer(
    sequences: SequenceFormation[],
    s: SequenceFormation,
    date: string,
    salle: number,
    debutVise: number
) {
    const autres = sequences.filter(a => a.date === date && a.salle === salle && a.id !== s.id);
    for (let ecart = 0; ecart <= PLAGE; ecart += 30)
        for (const sens of [1, -1]) {
            const essai = deposer(s, date, salle, debutVise + sens * ecart);
            const ailleurs = sequences.filter(
                a => a.date === date && a.salle !== salle && a.id !== s.id && a.debut < essai.fin && essai.debut < a.fin
            );
            const pris = ailleurs.some(a => a.formateurs.some(f => s.formateurs.includes(f)));
            if (!pris && !pauseManquante(essai, autres)) return essai;
        }
    return null;
}

/** Règles non respectées par le planning modifié (signalées, non bloquantes) */
const vendrediApresMidi = (s: SequenceFormation) => new Date(utc(s.date)).getUTCDay() === 5 && s.debut >= '12:00';

export function anomalies(
    sequences: SequenceFormation[],
    nomsRelais: string[] = [],
    feries: Record<string, string> = {}
) {
    const placees = sequences.filter(s => s.date).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
    if (!placees.length) return [];
    const finSemaine1 = ajouterJours(lundiDe(placees[0]!.date), 6);
    const messages = new Set<string>();
    placees.forEach((s, i) => {
        const quand = `${s.date.split('-').reverse().join('/')} à ${s.debut}`;
        const ans = s.formateurs.filter(f => !/^relais\b/i.test(f) && !nomsRelais.includes(f)).length;
        if (s.debut < '09:00' || s.fin > '18:00') messages.add(`${quand} : séquence hors de la plage 9h-18h.`);
        if ([0, 6].includes(new Date(utc(s.date)).getUTCDay())) messages.add(`${quand} : séquence un week-end.`);
        if (feries[s.date]) messages.add(`${quand} : séquence un jour férié (${feries[s.date]}).`);
        if (s.population === 'RELAIS' && ans < 2)
            messages.add(`${quand} : la formation des relais exige 2 experts ANS.`);
        // Vendredi après-midi : les relais forment seuls
        else if (s.population !== 'RELAIS' && !ans && s.date <= finSemaine1 && !vendrediApresMidi(s))
            messages.add(`${quand} : séquence de semaine 1 sans expert ANS.`);
        const salle = placees.filter(a => a !== s && a.date === s.date && a.salle === s.salle);
        const pause = pauseManquante(s, salle);
        if (pause) messages.add(`${s.date.split('-').reverse().join('/')} : ${pause}.`);
        for (const autre of placees.slice(i + 1)) {
            if (autre.date !== s.date || autre.debut >= s.fin) continue;
            for (const f of s.formateurs)
                if (autre.formateurs.includes(f)) messages.add(`${quand} : ${f} est dans deux salles à la fois.`);
        }
    });
    return [...messages];
}

export interface EtapeParcours {
    libelle: string;
    detail: string;
    etat: 'fait' | 'en-cours' | 'a-faire';
}

/**
 * Fil d'un nouveau plan : dimensionnement, construction du planning, enregistrement (le plan n'apparaît dans la
 * liste des plans enregistrés qu'à ce moment). `etape` : 1 dimensionnement affiché, 2 planning construit.
 */
export function parcoursPlan(o: { samu: boolean; pret: boolean; etape: 1 | 2; enregistre: boolean }): EtapeParcours[] {
    const construit = o.etape >= 2;
    return [
        {
            libelle: 'Compléter le dimensionnement',
            detail: 'Choisissez le SAMU et la première semaine, puis vérifiez les effectifs, salles et experts.',
            etat: construit ? 'fait' : 'en-cours'
        },
        {
            libelle: 'Construire le planning',
            detail: 'Bouton « Construire le planning » en bas de l’étape 1.',
            etat: construit ? 'fait' : o.samu && o.pret ? 'en-cours' : 'a-faire'
        },
        {
            libelle: 'Enregistrer le planning',
            detail: o.enregistre
                ? 'Plan enregistré : il figure dans « Plans de formation enregistrés ».'
                : 'Bouton vert « Enregistrer le planning » : le plan apparaît alors dans « Plans de formation enregistrés ».',
            etat: o.enregistre ? 'fait' : construit ? 'en-cours' : 'a-faire'
        }
    ];
}

export function etatPlan(p: { debut: string | null; fin: string | null }, aujourdhui: string) {
    if (!p.debut) return 'À planifier';
    if (aujourdhui < p.debut) return 'À venir';
    return aujourdhui > (p.fin ?? p.debut) ? 'Terminé' : 'En cours';
}

/** Agents formés par jour et en cumul : places des séquences d'utilisateurs, dans la limite des agents à former */
export function compter(sequences: SequenceFormation[], p: Relais) {
    const reste = aFormer(p);
    const total = reste.AMU + reste.AUTRES;
    const jours: Record<string, { jour: number; cumul: number }> = {};
    let formes = 0;
    for (const s of [...sequences].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut))) {
        // Les séquences au nom libre ne forment pas les effectifs du dimensionnement
        if (!s.date || (s.population !== 'AMU' && s.population !== 'AUTRES')) continue;
        const n = Math.min(s.capacite, reste[s.population]);
        reste[s.population] -= n;
        formes += n;
        jours[s.date] = { jour: (jours[s.date]?.jour ?? 0) + n, cumul: formes };
    }
    return { jours, formes, total };
}

/** Inscriptions : les séances de la formation des relais forment un seul bloc (mêmes inscrits, une seule capacité),
 *  placé là où apparaît la première */
export function blocsInscriptions<S extends { population: string; inscrits: unknown[] }>(sequences: S[]) {
    const relais = sequences.filter(s => s.population === 'RELAIS');
    return sequences
        .filter(s => s.population !== 'RELAIS' || s === relais[0])
        .map(s => ({ ...s, seances: s.population === 'RELAIS' ? relais : [s] }));
}

/** Personnes inscrites sur plusieurs séquences (un relais, présent sur toutes ses séances, compte une fois) */
export function inscritsEnDouble(
    sequences: Array<{ population: string; inscrits: Array<{ id: number; nom: string; prenom: string }> }>
) {
    const vus = new Map<string, Set<number>>();
    for (const s of sequences)
        for (const i of s.inscrits) {
            const cle = `${i.prenom} ${i.nom}`.toLocaleLowerCase('fr');
            vus.set(cle, (vus.get(cle) ?? new Set()).add(i.id));
        }
    return [...vus].filter(([, ids]) => ids.size > 1).map(([nom]) => nom);
}

/** Planning dans le presse-papiers, en image (grille de l'écran) à coller dans un mail.
 *  L'écriture part sans attendre l'image (Safari exige qu'elle suive directement le clic) */
export async function copierPlanning(
    image: Promise<Blob>,
    presse: Partial<Pick<Clipboard, 'write'>> | undefined = navigator.clipboard,
    Element: typeof ClipboardItem | undefined = globalThis.ClipboardItem
) {
    if (!Element || !presse?.write) throw new Error('Ce navigateur ne sait pas copier une image');
    await presse.write([new Element({ 'image/png': image })]);
}
