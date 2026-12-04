// RIDA : fonctions pures de l'écran (dates, couleurs, tri, synthèse)
import type { LigneRida, Rida } from '@/api/rida';

/** Statuts après lesquels une ligne n'est plus à traiter (comme le serveur) */
export const STATUTS_FERMES = ['Clos', 'Annulé'];

/** AAAA-MM-JJ → jj/mm/aaaa ; vide si absente */
export function dateFr(iso: string | null | undefined): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** « 2026-12-04 09:12:00 » → jj/mm/aaaa */
/** Horodatage précis d'un instant SQL (« AAAA-MM-JJ HH:MM:SS », UTC) en heure locale : « 04/12/2026 23:59:15 » */
export function horodatageFr(v: string | null | undefined): string {
    if (!v) return '';
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v.trim().replace(' ', 'T')}Z`);
    if (Number.isNaN(d.getTime())) return v;
    return `${d.toLocaleDateString('fr-FR')} ${d.toLocaleTimeString('fr-FR')}`;
}

export const dateHeureFr = (v: string | null | undefined) => dateFr((v ?? '').slice(0, 10));

/** Ligne en retard : date cible passée, statut ni Clos ni Annulé (aujourd'hui : AAAA-MM-JJ) */
export const enRetard = (l: Pick<LigneRida, 'date_cible' | 'statut'>, aujourdhui: string) =>
    !!l.date_cible && l.date_cible < aujourdhui && !STATUTS_FERMES.includes(l.statut);

/** Classe de la ligne : type, annulé */
export function classeLigne(l: Pick<LigneRida, 'type' | 'statut'>): string {
    if (l.statut === 'Annulé') return 'rida-ligne--annule';
    if (l.type === 'Décision') return 'rida-ligne--decision';
    if (l.type === 'Information') return 'rida-ligne--information';
    return '';
}

export const GROUPES: Array<{ cle: Rida['statut']; titre: string }> = [
    { cle: 'actif', titre: 'En cours' },
    { cle: 'transverse', titre: 'Transverses' },
    { cle: 'historique', titre: 'Historiques' }
];

/** Date du jour AAAA-MM-JJ (fuseau de Paris) */
export const aujourdhui = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());

/** Forme de comparaison des valeurs source (identique à celle du serveur : sans accent ni casse, espaces compactés) */
export const cleValeur = (s: string) =>
    s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Fichier lu en base64 (sans l'en-tête « data: ») */
export function versBase64(fichier: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const lecteur = new FileReader();
        lecteur.onload = () => resolve(String(lecteur.result).split(',')[1] ?? '');
        lecteur.onerror = () => reject(new Error('Lecture du fichier impossible'));
        lecteur.readAsDataURL(fichier);
    });
}

/** Découpe en lots de n éléments */
export function lots<T>(liste: T[], n: number): T[][] {
    const resultat: T[][] = [];
    for (let i = 0; i < liste.length; i += n) resultat.push(liste.slice(i, i + n));
    return resultat;
}

/** Rapport d'import en texte (anomalies par onglet), à télécharger */
export function rapportTexte(
    fichier: string,
    bilans: Array<{
        feuille: string;
        rida: string;
        lues: number;
        importees: number;
        dejaPresentes: number;
        misesAJour: number;
        renumerotees: number;
        commentaires: number;
        anomalies: Array<{ ligne: number; message: string }>;
    }>
): string {
    const lignes = [`Rapport d'import — ${fichier}`, ''];
    for (const b of bilans) {
        lignes.push(
            `${b.feuille} → ${b.rida} : ${b.lues} lue(s), ${b.importees} importée(s), ${b.dejaPresentes} déjà présente(s), ` +
                `${b.misesAJour} mise(s) à jour, ${b.renumerotees} renumérotée(s), ${b.commentaires} commentaire(s)`
        );
        for (const a of b.anomalies) lignes.push(`    ligne ${a.ligne} : ${a.message}`);
    }
    return lignes.join('\n');
}
