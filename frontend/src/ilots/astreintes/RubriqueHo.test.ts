import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiAstreintesHo, type MoisHo } from '@/api/astreintes';
import RubriqueHo from './RubriqueHo.vue';

vi.mock('@/api/astreintes', () => ({ apiAstreintesHo: { mois: vi.fn() } }));

const jours = (lundi: string) =>
    [0, 1, 2, 3, 4].map(i => {
        const d = new Date(`${lundi}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + i);
        return d.toISOString().slice(0, 10);
    });
const mois = (month: string, lundis: string[]): MoisHo => ({
    month,
    weeks: lundis.map(monday => ({ monday, days: jours(monday) })),
    slots: [],
    names: [],
    experts: [{ resource_id: 2, nom: 'Durand', prenom: 'Paul', trigramme: 'PDU', user_id: 12, email: null }],
    me: { today: '2026-12-02', currentWeek: '2026-11-30', isAdmin: false, resourceId: 2, canEdit: true },
    updateMail: { enabled: false, recipients: 0 },
    ans: {
        slots: [],
        users: [],
        names: [],
        me: { today: '2026-12-02', currentWeek: '2026-11-30', userId: 22, isAdmin: false, canEdit: false },
        updateMail: { enabled: false, recipients: 0 }
    }
});

/** Mois courant : décembre 2026 ; la première ligne de la grille (lundi 30/11) est la semaine en cours, modifiable */
describe('changement de mois', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
        vi.mocked(apiAstreintesHo.mois).mockReset();
    });
    afterEach(() => vi.useRealTimers());

    const decembre = () => mois('2026-12', ['2026-11-30', '2026-12-07']);
    const novembre = () => mois('2026-11', ['2026-10-26', '2026-11-02']);
    const premiereCase = (w: ReturnType<typeof mount>) => w.find('[title*=" — matin"]');

    it('libellé et grille changent ensemble, un clic pendant le chargement est ignoré', async () => {
        let livrer!: (m: MoisHo) => void;
        vi.mocked(apiAstreintesHo.mois)
            .mockResolvedValueOnce(decembre())
            .mockReturnValueOnce(new Promise(r => (livrer = r)));
        const w = mount(RubriqueHo);
        await flushPromises();
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        expect(w.find('#hoMonthLabel').text()).toBe('Décembre 2026');
        expect(premiereCase(w).attributes('title')).toContain('lundi 30/11/2026');
        await premiereCase(w).trigger('click');
        expect(w.find('#hoSaveBtn').exists()).toBe(false);

        livrer(novembre());
        await flushPromises();
        expect(w.find('#hoMonthLabel').text()).toBe('Novembre 2026');
        expect(premiereCase(w).attributes('title')).toContain('lundi 26/10/2026');
        expect(w.find('#hoSaveBtn').exists()).toBe(false);
    });

    it('retour au mois courant puis mois précédent sans attendre : on arrive au mois précédent le mois courant', async () => {
        const livraisons: Array<(m: MoisHo) => void> = [];
        vi.mocked(apiAstreintesHo.mois)
            .mockResolvedValueOnce(decembre())
            .mockResolvedValueOnce(novembre())
            .mockResolvedValueOnce(mois('2026-10', ['2026-09-28', '2026-10-05']))
            .mockImplementation(() => new Promise(r => livraisons.push(r)));
        const w = mount(RubriqueHo);
        await flushPromises();
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        expect(w.find('#hoMonthLabel').text()).toBe('Octobre 2026');
        await w
            .findAll('button')
            .find(b => /^Aujourd.hui$/.test(b.text()))!
            .trigger('click');
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        expect(apiAstreintesHo.mois).toHaveBeenLastCalledWith('2026-11');
        livraisons[0]!(decembre());
        livraisons[1]!(novembre());
        await flushPromises();
        expect(w.find('#hoMonthLabel').text()).toBe('Novembre 2026');
        await premiereCase(w).trigger('click');
        expect(premiereCase(w).attributes('title')).toContain('lundi 26/10/2026');
        expect(w.find('#hoSaveBtn').exists()).toBe(false);
    });

    it('navigations rapprochées : le dernier mois demandé l’emporte', async () => {
        const livraisons: Array<(m: MoisHo) => void> = [];
        vi.mocked(apiAstreintesHo.mois)
            .mockResolvedValueOnce(decembre())
            .mockImplementation(() => new Promise(r => livraisons.push(r)));
        const w = mount(RubriqueHo);
        await flushPromises();
        await w.find('[title="Mois précédent"]').trigger('click');
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        expect(apiAstreintesHo.mois).toHaveBeenLastCalledWith('2026-10');
        livraisons[1]!(mois('2026-10', ['2026-09-28', '2026-10-05']));
        livraisons[0]!(novembre());
        await flushPromises();
        expect(w.find('#hoMonthLabel').text()).toBe('Octobre 2026');
        expect(premiereCase(w).attributes('title')).toContain('lundi 28/09/2026');
    });

    it('échec du chargement : message d’erreur, le mois précédent reste demandable', async () => {
        vi.mocked(apiAstreintesHo.mois)
            .mockResolvedValueOnce(decembre())
            .mockRejectedValueOnce(new Error('hors ligne'))
            .mockResolvedValueOnce(novembre());
        const w = mount(RubriqueHo);
        await flushPromises();
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        expect(w.text()).toContain('Planning indisponible : hors ligne');
        await w.find('[title="Mois précédent"]').trigger('click');
        await flushPromises();
        expect(w.find('#hoMonthLabel').text()).toBe('Novembre 2026');
        expect(w.text()).not.toContain('Planning indisponible');
    });
});
