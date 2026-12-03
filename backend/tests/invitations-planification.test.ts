// Invitations d'affectation : comparaison des blocs de rendez-vous déjà envoyés aux changements en attente
import { describe, expect, it } from 'vitest';
import { planifierInvitations } from '../src/modules/notifications/invitations-planification.ts';
import type { BlocMemorise, Changement } from '../src/modules/notifications/invitations-planification.ts';

const ANS = { activityCode: '5', activity: 'ANS', location: 'SAMU 75' };
const ASTREINTE = { activityCode: '7', activity: 'Astreinte', location: 'SAMU 75' };
const am = (date: string) => ({ date, period: 'AM' });
const pm = (date: string) => ({ date, period: 'PM' });
const nouveau = (c: { date: string; period: string }, base = ANS): Changement => ({ ...c, ...base, actionType: 'new' });
const supprime = (c: { date: string; period: string }, base = ANS): Changement => ({
    ...c,
    ...base,
    actionType: 'deleted',
    oldActivityCode: base.activityCode
});
const modifie = (c: { date: string; period: string }, vers = ASTREINTE, de = ANS): Changement => ({
    ...c,
    ...vers,
    actionType: 'modified',
    oldActivityCode: de.activityCode,
    oldActivity: de.activity,
    oldLocation: de.location
});
const bloc = (id: number, slots: Array<{ date: string; period: string }>, base = ANS): BlocMemorise => ({
    id,
    slots,
    ...base
});
const dates = (slots: Array<{ date: string; period: string }>) => slots.map(s => `${s.date}${s.period}`);

describe('planification des invitations', () => {
    it('demi-journées nouvelles contiguës : un seul rendez-vous', () => {
        const actions = planifierInvitations(
            [],
            [nouveau(am('2027-06-01')), nouveau(pm('2027-06-01')), nouveau(am('2027-06-02'))]
        );
        expect(actions).toHaveLength(1);
        expect(actions[0]).toMatchObject({ type: 'nouveau' });
        expect(dates((actions[0] as any).groupe.slots)).toEqual(['2027-06-01AM', '2027-06-01PM', '2027-06-02AM']);
    });

    it('demi-journée ajoutée à la suite d’un bloc : même rendez-vous mis à jour', () => {
        const actions = planifierInvitations(
            [bloc(4, [am('2027-06-01'), pm('2027-06-01')])],
            [nouveau(am('2027-06-02'))]
        );
        expect(actions).toHaveLength(1);
        expect(actions[0]).toMatchObject({ type: 'mise_a_jour', blocId: 4 });
        expect(dates((actions[0] as any).groupe.slots)).toEqual(['2027-06-01AM', '2027-06-01PM', '2027-06-02AM']);
    });

    it('dernière demi-journée supprimée : bloc raccourci', () => {
        const actions = planifierInvitations(
            [bloc(4, [am('2027-06-01'), pm('2027-06-01')])],
            [supprime(pm('2027-06-01'))]
        );
        expect(actions).toHaveLength(1);
        expect(actions[0]).toMatchObject({ type: 'mise_a_jour', blocId: 4 });
        expect(dates((actions[0] as any).groupe.slots)).toEqual(['2027-06-01AM']);
    });

    it('seule demi-journée supprimée : rendez-vous annulé', () => {
        const actions = planifierInvitations([bloc(4, [am('2027-06-01')])], [supprime(am('2027-06-01'))]);
        expect(actions).toEqual([{ type: 'annulation', blocId: 4 }]);
    });

    it('demi-journée du milieu supprimée : le bloc garde la plus grande part, l’autre devient un nouveau rendez-vous', () => {
        const actions = planifierInvitations(
            [bloc(4, [am('2027-06-01'), pm('2027-06-01'), am('2027-06-02'), pm('2027-06-02'), am('2027-06-03')])],
            [supprime(am('2027-06-02'))]
        );
        expect(actions).toHaveLength(2);
        const maj = actions.find(a => a.type === 'mise_a_jour') as any;
        const neuf = actions.find(a => a.type === 'nouveau') as any;
        expect(maj.blocId).toBe(4);
        expect(dates(maj.groupe.slots)).toEqual(['2027-06-01AM', '2027-06-01PM']);
        expect(dates(neuf.groupe.slots)).toEqual(['2027-06-02PM', '2027-06-03AM']);
    });

    it('changement d’activité d’une demi-journée : le bloc est raccourci, la demi-journée change de rendez-vous', () => {
        const actions = planifierInvitations(
            [bloc(4, [am('2027-06-01'), pm('2027-06-01')])],
            [modifie(pm('2027-06-01'))]
        );
        expect(actions).toHaveLength(2);
        const maj = actions.find(a => a.type === 'mise_a_jour') as any;
        const neuf = actions.find(a => a.type === 'nouveau') as any;
        expect(maj.blocId).toBe(4);
        expect(dates(maj.groupe.slots)).toEqual(['2027-06-01AM']);
        expect(neuf.groupe.activityCode).toBe('7');
        expect(dates(neuf.groupe.slots)).toEqual(['2027-06-01PM']);
    });

    it('suppression d’une demi-journée sans bloc mémorisé (invitation antérieure) : annulation ancienne', () => {
        const c = supprime(am('2027-06-01'));
        expect(planifierInvitations([], [c])).toEqual([{ type: 'annulation_ancienne', creneau: c }]);
    });

    it('modification d’une demi-journée sans bloc mémorisé : annulation ancienne puis nouveau rendez-vous', () => {
        const c = modifie(am('2027-06-01'));
        const actions = planifierInvitations([], [c]);
        expect(actions).toHaveLength(2);
        expect(actions.find(a => a.type === 'annulation_ancienne')).toEqual({
            type: 'annulation_ancienne',
            creneau: c
        });
        expect((actions.find(a => a.type === 'nouveau') as any).groupe.activityCode).toBe('7');
    });

    it('demi-journée déjà invitée avec la même activité et le même lieu : aucune action', () => {
        expect(planifierInvitations([bloc(4, [am('2027-06-01')])], [nouveau(am('2027-06-01'))])).toEqual([]);
    });

    it('un bloc non touché n’apparaît jamais dans les actions', () => {
        const actions = planifierInvitations(
            [bloc(4, [am('2027-06-01')]), bloc(5, [am('2027-06-10')])],
            [nouveau(pm('2027-06-01'))]
        );
        expect(actions).toHaveLength(1);
        expect(actions[0]).toMatchObject({ type: 'mise_a_jour', blocId: 4 });
    });
});
