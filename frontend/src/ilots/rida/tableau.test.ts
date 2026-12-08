import { describe, expect, it } from 'vitest';
import type { LigneRida, RegleFormat } from '@/api/rida';
import {
    appliquerRaccourciSynthese,
    appliquerRegles,
    basculerTri,
    configParDefaut,
    decouperMentions,
    filtrer,
    filtreActif,
    normaliserConfig,
    raccourciActif,
    synthese,
    trier,
    type ConfigVue
} from './tableau';

const JOUR = '2026-12-04';
let n = 0;
const ligne = (o: Partial<LigneRida> = {}): LigneRida => ({
    id: ++n,
    rida_id: 1,
    numero: n,
    diffusable: 0,
    origine: '',
    origine_detail: '',
    type: 'Action',
    thematique: '',
    description: '',
    date_ouverture: null,
    date_cible: null,
    date_cloture: null,
    statut: 'En cours',
    priorite: '',
    porteur: '',
    notes_internes_ans: '',
    updated_by: null,
    updated_at: null,
    ...o
});
const regle = (o: Partial<RegleFormat>): RegleFormat => ({
    id: 1,
    rida_id: null,
    nom: '',
    champ: 'statut',
    operateur: 'egal',
    valeur: '',
    cible: 'ligne',
    couleur_texte: null,
    couleur_fond: null,
    barre: 0,
    gras: 0,
    ordre: 1,
    actif: 1,
    ...o
});

describe('filtrer', () => {
    const lignes = [
        ligne({
            description: 'Raccordement du réseau Électrique',
            porteur: 'ANS/ES',
            statut: 'En cours',
            date_cible: '2026-11-01',
            diffusable: 1
        }),
        ligne({ description: 'Formation', porteur: 'ES', statut: 'Clos', date_cible: '2026-11-01' }),
        ligne({ description: 'Recette', porteur: '', statut: 'A lancer', date_cible: '2027-01-10' }),
        ligne({ description: 'Annulée', porteur: 'OBS', statut: 'Annulé' })
    ];
    const f = (modif: Partial<ReturnType<typeof configParDefaut>>) =>
        filtrer(lignes, { ...configParDefaut(), ...modif }, JOUR).map(l => l.description);

    it('sans filtre : tout', () => expect(f({})).toHaveLength(4));
    it('recherche : tous les mots, sans accent ni casse', () => {
        expect(f({ recherche: 'electrique RESEAU' })).toEqual(['Raccordement du réseau Électrique']);
        expect(f({ recherche: 'introuvable' })).toEqual([]);
    });
    it('recherche par numéro', () => expect(f({ recherche: String(lignes.at(2)?.numero) })).toEqual(['Recette']));
    it('retard : date passée et ni Clos ni Annulé', () =>
        expect(f({ retard: true })).toEqual(['Raccordement du réseau Électrique']));
    it('à diffuser', () => expect(f({ diffusable: true })).toEqual(['Raccordement du réseau Électrique']));
    it('masquer les lignes fermées', () =>
        expect(f({ masquerFermees: true })).toEqual(['Raccordement du réseau Électrique', 'Recette']));
    it('filtre par valeurs, plusieurs valeurs = ou, plusieurs champs = et', () => {
        expect(f({ filtres: { statut: ['Clos', 'A lancer'] } })).toEqual(['Formation', 'Recette']);
        expect(f({ filtres: { statut: ['Clos', 'En cours'], porteur: ['ANS'] } })).toEqual([
            'Raccordement du réseau Électrique'
        ]);
    });
    it('porteur composé : chaque porteur compte ; vide sélectionnable', () => {
        expect(f({ filtres: { porteur: ['ES'] } })).toEqual(['Raccordement du réseau Électrique', 'Formation']);
        expect(f({ filtres: { porteur: [''] } })).toEqual(['Recette']);
    });
    it('filtreActif', () => {
        expect(filtreActif(configParDefaut())).toBe(false);
        expect(filtreActif({ ...configParDefaut(), recherche: ' a ' })).toBe(true);
        expect(filtreActif({ ...configParDefaut(), tri: [{ champ: 'numero', sens: 'asc' }] })).toBe(false);
    });
});

