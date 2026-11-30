// Ateliers métier : décision de replanification (mise à jour du rendez-vous, ou annulation puis nouvelle invitation)
// et calendrier d'annulation
import { describe, expect, it } from 'vitest';
import { MODE_REPLANIFICATION, planReplanification } from '../src/modules/affectation/ateliers.invitations.ts';
import { inviteIcs } from '../src/modules/affectation/ateliers.service.ts';

const ANCIEN = { uid: 'ancien@planning-ans', sequence: 2, to: ['garde@example.test', 'Retire@example.test'] };
const NOUVEAUX = ['GARDE@example.test', 'ajoute@example.test'];

describe('replanification d’une invitation', () => {
    it('mode en service : mise à jour du même rendez-vous', () => {
        expect(MODE_REPLANIFICATION).toBe('mise_a_jour');
    });

    it('mise à jour : même identifiant, séquence augmentée, annulation aux seuls destinataires retirés', () => {
        expect(planReplanification('mise_a_jour', ANCIEN, NOUVEAUX, 'neuf@planning-ans')).toEqual({
            uid: 'ancien@planning-ans',
            sequence: 3,
            annules: ['Retire@example.test']
        });
    });

    it('annulation : nouvel identifiant, ancien rendez-vous annulé pour tous ses destinataires', () => {
        expect(planReplanification('annulation', ANCIEN, NOUVEAUX, 'neuf@planning-ans')).toEqual({
            uid: 'neuf@planning-ans',
            sequence: 0,
            annules: ANCIEN.to
        });
    });
});

describe('calendrier d’annulation', () => {
    it('METHOD:CANCEL, rendez-vous annulé, séquence transmise', () => {
        const ics = inviteIcs({
            uid: 'u@planning-ans',
            summary: 'Atelier',
            description: '',
            day: '2027-04-12',
            start: '10:00',
            end: '11:00',
            teams: '',
            organizer: { name: 'Jean Dupont', email: 'robot@example.test' },
            attendees: ['a@example.test'],
            method: 'CANCEL',
            sequence: 2
        });
        expect(ics).toContain('METHOD:CANCEL');
        expect(ics).toContain('STATUS:CANCELLED');
        expect(ics).toContain('SEQUENCE:2');
        expect(ics).toContain('UID:u@planning-ans');
    });
});
