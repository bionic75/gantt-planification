import { describe, expect, it } from 'vitest';
import type { Deploiement } from '@/api/affectation';
import { vignetteTypeDeploiement, type ContexteGrille } from './grille';
import { mettreEnPage, type OptionsImpression, reglagesRoadmap } from './impression';

const dep = (id: number, nom: string, d: Partial<Deploiement>): Deploiement => ({
    id,
    samu_name: nom,
    chef_projet_nom: null,
    date_debut: '2031-01-06',
    date_mise_en_service: null,
    date_mise_en_production: null,
    periods: {},
    assignments: {},
    assignment_days: {},
    ...d
});
const visite = (jour: string) => ({ periods: { visite_metier: [{ start: jour, end: jour, needed: 0 }] } });

/** Pages d'un planning mensuel : 24 mois répartis sur deux pages A4 paysage (13 puis 11 colonnes) */
function pages(deploiements: Deploiement[], options: Partial<OptionsImpression> = {}) {
    const ctx: ContexteGrille = {
        deploiements,
        config: null,
        ressources: [],
        externes: [],
        masquees: new Set()
    };
    const o: OptionsImpression = {
        title: 'Planning',
        from: '2031-01-01',
        to: '2032-12-31',
        zoom: 'month',
        paper: 'A4',
        orient: 'landscape',
        fit: 'split',
        keepMonths: false,
        legend: false,
        bande: false,
        tpl: false,
        cover: false,
        end: false,
        samu: new Set(deploiements.map(p => p.id)),
        hidden: new Set(),
        ...options
    };
    return mettreEnPage(o, ctx, { key: 'samu', dir: 1 }, new Set(), { exists: false }, document.body).pages;
}

describe('impression : SAMU sans activité sur la période de la page', () => {
    const mars2031 = dep(1, 'SAMU 25', visite('2031-03-03'));
    const juin2032 = dep(2, 'SAMU 39', visite('2032-06-07'));

    it('chaque page ne garde que les SAMU actifs sur ses colonnes', () => {
        const [p1, p2, ...reste] = pages([mars2031, juin2032]);
        expect(reste).toEqual([]);
        expect(p1).toContain('SAMU 25');
        expect(p1).not.toContain('SAMU 39');
        expect(p2).toContain('SAMU 39');
        expect(p2).not.toContain('SAMU 25');
    });

    it('page sans aucun SAMU actif : supprimée, numérotation recalculée', () => {
        const resultat = pages([juin2032]);
        expect(resultat).toHaveLength(1);
        expect(resultat[0]).toContain('SAMU 39');
        expect(resultat[0]).toContain('Page 1 / 1');
        expect(resultat[0]).not.toContain('colonnes');
    });

    it('aucune activité sur toute la période : une page avec un message', () => {
        const resultat = pages([dep(3, 'SAMU 70', {})]);
        expect(resultat).toHaveLength(1);
        expect(resultat[0]).not.toContain('SAMU 70');
        expect(resultat[0]).toContain('Aucune activité sur la période');
    });

    it('mise en service, mise en production, jalon et phase comptent comme activité', () => {
        const resultat = pages(
            [
                dep(4, 'SAMU 01', { date_mise_en_service: '2031-02-01' }),
                dep(5, 'SAMU 02', { date_mise_en_production: '2031-02-01' }),
                dep(6, 'SAMU 03', { periods: { visite_ob: [{ start: '2031-02-01', end: '2031-02-01' }] } }),
                dep(7, 'SAMU 04', { periods: { cadrage: [{ start: '2030-11-01', end: '2031-01-15' }] } })
            ],
            { to: '2031-06-30' }
        );
        for (const nom of ['SAMU 01', 'SAMU 02', 'SAMU 03', 'SAMU 04']) expect(resultat[0]).toContain(nom);
    });

    it('rubrique non affichée ou début de projet seul : pas une activité', () => {
        const resultat = pages([mars2031, dep(8, 'SAMU 90', { date_debut: '2031-02-03' })], {
            to: '2031-06-30',
            hidden: new Set(['visite_metier'])
        });
        expect(resultat[0]).not.toContain('SAMU 25');
        expect(resultat[0]).not.toContain('SAMU 90');
    });
});

