import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import RubriqueAccueil from './RubriqueAccueil.vue';

const monter = () =>
    mount(RubriqueAccueil, { props: { id: 'jour', titre: 'Aujourd’hui' }, slots: { default: '<p>contenu</p>' } });

describe('rubrique repliable', () => {
    beforeEach(() => localStorage.clear());

    it('dépliée au départ ; un clic replie le contenu et le mémorise', async () => {
        const w = monter();
        const bouton = w.get('[data-testid="rubrique-jour-bascule"]');
        expect(bouton.attributes('aria-expanded')).toBe('true');
        await bouton.trigger('click');
        expect(bouton.attributes('aria-expanded')).toBe('false');
        expect(w.get('#ac-jour-corps').attributes('style')).toContain('display: none');
        expect(monter().get('[data-testid="rubrique-jour-bascule"]').attributes('aria-expanded')).toBe('false');
    });

    it('un second clic déplie et oublie le choix', async () => {
        const w = monter();
        const bouton = w.get('[data-testid="rubrique-jour-bascule"]');
        await bouton.trigger('click');
        await bouton.trigger('click');
        expect(bouton.attributes('aria-expanded')).toBe('true');
        expect(monter().get('[data-testid="rubrique-jour-bascule"]').attributes('aria-expanded')).toBe('true');
    });
});
