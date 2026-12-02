// Fiche de la ressource (sans affichage) : contacts RH (une adresse par ligne), taux enregistré, contrôles et corps de
// la fiche, contrôles des périodes de MAD et des particularités, comme l'ancien écran
import type { CorpsFiche, PeriodeMad, Ressource } from '@/api/ressources';

// ---------- Adresses e-mail (même règle que backend/src/lib/email.ts côté serveur) ----------

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

export function estEmail(valeur: string): boolean {
    const s = valeur.trim();
    if (!s || s.length > 254) return false;
    const at = s.lastIndexOf('@');
    if (at < 1 || s.indexOf('@') !== at) return false;
    const local = s.slice(0, at);
    const labels = s.slice(at + 1).split('.');
    if (local.length > 64 || !LOCAL.test(local)) return false;
    if (labels.length < 2 || !labels.every(l => LABEL.test(l))) return false;
    return /^[A-Za-z]{2,}$/.test(labels[labels.length - 1]!);
}

/** Une adresse par ligne : adresses valides (sans doublon, casse ignorée) et lignes invalides ; lignes vides ignorées */
export function lignesEmail(texte: string): { valides: string[]; invalides: string[] } {
    const valides: string[] = [];
    const invalides: string[] = [];
    for (const brute of texte.split(/\r?\n/)) {
        const ligne = brute.trim();
        if (!ligne) continue;
        if (!estEmail(ligne)) invalides.push(ligne);
        else if (!valides.some(v => v.toLowerCase() === ligne.toLowerCase())) valides.push(ligne);
    }
    return { valides, invalides };
}

// ---------- Fiche ----------

export interface FormulaireFiche {
    nom: string;
    prenom: string;
    trigramme: string;
    samu: string;
    fonction: string;
    carteCpx: string;
    carteCpxValidite: string;
    es: string;
    madVolante: boolean;
    /** Dates, quota et taux de la période de MAD concernée */
    dateDebutMad: string;
    dateFinMad: string;
    joursMaxMad: string;
    taux: string;
    principal: string[];
    secondaire: string[];
    astreinteHo: boolean;
    astreinteHno: boolean;
    astreinteApd: boolean;
    dateAstreinte: string;
    contacts: string;
}

/** Fiche d'une ressource ; SAMU absent des localisations : aucun (liste sans option correspondante) */
export function formulaireFiche(
    r: Ressource,
    affectation: { principal: string[]; secondaire: string[] } | undefined,
    samus: ReadonlyArray<string>,
    periode?: PeriodeMad
): FormulaireFiche {
    return {
        nom: r.nom,
        prenom: r.prenom,
        trigramme: r.trigramme || '',
        samu: samus.includes(r.samu) ? r.samu : '',
        fonction: r.fonction || '',
        carteCpx: r.carte_cpx_numero || '',
        carteCpxValidite: r.carte_cpx_validite || '',
        es: r.es_rattachement || '',
        ...champsMad(r, periode),
        principal: [...(affectation?.principal ?? [])],
        secondaire: [...(affectation?.secondaire ?? [])],
        dateAstreinte: r.astreinte_date_activation || '',
        contacts: r.contacts_rh || ''
    };
}

/** Champs de MAD du formulaire : ceux de la période concernée ; sans période, ceux de la ressource */
export function champsMad(
    r: Ressource,
    periode?: PeriodeMad
): Pick<
    FormulaireFiche,
    | 'madVolante'
    | 'dateDebutMad'
    | 'dateFinMad'
    | 'joursMaxMad'
    | 'taux'
    | 'astreinteHo'
    | 'astreinteHno'
    | 'astreinteApd'
> {
    if (periode) {
        return {
            madVolante: !!periode.volante,
            dateDebutMad: periode.date_debut || '',
            dateFinMad: periode.date_fin || '',
            joursMaxMad: periode.jours_max ? String(periode.jours_max) : '',
            taux: String(periode.taux),
            astreinteHo: !!periode.astreinte_ho,
            astreinteHno: !!periode.astreinte_hno,
            astreinteApd: !!periode.astreinte_apd
        };
    }
    return {
        madVolante: !!r.is_mad_volante,
        dateDebutMad: r.date_debut || '',
        dateFinMad: r.date_fin_mad || '',
        joursMaxMad: r.jours_max_mad ? String(r.jours_max_mad) : '',
        taux: r.taux === null || r.taux === undefined ? '' : String(r.taux),
        astreinteHo: !!r.astreinte_ho,
        astreinteHno: !!r.astreinte_volontaire,
        astreinteApd: !!r.astreinte_apd
    };
}

/** Période de MAD concernée par la fiche : celle d'aujourd'hui, à défaut la prochaine, à défaut la dernière */
export function periodeConcernee(historique: PeriodeMad[], jour: string): PeriodeMad | undefined {
    const tri = [...historique].sort((a, b) => a.date_debut.localeCompare(b.date_debut));
    return (
        tri.find(p => p.date_debut <= jour && (!p.date_fin || p.date_fin >= jour)) ??
        tri.find(p => p.date_debut > jour) ??
        tri[tri.length - 1]
    );
}

