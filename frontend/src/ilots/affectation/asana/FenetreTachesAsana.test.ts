import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiAsana, type TachesProjet } from '@/api/asana';
import FenetreTachesAsana from './FenetreTachesAsana.vue';

vi.mock('@/api/asana', () => ({ apiAsana: { taches: vi.fn(), apparier: vi.fn() } }));
vi.mock('@/api/affectation', () => ({
    apiAffectation: { candidatsEvenements: vi.fn().mockResolvedValue({ candidates: {} }) }
}));

const donnees = (d: Partial<TachesProjet> = {}): TachesProjet => ({
    samu: 'SAMU-SAS 08',
    asana: '[SAMU 08] SF3 - OTN IP',
    gid: '333',
    candidates: [
        { gid: '333', name: '[SAMU 08] SF3 - OTN IP' },
        { gid: '555', name: '[SAMU 08] SF4 - Déploiement', etat: 'ignore' }
    ],
    tasks: [],
    rubriques: [],
    ...d
});

async function ouvrir(d: TachesProjet) {
    vi.mocked(apiAsana.taches).mockResolvedValue(d);
    const fenetre = mount(FenetreTachesAsana, {
        props: { id: 12 },
        global: { plugins: [createPinia()], stubs: { AppModal: { template: '<div><slot /></div>' } } }
    });
    await flushPromises();
    return fenetre;
}

describe('fenêtre des tâches : choix du projet Asana', () => {
    beforeEach(() => vi.clearAllMocks());

    it('plusieurs projets : liste, le choix est enregistré puis Asana est relu', async () => {
        const fenetre = await ouvrir(donnees());
        const liste = fenetre.get('select[aria-label="Projet Asana"]');
        expect((liste.element as HTMLSelectElement).value).toBe('333');
        expect(liste.findAll('option').map(o => o.text())).toEqual([
            '[SAMU 08] SF3 - OTN IP',
            '[SAMU 08] SF4 - Déploiement (ignoré)'
        ]);
        vi.mocked(apiAsana.taches).mockClear();
        await liste.setValue('555');
        await flushPromises();
        expect(apiAsana.apparier).toHaveBeenCalledWith('555', 12);
        expect(apiAsana.taches).toHaveBeenCalledWith(12, true);
    });

    it('un seul projet : pas de liste', async () => {
        const fenetre = await ouvrir(donnees({ candidates: [{ gid: '333', name: '[SAMU 08] SF3 - OTN IP' }] }));
        expect(fenetre.find('select[aria-label="Projet Asana"]').exists()).toBe(false);
    });
});
