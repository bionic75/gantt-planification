// Profils soumis à la double authentification : administrateurs, experts, utilisateurs et chefs de projet
import { describe, expect, it } from 'vitest';
import { profileRequiresMfa } from '../src/modules/auth/mfa.service.ts';

const base = { enabled: true, profileAdmin: false, profileExpert: false, profileUser: false };

describe('profils soumis au MFA', () => {
    it('chaque profil suit sa case', () => {
        expect(profileRequiresMfa({ ...base, profileAdmin: true }, 'admin')).toBe(true);
        expect(profileRequiresMfa({ ...base, profileExpert: true }, 'expert')).toBe(true);
        expect(profileRequiresMfa({ ...base, profileUser: true }, 'user')).toBe(true);
        expect(profileRequiresMfa({ ...base, profileChefProjet: true }, 'chef_projet')).toBe(true);
        expect(profileRequiresMfa(base, 'user')).toBe(false);
    });

    it('le chef de projet a son propre choix, indépendant d’« Utilisateurs »', () => {
        expect(profileRequiresMfa({ ...base, profileUser: true, profileChefProjet: false }, 'chef_projet')).toBe(false);
        expect(profileRequiresMfa({ ...base, profileUser: false, profileChefProjet: true }, 'chef_projet')).toBe(true);
        expect(profileRequiresMfa({ ...base, profileChefProjet: true }, 'user')).toBe(false);
    });

    it('configuration antérieure sans choix : le chef de projet suit « Utilisateurs »', () => {
        expect(profileRequiresMfa({ ...base, profileUser: true }, 'chef_projet')).toBe(true);
        expect(profileRequiresMfa(base, 'chef_projet')).toBe(false);
    });

    it('désactivé : aucun profil', () => {
        expect(profileRequiresMfa({ ...base, enabled: false, profileChefProjet: true }, 'chef_projet')).toBe(false);
    });

    it('profil RH : soumis seulement si sa case est cochée (jamais avant ce choix)', () => {
        expect(profileRequiresMfa({ ...base, profileAdmin: true, profileUser: true }, 'rh')).toBe(false);
        expect(profileRequiresMfa({ ...base, profileRH: true }, 'rh')).toBe(true);
        expect(profileRequiresMfa({ ...base, profileRH: true }, 'admin')).toBe(false);
    });

    it('super administrateur : choix propre ; sans choix enregistré, il suit « Administrateurs »', () => {
        const admin = { ...base, profileAdmin: true };
        expect(profileRequiresMfa(admin, 'admin', true)).toBe(true);
        expect(profileRequiresMfa({ ...admin, profileSuperAdmin: false }, 'admin', true)).toBe(false);
        expect(profileRequiresMfa({ ...admin, profileSuperAdmin: false }, 'admin', false)).toBe(true);
        expect(profileRequiresMfa({ ...base, profileSuperAdmin: true }, 'admin', true)).toBe(true);
        expect(profileRequiresMfa({ ...base, profileSuperAdmin: true }, 'admin', false)).toBe(false);
        expect(profileRequiresMfa({ ...base, profileSuperAdmin: true }, 'user', true)).toBe(false);
    });
});
