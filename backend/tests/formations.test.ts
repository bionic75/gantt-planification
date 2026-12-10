// Formations présentielles : routes (dimensionnement, plan par SAMU, couleurs)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;

const parametres = {
    lundi: '2030-01-07',
    effectifs: { arm: 20, mru: 4, mrl: 0, osnp: 12, divers: 0 },
    dureeAmu: 180,
    dureeAutres: 90,
    ratio: 6,
    relaisAmu: null,
    relaisAutres: null,
    salles: [{ nom: 'Salle 1', positions: 19 }],
    experts: ['Jade BENJAMIN']
};
const corps = { samu_name: 'SAMU 25', parametres, variante: 'court' };
const lire = async () => (await admin.get('/api/affectation/formations/plan?samu=SAMU%2025')).data.plan;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await admin.post('/api/affectation/projects', {
        samu_name: 'SAMU 25',
        date_debut: '2030-01-07',
        date_mise_en_service: '2030-04-18'
    });
});
afterAll(async () => {
    await server?.stop();
});

describe('formations présentielles', () => {
    it('meta, calcul et plan absent', async () => {
        const meta = (await admin.get('/api/affectation/formations/meta')).data;
        expect(meta.samus).toContain('SAMU 25');
        expect(meta.misesEnService['SAMU 25']).toBe('2030-04-18');
        expect(Array.isArray(meta.experts)).toBe(true);
        expect(meta.couleurs.relais).toMatch(/^#[0-9a-f]{6}$/);
        const r = await admin.post('/api/affectation/formations/calculer', parametres);
        expect(r.data.plannings).toHaveLength(3);
        expect(await lire()).toBeNull();
    });

    it('enregistrement puis ré-enregistrement : séquences remplacées', async () => {
        expect((await admin.put('/api/affectation/formations', corps)).status).toBe(200);
        const premier = await lire();
        expect(premier.sequences.length).toBeGreaterThan(3);
        expect(premier.sequences[0].formateurs).toEqual(['Jade BENJAMIN', 'ANS 2']);
        expect((await admin.put('/api/affectation/formations', corps)).status).toBe(200);
        const second = await lire();
        expect(second.id).toBe(premier.id);
        expect(second.sequences).toHaveLength(premier.sequences.length);
    });

    it('liste des plans enregistrés : période et volume', async () => {
        const plans = (await admin.get('/api/affectation/formations')).data.plans;
        const sequences = (await lire()).sequences;
        expect(plans).toEqual([
            expect.objectContaining({
                samu_name: 'SAMU 25',
                variante: 'court',
                debut: sequences[0].date,
                fin: sequences.at(-1).date,
                sequences: sequences.length,
                // 24 AMU et 12 Autres, moins 1 formateur relais par filière
                apprenants: 34
            })
        ]);
    });

    it('modification d’une séquence : déplacement, mise de côté, chevauchement refusé', async () => {
        const [a, b] = (await lire()).sequences.filter((s: any) => s.population !== 'RELAIS');
        const url = `/api/affectation/formations/sequences/${a.id}`;
        expect((await admin.put(url, { ...a, date: b.date, debut: b.debut, fin: b.fin })).status).toBe(400);
        expect((await admin.put(url, { ...a, fin: a.debut })).status).toBe(400);
        expect((await admin.put(url, { ...a, salle: 3 })).status).toBe(400);
        expect((await admin.put(url, { ...a, date: '' })).status).toBe(200);
        expect((await lire()).sequences.find((s: any) => s.id === a.id).date).toBe('');
        const deplacee = { ...a, date: '2030-01-14', population: 'AMU', formateurs: ['Relais 1', 'Relais 2'] };
        expect((await admin.put(url, { ...deplacee, couleur: '#010203' })).status).toBe(200);
        const lue = (await lire()).sequences.find((s: any) => s.id === a.id);
        expect(lue).toMatchObject({ date: '2030-01-14', type: 'seuls_amu', couleur: '#010203' });
    });

    it('formation des relais : fixe, seuls ses formateurs et sa couleur changent', async () => {
        const relais = (await lire()).sequences.find((s: any) => s.population === 'RELAIS');
        const url = `/api/affectation/formations/sequences/${relais.id}`;
        for (const bouge of [{ date: '' }, { date: '2030-01-17' }, { debut: '15:00' }, { population: 'AMU' }])
            expect((await admin.put(url, { ...relais, ...bouge })).status).toBe(400);
        expect((await admin.delete(url)).status).toBe(400);
        const contenu = { ...relais, formateurs: ['A', 'B'], couleur: '#010101' };
        expect((await admin.put(url, contenu)).status).toBe(200);
        const nouvelle = { ...relais, id: undefined, samu_name: 'SAMU 25', date: '' };
        expect((await admin.post('/api/affectation/formations/sequences', nouvelle)).status).toBe(400);
    });

    it('30 minutes entre deux séquences et 1 heure de pause méridienne', async () => {
        const ajouter = (debut: string, fin: string) =>
            admin.post('/api/affectation/formations/sequences', {
                samu_name: 'SAMU 25',
                date: '2030-02-04',
                debut,
                fin,
                salle: 0,
                population: 'AUTRES',
                formateurs: [],
                couleur: null
            });
        expect((await ajouter('09:00', '12:00')).status).toBe(200);
        expect((await ajouter('12:00', '13:00')).status).toBe(400);
        expect((await ajouter('12:30', '14:00')).status).toBe(400);
        expect((await ajouter('13:00', '14:30')).status).toBe(200);
    });

    it('formateur déjà dans une autre salle sur le créneau : refusé', async () => {
        const deux = { ...parametres, salles: [...parametres.salles, { nom: 'Salle 2', positions: 12 }] };
        await admin.put('/api/affectation/formations', { samu_name: 'SAMU 25', parametres: deux });
        const ajouter = (salle: number, formateurs: string[]) =>
            admin.post('/api/affectation/formations/sequences', {
                samu_name: 'SAMU 25',
                date: '2030-03-04',
                debut: '09:00',
                fin: '12:00',
                salle,
                population: 'AMU',
                formateurs,
                couleur: null
            });
        expect((await ajouter(0, ['Alice', 'Relais 1'])).status).toBe(200);
        expect((await ajouter(1, ['Bruno', 'Relais 1'])).status).toBe(400);
        const seconde = await ajouter(1, ['Bruno', 'Relais 2']);
        expect(seconde.status).toBe(200);
        // La salle 2 est libérée : les tests suivants reviennent à une seule salle
        await admin.delete(`/api/affectation/formations/sequences/${seconde.data.id}`);
    });

    it('ajout et suppression d’une séquence', async () => {
        const avant = (await lire()).sequences.length;
        const r = await admin.post('/api/affectation/formations/sequences', {
            samu_name: 'SAMU 25',
            date: '',
            debut: '09:00',
            fin: '10:30',
            salle: 0,
            population: 'AUTRES',
            formateurs: ['Relais 1'],
            couleur: null
        });
        expect(r.status).toBe(200);
        expect((await lire()).sequences).toHaveLength(avant + 1);
        await admin.delete(`/api/affectation/formations/sequences/${r.data.id}`);
        expect((await lire()).sequences).toHaveLength(avant);
    });

    it('projet enregistré dès le dimensionnement, sans effacer un planning existant', async () => {
        await admin.post('/api/affectation/projects', { samu_name: 'SAMU 39', date_debut: '2030-01-07' });
        const brouillon = { samu_name: 'SAMU 39', parametres };
        expect((await admin.put('/api/affectation/formations', brouillon)).status).toBe(200);
        const plans = (await admin.get('/api/affectation/formations')).data.plans;
        expect(plans.find((p: any) => p.samu_name === 'SAMU 39')).toMatchObject({ sequences: 0, debut: null });
        const avant = (await lire()).sequences.length;
        await admin.put('/api/affectation/formations', { samu_name: 'SAMU 25', parametres });
        expect((await lire()).sequences).toHaveLength(avant);
        expect((await lire()).variante).toBe('court');
        const nomme = { ...parametres, experts: ['Jade BENJAMIN'], experts2: ['Bruno NOM'] };
        await admin.put('/api/affectation/formations', { samu_name: 'SAMU 25', parametres: nomme });
        const relais = (await lire()).sequences.find((s: any) => s.formateurs.includes('Bruno NOM'));
        expect(relais).toBeDefined();
        const avecRelais = { ...nomme, nomsRelais: ['Léa', 'Max'] };
        await admin.put('/api/affectation/formations', { samu_name: 'SAMU 25', parametres: avecRelais });
        const cible = (await lire()).sequences.find((s: any) => s.formateurs.includes('Léa'));
        const url = `/api/affectation/formations/sequences/${cible.id}`;
        await admin.put(url, { ...cible, date: '', population: 'AMU', formateurs: ['Léa', 'Max'] });
        expect((await lire()).sequences.find((s: any) => s.id === cible.id).type).toBe('seuls_amu');
    });

    it('SAMU inconnu, paramètres, variante ou couleur invalides : 400', async () => {
        for (const mauvais of [
            { ...corps, samu_name: 'SAMU 99' },
            { ...corps, variante: 'autre' },
            { ...corps, parametres: { ...parametres, dureeAmu: 600 } }
        ])
            expect((await admin.put('/api/affectation/formations', mauvais)).status).toBe(400);
        const r = await admin.put('/api/affectation/formations/couleurs', { couleurs: { relais: 'rouge' } });
        expect(r.status).toBe(400);
    });

    it('couleurs enregistrées', async () => {
        await admin.put('/api/affectation/formations/couleurs', { couleurs: { relais: '#112233' } });
        const meta = (await admin.get('/api/affectation/formations/meta')).data;
        expect(meta.couleurs.relais).toBe('#112233');
        expect(meta.couleurs.ans_amu).toBe('#b1a0c7');
    });

    it('suppression d’un plan : réservée à l’administrateur', async () => {
        const url = '/api/affectation/formations/plan?samu=SAMU%2039';
        const u = await createUser(admin, { is_user: 1, is_expert: 1 });
        const expert = await loginAs(server, u, 'user');
        expect((await expert.delete(url)).status).toBe(403);
        expect((await admin.delete(url)).status).toBe(200);
        expect((await admin.delete(url)).status).toBe(404);
        const plans = (await admin.get('/api/affectation/formations')).data.plans;
        expect(plans.map((p: any) => p.samu_name)).toEqual(['SAMU 25']);
    });

    it('compte sans accès à l’application : 403', async () => {
        const u = await createUser(admin, { is_user: 1 });
        const simple = await loginAs(server, u, 'user');
        expect((await simple.get('/api/affectation/formations/meta')).status).toBe(403);
    });
});

describe('calendrier et références', () => {
    it('jours fériés et vacances de la zone du SAMU', async () => {
        const c = (await admin.get('/api/affectation/formations/calendrier?samu=SAMU%2025')).data;
        expect(c.zone).toBe('A');
        expect(c.feries['2027-03-29']).toBe('Lundi de Pâques');
        expect(c.feries['2027-03-26']).toBeUndefined();
        expect(c.vacances).toContainEqual({ debut: '2027-02-13', fin: '2027-02-28', nom: 'Hiver' });
        const moselle = (await admin.get('/api/affectation/formations/calendrier?samu=SAMU%2057')).data;
        expect(moselle.feries['2027-03-26']).toBe('Vendredi saint');
    });

    it('référence unique, conservée à la modification et à la restauration', async () => {
        const avant = (await lire()).sequences;
        const refs = avant.map((s: any) => s.reference);
        expect(refs.every((r: string) => /^F-[0-9A-F]{8}$/.test(r))).toBe(true);
        expect(new Set(refs).size).toBe(refs.length);
        const s = {
            samu_name: 'SAMU 25',
            date: '',
            debut: '09:00',
            fin: '10:30',
            salle: 0,
            population: 'AUTRES',
            formateurs: [],
            couleur: null
        };
        const { id } = (await admin.post('/api/affectation/formations/sequences', s)).data;
        const trouver = async (n: number) => (await lire()).sequences.find((x: any) => x.id === n);
        const { reference } = await trouver(id);
        await admin.put(`/api/affectation/formations/sequences/${id}`, { ...s, reference: 'F-00000000' });
        expect((await trouver(id)).reference).toBe(reference);
        await admin.delete(`/api/affectation/formations/sequences/${id}`);
        const restauree = (await admin.post('/api/affectation/formations/sequences', { ...s, reference })).data;
        expect((await trouver(restauree.id)).reference).toBe(reference);
        // Référence déjà prise : une nouvelle est attribuée
        const double = (await admin.post('/api/affectation/formations/sequences', { ...s, reference })).data;
        expect((await trouver(double.id)).reference).not.toBe(reference);
    });
});

describe('vendredi après-midi, validation et liste', () => {
    const resume = async () =>
        (await admin.get('/api/affectation/formations')).data.plans.find((p: any) => p.samu_name === 'SAMU 25');

    it('semaine 1, vendredi après-midi : deux relais, aucun expert ANS', async () => {
        const gros = { ...parametres, effectifs: { ...parametres.effectifs, arm: 200 } };
        const r = (await admin.post('/api/affectation/formations/calculer', gros)).data;
        const vendredi = new Date(Date.parse(gros.lundi) + 4 * 86400000).toISOString().slice(0, 10);
        for (const p of r.plannings) {
            const apresMidi = p.sequences.filter((s: any) => s.date === vendredi && s.debut >= '12:00');
            expect(apresMidi.length).toBeGreaterThan(0);
            for (const s of apresMidi) {
                expect(s.type).toMatch(/^seuls_/);
                expect(s.formateurs.every((f: string) => /^Relais /.test(f))).toBe(true);
            }
            const matin = p.sequences.filter((s: any) => s.date === vendredi && s.debut < '12:00');
            expect(matin.every((s: any) => s.type.startsWith('ans_'))).toBe(true);
        }
        expect(r.relais.necessaires).toBe(2 * gros.salles.length);
    });

    it('liste : les séquences mises de côté ne comptent plus', async () => {
        await admin.put('/api/affectation/formations', corps);
        const avant = await resume();
        const s = (await lire()).sequences.find((x: any) => x.population !== 'RELAIS');
        await admin.put(`/api/affectation/formations/sequences/${s.id}`, { ...s, date: '' });
        expect((await resume()).sequences).toBe(avant.sequences - 1);
    });
});

describe('plannings enregistrés', () => {
    const base = '/api/affectation/formations';
    const lignes = async () => (await admin.get(base)).data.plans.filter((p: any) => p.samu_name === 'SAMU 25');
    const enregistres = async () => (await lignes()).filter((p: any) => p.id);
    const sauver = () => admin.post(`${base}/versions`, { samu_name: 'SAMU 25' });

    it('chaque enregistrement ajoute une ligne horodatée avec ses caractéristiques', async () => {
        await admin.put(base, corps);
        expect((await lire()).enregistre).toBe(false);
        expect((await sauver()).status).toBe(200);
        expect((await sauver()).status).toBe(200);
        const [recente, ancienne] = await enregistres();
        expect(recente.id).toBeGreaterThan(ancienne.id);
        expect(recente).toMatchObject({ variante: 'court', valide: false, salles: 1, apprenants: 34, formes: 34 });
        expect(recente.created_at).toMatch(/^\d{4}-\d{2}-\d{2} /);
        expect(recente.auteur).not.toBe('');
        expect(recente.semaines).toBeGreaterThan(0);
        // Jours avec au moins une séquence d'utilisateurs (la formation des relais ne compte pas) ; relais AMU + Autres
        const utilisateurs = (await lire()).sequences.filter((s: any) => s.date && s.population !== 'RELAIS');
        expect(recente.jours).toBe(new Set(utilisateurs.map((s: any) => s.date)).size);
        expect(recente.relais).toBeGreaterThan(0);
        expect((await lire()).enregistre).toBe(true);
    });

    it('une seule validée par SAMU', async () => {
        const [a, b] = await enregistres();
        const valider = (id: number, valide: boolean) => admin.put(`${base}/versions/${id}`, { valide });
        await valider(a.id, true);
        await valider(b.id, true);
        expect((await enregistres()).filter((p: any) => p.valide).map((p: any) => p.id)).toEqual([b.id]);
        await valider(b.id, false);
        expect((await enregistres()).some((p: any) => p.valide)).toBe(false);
        expect((await valider(999999, true)).status).toBe(404);
    });

    it('lire le dimensionnement d\u2019une ligne ne touche pas au plan en cours', async () => {
        const [recente] = await enregistres();
        const s = (await lire()).sequences.find((x: any) => x.population !== 'RELAIS');
        await admin.put(`${base}/sequences/${s.id}`, { ...s, date: '' });
        const r = await admin.get(`${base}/versions/${recente.id}`);
        expect(r.status).toBe(200);
        expect(r.data.samu_name).toBe(recente.samu_name);
        expect(r.data.parametres.salles.length).toBeGreaterThan(0);
        expect(r.data.parametres.effectifs).toBeDefined();
        expect((await lire()).enregistre).toBe(false);
        expect((await admin.get(`${base}/versions/999999`)).status).toBe(404);
        // Les tests suivants repartent du plan enregistré
        await admin.post(`${base}/versions/${recente.id}/ouvrir`);
    });

    it('ouvrir une ancienne ligne la reprend sans la modifier', async () => {
        const [recente] = await enregistres();
        const avant = (await lire()).sequences;
        const s = avant.find((x: any) => x.population !== 'RELAIS');
        await admin.put(`${base}/sequences/${s.id}`, { ...s, date: '' });
        expect((await lire()).enregistre).toBe(false);
        expect((await admin.post(`${base}/versions/${recente.id}/ouvrir`)).status).toBe(200);
        const apres = await lire();
        expect(apres.enregistre).toBe(true);
        const refs = (l: any[]) => l.map(x => `${x.reference} ${x.date}`).sort();
        expect(refs(apres.sequences)).toEqual(refs(avant));
        expect((await enregistres())[0].sequences).toBe(recente.sequences);
    });

    it('« Enregistrer » remplace le contenu de la ligne ouverte, sans en créer', async () => {
        const [recente, ancienne] = await enregistres();
        await admin.post(`${base}/versions/${ancienne.id}/ouvrir`);
        const s = (await lire()).sequences.find((x: any) => x.date && x.population !== 'RELAIS');
        await admin.put(`${base}/sequences/${s.id}`, { ...s, date: '' });
        expect((await admin.put(`${base}/versions/${ancienne.id}/contenu`)).status).toBe(200);
        const apres = await enregistres();
        expect(apres.map((p: any) => p.id)).toEqual([recente.id, ancienne.id]);
        expect(apres[1].sequences).toBe(ancienne.sequences - 1);
        expect(apres[0].sequences).toBe(recente.sequences);
        expect((await lire()).enregistre).toBe(true);
        expect((await admin.put(`${base}/versions/999999/contenu`)).status).toBe(404);
    });

    it('suppression d’une ligne ; la dernière retire aussi le plan en cours', async () => {
        for (const p of await enregistres()) expect((await admin.delete(`${base}/versions/${p.id}`)).status).toBe(200);
        expect(await lignes()).toEqual([]);
        expect(await lire()).toBeNull();
    });
});
