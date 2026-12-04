// RIDA : historique par ligne (qui, quand, quoi) et retour en arrière sur les 5 dernières modifications
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let admin: Client;
let rida: number;

const creer = async (corps: object = {}) =>
    (await admin.post(`/api/rida/${rida}/lignes`, { description: 'Ligne', ...corps })).data.id as number;
const modifier = (id: number, corps: object) => admin.put(`/api/rida/${rida}/lignes/${id}`, corps);
const histo = async (id: number) => (await admin.get(`/api/rida/${rida}/lignes/${id}/historique`)).data as any[];
const annuler = (id: number, h: number) => admin.post(`/api/rida/${rida}/lignes/${id}/historique/${h}/annuler`, {});
const ligne = async (id: number) =>
    ((await admin.get(`/api/rida/${rida}/lignes`)).data as any[]).find(l => l.id === id);

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await accesRida(admin);
    rida = (await admin.post('/api/rida', { nom: '49_Angers' })).data.id;
}, 60000);
afterAll(async () => server.stop());

describe('trace', () => {
    it('la création est tracée', async () => {
        const id = await creer();
        const h = await histo(id);
        expect(h).toHaveLength(1);
        expect(h[0]).toMatchObject({ action: 'creation', annulable: false });
        expect(h[0].auteur_nom).toBeTruthy();
    });

    it('qui, quand, quoi : valeurs avant et après de chaque champ modifié', async () => {
        const id = await creer({ porteur: 'ES' });
        await modifier(id, { statut: 'Clos', porteur: 'ANS' });
        const [derniere] = await histo(id);
        expect(derniere).toMatchObject({ action: 'modification', annulee: false, annulable: true });
        expect(derniere.auteur_nom).toBeTruthy();
        expect(derniere.date).toBeTruthy();
        expect(derniere.changements).toEqual(
            expect.arrayContaining([
                { champ: 'statut', avant: 'En cours', apres: 'Clos' },
                { champ: 'porteur', avant: 'ES', apres: 'ANS' }
            ])
        );
    });

    it('une modification sans changement de valeur n’est pas tracée', async () => {
        const id = await creer({ porteur: 'ES' });
        await modifier(id, { porteur: 'ES' });
        expect(await histo(id)).toHaveLength(1);
    });

    it('la duplication est tracée comme une création', async () => {
        const id = await creer();
        const copie = (await admin.post(`/api/rida/${rida}/lignes/${id}/dupliquer`, {})).data.id;
        const [e] = await histo(copie);
        expect(e).toMatchObject({ action: 'creation' });
        expect(e.detail).toContain('dupliquée');
    });

    it('ligne inconnue : 404', async () => {
        expect((await admin.get(`/api/rida/${rida}/lignes/999999/historique`)).status).toBe(404);
    });

    it('la suppression de la ligne efface son historique', async () => {
        const id = await creer();
        await modifier(id, { porteur: 'X' });
        expect((await admin.delete(`/api/rida/${rida}/lignes/${id}`)).status).toBe(200);
        expect((await admin.get(`/api/rida/${rida}/lignes/${id}/historique`)).status).toBe(404);
    });
});

describe('retour en arrière', () => {
    it('annule dans l’ordre, jusqu’à 5 modifications, puis refuse', async () => {
        const id = await creer({ porteur: 'P0' });
        for (let i = 1; i <= 6; i++) await modifier(id, { porteur: `P${i}` });
        for (let i = 6; i >= 2; i--) {
            const cible = (await histo(id)).find(e => e.annulable);
            expect(cible, `annulable avant retour à P${i - 1}`).toBeTruthy();
            expect((await annuler(id, cible.id)).status).toBe(200);
            expect((await ligne(id)).porteur).toBe(`P${i - 1}`);
        }
        expect((await ligne(id)).porteur).toBe('P1');
        expect((await histo(id)).some(e => e.annulable)).toBe(false);
        const [recente] = (await histo(id)).filter(e => e.action === 'modification');
        expect((await annuler(id, recente.id)).status).toBe(400);
    });

    it('seule la plus récente est annulable ; l’annulation est elle-même tracée', async () => {
        const id = await creer({ statut: 'En cours' });
        await modifier(id, { statut: 'A lancer' });
        await modifier(id, { statut: 'Clos' });
        const [recente, ancienne] = (await histo(id)).filter(e => e.action === 'modification');
        expect((await annuler(id, ancienne.id)).status).toBe(400);
        expect((await annuler(id, recente.id)).status).toBe(200);
        expect((await annuler(id, recente.id)).status).toBe(400);
        const h = await histo(id);
        const retour = h.find(e => e.action === 'annulation')!;
        expect(retour.changements).toEqual([{ champ: 'statut', avant: 'Clos', apres: 'A lancer' }]);
        expect(retour.annulable).toBe(false);
        expect(h.find(e => e.id === recente.id)!.annulee).toBe(true);
        expect((await ligne(id)).statut).toBe('A lancer');
    });

    it('une nouvelle modification après annulation reste annulable', async () => {
        const id = await creer({ porteur: 'A' });
        await modifier(id, { porteur: 'B' });
        const [b] = await histo(id);
        await annuler(id, b.id);
        await modifier(id, { porteur: 'C' });
        const cible = (await histo(id)).find(e => e.annulable)!;
        await annuler(id, cible.id);
        expect((await ligne(id)).porteur).toBe('A');
    });
});
