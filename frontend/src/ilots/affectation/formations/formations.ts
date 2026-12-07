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
export function grille(sequences: SequenceFormation[], edition?: { salles: number[]; lundi: string; jusqua?: string }) {
    const placees = sequences.filter(s => s.date);
    let lundis = [...new Set(placees.map(s => lundiDe(s.date)))].sort();
    if (edition) {
        const premier = [lundiDe(edition.lundi), ...lundis].sort()[0]!;
        const dernier = [premier, ...lundis, edition.jusqua ?? premier].sort().at(-1)!;
        lundis = [];
        for (let l = premier; l <= dernier; l = ajouterJours(l, 7)) lundis.push(l);
    }
    return lundis.map(lundi => ({
        lundi,
        jours: [0, 1, 2, 3, 4].map(n => {
            const date = ajouterJours(lundi, n);
            const duJour = placees.filter(s => s.date === date);
            const salles = [...new Set([...(edition?.salles ?? []), ...duJour.map(s => s.salle)])].sort(
                (a, b) => a - b
            );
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

/** Règles non respectées par le planning modifié (signalées, non bloquantes) */
export function anomalies(sequences: SequenceFormation[], nomsRelais: string[] = []) {
    const placees = sequences.filter(s => s.date).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
    if (!placees.length) return [];
    const finSemaine1 = ajouterJours(lundiDe(placees[0]!.date), 6);
    const messages = new Set<string>();
    placees.forEach((s, i) => {
        const quand = `${s.date.split('-').reverse().join('/')} à ${s.debut}`;
        const ans = s.formateurs.filter(f => !/^relais\b/i.test(f) && !nomsRelais.includes(f)).length;
        if (s.debut < '09:00' || s.fin > '18:00') messages.add(`${quand} : séquence hors de la plage 9h-18h.`);
        if ([0, 6].includes(new Date(utc(s.date)).getUTCDay())) messages.add(`${quand} : séquence un week-end.`);
        if (s.population === 'RELAIS' && ans < 2)
            messages.add(`${quand} : la formation des relais exige 2 experts ANS.`);
        else if (s.population !== 'RELAIS' && !ans && s.date <= finSemaine1)
            messages.add(`${quand} : séquence de semaine 1 sans expert ANS.`);
        for (const autre of placees.slice(i + 1)) {
            if (autre.date !== s.date || autre.debut >= s.fin) continue;
            for (const f of s.formateurs)
                if (autre.formateurs.includes(f)) messages.add(`${quand} : ${f} est dans deux salles à la fois.`);
        }
    });
    return [...messages];
}

export function etatPlan(p: { debut: string | null; fin: string | null }, aujourdhui: string) {
    if (!p.debut) return 'À planifier';
    if (aujourdhui < p.debut) return 'À venir';
    return aujourdhui > (p.fin ?? p.debut) ? 'Terminé' : 'En cours';
}
