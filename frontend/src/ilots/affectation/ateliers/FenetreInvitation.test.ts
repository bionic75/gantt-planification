import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiAteliers, type Envoi, type JalonSimule } from '@/api/ateliers';
import { formulaireVide, reprendreInvitations } from './ateliers';
import FenetreInvitation from './FenetreInvitation.vue';

const confirmer = vi.hoisted(() => vi.fn());
vi.mock('@/composants/confirmation', () => ({ useConfirmation: () => confirmer }));
vi.mock('@/api/ateliers', () => ({
    apiAteliers: {
        inviter: vi.fn().mockResolvedValue({ sent: 1 }),
        replanifier: vi.fn().mockResolvedValue({ sent: 1, annules: 1, nonPrevenus: [] }),
        annulerInvitation: vi.fn().mockResolvedValue({ sent: 2 })
    }
}));

const ligne: JalonSimule = {
    key: 'a1',
    ordre: 1,
    jalon: 'Atelier 1',
    contenu: 'Cadrage',
    cible: null,
    proposee: '2031-04-07',
    planifiee: '2031-04-07',
    statut: 'Planifié',
    niveau: 'ok',
    ecart: 0
};
const envoye: Envoi = {
    organisateur_id: null,
    userIds: [],
    emails: ['a@example.test'],
    teams: 'https://teams.example/x',
    jour: '2031-04-07',
    heure: '10:00',
    heure_fin: '12:00',
    subject: 'Objet envoyé',
    message: 'Mot envoyé',
    sent_at: '2030-11-30 10:00:00'
};

const monter = (props: Record<string, unknown> = {}) =>
    mount(FenetreInvitation, {
        props: {
            retroplanningId: 3,
            ligne,
            samu: 'SAMU-SAS 44',
            heure: '10:00',
            teams: '',
            utilisateurs: [],
            destinataires: [
                { id: 'a', email: 'a@example.test', label: 'a@example.test', initials: '@', color: '#000' }
            ],
            repris: true,
            organisateur: null,
            envoye,
            ...props
        },
        global: { stubs: { AppModal: { template: '<div><slot /><slot name="footer" /></div>' } } }
    });
type Fenetre = ReturnType<typeof monter>;
const boutons = (w: Fenetre) => w.findAll('button.aff-btn').map(b => b.text());
const bouton = (w: Fenetre, texte: string) => w.findAll('button.aff-btn').find(b => b.text() === texte)!;
const valeur = (w: Fenetre, id: string) => (w.get(id).element as HTMLInputElement).value;
const champs = (w: Fenetre) => w.get('fieldset').element as HTMLFieldSetElement;

