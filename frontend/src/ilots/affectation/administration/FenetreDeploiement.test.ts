import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import type { ConfigAffectation, DeploiementAdmin } from '@/api/affectation';
import FenetreDeploiement from './FenetreDeploiement.vue';
import { useAdministrationAffectationStore } from './magasin';

const CONFIG: ConfigAffectation = {
    stages: [
        { key: 'cadrage', label: 'Cadrage', kind: 'period' },
        { key: 'reunion_lancement', label: 'Réunion de lancement stratégique', kind: 'milestone' },
        { key: 'vft', label: 'VFT', kind: 'period', resources: true }
    ],
    colors: {},
    patterns: {}
};
const REPRIS = {
    id: 7,
    samu_name: 'SAMU 75',
    location_id: 3,
    chef_projet_id: null,
    chef_projet_nom: null,
    date_debut: '2031-01-06',
    date_mise_en_service: null,
    date_mise_en_production: null,
    periods: { cadrage: [{ start: '2031-01-06', end: '2031-02-28' }] },
    from_asana: true,
    asana_keys: ['date_debut', 'cadrage']
} as unknown as DeploiementAdmin;

describe('déploiement repris d’Asana', () => {
    it('début du projet modifiable, le cadrage du même jour suit', async () => {
        const pinia = createPinia();
        setActivePinia(pinia);
        useAdministrationAffectationStore().config = CONFIG;
        const f = mount(FenetreDeploiement, {
            props: { deploiement: REPRIS },
            global: {
                plugins: [pinia],
                stubs: {
                    AppModal: { template: '<div><slot /><slot name="footer" /></div>' },
                    LienEvenement: true,
                    CalendrierSemaines: true
                }
            }
        });
        const debut = f.get('#affDebut');
        expect((debut.element as HTMLInputElement).disabled).toBe(false);
        const cadrage = f.get('input[data-champ="cadrage:0:start"]').element as HTMLInputElement;
        expect(cadrage.disabled).toBe(true);
        await debut.setValue('2031-01-13');
        expect(cadrage.value).toBe('2031-01-13');
        expect(f.get('input[data-champ="jalon:reunion_lancement"]').attributes('min')).toBeUndefined();
        expect(f.get('input[data-champ="vft:0:start"]').attributes('min')).toBe('2031-01-13');
    });
});