describe('trier', () => {
    const a = ligne({ numero: 1, statut: 'Clos', date_cible: '2026-05-01', description: 'b' });
    const b = ligne({ numero: 2, statut: 'En cours', date_cible: null, description: 'a' });
    const c = ligne({ numero: 3, statut: 'Clos', date_cible: '2026-01-01', description: 'é' });
    const d = ligne({ numero: 10, statut: 'En cours', date_cible: '2026-03-01', description: 'z' });

    it('numéros comparés comme des nombres', () =>
        expect(trier([d, a], [{ champ: 'numero', sens: 'asc' }]).map(l => l.numero)).toEqual([1, 10]));
    it('vides toujours en dernier, croissant comme décroissant', () => {
        expect(trier([a, b, c], [{ champ: 'date_cible', sens: 'asc' }]).map(l => l.numero)).toEqual([3, 1, 2]);
        expect(trier([a, b, c], [{ champ: 'date_cible', sens: 'desc' }]).map(l => l.numero)).toEqual([1, 3, 2]);
    });
    it('multi-colonnes, puis ordre initial', () => {
        const tri = [
            { champ: 'statut' as const, sens: 'asc' as const },
            { champ: 'date_cible' as const, sens: 'desc' as const }
        ];
        expect(trier([a, b, c, d], tri).map(l => l.numero)).toEqual([1, 3, 10, 2]);
        expect(trier([b, d], [{ champ: 'statut', sens: 'asc' }]).map(l => l.numero)).toEqual([2, 10]);
    });
    it('accents ignorés', () =>
        expect(trier([c, b], [{ champ: 'description', sens: 'asc' }]).map(l => l.description)).toEqual(['a', 'é']));
    it('sans tri : même tableau', () => {
        const l = [d, a];
        expect(trier(l, [])).toBe(l);
    });
});

describe('basculerTri', () => {
    it('chaque clic sur une nouvelle colonne ajoute un critère après les précédents', () => {
        let t = basculerTri([], 'statut');
        t = basculerTri(t, 'date_cloture');
        t = basculerTri(t, 'priorite');
        expect(t.map(x => x.champ)).toEqual(['statut', 'date_cloture', 'priorite']);
    });
    it('re-clic : décroissant puis retrait, sans changer le rang des autres', () => {
        const depart = basculerTri(basculerTri([], 'statut'), 'numero');
        const inverse = basculerTri(depart, 'statut');
        expect(inverse).toEqual([
            { champ: 'statut', sens: 'desc' },
            { champ: 'numero', sens: 'asc' }
        ]);
        expect(basculerTri(inverse, 'statut')).toEqual([{ champ: 'numero', sens: 'asc' }]);
    });
});

describe('trier par priorité', () => {
    it('Faible, Moyenne, Haute et non ordre alphabétique', () => {
        const l = [ligne({ priorite: 'Moyenne' }), ligne({ priorite: 'Haute' }), ligne({ priorite: 'Faible' })];
        expect(trier(l, [{ champ: 'priorite', sens: 'desc' }]).map(x => x.priorite)).toEqual([
            'Haute',
            'Moyenne',
            'Faible'
        ]);
    });
});

describe('normaliserConfig', () => {
    it('valeur absente ou illisible : configuration par défaut', () => {
        expect(normaliserConfig(null)).toEqual(configParDefaut());
        expect(normaliserConfig('texte')).toEqual(configParDefaut());
    });
    it('écarte les champs inconnus, complète les colonnes manquantes, borne les largeurs', () => {
        const c = normaliserConfig({
            recherche: 3,
            filtres: { statut: ['Clos'], inconnu: ['x'], type: [] },
            tri: [
                { champ: 'bidon', sens: 'asc' },
                { champ: 'numero', sens: 'desc' },
                { champ: 'statut', sens: 'x' }
            ],
            colonnes: [
                { cle: 'statut', visible: false, largeur: 5 },
                { cle: 'statut', visible: true, largeur: 100 },
                { cle: 'inconnue', visible: true, largeur: 100 },
                { cle: 'porteur', largeur: 300 }
            ]
        });
        expect(c.recherche).toBe('');
        expect(c.filtres).toEqual({ statut: ['Clos'] });
        expect(c.tri).toEqual([{ champ: 'numero', sens: 'desc' }]);
        expect(c.colonnes.map(x => x.cle).slice(0, 2)).toEqual(['statut', 'porteur']);
        expect(c.colonnes[0]).toMatchObject({ visible: false, largeur: 110 });
        expect(c.colonnes[1]).toMatchObject({ visible: true, largeur: 300 });
        expect(c.colonnes).toHaveLength(13);
    });
});

