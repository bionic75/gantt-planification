// Planification des formations présentielles : dimensionnement et génération des plannings (calcul pur).
//
// Règles : formation des relais du lundi 14 h au mardi 18 h ; utilisateurs à partir du mercredi, 9 h-18 h, 30 min entre
// deux séquences, pause d'au moins 1 h ; 2 formateurs par séquence (semaine 1 : ANS + relais, sauf le vendredi après-midi ; ensuite 2 relais) ;
// AMU = ARM + MRU, Autres = MRL + OSNP + Divers.

export type Effectifs = { arm: number; mru: number; mrl: number; osnp: number; divers: number };
export type Salle = { nom: string; positions: number };
export type Parametres = {
    lundi: string;
    effectifs: Effectifs;
    dureeAmu: number;
    dureeAutres: number;
    ratio: number;
    relaisAmu: number | null;
    relaisAutres: number | null;
    salles: Salle[];
    /** Expert métier ANS de chaque salle, et second expert facultatif (ils alternent) */
    experts: string[];
    experts2?: string[];
    /** Noms des formateurs relais ; vide : « Relais n » */
    nomsRelais?: string[];
};
export type TypeSequence = 'relais' | 'ans_amu' | 'ans_autres' | 'seuls_amu' | 'seuls_autres';
export type Sequence = {
    date: string;
    debut: string;
    fin: string;
    /** Rang de la salle dans les paramètres (à partir de 0) */
    salle: number;
    population: 'RELAIS' | 'AMU' | 'AUTRES';
    type: TypeSequence;
    formateurs: string[];
    capacite: number;
};
export type Variante = 'court' | 'equilibree' | 'ans';
export const VARIANTES: Variante[] = ['court', 'equilibree', 'ans'];
export type Planning = {
    variante: Variante;
    sequences: Sequence[];
    semaines: number;
    nbAmu: number;
    nbAutres: number;
};

const DEBUT = 9 * 60;
const FIN_MATIN = 12 * 60 + 30;
const REPRISE = 13 * 60;
const FIN = 18 * 60;
const INTERVALLE = 30;
const PAUSE = 60;
const SEMAINES_MAX = 104;

const MS_JOUR = 86400000;
const versUtc = (d: string) => Date.parse(`${d}T00:00:00Z`);
const versDate = (t: number) => new Date(t).toISOString().slice(0, 10);
const ajouter = (d: string, n: number) => versDate(versUtc(d) + n * MS_JOUR);
const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const relaisParDefaut = (effectif: number) => Math.ceil(effectif / 50);

/**
 * Agents à former par filière : les formateurs relais, issus des métiers, sont formés à part (formation des relais)
 * et retirés de leur filière
 */
export function aFormer(p: Pick<Parametres, 'effectifs' | 'relaisAmu' | 'relaisAutres'>) {
    const amu = p.effectifs.arm + p.effectifs.mru;
    const autres = p.effectifs.mrl + p.effectifs.osnp + p.effectifs.divers;
    return {
        AMU: Math.max(0, amu - (p.relaisAmu ?? relaisParDefaut(amu))),
        AUTRES: Math.max(0, autres - (p.relaisAutres ?? relaisParDefaut(autres)))
    };
}

/** Jours fériés propres à un département (Alsace-Moselle, outre-mer) */
const FERIES_LOCAUX: Record<string, Array<[string, string]>> = {
    '971': [['05-27', 'Abolition de l’esclavage']],
    '972': [['05-22', 'Abolition de l’esclavage']],
    '973': [['06-10', 'Abolition de l’esclavage']],
    '974': [['12-20', 'Abolition de l’esclavage']],
    '976': [['04-27', 'Abolition de l’esclavage']]
};
const ALSACE_MOSELLE = ['57', '67', '68'];

/** Jours fériés (date → nom) d'un département ; dimanche de Pâques : algorithme de Meeus */
export function joursFeries(annee: number, departement = '') {
    const a = annee % 19;
    const b = Math.floor(annee / 100);
    const c = annee % 100;
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mois = Math.floor((h + l - 7 * m + 114) / 31);
    const jour = ((h + l - 7 * m + 114) % 31) + 1;
    const paques = versDate(Date.UTC(annee, mois - 1, jour));
    const fixes: Array<[string, string]> = [
        ['01-01', 'Jour de l’an'],
        ['05-01', 'Fête du travail'],
        ['05-08', 'Victoire 1945'],
        ['07-14', 'Fête nationale'],
        ['08-15', 'Assomption'],
        ['11-01', 'Toussaint'],
        ['11-11', 'Armistice 1918'],
        ['12-25', 'Noël'],
        ...(FERIES_LOCAUX[departement] ?? [])
    ];
    const feries = new Map<string, string>([
        ...fixes.map(([j, nom]): [string, string] => [`${annee}-${j}`, nom]),
        [ajouter(paques, 1), 'Lundi de Pâques'],
        [ajouter(paques, 39), 'Ascension'],
        [ajouter(paques, 50), 'Lundi de Pentecôte']
    ]);
    if (ALSACE_MOSELLE.includes(departement)) {
        feries.set(ajouter(paques, -2), 'Vendredi saint');
        feries.set(`${annee}-12-26`, 'Saint-Étienne');
    }
    return feries;
}
const ferie = (d: string, departement: string) => joursFeries(Number(d.slice(0, 4)), departement).has(d);