describe('impression : une seule bande par SAMU', () => {
    const p = dep(10, 'SAMU 86', {
        date_mise_en_service: '2031-01-06',
        periods: {
            visite_metier: [{ start: '2031-01-06', end: '2031-01-06', needed: 2 }],
            cadrage: [{ start: '2031-01-01', end: '2031-02-28' }]
        },
        assignment_days: { visite_metier: { '2031-01-06': [7] } }
    });
    const options = { to: '2031-06-30' };

    it('activités sur la même ligne, étape par-dessus la phase, jalons conservés', () => {
        const [page] = pages([p], { ...options, bande: true });
        const hote = document.createElement('div');
        hote.innerHTML = page!;
        const janvier = hote.querySelector('tbody td')!;
        const barres = [...janvier.querySelectorAll('.aff-pc.bande > .b')];
        // Dans l'ordre du document : la dernière est dessinée par-dessus
        expect(barres.map(b => b.getAttribute('title')!.split(' : ')[0])).toEqual(['cadrage', 'visite_metier']);
        expect(janvier.querySelector('.ph, .st')).toBeNull();
        expect(janvier.querySelector('.aff-mk')).not.toBeNull();
    });

    it('barres placées à leurs dates, sans trigramme ni compteur ni emplacement vide', () => {
        const [page] = pages([p], { ...options, bande: true });
        const hote = document.createElement('div');
        hote.innerHTML = page!;
        const visiteMetier = hote.querySelector('[title^="visite_metier"]') as HTMLElement;
        const style = visiteMetier.getAttribute('style') ?? visiteMetier.getAttribute('data-style') ?? '';
        // 6 janvier dans un mois de 31 jours : décalage 5/31
        expect(style).toContain('left:16.13%');
        expect(visiteMetier.textContent).toBe('');
        expect(page).not.toContain('visibility:hidden');
        expect(page).not.toContain('class="b tri');
    });

    it('option décochée : voies séparées comme avant', () => {
        const [page] = pages([p], options);
        expect(page).toContain('class="ph"');
        expect(page).not.toContain('aff-pc bande');
    });
});

describe('impression : tri des SAMU et une page par année', () => {
    const a = dep(20, 'SAMU 90', {
        ...visite('2031-03-03'),
        chef_projet_nom: 'ZED',
        date_mise_en_service: '2031-05-01'
    });
    const b = dep(21, 'SAMU 12', {
        ...visite('2031-03-03'),
        chef_projet_nom: 'ALPHA',
        date_mise_en_service: '2031-09-01'
    });
    const c = dep(22, 'SAMU 55', { ...visite('2031-03-03'), chef_projet_nom: 'MOI', date_mise_en_service: null });
    const ordre = (page: string) => [...page.matchAll(/SAMU \d+/g)].map(m => m[0]);

    it('par nom de SAMU, par chef de projet, par mise en service (sans date en dernier)', () => {
        const opt = { to: '2031-06-30', zoom: 'month' as const };
        expect(ordre(pages([a, b, c], { ...opt, tri: 'samu' })[0]!)).toEqual(['SAMU 12', 'SAMU 55', 'SAMU 90']);
        expect(ordre(pages([a, b, c], { ...opt, tri: 'chef' })[0]!)).toEqual(['SAMU 12', 'SAMU 55', 'SAMU 90']);
        expect(ordre(pages([a, b, c], { ...opt, tri: 'mes' })[0]!)).toEqual(['SAMU 90', 'SAMU 12', 'SAMU 55']);
    });

    const s2031 = dep(30, 'SAMU 31', visite('2031-11-03'));
    const s2032 = dep(31, 'SAMU 32', visite('2032-03-03'));
    it('une page par année : aucune page ne mêle deux années', () => {
        const opt = { from: '2031-10-01', to: '2032-03-31', zoom: 'month' as const, parAnnee: true };
        const resultat = pages([s2031, s2032], opt);
        expect(resultat).toHaveLength(2);
        expect(resultat[0]).toContain('2031');
        expect(resultat[0]).not.toContain('2032');
        expect(resultat[1]).toContain('2032');
    });

    it('sans l’option, les deux années tiennent sur une même page', () => {
        const opt = { from: '2031-10-01', to: '2032-03-31', zoom: 'month' as const };
        expect(pages([s2031, s2032], opt)).toHaveLength(1);
    });

    const s2033 = dep(32, 'SAMU 33', visite('2033-03-03'));
    it('années choisies non consécutives : l’année intermédiaire n’est pas imprimée', () => {
        const opt = { from: '2031-01-01', to: '2033-12-31', zoom: 'month' as const, annees: [2031, 2033] };
        const resultat = pages([s2031, s2032, s2033], opt);
        expect(resultat).toHaveLength(2);
        expect(resultat.join('')).not.toContain('SAMU 32');
        expect(resultat[0]).toContain('SAMU 31');
        expect(resultat[1]).toContain('SAMU 33');
    });

    it('années choisies consécutives sans « une page par année » : même page', () => {
        const opt = { from: '2031-10-01', to: '2032-03-31', zoom: 'month' as const, annees: [2031, 2032] };
        expect(pages([s2031, s2032], opt)).toHaveLength(1);
    });

    it('années choisies consécutives avec « une page par année » : une page chacune', () => {
        const opt = {
            from: '2031-10-01',
            to: '2032-03-31',
            zoom: 'month' as const,
            annees: [2031, 2032],
            parAnnee: true
        };
        expect(pages([s2031, s2032], opt)).toHaveLength(2);
    });
});

