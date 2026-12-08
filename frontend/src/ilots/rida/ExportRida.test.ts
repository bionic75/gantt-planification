import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRida } from '@/api/rida';
import ExportRida from './ExportRida.vue';

vi.mock('@/composants/confirmation', () => ({ useConfirmation: () => async () => true }));

describe('ExportRida : aperçu du mail', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it("recalcule l'aperçu quand les colonnes changent (le tableau copié suit les cases cochées)", async () => {
        vi.useFakeTimers();
        vi.spyOn(apiRida, 'themes').mockResolvedValue({ themes: [] } as never);
        vi.spyOn(apiRida, 'modelesMail').mockResolvedValue([]);
        const mails = vi.spyOn(apiRida, 'mails').mockImplementation(
            async d =>
                ({
                    mails: [
                        {
                            destinataire: 'a@exemple.fr',
                            chef_projet: 'A',
                            rida_ids: [1],
                            rida_noms: ['R'],
                            nb_lignes: 1,
                            objet: 'o',
                            intro: '',
                            html: (d.colonnes ?? []).join(','),
                            texte: ''
                        }
                    ]
                }) as never
        );
        const w = mount(ExportRida, {
            props: { ridas: [{ id: 1, nom: 'R' }], ongletInitial: 'mail' },
            global: { stubs: { AppModal: { template: '<div><slot /></div>' }, ChampDestinataires: true } }
        });
        await flushPromises();
        await w
            .findAll('button')
            .find(b => b.text().includes('Aperçu'))!
            .trigger('click');
        await flushPromises();
        expect(w.find('iframe').attributes('srcdoc')).toContain('diffusable');

        await w.find('input[type="checkbox"][value="diffusable"]').setValue(false);
        const copier = w.findAll('button').find(b => b.text().includes('Copier le tableau'))!;
        expect(copier.attributes('disabled')).toBeDefined();
        await vi.advanceTimersByTimeAsync(600);
        await flushPromises();
        expect(mails).toHaveBeenCalledTimes(2);
        expect(w.find('iframe').attributes('srcdoc')).not.toContain('diffusable');
        w.unmount();
    });
});
