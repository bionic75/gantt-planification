// Participants experts d'un événement : seuls ceux en « 2 - Disponible / 2 - En attente d'affectation » sur toute la
// période (et la demi-journée choisie) sont proposables ; leurs demi-journées passent ensuite à « 9 - Événement ».

export type PeriodeEvenement = 'FULL' | 'AM' | 'PM';

/** Demi-journées « AAAA-MM-JJ_AM|PM » de la période (un jour d'écart d'au plus 400 jours : saisie incomplète ignorée) */
export function demiJournees(debut: string, fin: string, periode: PeriodeEvenement): string[] {
    if (!debut) return [];
    const dernier = Date.parse(`${fin || debut}T00:00:00Z`);
    const premier = Date.parse(`${debut}T00:00:00Z`);
    if (Number.isNaN(premier) || Number.isNaN(dernier) || dernier < premier || dernier - premier > 400 * 86400000)
        return [];
    const moments = periode === 'AM' ? ['AM'] : periode === 'PM' ? ['PM'] : ['AM', 'PM'];
    const cles: string[] = [];
    for (let t = premier; t <= dernier; t += 86400000)
        for (const m of moments) cles.push(`${new Date(t).toISOString().slice(0, 10)}_${m}`);
    return cles;
}

/**
 * L'expert est-il en « 2 - 2 » sur ces demi-journées ? Une demi-journée déjà liée à l'événement modifié (« 9 ») compte
 * comme libre quand `siLiee` est vrai.
 */
export function enAttenteSurPeriode(
    planning: Record<string, string>,
    ressourceId: number,
    cles: string[],
    siLiee = false
): boolean {
    return cles.every(cle => {
        const dispo = planning[`${ressourceId}_available_${cle}`];
        const activite = planning[`${ressourceId}_activity_${cle}`];
        return dispo === '2' && (activite === '2' || (siLiee && activite === '9'));
    });
}

interface CompteExpert {
    id: number;
    resource_id?: number | null;
}

/**
 * Comptes proposables : les experts (compte rattaché à une ressource) seulement s'ils sont en « 2 - 2 » sur la période,
 * les autres comptes sans condition. Sans période exploitable, tous.
 * @param dejaLies comptes déjà participants de l'événement modifié (leurs demi-journées « 9 » sont libres)
 */
export function comptesProposables<T extends CompteExpert>(
    comptes: T[],
    planning: Record<string, string>,
    cles: string[],
    dejaLies: ReadonlySet<number> = new Set()
): T[] {
    if (!cles.length) return comptes;
    return comptes.filter(
        c => c.resource_id == null || enAttenteSurPeriode(planning, c.resource_id, cles, dejaLies.has(c.id))
    );
}
