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
        expect(premier.sequences[0].formateurs).toEqual(['Jade BENJAMIN', 'Relais 1']);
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
                apprenants: 36
            })
        ]);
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

    it('compte sans accès à l’application : 403', async () => {
        const u = await createUser(admin, { is_user: 1 });
        const simple = await loginAs(server, u, 'user');
        expect((await simple.get('/api/affectation/formations/meta')).status).toBe(403);
    });
});