/** Fiche non enregistrable : message de l'ancien écran (contacts : adresses invalides à corriger), ou null */
export function ficheIncomplete(f: FormulaireFiche): { message: string; contacts: boolean } | null {
    if (f.madVolante && !f.dateDebutMad) return { message: 'Renseignez la date de début de la MAD.', contacts: false };
    if (f.dateDebutMad && f.dateFinMad && f.dateFinMad < f.dateDebutMad)
        return { message: 'La date de fin de la MAD précède sa date de début.', contacts: false };
    if (!f.madVolante && f.taux.trim() === '') return { message: 'Renseignez le taux de MAD.', contacts: false };
    const { invalides } = lignesEmail(f.contacts);
    if (invalides.length)
        return {
            message: `Contacts RH : adresse(s) e-mail invalide(s)\n\n${invalides.join('\n')}\n\nCorrigez ou supprimez ces lignes (une adresse par ligne).`,
            contacts: true
        };
    return null;
}

/**
 * Taux enregistré avec la fiche : celui de la période en cours (0 compris) ; à défaut, celui de la période qui commence
 * le plus tard ; sans historique, le taux actuel de la ressource
 */
export function tauxEnregistre(historique: PeriodeMad[], aujourdhui: string, tauxActuel = 0): number {
    const enCours = historique.find(p => p.date_debut <= aujourdhui && (!p.date_fin || p.date_fin >= aujourdhui));
    if (enCours) return enCours.taux;
    if (!historique.length) return tauxActuel;
    return [...historique].sort((a, b) => b.date_debut.localeCompare(a.date_debut))[0]!.taux;
}

/** Fiche enregistrée, comme l'ancien écran : champs tels que saisis, date de fin de la ressource conservée */
export function corpsFiche(f: FormulaireFiche, r: Ressource, periodeId: number | null): CorpsFiche {
    return {
        nom: f.nom,
        prenom: f.prenom,
        trigramme: f.trigramme,
        email: null,
        telephone: null,
        taux: f.madVolante ? 0 : parseFloat(f.taux) || 0,
        samu: f.samu,
        date_debut: r.date_debut || null,
        date_fin: r.date_fin || null,
        es_rattachement: f.es || null,
        fonction: f.fonction || null,
        carte_cpx_numero: f.carteCpx.trim() || null,
        carte_cpx_validite: f.carteCpx.trim() ? f.carteCpxValidite || null : null,
        contacts_rh: lignesEmail(f.contacts).valides.join('\n') || null,
        astreinte_volontaire: f.astreinteHno,
        astreinte_ho: f.astreinteHo,
        astreinte_apd: f.astreinteApd,
        astreinte_date_activation: f.dateAstreinte || null,
        is_mad_volante: f.madVolante ? 1 : 0,
        date_fin_mad: f.dateFinMad || null,
        jours_max_mad: f.joursMaxMad ? parseInt(f.joursMaxMad) : null,
        // Période visée et ses dates (début de la ressource : celui de sa première période, côté serveur)
        ...(periodeId ? { periode_id: periodeId } : {}),
        ...(f.dateDebutMad ? { periode_debut: f.dateDebutMad, periode_fin: f.dateFinMad || null } : {})
    };
}

/** Consultation RH : ancienneté du régime d'astreintes HNO, « (depuis N mois) » à partir d'un mois */
export function depuisMois(date: string | null, maintenant = new Date()): string {
    if (!date) return '';
    const d = new Date(date);
    const mois = (maintenant.getFullYear() - d.getFullYear()) * 12 + maintenant.getMonth() - d.getMonth();
    return mois > 0 ? ` (depuis ${mois} mois)` : '';
}

// ---------- Périodes de MAD et particularités ----------

/** Période de l'historique qui couvre le jour (AAAA-MM-JJ) : la période « en cours » */
export function periodeCouvrant(historique: PeriodeMad[], jour: string): PeriodeMad | undefined {
    return historique.find(p => p.date_debut <= jour && (!p.date_fin || p.date_fin >= jour));
}

/** Période saisie incomplète ou incohérente : message, ou null */
export function periodeIncomplete(
    debut: string,
    fin: string,
    taux: string,
    volante = false,
    joursMax = ''
): string | null {
    if (volante) {
        if (!debut || !fin || !(parseFloat(joursMax) > 0))
            return 'Remplissez la date de fin et les jours max pour une MAD volante';
    } else if (!debut || taux === '') return 'Veuillez remplir la date de début et le taux';
    if (fin && debut > fin) return 'La date de fin doit être postérieure à la date de début';
    return null;
}

/** Particularité (ajoutée ou modifiée) incomplète ou incohérente : message, ou null */
export function particulariteIncomplete(debut: string, fin: string, taux: string): string | null {
    if (!debut || !fin || taux === '') return 'Veuillez remplir les dates et le taux';
    if (debut > fin) return 'La date de fin doit être postérieure à la date de début';
    return null;
}