const entier = (v: unknown, min: number, max: number) => Number.isInteger(v) && Number(v) >= min && Number(v) <= max;

/** Contrôle des paramètres : message d'erreur ou null */
export function validerParametres(brut: unknown): string | null {
    const p = brut as Parametres;
    if (!p || typeof p !== 'object') return 'Paramètres manquants';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.lundi)) || Number.isNaN(versUtc(p.lundi))) return 'Date invalide';
    if (new Date(versUtc(p.lundi)).getUTCDay() !== 1) return 'La première semaine doit commencer un lundi';
    for (const cle of ['arm', 'mru', 'mrl', 'osnp', 'divers'] as const)
        if (!entier(p.effectifs?.[cle], 0, 2000)) return `Effectif invalide (${cle.toUpperCase()}, 0 à 2000)`;
    // La plus longue séquence doit tenir dans une demi-journée
    for (const d of [p.dureeAmu, p.dureeAutres])
        if (!entier(d, 30, FIN - REPRISE)) return 'Durée de séquence invalide (30 minutes à 5 heures)';
    if (!entier(p.ratio, 1, 50)) return 'Nombre d’apprenants par formateur invalide (1 à 50)';
    for (const v of [p.relaisAmu, p.relaisAutres])
        if (v !== null && v !== undefined && !entier(v, 0, 500)) return 'Nombre de formateurs relais invalide';
    if (!Array.isArray(p.salles) || p.salles.length < 1 || p.salles.length > 3) return 'Indiquez de 1 à 3 salles';
    if (p.salles.some(s => !s || typeof s.nom !== 'string' || s.nom.length > 100 || !entier(s.positions, 0, 500)))
        return 'Salle invalide (nom et nombre de positions de 0 à 500)';
    if (!p.salles.some(s => s.positions > 0)) return 'Au moins une salle doit avoir une position de travail';
    for (const liste of [p.experts, p.experts2 ?? []])
        if (!Array.isArray(liste) || liste.length > 20 || liste.some(e => typeof e !== 'string'))
            return 'Liste des experts invalide';
    const noms = p.nomsRelais ?? [];
    if (!Array.isArray(noms) || noms.length > 100 || noms.some(n => typeof n !== 'string'))
        return 'Noms des formateurs relais invalides';
    return null;
}

const nomRelais = (p: Parametres, i: number) => p.nomsRelais?.[i]?.trim() || `Relais ${i + 1}`;

const expertsDe = (p: Parametres, salle: number) =>
    [p.experts[salle], p.experts2?.[salle]].map(e => e?.trim() ?? '').filter(Boolean);

/** Formation des relais : deux experts ANS, ceux de sa salle d'abord */
function expertsRelais(p: Parametres, salle: number) {
    const tous = p.salles.flatMap((s, i) => (s.positions > 0 && i !== salle ? expertsDe(p, i) : []));
    return [...new Set([...expertsDe(p, salle), ...tous])].slice(0, 2);
}

/** @param rang rang de la séquence dans la salle en semaine 1 : les deux experts alternent */
function formateurs(p: Parametres, salle: number, semaine1: boolean, rang = 0) {
    if (!semaine1) return [nomRelais(p, 2 * salle), nomRelais(p, 2 * salle + 1)];
    const experts = expertsDe(p, salle);
    return [experts[rang % experts.length] ?? `ANS ${salle + 1}`, nomRelais(p, salle)];
}

/**
 * Experts modifiés après le choix du planning : les séquences « à identifier » et celles des experts remplacés suivent
 * le dimensionnement ; les formateurs saisis à la main sont conservés.
 */
export function reporterExperts<
    T extends { date: string; debut: string; salle: number; population: string; formateurs: string[] }
