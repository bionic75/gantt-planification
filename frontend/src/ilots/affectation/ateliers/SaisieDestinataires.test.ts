import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pastilleLibre, type Pastille } from './ateliers';
import SaisieDestinataires from './SaisieDestinataires.vue';

/** Champ monté comme sous un parent en v-model : la valeur ne revient au composant qu'au rendu suivant */
const monter = (choisies: Pastille[] = []) => {
    const w = mount(SaisieDestinataires, {
        props: {
            id: 'dest',
            utilisateurs: [],
            libre: true,
            modelValue: choisies,
            'onUpdate:modelValue': (v: Pastille[]) => void w.setProps({ modelValue: v })
        }
    });
    return w;
};
type Champ = ReturnType<typeof monter>;
const saisie = (w: Champ) => w.find<HTMLInputElement>('input').element.value;
const adresses = (w: Champ) => w.props('modelValue').map(p => p.email);

async function taper(w: Champ, texte: string, touche?: string) {
    const input = w.find('input');
    await input.setValue(texte);
    if (touche) await input.trigger('keydown', { key: touche });
    await flushPromises();
}

async function quitter(w: Champ) {
    await w.find('input').trigger('blur');
    await vi.advanceTimersByTimeAsync(150);
}

describe('saisie des destinataires', () => {
    afterEach(() => void vi.useRealTimers());

    it.each(['Enter', 'Tab', ',', ';'])('%s ajoute l’adresse saisie et vide le champ', async touche => {
        const w = monter();
        await taper(w, 'externe@example.invalid', touche);
        expect(adresses(w)).toEqual(['externe@example.invalid']);
        expect(saisie(w)).toBe('');
    });

    it('proposition cliquée : ajoutée, champ vidé', async () => {
        const w = monter();
        await taper(w, 'externe@example.invalid');
        await w.find('.at-chips-opt').trigger('mousedown');
        await flushPromises();
        expect(adresses(w)).toEqual(['externe@example.invalid']);
        expect(saisie(w)).toBe('');
    });

    it('champ quitté : adresse ajoutée, champ vidé', async () => {
        vi.useFakeTimers();
        const w = monter();
        await taper(w, 'externe@example.invalid');
        await quitter(w);
        expect(adresses(w)).toEqual(['externe@example.invalid']);
        expect(saisie(w)).toBe('');
    });

    it('doublon : rien d’ajouté, la saisie reste', async () => {
        vi.useFakeTimers();
        const w = monter([pastilleLibre('externe@example.invalid')]);
        await taper(w, 'Externe@example.invalid', 'Enter');
        await quitter(w);
        expect(adresses(w)).toEqual(['externe@example.invalid']);
        expect(saisie(w)).toBe('Externe@example.invalid');
    });

    // Adresse collée avec son séparateur, ou clavier virtuel qui ne signale pas la touche
    it.each([
        'externe@example.invalid,',
        'externe@example.invalid;',
        'externe@example.invalid ; ',
        ',externe@example.invalid'
    ])('« %s » puis Entrée : adresse ajoutée sans séparateur', async texte => {
        const w = monter();
        await taper(w, texte, 'Enter');
        expect(adresses(w)).toEqual(['externe@example.invalid']);
        expect(saisie(w)).toBe('');
    });

    it.each(['externe@example.invalid,', 'externe@example.invalid;'])(
        '« %s » puis champ quitté : adresse ajoutée sans séparateur',
        async texte => {
            vi.useFakeTimers();
            const w = monter();
            await taper(w, texte);
            await quitter(w);
            expect(adresses(w)).toEqual(['externe@example.invalid']);
        }
    );

    it.each(['externe@example.invalid,reste', 'externe@example.invalid;reste'])(
        '« %s » : pas une adresse, rien d’ajouté',
        async texte => {
            const w = monter();
            await taper(w, texte, 'Enter');
            expect(adresses(w)).toEqual([]);
            expect(saisie(w)).toBe(texte);
        }
    );
});
