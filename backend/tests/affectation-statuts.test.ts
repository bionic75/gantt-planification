// Aide à l'affectation : statuts des journées. « En attente » ne touche pas la planification ; « Confirmé » inscrit les
// demi-journées en « 2 - 9 » (liées à l'événement de l'étape) ; libérer remet « 2 - 2 ».
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createExpert, createUser, loginAs, rendreDisponible } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;
let numero = 40;

const ETAPE = 'formation_utilisateurs';
const JOUR = '2030-03-11';
const JOUR2 = '2030-03-12';

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

async function projet() {
    const samu = `SAMU ${++numero}`;
    const periods = { [ETAPE]: [{ start: JOUR, end: '2030-03-15', needed: 1 }] };
    const r = await admin.post('/api/affectation/projects', { samu_name: samu, date_debut: '2030-03-04', periods });
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    return { id: r.data.id as number, no: String(numero) };
}

async function expert() {
    const e = await createExpert(admin);
    await rendreDisponible(admin, e.resource.id, JOUR, '2030-03-15');
    return e;
}

const url = (id: number) => `/api/affectation/projects/${id}/assignment-days/${ETAPE}`;
const enregistrer = (id: number, days: Record<string, number[]>, statuses?: Record<string, Record<string, string>>) =>
    admin.put(url(id), { days, ...(statuses ? { statuses } : {}) });
const cellule = async (rid: number, type: string, jour = JOUR) =>
    (await admin.get('/api/schedule')).data[`${rid}_${type}_${jour}_AM`];
/** Événements (dates particulières) dont le compte est participant */
const evenementsDe = async (userId: number) => {
    const dates = (await admin.get('/api/ics-files/special-dates/all')).data;
    const liste = Array.isArray(dates) ? dates : (dates.dates ?? dates.events ?? []);
    return liste
        .filter((d: any) => (d.config?.participantIds ?? []).includes(userId))
        .map((d: any) => d.config.eventId);
};