>(sequences: T[], ancien: Parametres, nouveau: Parametres): T[] {
    const rangs: number[] = [];
    const renommes = new Map<string, string>();
    const nbNoms = Math.max(ancien.nomsRelais?.length ?? 0, nouveau.nomsRelais?.length ?? 0, 2 * nouveau.salles.length);
    for (let i = 0; i < nbNoms; i++)
        for (const nom of [`Relais ${i + 1}`, nomRelais(ancien, i)]) renommes.set(nom, nomRelais(nouveau, i));
    const reports = new Map<T, string[]>();
    for (const s of [...sequences].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut))) {
        const relais = s.population === 'RELAIS';
        const liste = relais ? expertsRelais : expertsDe;
        const avant = liste(ancien, s.salle);
        const apres = liste(nouveau, s.salle);
        const change = avant.join('|') !== apres.join('|');
        // Chaque séquence compte pour l'alternance, comme à la génération
        const rang = relais ? 0 : (rangs[s.salle] = (rangs[s.salle] ?? -1) + 1);
        reports.set(
            s,
            s.formateurs.map((f, i) => {
                const vide = /^ANS \d+$/.test(f);
                if (!vide && !(change && avant.includes(f))) return renommes.get(f) ?? f;
                if (relais) return apres[i] ?? `ANS ${i + 1}`;
                return apres[rang % apres.length] ?? `ANS ${s.salle + 1}`;
            })
        );
    }
    return sequences.map(s => ({ ...s, formateurs: reports.get(s)! }));
}

/**
 * Aucun formateur dans deux salles au même moment : le doublon (ou « ANS n » à identifier) est remplacé par un expert
 * ou un relais libre sur le créneau, sinon laissé « à identifier ».
 */
export function sansDoublons<
    T extends {
        date: string;
        debut: string;
        fin: string;
        salle: number;
        population: string;
        formateurs: string[];
    }
>(sequences: T[], p: Parametres): T[] {
    const experts = [...new Set(p.salles.flatMap((_, i) => expertsDe(p, i)))];
    const nbRelais = Math.max(2 * p.salles.length, p.nomsRelais?.length ?? 0);
    const relais = Array.from({ length: nbRelais }, (_, i) => nomRelais(p, i));
    const faites: T[] = [];
    const reparties = new Map<T, T>();
    const ordre = [...sequences].sort((a, b) => (a.date + a.debut + a.salle).localeCompare(b.date + b.debut + b.salle));
    for (const s of ordre) {
        const pris = new Set(
            faites
                .filter(a => a.date && a.date === s.date && a.debut < s.fin && s.debut < a.fin)
                .flatMap(a => a.formateurs)
        );
        const formateurs: string[] = [];
        const libre = (n: string) => !pris.has(n) && !formateurs.includes(n) && !s.formateurs.includes(n);
        for (const f of s.formateurs) {
            const doublon = pris.has(f) || formateurs.includes(f);
            const vide = /^ANS \d+$/.test(f);
            if (s.population === 'RELAIS' || (!doublon && !vide)) formateurs.push(f);
            else if (vide || experts.includes(f))
                formateurs.push(experts.find(libre) ?? (vide && !doublon ? f : `ANS ${s.salle + 1}`));
            else formateurs.push(relais.find(libre) ?? `Relais ${nbRelais + s.salle + 1}`);
        }
        const copie = { ...s, formateurs };
        faites.push(copie);
        reparties.set(s, copie);
    }
    return sequences.map(s => reparties.get(s)!);
}

