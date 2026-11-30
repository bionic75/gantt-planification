import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { apiAteliers, type JalonSimule, type Retroplanning } from '@/api/ateliers';
import OngletAteliers from './OngletAteliers.vue';

/** Invitation d'une version antérieure, dont la date planifiée a été effacée depuis */
const jalon: JalonSimule = {
    key: 'a1',
    ordre: 1,
    jalon: 'Atelier 1',
    contenu: 'Cadrage',
    cible: '2031-04-07',
    proposee: '2031-04-07',
    planifiee: null,
    statut: 'Date cible',
    niveau: 'ok',
    ecart: null
};
const retro: Retroplanning = {
    id: 3,
    samu_name: 'SAMU-SAS 44',
    mep_date: '2031-06-10',
    zone: 'B',
    nb_ateliers: 3,
    delai_visite_atelier: 14,
    delai_mep: 28,
    lignes: { invites: { a1: '2030-11-30 10:00:00' }, destinataires: { userIds: [], emails: ['a@example.test'] } },
    jalons: [jalon],
    warnings: [],
    last_sent_at: null,
    updated_at: null
};

vi.mock('@/api/ateliers', () => ({
    apiAteliers: {
        meta: vi.fn(),
        liste: vi.fn(),
        simuler: vi.fn(),
        enregistrer: vi.fn(),
        utilisateurs: vi.fn().mockResolvedValue([]),
        sondages: vi.fn().mockResolvedValue({ sondages: [] }),
        sondage: vi.fn()
    }
}));
vi.mock('@/stores/session', () => ({
    useSessionStore: () => ({ estAdmin: true, session: { userId: 1 }, charger: vi.fn().mockResolvedValue({}) })
}));
vi.mock('@/composants/confirmation', () => ({ useConfirmation: () => vi.fn() }));

describe('onglet ateliers : jalon dont l’invitation est envoyée', () => {
    it('ouvre la fenêtre, même sans date planifiée, sans enregistrer le formulaire', async () => {
        vi.mocked(apiAteliers.meta).mockResolvedValue({
            samus: [{ project_id: 1, samu_name: 'SAMU-SAS 44', zone: 'B', mep: null, saved: true }],
            zones: ['A', 'B', 'C'],
            limites: { min: 3, max: 7 },
            contenus: ['Cadrage']
        });
        vi.mocked(apiAteliers.liste).mockResolvedValue({ retroplannings: [retro] });
        vi.mocked(apiAteliers.simuler).mockResolvedValue({ rows: [jalon], warnings: [] });
        const w = mount(OngletAteliers, {
            global: {
                stubs: { FenetreInvitation: { name: 'FenetreInvitation', props: ['envoye'], template: '<i />' } }
            }
        });
        await flushPromises();
        await w.get('#atSamu2').setValue('SAMU-SAS 44');
        await flushPromises();
        await w
            .findAll('#atTableBox button')
            .find(b => b.text() === 'Invitation envoyée')!
            .trigger('click');
        await flushPromises();
        const fenetre = w.findComponent({ name: 'FenetreInvitation' });
        expect(fenetre.exists()).toBe(true);
        expect(fenetre.props('envoye')).toMatchObject({ ancien: true, jour: '2031-04-07' });
        expect(apiAteliers.enregistrer).not.toHaveBeenCalled();
    });
});
