// Ressources (experts mis à disposition)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createResource, createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

const findResource = async (client: Client, id: any) =>
    (await client.get('/api/resources')).data.find((r: any) => r.id === id);

describe('ressources', () => {
    it.each([
        ['nom', { nom: '' }],
        ['samu', { samu: '' }],
        ['taux (hors MAD volante)', { taux: '' }],
        ['date de fin et jours max (MAD volante)', { is_mad_volante: 1 }]
    ])('création : %s obligatoire', async (_champ, override) => {
        const r = await admin.post('/api/resources', {
            nom: 'N',
            prenom: 'P',
            trigramme: 'XXX',
            taux: 50,
            samu: 'SAMU 75',
            ...override
        });
        expect(r.status).toBe(400);
    });

    it('création puis lecture par tout utilisateur connecté', async () => {
        const res = await createResource(admin, { taux: 80, date_debut: '2025-03-01' });
        const user = await createUser(admin, { is_user: 1 });
        const client = await loginAs(server, user, 'user');
        expect(await findResource(client, res.id)).toMatchObject({
            nom: res.nom,
            prenom: res.prenom,
            trigramme: res.trigramme,
            taux: 80,
            samu: 'SAMU 75',
            date_debut: '2025-03-01'
        });
    });

    it("crée l'historique MAD initial", async () => {
        const res = await createResource(admin, { taux: 60, date_debut: '2025-02-01' });
        const r = await admin.get(`/api/resources/${res.id}/mad-history`);
        expect(r.status).toBe(200);
        expect(r.data).toEqual([expect.objectContaining({ taux: 60, date_debut: '2025-02-01', date_fin: null })]);
    });

    it('modification', async () => {
        const res = await createResource(admin);
        const r = await admin.put(`/api/resources/${res.id}`, { ...res, nom: 'MODIFIE', taux: 30 });
        expect(r.status).toBe(200);
        expect(await findResource(admin, res.id)).toMatchObject({ nom: 'MODIFIE', taux: 30 });
    });

    describe('MAD volante par période', () => {
        const periodes = async (id: number) => (await admin.get(`/api/resources/${id}/mad-history`)).data as any[];

        it('création en MAD volante : la première période est volante, avec ses dates et son quota', async () => {
            const res = await createResource(admin, {
                taux: '',
                is_mad_volante: 1,
                date_debut: '2025-01-01',
                date_fin_mad: '2099-12-31',
                jours_max_mad: 15
            });
            expect(await periodes(res.id)).toEqual([
                expect.objectContaining({
                    taux: 0,
                    volante: 1,
                    jours_max: 15,
                    date_debut: '2025-01-01',
                    date_fin: '2099-12-31'
                })
            ]);
        });

        it('alternance : la ressource suit la période en cours, volante puis classique', async () => {
            const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
            const [initiale] = await periodes(res.id);
            expect(
                (
                    await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                        taux: 50,
                        date_debut: '2020-01-01',
                        date_fin: '2025-12-31'
                    })
                ).status
            ).toBe(200);
            const ajout = await admin.post(`/api/resources/${res.id}/mad-history`, {
                volante: 1,
                jours_max: 10,
                date_debut: '2026-01-01',
                date_fin: '2099-12-31'
            });
            expect(ajout.status, JSON.stringify(ajout.data)).toBe(200);
            expect(await findResource(admin, res.id)).toMatchObject({
                is_mad_volante: 1,
                taux: 0,
                jours_max_mad: 10,
                date_fin_mad: '2099-12-31'
            });
            // La période volante devient classique
            const [, volante] = await periodes(res.id);
            expect(
                (
                    await admin.put(`/api/resources/${res.id}/mad-history/${volante.id}`, {
                        volante: 0,
                        taux: 60,
                        date_debut: '2026-01-01',
                        date_fin: ''
                    })
                ).status
            ).toBe(200);
            expect(await findResource(admin, res.id)).toMatchObject({ is_mad_volante: 0, taux: 60 });
        });

        it.each([
            ['sans date de fin', { volante: 1, jours_max: 10, date_debut: '2026-01-01' }],
            ['sans jours maximum', { volante: 1, date_debut: '2026-01-01', date_fin: '2099-12-31' }]
        ])('période volante %s refusée', async (_nom, corps) => {
            const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
            const [initiale] = await periodes(res.id);
            await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                taux: 50,
                date_debut: '2020-01-01',
                date_fin: '2025-12-31'
            });
            expect((await admin.post(`/api/resources/${res.id}/mad-history`, corps)).status).toBe(400);
        });

        it('la fiche écrit dans la période indiquée (periode_id), dates comprises, volante ou classique', async () => {
            const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
            const [initiale] = await periodes(res.id);
            await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                taux: 50,
                date_debut: '2020-01-01',
                date_fin: '2025-12-31'
            });
            await admin.post(`/api/resources/${res.id}/mad-history`, {
                taux: 70,
                date_debut: '2026-01-01',
                date_fin: ''
            });
            // Période en cours (2026-…) : taux 70 ; on modifie la première période, déjà terminée
            const r = await admin.put(`/api/resources/${res.id}`, {
                ...res,
                taux: 40,
                periode_id: initiale.id,
                periode_debut: '2020-02-01',
                periode_fin: '2025-11-30'
            });
            expect(r.status, JSON.stringify(r.data)).toBe(200);
            const [premiere, courante] = await periodes(res.id);
            expect(premiere).toMatchObject({ taux: 40, date_debut: '2020-02-01', date_fin: '2025-11-30', volante: 0 });
            expect(courante).toMatchObject({ taux: 70, date_debut: '2026-01-01' });
            // La ressource suit sa période en cours, sa date de début la première période
            expect(await findResource(admin, res.id)).toMatchObject({ taux: 70, date_debut: '2020-02-01' });
            // Une période d'un autre déploiement est refusée
            const autre = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
            const refus = await admin.put(`/api/resources/${autre.id}`, { ...autre, periode_id: initiale.id });
            expect(refus.status).toBe(404);
        });

        it('la fiche refuse des dates qui chevauchent une autre période', async () => {
            const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
            const [initiale] = await periodes(res.id);
            await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                taux: 50,
                date_debut: '2020-01-01',
                date_fin: '2025-12-31'
            });
            await admin.post(`/api/resources/${res.id}/mad-history`, { taux: 70, date_debut: '2026-01-01' });
            const r = await admin.put(`/api/resources/${res.id}`, {
                ...res,
                periode_id: initiale.id,
                periode_debut: '2020-01-01',
                periode_fin: '2026-03-01'
            });
            expect(r.status).toBe(400);
        });

        describe('astreintes par période', () => {
            const fermerPremiere = async (res: { id: number }) => {
                const [initiale] = await periodes(res.id);
                await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                    taux: 50,
                    date_debut: '2020-01-01',
                    date_fin: '2025-12-31'
                });
                return initiale;
            };

            it('la période en cours décide des astreintes de la ressource ; une période passée n’y change rien', async () => {
                const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
                const initiale = await fermerPremiere(res);
                const ajout = await admin.post(`/api/resources/${res.id}/mad-history`, {
                    taux: 70,
                    date_debut: '2026-01-01',
                    astreinte_ho: 1,
                    astreinte_hno: 1,
                    astreinte_apd: 0
                });
                expect(ajout.status, JSON.stringify(ajout.data)).toBe(200);
                expect(await findResource(admin, res.id)).toMatchObject({
                    astreinte_ho: 1,
                    astreinte_volontaire: 1,
                    astreinte_apd: 0
                });
                // Modifier la période passée (HO, APD) : la ressource reste sur sa période en cours
                await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                    taux: 50,
                    date_debut: '2020-01-01',
                    date_fin: '2025-12-31',
                    astreinte_ho: 0,
                    astreinte_hno: 0,
                    astreinte_apd: 1
                });
                expect(await findResource(admin, res.id)).toMatchObject({
                    astreinte_ho: 1,
                    astreinte_volontaire: 1,
                    astreinte_apd: 0
                });
                const [premiere, courante] = await periodes(res.id);
                expect(premiere).toMatchObject({ astreinte_ho: 0, astreinte_hno: 0, astreinte_apd: 1 });
                expect(courante).toMatchObject({ astreinte_ho: 1, astreinte_hno: 1, astreinte_apd: 0 });
            });

            it('une nouvelle période reprend les astreintes de la précédente si rien n’est indiqué', async () => {
                const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01', astreinte_ho: 1 });
                await fermerPremiere(res);
                await admin.post(`/api/resources/${res.id}/mad-history`, { taux: 60, date_debut: '2026-01-01' });
                const [, courante] = await periodes(res.id);
                expect(courante).toMatchObject({ astreinte_ho: 1, astreinte_hno: 0, astreinte_apd: 0 });
            });

            it('modifier une période sans indiquer les astreintes les conserve', async () => {
                const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01', astreinte_ho: 1 });
                const [initiale] = await periodes(res.id);
                await admin.put(`/api/resources/${res.id}/mad-history/${initiale.id}`, {
                    taux: 80,
                    date_debut: '2020-01-01',
                    date_fin: ''
                });
                expect((await periodes(res.id))[0]).toMatchObject({ taux: 80, astreinte_ho: 1 });
            });

            it('la fiche écrit les astreintes dans la période indiquée', async () => {
                const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
                const initiale = await fermerPremiere(res);
                await admin.post(`/api/resources/${res.id}/mad-history`, { taux: 70, date_debut: '2026-01-01' });
                const r = await admin.put(`/api/resources/${res.id}`, {
                    ...res,
                    periode_id: initiale.id,
                    periode_debut: '2020-01-01',
                    periode_fin: '2025-12-31',
                    astreinte_ho: 1,
                    astreinte_volontaire: 0,
                    astreinte_apd: 1
                });
                expect(r.status, JSON.stringify(r.data)).toBe(200);
                const [premiere, courante] = await periodes(res.id);
                expect(premiere).toMatchObject({ astreinte_ho: 1, astreinte_hno: 0, astreinte_apd: 1 });
                expect(courante).toMatchObject({ astreinte_ho: 0, astreinte_apd: 0 });
                expect(await findResource(admin, res.id)).toMatchObject({ astreinte_ho: 0, astreinte_apd: 0 });
            });

            it('la création enregistre les astreintes dans la première période', async () => {
                const res = await createResource(admin, {
                    taux: 50,
                    astreinte_volontaire: 1,
                    astreinte_date_activation: '2026-01-01'
                });
                expect((await periodes(res.id))[0]).toMatchObject({ astreinte_hno: 1, astreinte_ho: 0 });
            });

            it('la bascule d’astreinte du tableau écrit dans la période en cours', async () => {
                const res = await createResource(admin, { taux: 50, date_debut: '2020-01-01' });
                const r = await admin.post(`/api/resources/${res.id}/astreinte`, { hasAccess: true, type: 'ho' });
                expect(r.status).toBe(200);
                expect((await periodes(res.id))[0]).toMatchObject({ astreinte_ho: 1 });
                expect(await findResource(admin, res.id)).toMatchObject({ astreinte_ho: 1 });
            });
        });

        it('la fiche écrit dans la période en cours', async () => {
            const res = await createResource(admin, { taux: 50, date_debut: '2025-01-01' });
            const r = await admin.put(`/api/resources/${res.id}`, {
                ...res,
                taux: '',
                is_mad_volante: 1,
                date_fin_mad: '2099-06-30',
                jours_max_mad: 20
            });
            expect(r.status, JSON.stringify(r.data)).toBe(200);
            expect(await periodes(res.id)).toEqual([
                expect.objectContaining({ volante: 1, jours_max: 20, date_fin: '2099-06-30', taux: 0 })
            ]);
            expect(await findResource(admin, res.id)).toMatchObject({ is_mad_volante: 1, jours_max_mad: 20 });
        });
    });

    it('adresses e-mail : syntaxe vérifiée (e-mail de la ressource et contacts RH)', async () => {
        const res = await createResource(admin);
        const put = (body: any) => admin.put(`/api/resources/${res.id}`, { ...res, ...body });

        const bad = await put({ email: 'pas-une-adresse' });
        expect(bad.status).toBe(400);
        expect(bad.data.error).toMatch(/Adresse e-mail invalide/);
        expect((await put({ email: 'prenom.nom@esante.gouv.fr' })).status).toBe(200);
        expect((await put({ email: '' })).status).toBe(200);

        const rh = await put({ contacts_rh: 'rh@etablissement.fr\ntexte libre\ndrh@hopital' });
        expect(rh.status).toBe(400);
        expect(rh.data.error).toMatch(/texte libre, drh@hopital/);
        expect((await put({ contacts_rh: 'a@b.fr; c@d.fr' })).status).toBe(400);
        // une seule adresse par ligne, lignes vides et doublons retirés
        expect(
            (await put({ contacts_rh: ' rh@etablissement.fr \n\nRH@ETABLISSEMENT.FR\ndrh@hopital.fr\r\n' })).status
        ).toBe(200);
        expect((await findResource(admin, res.id)).contacts_rh).toBe('rh@etablissement.fr\ndrh@hopital.fr');
        expect((await put({ contacts_rh: '' })).status).toBe(200);
        expect((await findResource(admin, res.id)).contacts_rh).toBeNull();

        const created = await admin.post('/api/resources', { ...res, trigramme: 'ZZZ', email: 'oups' });
        expect(created.status).toBe(400);
    });

    it('activation / désactivation', async () => {
        const res = await createResource(admin);
        const initial = (await findResource(admin, res.id)).actif;
        expect((await admin.post(`/api/resources/${res.id}/toggle`)).status).toBe(200);
        expect((await findResource(admin, res.id)).actif).toBe(initial === 1 ? 0 : 1);
    });

    it('suppression avec son planning', async () => {
        const res = await createResource(admin);
        await admin.post('/api/schedule', { [`${res.id}_available_2025-05-05_AM`]: '2' });
        expect((await admin.delete(`/api/resources/${res.id}`)).status).toBe(200);
        expect(await findResource(admin, res.id)).toBeUndefined();
        expect((await admin.get('/api/schedule')).data).not.toHaveProperty(`${res.id}_available_2025-05-05_AM`);
    });
});

