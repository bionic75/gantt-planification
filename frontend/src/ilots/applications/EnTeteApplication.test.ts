import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import type { Session } from '@/api/types';
import EnTeteApplication from './EnTeteApplication.vue';

const SESSION: Session = {
    userId: 7,
    username: 'jdupont',
    nom: 'Dupont',
    prenom: 'Jeanne',
    email: null,
    activeProfile: 'user',
    resourceId: null,
    trigramme: null,
    profilePhoto: null,
    availableApps: ['rida'],
    is_admin: false,
    is_expert: false,
    is_user: true,
    is_chef_projet: true,
    is_rh: false,
    astreinte_volontaire: false,
    astreinte_date_activation: null,
    mustChangePassword: false
};

describe('EnTeteApplication', () => {
    it('compte à plusieurs profils : le changement de profil reste proposé dans les autres applications', () => {
        const w = mount(EnTeteApplication, {
            props: { titre: 'RIDA', prefixe: 'rida', session: SESSION },
            global: { plugins: [createPinia()] }
        });
        expect(w.find('#ridaProfileSwitcherBtn').exists()).toBe(true);
        expect(w.findAll('#ridaProfileDropdown > div')).toHaveLength(2);
    });

    it('un seul profil : libellé sans sélecteur', () => {
        const w = mount(EnTeteApplication, {
            props: { titre: 'RIDA', prefixe: 'rida', session: { ...SESSION, is_chef_projet: false } },
            global: { plugins: [createPinia()] }
        });
        expect(w.find('#ridaProfileSwitcherBtn').exists()).toBe(false);
        expect(w.find('#ridaUserDisplayRole').text()).toBe('Utilisateur');
    });
});
