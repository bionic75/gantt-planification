import { describe, expect, it } from 'vitest';
import { libelleStatut, suivant, symboleStatut } from './statutsJournee';

describe('statuts de journée', () => {
    it('le clic fait avancer libre → en attente → confirmé → libre', () => {
        expect(suivant(null)).toBe('attente');
        expect(suivant('attente')).toBe('confirme');
        expect(suivant('confirme')).toBeNull();
    });
    it('une journée héritée se libère au clic', () => {
        expect(suivant('herite')).toBeNull();
    });
    it('symbole et libellé par statut', () => {
        expect(symboleStatut('attente')).toBe('⏳');
        expect(symboleStatut('confirme')).toBe('🔗');
        expect(symboleStatut('herite')).toBe('✓');
        expect(symboleStatut(null)).toBe('');
        expect(libelleStatut('attente')).toBe('En attente confirmation');
        expect(libelleStatut(null)).toBe('');
    });
});
