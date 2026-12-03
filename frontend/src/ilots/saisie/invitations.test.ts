import { describe, expect, it } from 'vitest';
import type { AffectationEnAttente, ExpertEnAttente } from '@/evenements';
import { compter, detailEnvoi, invitationsDe, jourCourt, messageFinEnvoi, parDate, resume } from './invitations';

const affectation = (champs: Partial<AffectationEnAttente>): AffectationEnAttente => ({
    date: '2027-01-04',
    period: 'AM',
    activity: '📞 SAMU (Déploiement)',
    activityCode: '3',
    location: '-',
    actionType: 'new',
    ...champs
});

const expert = (assignments: AffectationEnAttente[], champs: Partial<ExpertEnAttente> = {}): ExpertEnAttente => ({
    expertId: 10,
    expertEmail: 'lea@example.org',
    expertNom: 'Martin',
    expertPrenom: 'Léa',
    resourceNom: 'MARTIN',
    resourcePrenom: 'Léa',
    assignments,
    ...champs
});

describe('invitations Outlook', () => {
    it('compteurs et résumé (sans type : nouvelle)', () => {
        const a = [
            affectation({}),
            affectation({ actionType: undefined }),
            affectation({ actionType: 'modified' }),
            affectation({ actionType: 'deleted' })
        ];
        expect(compter(a)).toEqual({ nouvelles: 2, modifications: 1, suppressions: 1 });
        expect(resume([expert(a), expert([affectation({})])])).toBe(
            '2 expert(s) - 3 nouvelle(s), 1 modification(s), 1 suppression(s)'
        );
        expect(resume([expert([affectation({ actionType: 'deleted' })])])).toBe('1 expert(s) - 1 suppression(s)');
    });

    it('affectations par date, le matin d’abord ; jour court', () => {
        const triees = parDate([
            affectation({ date: '2027-01-05', period: 'AM' }),
            affectation({ date: '2027-01-04', period: 'PM' }),
            affectation({ date: '2027-01-04', period: 'AM' })
        ]);
        expect(triees.map(a => `${a.date} ${a.period}`)).toEqual(['2027-01-04 AM', '2027-01-04 PM', '2027-01-05 AM']);
        expect(jourCourt('2027-01-04')).toBe('lun. 04/01');
    });

    it('corps de l’envoi : experts cochés, noms de la ressource à défaut de ceux du compte', () => {
        const experts = {
            '5': expert([affectation({ actionType: undefined, oldActivity: undefined })], { expertNom: '' }),
            '6': expert([affectation({})])
        };
        expect(invitationsDe(experts, ['5', '9'])).toEqual([
            {
                resourceId: 5,
                email: 'lea@example.org',
                expertNom: 'MARTIN',
                expertPrenom: 'Léa',
                assignments: [
                    {
                        date: '2027-01-04',
                        period: 'AM',
                        activity: '📞 SAMU (Déploiement)',
                        activityCode: '3',
                        location: '-',
                        actionType: 'new',
                        oldActivity: null,
                        oldActivityCode: null,
                        oldLocation: null
                    }
                ]
            }
        ]);
    });

    it('message de fin d’envoi', () => {
        expect(messageFinEnvoi(2, 0, 2, ['Léa Martin', 'Paul Durand'])).toEqual({
            succes: true,
            texte: '✅ Courriel envoyé à 2 destinataires : Léa Martin, Paul Durand.',
            echecs: 0
        });
        expect(messageFinEnvoi(1, 1, 2, [])).toEqual({
            succes: false,
            texte: '⚠️ Courriel envoyé à 1 destinataire sur 2.',
            echecs: 1
        });
    });

    it('détail des rendez-vous : nouveaux, mis à jour, annulés', () => {
        expect(detailEnvoi({ nouveaux: 2, misesAJour: 1, annulations: 1 })).toBe(
            '2 nouveau(x), 1 mis à jour, 1 annulé'
        );
        expect(detailEnvoi({ misesAJour: 3 })).toBe('3 mis à jour');
        expect(detailEnvoi({ nouveaux: 0, misesAJour: 0, annulations: 0 })).toBe('');
        expect(detailEnvoi({})).toBe('');
    });

    it('le détail est ajouté au message de fin d’envoi', () => {
        expect(messageFinEnvoi(2, 0, 2, ['Léa Martin'], '1 mis à jour, 1 annulé').texte).toBe(
            '✅ Courriel envoyé à 2 destinataires : Léa Martin. (1 mis à jour, 1 annulé)'
        );
    });
});