describe('appliquerRegles', () => {
    it('règle de ligne et de cellule ; « en retard » colore la date cible', () => {
        const l = ligne({ type: 'Décision', priorite: 'Haute', date_cible: '2026-01-01' });
        const r = appliquerRegles(
            l,
            [
                regle({ champ: 'type', valeur: 'Décision', couleur_fond: '#EAF2F8' }),
                regle({ champ: 'en_retard', operateur: 'vrai', cible: 'cellule', couleur_texte: '#C0392B', gras: 1 }),
                regle({ champ: 'priorite', valeur: 'Haute', cible: 'cellule', couleur_texte: '#C0392B' })
            ],
            JOUR
        );
        expect(r.ligne).toEqual({ background: '#EAF2F8' });
        expect(r.cellules.date_cible).toEqual({ color: '#C0392B', fontWeight: '700' });
        expect(r.cellules.priorite).toEqual({ color: '#C0392B' });
    });
    it("la règle suivante l'emporte propriété par propriété ; règle inactive ignorée", () => {
        const l = ligne({ statut: 'Annulé', type: 'Décision' });
        const r = appliquerRegles(
            l,
            [
                regle({ champ: 'type', valeur: 'Décision', couleur_fond: '#111111', couleur_texte: '#222222' }),
                regle({ champ: 'statut', valeur: 'Annulé', couleur_fond: '#333333', barre: 1 }),
                regle({ champ: 'statut', valeur: 'Annulé', couleur_fond: '#999999', actif: 0 })
            ],
            JOUR
        );
        expect(r.ligne).toEqual({ background: '#333333', color: '#222222', textDecoration: 'line-through' });
    });
    it('opérateurs : contient, vide, non vide, différent ; casse et accents ignorés', () => {
        const l = ligne({ porteur: 'ANS/ES', thematique: 'Répétition' });
        const ok = (o: Partial<RegleFormat>) =>
            Object.keys(appliquerRegles(l, [regle({ couleur_fond: '#000000', ...o })], JOUR).ligne).length === 1;
        expect(ok({ champ: 'porteur', operateur: 'contient', valeur: 'es' })).toBe(true);
        expect(ok({ champ: 'porteur', operateur: 'contient', valeur: 'obs' })).toBe(false);
        expect(ok({ champ: 'thematique', valeur: 'repetition' })).toBe(true);
        expect(ok({ champ: 'priorite', operateur: 'vide' })).toBe(true);
        expect(ok({ champ: 'porteur', operateur: 'non_vide' })).toBe(true);
        expect(ok({ champ: 'porteur', operateur: 'different', valeur: 'ANS' })).toBe(true);
        expect(ok({ champ: 'porteur', operateur: 'contient', valeur: '' })).toBe(false);
    });
    it('Clos et Annulé ne sont jamais en retard', () => {
        const l = ligne({ statut: 'Clos', date_cible: '2020-01-01' });
        expect(
            appliquerRegles(l, [regle({ champ: 'en_retard', operateur: 'vrai', couleur_fond: '#000000' })], JOUR).ligne
        ).toEqual({});
    });
});

