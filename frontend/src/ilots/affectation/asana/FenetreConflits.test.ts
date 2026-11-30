import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import type { ConflitsDeploiement } from '@/api/asana';
import FenetreConflits from './FenetreConflits.vue';

const ligne = (key: string) => ({ key, label: key, app: '01/01/2031', asana: '02/01/2031' });
const bloc = (id: number, cles: string[]) =>
    ({ id, samu: `SAMU ${id}`, asana: 'Projet', rows: cles.map(ligne) }) as ConflitsDeploiement;

const coches = () =>
    [...document.querySelectorAll<HTMLInputElement>('#affAsanaConfBody input:checked')].map(r => r.value);
const lien = (texte: string, bloc: number) =>
    [...document.querySelectorAll<HTMLAnchorElement>('.aff-asana-conf__tout a')].filter(a =>
        a.textContent?.includes(texte)
    )[bloc]!;

describe('fenêtre des conflits Asana', () => {
    it('« tout reprendre » puis « tout conserver » cochent chaque ligne du SAMU', async () => {
        const fenetre = mount(FenetreConflits, {
            props: { conflits: [bloc(6, ['vft']), bloc(44, ['cadrage', 'deploiement', 'accompagnement'])] },
            global: { plugins: [createPinia()] },
            attachTo: document.body
        });
        await flushPromises();
        lien('tout reprendre', 1).click();
        await flushPromises();
        expect(coches()).toEqual(['app', 'asana', 'asana', 'asana']);
        lien('tout conserver', 1).click();
        await flushPromises();
        expect(coches()).toEqual(['app', 'app', 'app', 'app']);
        fenetre.unmount();
    });

    it('liste remplacée fenêtre ouverte : les liens cochent toujours les lignes de leur SAMU', async () => {
        const premier = bloc(44, ['cadrage', 'deploiement']);
        const fenetre = mount(FenetreConflits, {
            props: { conflits: [premier] },
            global: { plugins: [createPinia()] },
            attachTo: document.body
        });
        await flushPromises();
        document.querySelector<HTMLInputElement>('#affAsanaConfBody input[value="asana"]')!.click();
        await fenetre.setProps({ conflits: [bloc(86, ['debut', 'vft']), premier] });
        // Nouveau SAMU : application par défaut ; choix déjà faits conservés
        expect(coches()).toEqual(['app', 'app', 'asana', 'app']);
        lien('tout reprendre', 0).click();
        await flushPromises();
        expect(coches()).toEqual(['asana', 'asana', 'asana', 'app']);
        lien('tout conserver', 1).click();
        await flushPromises();
        expect(coches()).toEqual(['asana', 'asana', 'app', 'app']);
        fenetre.unmount();
    });
});