describe('fenêtre d’une invitation envoyée', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        confirmer.mockResolvedValue(true);
    });

    it('lecture seule : données envoyées, sans bouton d’envoi', () => {
        const w = monter();
        expect(champs(w).disabled).toBe(true);
        expect(valeur(w, '#atMailSubject')).toBe('Objet envoyé');
        expect(valeur(w, '#atMailMessage')).toBe('Mot envoyé');
        expect(valeur(w, '#atMailEnd')).toBe('12:00');
        expect(w.find('.at-chips-in').exists()).toBe(false);
        expect(boutons(w)).toEqual(['Fermer', 'Annuler le rendez-vous', 'Replanifier']);
        expect(w.text()).toContain('30/11/2030');
        expect(w.text()).not.toContain('à vérifier');
    });

    it('« Replanifier » ouvre les champs, jour et heures compris, puis envoie la mise à jour', async () => {
        const w = monter();
        await bouton(w, 'Replanifier').trigger('click');
        expect(champs(w).disabled).toBe(false);
        expect(boutons(w)).toEqual(['Retour', 'Envoyer la mise à jour']);
        await w.get('#atMailDay').setValue('2031-04-14');
        await w.get('#atMailStart').setValue('14:00');
        await w.get('#atMailEnd').setValue('16:00');
        await w.get('#atMailMessage').setValue('Nouvel horaire');
        await bouton(w, 'Envoyer la mise à jour').trigger('click');
        await flushPromises();
        expect(apiAteliers.replanifier).toHaveBeenCalledWith(3, 'a1', {
            userIds: [],
            emails: ['a@example.test'],
            organisateur_id: null,
            teams: 'https://teams.example/x',
            jour: '2031-04-14',
            heure: '14:00',
            heure_fin: '16:00',
            subject: 'Objet envoyé',
            message: 'Nouvel horaire'
        });
        expect(w.emitted('envoye')![0]![0]).toContain('replanifié');
    });

    it('« Retour » abandonne la saisie', async () => {
        const w = monter();
        await bouton(w, 'Replanifier').trigger('click');
        await w.get('#atMailSubject').setValue('Autre');
        await bouton(w, 'Retour').trigger('click');
        expect(champs(w).disabled).toBe(true);
        expect(valeur(w, '#atMailSubject')).toBe('Objet envoyé');
    });

    it('annulation : confirmation avec message facultatif', async () => {
        const w = monter();
        await bouton(w, 'Annuler le rendez-vous').trigger('click');
        expect(apiAteliers.annulerInvitation).not.toHaveBeenCalled();
        expect(boutons(w)).toEqual(['Retour', 'Confirmer l’annulation']);
        await w.get('#atMailCancelMessage').setValue('Reporté');
        await bouton(w, 'Confirmer l’annulation').trigger('click');
        await flushPromises();
        expect(apiAteliers.annulerInvitation).toHaveBeenCalledWith(3, 'a1', 'Reporté');
        expect(w.emitted('envoye')![0]![0]).toContain('annulé');
    });

    it('adresses non prévenues signalées', async () => {
        vi.mocked(apiAteliers.replanifier).mockResolvedValueOnce({
            sent: 1,
            annules: 0,
            nonPrevenus: ['retire@example.test']
        });
        const w = monter();
        await bouton(w, 'Replanifier').trigger('click');
        await bouton(w, 'Envoyer la mise à jour').trigger('click');
        await flushPromises();
        expect(w.emitted('envoye')![0]![1]).toContain('retire@example.test');
    });

    it('envoi : la confirmation nomme les destinataires ; refusée, rien ne part', async () => {
        confirmer.mockResolvedValueOnce(false);
        const w = monter({ envoye: undefined });
        await bouton(w, 'Envoyer l’invitation').trigger('click');
        await flushPromises();
        expect(confirmer).toHaveBeenCalledWith(
            expect.stringContaining('sera envoyé à 1 destinataire : a@example.test.'),
            'Envoyer',
            { danger: false }
        );
        expect(apiAteliers.inviter).not.toHaveBeenCalled();
        expect(w.emitted('envoye')).toBeUndefined();
    });

    it('envoi : message de résultat commun', async () => {
        const w = monter({ envoye: undefined });
        await bouton(w, 'Envoyer l’invitation').trigger('click');
        await flushPromises();
        expect(w.emitted('envoye')![0]![0]).toBe('Invitation envoyée. ✅ Courriel envoyé à 1 destinataire.');
    });

    it('invitation ancienne : données à vérifier', () => {
        const w = monter({ envoye: { ...envoye, ancien: true } });
        expect(w.text()).toContain('à vérifier');
    });

    it('nouvelle invitation : inchangée', async () => {
        const w = monter({ envoye: undefined });
        expect(champs(w).disabled).toBe(false);
        expect(w.find('#atMailDay').exists()).toBe(false);
        expect(boutons(w)).toEqual(['Annuler', 'Envoyer l’invitation']);
        await bouton(w, 'Envoyer l’invitation').trigger('click');
        await flushPromises();
        expect(apiAteliers.inviter).toHaveBeenCalled();
    });
});

describe('formulaire : invitations relues après enregistrement', () => {
    it('la date et l’heure d’un jalon invité reviennent à celles du serveur, les autres restent', () => {
        const f = formulaireVide();
        f.planifiees = { a1: '2031-01-01', a2: '2031-02-02' };
        f.heures = { a1: '08:00', a2: '09:00' };
        reprendreInvitations(f, {
            invites: { a1: 'x' },
            envois: {},
            planifiees: { a1: '2031-04-07', a2: '2031-03-03' },
            heures: {}
        });
        expect(f.planifiees).toEqual({ a1: '2031-04-07', a2: '2031-02-02' });
        expect(f.heures).toEqual({ a2: '09:00' });
        expect(f.invites).toEqual({ a1: 'x' });
    });
});
