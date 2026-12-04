// Import du classeur RIDA : découpe d'une cellule « Commentaires » en entrées datées, année déduite par cohérence
// chronologique, mentions
export interface EntreeCommentaire {
    date: string | null;
    texte: string;
    aRevoir: boolean;
    mentions: string[];
}

interface Brute {
    jour: number;
    mois: number;
    annee: number | null;
    texte: string;
}

/** Début d'entrée : « 25/09 : », « 25.09 : », « 25/09/22 : » en début de ligne */
const DEBUT = /(?:^|\n)[ \t]*(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?[ \t]*:/g;
const MENTION = /@([\p{L}\p{N}_-]+(?:\s[A-Z]{2,}(?![\p{L}]))?)/gu;
const pad = (n: number) => String(n).padStart(2, '0');

export function mentionsDe(texte: string): string[] {
    return [...new Set([...texte.matchAll(MENTION)].map(m => m[1].trim()))];
}

function decouper(cellule: string): { brutes: Brute[]; prefixe: string } {
    const reperes = [...cellule.matchAll(DEBUT)];
    if (!reperes.length) return { brutes: [], prefixe: cellule.trim() };
    const brutes: Brute[] = reperes.map((m, i) => {
        const fin = i + 1 < reperes.length ? reperes[i + 1].index : cellule.length;
        const annee = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : null;
        return {
            jour: Number(m[1]),
            mois: Number(m[2]),
            annee,
            texte: cellule.slice(m.index + m[0].length, fin).trim()
        };
    });
    return { brutes, prefixe: cellule.slice(0, reperes[0].index).trim() };
}

const valide = (j: number, m: number, a: number) => {
    const d = new Date(Date.UTC(a, m - 1, j));
    return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
};

/**
 * Années déduites en parcourant les entrées de la plus ancienne à la plus récente : l'année augmente quand le mois
 * recule. Départ : année d'ouverture de la ligne. null si une date est invalide ou antérieure à l'ouverture.
 */
function dater(chrono: Brute[], ouverture: string | null): string[] | null {
    if (!ouverture) return null;
    let annee = Number(ouverture.slice(0, 4));
    let moisPrecedent = 0;
    const dates: string[] = [];
    for (const [i, b] of chrono.entries()) {
        let a = b.annee ?? annee;
        if (b.annee === null && i > 0 && b.mois < moisPrecedent) a = annee + 1;
        if (b.annee === null && i === 0 && ouverture && !valide(b.jour, b.mois, a)) return null;
        if (!valide(b.jour, b.mois, a)) return null;
        annee = a;
        moisPrecedent = b.mois;
        dates.push(`${a}-${pad(b.mois)}-${pad(b.jour)}`);
    }
    // Une entrée ne peut pas précéder de plus d'un mois l'ouverture de la ligne
    const limite = new Date(`${ouverture}T00:00:00Z`).getTime() - 31 * 86400000;
    if (dates.some(d => new Date(`${d}T00:00:00Z`).getTime() < limite)) return null;
    return dates;
}

/**
 * Entrées du journal, de la plus récente à la plus ancienne. Cellule sans préfixe de date ou date douteuse : une seule
 * entrée avec le texte intégral, marquée à revoir.
 */
export function decouperCommentaires(cellule: unknown, ouverture: string | null): EntreeCommentaire[] {
    const texte = String(cellule ?? '')
        .replace(/\r\n?/g, '\n')
        .trim();
    if (!texte) return [];
    const entierARevoir = (): EntreeCommentaire[] => [
        { date: null, texte, aRevoir: true, mentions: mentionsDe(texte) }
    ];

    const { brutes, prefixe } = decouper(texte);
    if (!brutes.length || prefixe) return entierARevoir();

    // Les cellules sont d'ordinaire du plus récent au plus ancien ; l'ordre inverse est essayé sinon
    for (const recentDabord of [true, false]) {
        const chrono = recentDabord ? [...brutes].reverse() : brutes;
        const dates = dater(chrono, ouverture);
        if (!dates) continue;
        const entrees = chrono.map((b, i) => ({
            date: dates[i],
            texte: b.texte,
            aRevoir: false,
            mentions: mentionsDe(b.texte)
        }));
        return entrees.reverse();
    }
    return entierARevoir();
}
