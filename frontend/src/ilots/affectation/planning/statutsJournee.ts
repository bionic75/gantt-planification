// Statuts d'une journée dans la fenêtre « Affecter des ressources » : libre → en attente → confirmé → libre
import type { StatutJourneeServeur } from '@/api/affectation';

/** Statut après un clic : libre (null) → « attente » → « confirme » → libre ; « herite » (journée « 2 - 3 » d'avant) → libre */
export function suivant(actuel: StatutJourneeServeur | null): StatutJourneeServeur | null {
    if (actuel === null) return 'attente';
    if (actuel === 'attente') return 'confirme';
    return null;
}

/** Symbole de la case : sablier (en attente), maillon (confirmé), coche (hérité) */
export function symboleStatut(statut: StatutJourneeServeur | null): string {
    if (statut === 'attente') return '⏳';
    if (statut === 'confirme') return '🔗';
    return statut === 'herite' ? '✓' : '';
}

/** Libellé du statut pour l'infobulle ; vide pour une case libre */
export function libelleStatut(statut: StatutJourneeServeur | null): string {
    if (statut === 'attente') return 'En attente confirmation';
    if (statut === 'confirme') return 'Confirmé (2 - 9, lié à l’événement)';
    return statut === 'herite' ? 'Affecté (2 - 3)' : '';
}