describe('carte CPx', () => {
    const corps = (res: any, carte: Record<string, unknown>) => ({
        nom: res.nom,
        prenom: res.prenom,
        trigramme: res.trigramme,
        taux: 50,
        samu: 'SAMU 75',
        ...carte
    });

    it('numéro et date de validité enregistrés à la création, modifiables, effaçables', async () => {
        const res = await createResource(admin, { carte_cpx_numero: ' 8012345678 ', carte_cpx_validite: '2028-06-30' });
        expect(await findResource(admin, res.id)).toMatchObject({
            carte_cpx_numero: '8012345678',
            carte_cpx_validite: '2028-06-30'
        });
        const maj = await admin.put(
            `/api/resources/${res.id}`,
            corps(res, { carte_cpx_numero: '8099999999', carte_cpx_validite: '2029-01-31' })
        );
        expect(maj.status, JSON.stringify(maj.data)).toBe(200);
        expect(await findResource(admin, res.id)).toMatchObject({
            carte_cpx_numero: '8099999999',
            carte_cpx_validite: '2029-01-31'
        });
        expect((await admin.put(`/api/resources/${res.id}`, corps(res, { carte_cpx_numero: '' }))).status).toBe(200);
        expect(await findResource(admin, res.id)).toMatchObject({ carte_cpx_numero: null, carte_cpx_validite: null });
    });

    it('une modification sans ces champs conserve la carte', async () => {
        const res = await createResource(admin, { carte_cpx_numero: '8012345678', carte_cpx_validite: '2028-06-30' });
        expect((await admin.put(`/api/resources/${res.id}`, corps(res, { taux: 60 }))).status).toBe(200);
        expect(await findResource(admin, res.id)).toMatchObject({ carte_cpx_numero: '8012345678' });
    });

    it('date de validité invalide ou numéro trop long : refusés', async () => {
        const res = await createResource(admin);
        for (const carte of [
            { carte_cpx_numero: '1', carte_cpx_validite: '31/12/2028' },
            { carte_cpx_numero: '1', carte_cpx_validite: '2028-02-30' },
            { carte_cpx_numero: 'x'.repeat(41), carte_cpx_validite: '2028-01-01' }
        ]) {
            expect((await admin.put(`/api/resources/${res.id}`, corps(res, carte))).status).toBe(400);
            expect((await admin.post('/api/resources', corps(res, { trigramme: 'ZZZ', ...carte }))).status).toBe(400);
        }
    });

    it('carte masquée aux profils autres que l’administrateur', async () => {
        const res = await createResource(admin, { carte_cpx_numero: '8012345678', carte_cpx_validite: '2028-06-30' });
        const client = await loginAs(server, await createUser(admin, { is_user: 1 }), 'user');
        const vue = await findResource(client, res.id);
        expect(vue).toBeDefined();
        expect(vue).not.toHaveProperty('carte_cpx_numero');
        expect(vue).not.toHaveProperty('carte_cpx_validite');
    });
});