describe('statuts des journées d’affectation', () => {
    it('« en attente » n’écrit rien dans la planification', async () => {
        const p = await projet();
        const { resource } = await expert();
        const r = await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'attente' } });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data.assignment_status[JOUR][resource.id]).toBe('attente');
        expect(await cellule(resource.id, 'activity')).toBe('2');
        expect(await cellule(resource.id, 'localisation')).toBeUndefined();
    });

    it('« confirmé » inscrit « 2 - 9 » avec le SAMU ; libérer remet « 2 - 2 »', async () => {
        const p = await projet();
        const { resource } = await expert();
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'attente' } });
        const r = await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'confirme' } });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        for (const h of ['AM', 'PM']) {
            const planning = (await admin.get('/api/schedule')).data;
            expect(planning[`${resource.id}_available_${JOUR}_${h}`]).toBe('2');
            expect(planning[`${resource.id}_activity_${JOUR}_${h}`]).toBe('9');
            expect(planning[`${resource.id}_localisation_${JOUR}_${h}`]).toContain(`SAMU ${p.no}`);
        }
        // Libération : retour à « 2 - 2 »
        expect((await enregistrer(p.id, {})).status).toBe(200);
        for (const h of ['AM', 'PM']) {
            const planning = (await admin.get('/api/schedule')).data;
            expect(planning[`${resource.id}_available_${JOUR}_${h}`]).toBe('2');
            expect(planning[`${resource.id}_activity_${JOUR}_${h}`]).toBe('2');
            expect(planning[`${resource.id}_localisation_${JOUR}_${h}`]).toBeUndefined();
        }
    });

    it('« confirmé » puis « en attente » : la cellule revient à « 2 - 2 »', async () => {
        const p = await projet();
        const { resource } = await expert();
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'confirme' } });
        expect(await cellule(resource.id, 'activity')).toBe('9');
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'attente' } });
        expect(await cellule(resource.id, 'activity')).toBe('2');
        expect(await cellule(resource.id, 'localisation')).toBeUndefined();
    });

    it('la cellule confirmée est verrouillée dans la planification (409)', async () => {
        const p = await projet();
        const { resource } = await expert();
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'confirme' } });
        const refus = await admin.post('/api/schedule', { [`${resource.id}_activity_${JOUR}_AM`]: '5' });
        expect(refus.status).toBe(409);
    });

    it('sans statuts : « 2 - 3 » comme avant ; l’autre journée n’est pas touchée', async () => {
        const p = await projet();
        const { resource } = await expert();
        const r = await enregistrer(p.id, { [JOUR]: [resource.id] });
        expect(r.data.assignment_status[JOUR][resource.id]).toBe('herite');
        expect(await cellule(resource.id, 'activity')).toBe('3');
        expect(await cellule(resource.id, 'activity', JOUR2)).toBe('2');
    });

    it('le statut est relu avec le déploiement', async () => {
        const p = await projet();
        const { resource } = await expert();
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'attente' } });
        const projets = (await admin.get('/api/affectation/projects')).data;
        const liste = Array.isArray(projets) ? projets : projets.projects;
        const d = liste.find((x: any) => x.id === p.id);
        expect(d.assignment_status[ETAPE][JOUR][resource.id]).toBe('attente');
    });

    it('refuse un statut inconnu et un statut mal formé', async () => {
        const p = await projet();
        const { resource } = await expert();
        const mauvais = await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'reserve' } });
        expect(mauvais.status).toBe(400);
        expect(mauvais.data.error).toMatch(/Statut invalide/);
        const forme = await admin.put(url(p.id), { days: { [JOUR]: [resource.id] }, statuses: ['x'] });
        expect(forme.status).toBe(400);
    });

    it('les journées en attente ne comptent pas dans le plafond par jour ; les confirmées si', async () => {
        const p = await projet();
        const [a, b] = [await expert(), await expert()];
        const attente = await enregistrer(
            p.id,
            { [JOUR]: [a.resource.id, b.resource.id] },
            { [JOUR]: { [a.resource.id]: 'attente', [b.resource.id]: 'attente' } }
        );
        expect(attente.status, JSON.stringify(attente.data)).toBe(200);
        const confirmees = await enregistrer(
            p.id,
            { [JOUR]: [a.resource.id, b.resource.id] },
            { [JOUR]: { [a.resource.id]: 'confirme', [b.resource.id]: 'confirme' } }
        );
        expect(confirmees.status).toBe(400);
        const une = await enregistrer(
            p.id,
            { [JOUR]: [a.resource.id, b.resource.id] },
            { [JOUR]: { [a.resource.id]: 'confirme', [b.resource.id]: 'attente' } }
        );
        expect(une.status, JSON.stringify(une.data)).toBe(200);
    });

    it('l’expert confirmé rejoint l’événement de l’étape, retiré à la libération', async () => {
        const p = await projet();
        const { user, resource } = await expert();
        const attente = await createExpert(admin);
        await rendreDisponible(admin, attente.resource.id, JOUR, '2030-03-15');
        await enregistrer(
            p.id,
            { [JOUR]: [resource.id], [JOUR2]: [attente.resource.id] },
            { [JOUR]: { [resource.id]: 'confirme' }, [JOUR2]: { [attente.resource.id]: 'attente' } }
        );
        const evenements = await evenementsDe(user.id);
        expect(evenements).toHaveLength(1);
        // L'expert seulement « en attente » n'est pas participant
        expect(await evenementsDe(attente.user.id)).toEqual([]);
        await enregistrer(p.id, { [JOUR2]: [attente.resource.id] }, { [JOUR2]: { [attente.resource.id]: 'attente' } });
        expect(await evenementsDe(user.id)).toEqual([]);
    });

    it('ne touche pas une demi-journée de congés ni un autre SAMU', async () => {
        const [a, b] = [await projet(), await projet()];
        const { resource } = await expert();
        await enregistrer(a.id, { [JOUR]: [resource.id] });
        expect(await cellule(resource.id, 'localisation')).toContain(`SAMU ${a.no}`);
        const refus = await enregistrer(b.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'confirme' } });
        expect(refus.status).toBe(409);
        expect(await cellule(resource.id, 'localisation')).toContain(`SAMU ${a.no}`);
    });
});

describe('droits', () => {
    it('un utilisateur sans accès à l’affectation est refusé', async () => {
        const p = await projet();
        const compte = await createUser(admin, { is_user: 1 });
        const simple = await loginAs(server, compte, 'user');
        const r = await simple.put(url(p.id), { days: {}, statuses: {} });
        expect([401, 403]).toContain(r.status);
    });
});

describe('journées en attente (sablier de la planification)', () => {
    it('liste seulement les journées en attente, pour tout utilisateur connecté', async () => {
        const p = await projet();
        const [a, b] = [await expert(), await expert()];
        await enregistrer(
            p.id,
            { [JOUR]: [a.resource.id], [JOUR2]: [b.resource.id] },
            { [JOUR]: { [a.resource.id]: 'attente' }, [JOUR2]: { [b.resource.id]: 'confirme' } }
        );
        const compte = await createUser(admin, { is_user: 1 });
        const simple = await loginAs(server, compte, 'user');
        const r = await simple.get('/api/affectation/pending-days');
        expect(r.status).toBe(200);
        const miens = (r.data as any[]).filter(x => [a.resource.id, b.resource.id].includes(x.resource_id));
        expect(miens).toEqual([
            {
                resource_id: a.resource.id,
                date: JOUR,
                samu: `SAMU ${p.no}`,
                localisation: `🚨 SAMU ${p.no}`,
                etape: 'Formation « Utilisateurs »'
            }
        ]);
    });
});