describe('synthese', () => {
    const lignes = [
        ligne({
            statut: 'En cours',
            porteur: 'ANS/ES',
            thematique: 'Réseau',
            date_cible: '2026-12-10',
            diffusable: 1,
            description: 'proche'
        }),
        ligne({ statut: 'En cours', porteur: 'ES', thematique: 'Réseau', date_cible: '2026-11-30' }),
        ligne({ statut: 'A lancer', porteur: '', thematique: '', date_cible: '2026-12-04', description: 'jour même' }),
        ligne({ statut: 'Clos', porteur: 'ES', thematique: 'Réseau', date_cible: '2026-12-06', diffusable: 1 }),
        ligne({ statut: 'Annulé', porteur: 'OBS' })
    ];
    const s = synthese(lignes, JOUR, 2);

    it('compteurs', () => {
        expect(s).toMatchObject({ total: 5, ouvertes: 3, enRetard: 1, aDiffuser: 1 });
        expect(s.parStatut).toEqual([
            { valeur: 'En cours', nb: 2 },
            { valeur: 'A lancer', nb: 1 },
            { valeur: 'Annulé', nb: 1 },
            { valeur: 'Clos', nb: 1 }
        ]);
    });
    it('par porteur et thématique : charge ouverte seulement, valeurs vides nommées', () => {
        expect(s.parPorteur).toEqual([
            { valeur: 'ES', nb: 2 },
            { valeur: '(sans porteur)', nb: 1 },
            { valeur: 'ANS', nb: 1 }
        ]);
        expect(s.parThematique).toEqual([
            { valeur: 'Réseau', nb: 2 },
            { valeur: '(sans thématique)', nb: 1 }
        ]);
    });
    it("prochaines échéances : ouvertes, aujourd'hui compris, retards et fermées exclus, limitées", () => {
        expect(s.echeances.map(e => e.description)).toEqual(['jour même', 'proche']);
    });
});

describe('decouperMentions', () => {
    it('isole les mentions, y compris à deux mots, sans toucher au reste', () => {
        expect(decouperMentions('À voir avec @ES et @DSI CHU demain')).toEqual([
            { texte: 'À voir avec ', mention: false },
            { texte: '@ES', mention: true },
            { texte: ' et ', mention: false },
            { texte: '@DSI CHU', mention: true },
            { texte: ' demain', mention: false }
        ]);
    });
    it('sans mention : un seul morceau ; texte HTML conservé tel quel', () => {
        expect(decouperMentions('<b>x</b>')).toEqual([{ texte: '<b>x</b>', mention: false }]);
        expect(decouperMentions('')).toEqual([]);
    });
});

describe('normaliserConfig : thème de la vue', () => {
    it('conserve un identifiant de thème valide, ignore le reste', () => {
        expect(normaliserConfig({ themeId: 4 }).themeId).toBe(4);
        expect(normaliserConfig({ themeId: 'x' }).themeId).toBeNull();
        expect(normaliserConfig({ themeId: -1 }).themeId).toBeNull();
        expect(normaliserConfig({}).themeId).toBeNull();
    });
});

describe('raccourcis de la synthèse : un seul filtre à la fois', () => {
    it('un raccourci remplace les autres filtres, un second clic le retire', () => {
        let c: ConfigVue = { ...configParDefaut(), diffusable: true, retard: true, filtres: { porteur: ['ANS'] } };
        c = appliquerRaccourciSynthese(c, { type: 'valeur', champ: 'statut', valeur: 'En cours' });
        expect(c).toMatchObject({ retard: false, diffusable: false, masquerFermees: false });
        expect(c.filtres).toEqual({ statut: ['En cours'] });
        expect(raccourciActif(c, { type: 'valeur', champ: 'statut', valeur: 'En cours' })).toBe(true);
        c = appliquerRaccourciSynthese(c, { type: 'retard' });
        expect(c.retard).toBe(true);
        expect(c.filtres).toEqual({});
        c = appliquerRaccourciSynthese(c, { type: 'diffusable' });
        expect([c.retard, c.diffusable]).toEqual([false, true]);
        c = appliquerRaccourciSynthese(c, { type: 'diffusable' });
        expect(filtreActif(c)).toBe(false);
    });

    it('sans porteur : valeur vide ; la recherche texte est conservée', () => {
        const c = appliquerRaccourciSynthese(
            { ...configParDefaut(), recherche: 'fibre' },
            { type: 'valeur', champ: 'porteur', valeur: '(sans porteur)' }
        );
        expect(c.filtres).toEqual({ porteur: [''] });
        expect(c.recherche).toBe('fibre');
    });
});
