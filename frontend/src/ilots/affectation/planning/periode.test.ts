import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deploiement } from '@/api/affectation';
import FenetreImpression from './FenetreImpression.vue';
import OngletPlanningAffectation from './OngletPlanningAffectation.vue';
import { usePlanningAffectationStore } from './magasin';

const dep = (id: number, nom: string, debut: string, fin: string): Deploiement => ({
    id,
    samu_name: nom,
    chef_projet_nom: null,
    date_debut: debut,
    date_mise_en_service: fin,
    date_mise_en_production: null,
    periods: {},
    assignments: {},
    assignment_days: {}
});
/** Ligne d'essai ancienne (année erronée), retirée de l'affichage */
const ancien = dep(1, 'SAMU 00', '2005-03-31', '2005-04-30');
const a = dep(2, 'SAMU 25', '2031-01-06', '2031-04-01');
const b = dep(3, 'SAMU 39', '2030-06-10', '2031-09-01');

vi.mock('@/api/affectation', () => ({
    apiAffectation: {
        config: vi.fn().mockResolvedValue({ stages: [], colors: {}, patterns: {} }),
        deploiements: vi.fn(),
        ressources: vi.fn().mockResolvedValue({ resources: [], externals: [] }),
        synchroniserDepuisEvenements: vi.fn().mockResolvedValue({ changes: [] }),
        modele: vi.fn().mockResolvedValue({ exists: false }),
        nomExport: vi.fn().mockResolvedValue({}),
        apercuModele: vi.fn().mockResolvedValue(null)
    }
}));
vi.mock('@/api/planification', () => ({
    apiPlanification: {
        congesDesFichiers: vi.fn().mockRejectedValue(new Error('absent')),
        datesParticulieres: vi.fn().mockRejectedValue(new Error('absent'))
    }
}));
vi.mock('@/stores/session', () => ({
    useSessionStore: () => ({ estAdmin: false, charger: vi.fn().mockResolvedValue({}) })
}));
vi.mock('@/api/ateliers', () => ({ apiAteliers: { meta: vi.fn().mockRejectedValue(new Error('absent')) } }));

async function preparer() {
    const pinia = createPinia();
    setActivePinia(pinia);
    const magasin = usePlanningAffectationStore();
    const { apiAffectation } = await import('@/api/affectation');
    vi.mocked(apiAffectation.deploiements).mockResolvedValue({ projects: [ancien, a, b] });
    await magasin.charger();
    magasin.retirer(ancien.id);
    return { pinia, magasin };
}

const stubs = { AppModal: { template: '<div><slot /><slot name="footer" /></div>' } };

// Fenêtres démontées après chaque test : aucune mise à jour différée après la fin de l'environnement
enableAutoUnmount(afterEach);

describe('période du planning : SAMU affichés seulement', () => {
    beforeEach(() => {
        localStorage.clear();
        // Absent de jsdom (centrage de la grille sur la date du jour)
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            }
        );
    });

    it('grille : un SAMU retiré de l’affichage n’étend pas la période', async () => {
        const { pinia, magasin } = await preparer();
        magasin.zoom = 'month';
        const onglet = mount(OngletPlanningAffectation, {
            global: { plugins: [pinia], stubs },
            attachTo: document.body
        });
        await flushPromises();
        const annees = [...onglet.element.parentElement!.querySelectorAll('.aff-plan-table thead tr:first-child th')]
            .map(th => th.textContent?.trim())
            .filter(t => /^\d{4}$/.test(t ?? ''));
        expect(annees).toEqual(['2030', '2031']);
        onglet.unmount();
    });

    it('impression : début et fin d’après les SAMU inclus, suivant la sélection', async () => {
        const { pinia } = await preparer();
        const fenetre = mount(FenetreImpression, { global: { plugins: [pinia], stubs } });
        await flushPromises();
        const valeur = (id: string) => (fenetre.get(id).element as HTMLInputElement).value;
        // Premier début (SAMU 39) moins 3 jours, dernière date plus 7 jours
        expect(valeur('#prFrom')).toBe('2030-06-07');
        expect(valeur('#prTo')).toBe('2031-09-08');
        const case39 = fenetre.get(`#prSamu input[value="${b.id}"]`);
        await case39.setValue(false);
        expect(valeur('#prFrom')).toBe('2031-01-03');
        expect(valeur('#prTo')).toBe('2031-04-08');
    });

    it('impression : une date saisie à la main est conservée', async () => {
        const { pinia } = await preparer();
        const fenetre = mount(FenetreImpression, { global: { plugins: [pinia], stubs } });
        await flushPromises();
        await fenetre.get('#prFrom').setValue('2030-01-01');
        await fenetre.get(`#prSamu input[value="${b.id}"]`).setValue(false);
        expect((fenetre.get('#prFrom').element as HTMLInputElement).value).toBe('2030-01-01');
        expect((fenetre.get('#prTo').element as HTMLInputElement).value).toBe('2031-04-08');
    });

    it('impression : « une seule bande par SAMU », décochée par défaut', async () => {
        const { pinia } = await preparer();
        const fenetre = mount(FenetreImpression, { global: { plugins: [pinia], stubs } });
        await flushPromises();
        expect((fenetre.get('#prBande').element as HTMLInputElement).checked).toBe(false);
    });

    it('Roadmap : fenêtre préréglée (une bande par SAMU, par mois, deux années civiles)', async () => {
        const { pinia } = await preparer();
        const fenetre = mount(FenetreImpression, { props: { roadmap: true }, global: { plugins: [pinia], stubs } });
        await flushPromises();
        const an = new Date().getFullYear();
        const champ = (id: string) => fenetre.get(id).element as HTMLInputElement;
        expect(champ('#prBande').checked).toBe(true);
        expect((fenetre.get('#prZoom').element as HTMLSelectElement).value).toBe('month');
        expect(champ('#prFrom').value).toBe(`${an}-01-01`);
        expect(champ('#prTo').value).toBe(`${an + 1}-12-31`);
        expect(champ('#prTitle').value).toBe('Roadmap des déploiements des SAMU');
    });

    it('plein écran : une page à la fois, navigation au clavier, Échap pour quitter', async () => {
        const { pinia } = await preparer();
        const fenetre = mount(FenetreImpression, { global: { plugins: [pinia], stubs }, attachTo: document.body });
        await flushPromises();
        // Aperçu produit après les pauses de mise en page
        await vi.waitFor(() => expect(fenetre.findAll('#affPrintPreview .pw').length).toBeGreaterThan(0), {
            timeout: 2000
        });
        const total = fenetre.findAll('#affPrintPreview .pw').length;
        await fenetre.get('#prPleinEcran').trigger('click');
        await flushPromises();
        const plein = () => document.querySelector<HTMLElement>('.aff-plein');
        expect(plein()?.textContent).toContain(`Page 1 / ${total}`);
        const visibles = () =>
            [...plein()!.querySelectorAll<HTMLElement>('.pw')].filter(p => p.style.display !== 'none');
        expect(visibles()).toHaveLength(1);
        plein()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        await flushPromises();
        expect(plein()?.textContent).toContain(`Page ${Math.min(2, total)} / ${total}`);
        plein()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await flushPromises();
        expect(plein()).toBeNull();
    });
});