describe('impression : légende des jours de repos', () => {
    const p = dep(11, 'SAMU 25', visite('2031-03-03'));
    const legende = (hidden: string[]) => {
        const hote = document.createElement('div');
        hote.innerHTML = pages([p], { legend: true, hidden: new Set(hidden), to: '2031-06-30' })[0]!;
        return hote.querySelector('.pg-leg')!;
    };

    it('congés scolaires (zones A, B, C) et jours fériés', () => {
        const l = legende([]);
        expect(l.textContent).toContain('Congés scolaires');
        expect(l.textContent).toContain('Jours fériés');
        expect(l.querySelectorAll('.pg-zones i')).toHaveLength(3);
        expect(l.querySelector('i.pg-ferie')).not.toBeNull();
    });

    it('rubrique masquée : absente de la légende', () => {
        const l = legende(['_conges', '_feries']);
        expect(l.textContent).not.toContain('Congés scolaires');
        expect(l.textContent).not.toContain('Jours fériés');
    });
});

describe('Roadmap : impression préréglée', () => {
    const toutes = [
        'cadrage',
        'deploiement',
        'gel',
        'mise_en_service',
        'mise_en_production',
        'visite_ob',
        'vft',
        '_tri',
        '_conges',
        '_feries'
    ];

    it('année en cours et suivante, par mois, une bande par SAMU, jalons clés et congés scolaires', () => {
        const r = reglagesRoadmap(2026, toutes);
        expect(r).toMatchObject({
            title: 'Roadmap des déploiements des SAMU',
            zoom: 'month',
            bande: true,
            annees: [2026, 2027],
            from: '2026-01-01',
            to: '2027-12-31',
            parAnnee: true,
            tri: 'mes',
            cover: false,
            end: false
        });
        expect([...r.hidden].sort()).toEqual(['_feries', '_tri', 'vft', 'visite_ob']);
    });
});

describe('type de déploiement : vignette à côté du nom du SAMU', () => {
    it('pages imprimées (et exports) : vignette du type, rien pour un SAMU non qualifié', () => {
        const a = dep(30, 'SAMU 31', { ...visite('2031-03-03'), type_deploiement: 'MIGRATION_V1_V3' });
        const b = dep(31, 'SAMU 32', { ...visite('2031-03-03') });
        const page = pages([a, b], { to: '2031-06-30', zoom: 'month' })[0]!;
        expect(page).toContain('<span class="tdep tdep--migration_v1_v3" title="Migration V1 → V3">V1 → V3</span>');
        expect(page.match(/class="tdep /g)).toHaveLength(1);
    });

    it('vignette : code inconnu ou absent ignoré', () => {
        expect(vignetteTypeDeploiement('DEPLOIEMENT_V3')).toBe(
            '<span class="tdep tdep--deploiement_v3" title="Déploiement V3">V3</span>'
        );
        expect(vignetteTypeDeploiement('X')).toBe('');
        expect(vignetteTypeDeploiement(null)).toBe('');
    });
});