/** @param parJour nombre maximal de séquences par salle et par jour */
function placer(p: Parametres, variante: Variante, parJour: number, departement: string): Planning {
    const reste = aFormer(p);
    const duree = { AMU: p.dureeAmu, AUTRES: p.dureeAutres };
    const sequences: Sequence[] = [];
    const salleRelais = p.salles.findIndex(s => s.positions > 0);
    for (const [jour, debut, fin] of [
        [0, 14 * 60, FIN],
        [1, DEBUT, 12 * 60],
        [1, REPRISE, FIN]
    ] as const) {
        sequences.push({
            date: ajouter(p.lundi, jour),
            debut: heure(debut),
            fin: heure(fin),
            salle: salleRelais,
            population: 'RELAIS',
            type: 'relais',
            formateurs: [0, 1].map(i => expertsRelais(p, salleRelais)[i] ?? `ANS ${i + 1}`),
            capacite: p.salles[salleRelais]!.positions
        });
    }

    const nb = { AMU: 0, AUTRES: 0 };
    /** Séquences déjà placées en semaine 1, par salle */
    const rangs = p.salles.map(() => 0);
    let semaines = 1;
    for (let j = 2; j < SEMAINES_MAX * 7 && (reste.AMU > 0 || reste.AUTRES > 0); j++) {
        const date = ajouter(p.lundi, j);
        if (j % 7 > 4 || ferie(date, departement)) continue;
        const semaine1 = j < 7;
        for (const [rang, salle] of p.salles.entries()) {
            if (salle.positions <= 0) continue;
            let debut = DEBUT;
            let finMatin = 0;
            for (let n = 0; n < parJour;) {
                const matin = finMatin === 0 || debut < REPRISE;
                const limite = matin ? FIN_MATIN : FIN;
                const attendAmu = variante === 'ans' && semaine1 && reste.AMU > 0;
                const population = (['AMU', 'AUTRES'] as const).find(
                    x => reste[x] > 0 && debut + duree[x] <= limite && !(x === 'AUTRES' && attendAmu)
                );
                if (!population) {
                    if (!matin) break;
                    debut = Math.max(REPRISE, finMatin ? finMatin + PAUSE : REPRISE);
                    finMatin = finMatin || DEBUT;
                    continue;
                }
                const capacite = Math.min(2 * p.ratio, salle.positions);
                const suffixe = population === 'AMU' ? 'amu' : 'autres';
                // Les experts ANS ne forment pas le vendredi après-midi : deux relais, comme les semaines suivantes
                const avecAns = semaine1 && !(j === 4 && !matin);
                sequences.push({
                    date,
                    debut: heure(debut),
                    fin: heure(debut + duree[population]),
                    salle: rang,
                    population,
                    type: `${avecAns ? 'ans' : 'seuls'}_${suffixe}`,
                    formateurs: formateurs(p, rang, avecAns, avecAns ? rangs[rang]!++ : 0),
                    capacite
                });
                reste[population] -= capacite;
                nb[population]++;
                n++;
                semaines = Math.floor(j / 7) + 1;
                if (matin) finMatin = debut + duree[population];
                debut += duree[population] + INTERVALLE;
                if (matin && debut >= FIN_MATIN) debut = Math.max(REPRISE, finMatin + PAUSE);
            }
        }
    }
    sequences.sort((a, b) => (a.date + a.salle + a.debut).localeCompare(b.date + b.salle + b.debut));
    return { variante, sequences: sansDoublons(sequences, p), semaines, nbAmu: nb.AMU, nbAutres: nb.AUTRES };
}

export function genererPlanning(p: Parametres, variante: Variante, departement = ''): Planning {
    if (variante !== 'equilibree') return placer(p, variante, 10, departement);
    const court = placer(p, 'court', 10, departement);
    for (let parJour = 1; parJour < 3; parJour++) {
        const essai = placer(p, 'equilibree', parJour, departement);
        const complet = essai.nbAmu >= court.nbAmu && essai.nbAutres >= court.nbAutres;
        if (complet && essai.semaines <= court.semaines) return essai;
    }
    return { ...court, variante };
}

export function calculer(p: Parametres, departement = '') {
    const plannings = VARIANTES.map(v => genererPlanning(p, v, departement));
    const empreinte = (x: Planning) => JSON.stringify(x.sequences);
    const identiques = plannings
        .filter((x, i) => plannings.slice(0, i).some(y => empreinte(y) === empreinte(x)))
        .map(x => x.variante);

    const amu = p.effectifs.arm + p.effectifs.mru;
    const autres = p.effectifs.mrl + p.effectifs.osnp + p.effectifs.divers;
    const salles = p.salles.filter(s => s.positions > 0).length;
    const relais = {
        amu: p.relaisAmu ?? relaisParDefaut(amu),
        autres: p.relaisAutres ?? relaisParDefaut(autres),
        necessaires: plannings.some(x => x.sequences.some(s => s.type.startsWith('seuls'))) ? 2 * salles : salles
    };

    const alertes = p.salles
        .filter(s => s.positions <= 0)
        .map(s => `La salle « ${s.nom} » n'a aucune position de travail : elle n'est pas utilisée.`);
    if (relais.amu + relais.autres < relais.necessaires)
        alertes.push(
            `Formateurs relais insuffisants : ${relais.amu + relais.autres} prévus, ${relais.necessaires} nécessaires.`
        );
    const utiles = p.salles.flatMap((s, i) => (s.positions > 0 ? [expertsDe(p, i)] : []));
    const pourvues = new Set(utiles.flat()).size;
    if (pourvues && pourvues < salles)
        alertes.push(`Experts métier insuffisants : ${pourvues} identifiés, ${salles} nécessaires en semaine 1.`);
    const choisis = utiles.flat();
    if (new Set(choisis).size < 2) alertes.push('La formation des relais exige 2 experts métier ANS.');
    for (const nom of new Set(choisis.filter((e, i) => choisis.indexOf(e) !== i)))
        alertes.push(`${nom} est sélectionné plusieurs fois.`);
    if ([0, 1].some(j => ferie(ajouter(p.lundi, j), departement)))
        alertes.push('La formation des relais tombe un jour férié : choisissez une autre semaine.');
    // La formation des relais en mobilise toujours deux
    const experts = Math.max(2, salles, new Set(choisis).size);
    return { plannings, identiques, alertes, relais, experts };
}
