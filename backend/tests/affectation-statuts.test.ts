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

    it('un expert en attente sur un SAMU reste affectable le même jour ailleurs (en attente ou confirmé)', async () => {
        const [a, b, c] = [await projet(), await projet(), await projet()];
        const { resource } = await expert();
        const id = resource.id;
        await enregistrer(a.id, { [JOUR]: [id] }, { [JOUR]: { [id]: 'attente' } });
        const attente = await enregistrer(b.id, { [JOUR]: [id] }, { [JOUR]: { [id]: 'attente' } });
        expect(attente.status, JSON.stringify(attente.data)).toBe(200);
        const confirme = await enregistrer(c.id, { [JOUR]: [id] }, { [JOUR]: { [id]: 'confirme' } });
        expect(confirme.status, JSON.stringify(confirme.data)).toBe(200);
        expect(await cellule(id, 'localisation')).toContain(`SAMU ${c.no}`);
    });
    it('supprimer l’événement de l’étape retire les journées confirmées du déploiement (pas celles en attente)', async () => {
        const p = await projet();
        const [x, y] = [await expert(), await expert()];
        await enregistrer(
            p.id,
            { [JOUR]: [x.resource.id], [JOUR2]: [y.resource.id] },
            { [JOUR]: { [x.resource.id]: 'confirme' }, [JOUR2]: { [y.resource.id]: 'attente' } }
        );
        const [evt] = await evenementsDe(x.user.id);
        expect(evt).toBeTruthy();
        const del = await admin.delete(`/api/custom-events/${evt}`);
        expect(del.status, JSON.stringify(del.data)).toBeLessThan(300);
        let jours: Record<string, number[]> = {};
        for (let i = 0; i < 30; i++) {
            const g = (await admin.get('/api/affectation/projects')).data.projects.find((q: any) => q.id === p.id);
            jours = g.assignment_days[ETAPE] ?? {};
            if (!jours[JOUR]) break;
            await new Promise(r => setTimeout(r, 100));
        }
        expect(jours[JOUR]).toBeUndefined();
        expect(jours[JOUR2]).toEqual([y.resource.id]);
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

describe('ressources nécessaires sans dates', () => {
    it('le nombre se saisit sans période, se relit, et reste après une modification du déploiement', async () => {
        const samu = `SAMU ${++numero}`;
        const c = await admin.post('/api/affectation/projects', {
            samu_name: samu,
            date_debut: '2030-03-04',
            periods: {}
        });
        expect(c.status, JSON.stringify(c.data)).toBe(200);
        const id = c.data.id as number;
        const r = await admin.put(`/api/affectation/projects/${id}/needed`, { needed: { vft: 3 } });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data.besoins_sans_dates).toEqual({ vft: 3 });
        expect(r.data.periods.vft).toBeUndefined();
        const m = await admin.put(`/api/affectation/projects/${id}`, {
            samu_name: samu,
            date_debut: '2030-03-04',
            periods: { vft: [{ start: '', end: '', needed: 3 }] }
        });
        expect(m.status, JSON.stringify(m.data)).toBe(200);
        expect(m.data.besoins_sans_dates).toEqual({ vft: 3 });
        const d = await admin.put(`/api/affectation/projects/${id}`, {
            samu_name: samu,
            date_debut: '2030-03-04',
            periods: { vft: [{ start: '2030-03-11', end: '2030-03-12', needed: 3 }] }
        });
        expect(d.status, JSON.stringify(d.data)).toBe(200);
        expect(d.data.besoins_sans_dates).toEqual({});
        expect(d.data.periods.vft[0].needed).toBe(3);
    });
});

describe('nouveautés de l’expert (vignette de la photo de profil)', () => {
    const liste = async (c: Client) => (await c.get('/api/notifications/list')).data.notifications as any[];

    it('une journée en attente notifie l’expert d’une affectation temporaire, une seule fois', async () => {
        const p = await projet();
        const { user, resource } = await expert();
        const e = await loginAs(server, user, 'expert');
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'attente' } });
        await new Promise(r => setTimeout(r, 300));
        const l = await liste(e);
        expect(l).toHaveLength(1);
        expect(l[0]).toMatchObject({ action_type: 'Affectation temporaire', date: JOUR, period: 'Journée' });
        // La localisation (SAMU) est dans sa colonne, pas dans le détail
        expect(l[0].localisation).toBe(`SAMU ${p.no}`);
        expect(l[0].activity_name).not.toContain(`SAMU ${p.no}`);
        expect(l[0].activity_name).not.toContain('—');
        // Réenregistrement sans changement : pas de doublon
        await enregistrer(p.id, { [JOUR]: [resource.id] }, { [JOUR]: { [resource.id]: 'attente' } });
        await new Promise(r => setTimeout(r, 300));
        expect(await liste(e)).toHaveLength(1);
    });

    it('un nouvel événement notifie ses participants ; ouvrir la liste ne l’efface pas', async () => {
        const { user } = await expert();
        const e = await loginAs(server, user, 'expert');
        const lieu = await admin.post('/api/locations', {
            libelle_long: `Lieu séminaire ${Date.now()}`,
            libelle_court: 'LIEU SÉMINAIRE',
            adresse: '1 rue du Test, Paris'
        });
        expect(lieu.status, JSON.stringify(lieu.data)).toBeLessThan(300);
        const r = await admin.post('/api/custom-events', {
            location_id: lieu.data.id,
            startDate: '2030-05-06',
            endDate: '2030-05-07',
            label: 'Séminaire des experts',
            config: { bgColor: '#123456', textColor: '#ffffff', borderColor: '#000000' },
            participants: [user.id],
            external_participants: []
        });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        await new Promise(r => setTimeout(r, 300));
        const l = await liste(e);
        expect(l).toHaveLength(1);
        expect(l[0]).toMatchObject({ action_type: 'Nouvel événement', date: '2030-05-06' });
        expect(l[0].activity_name).toContain('Séminaire des experts');
        // Localisation de l'événement dans sa colonne, pas dans le détail
        expect(l[0].localisation).toBe('LIEU SÉMINAIRE');
        expect(l[0].activity_name).not.toContain(l[0].localisation);
        expect((await liste(e)).length).toBe(1);
        expect((await e.get('/api/notifications/count')).data).toEqual({ count: 1 });
    });

    it('la poubelle efface une ligne, « Tout effacer » toutes les siennes, jamais celles d’un autre', async () => {
        const p = await projet();
        const a = await expert();
        const b = await expert();
        const ea = await loginAs(server, a.user, 'expert');
        const eb = await loginAs(server, b.user, 'expert');
        await enregistrer(
            p.id,
            { [JOUR]: [a.resource.id], [JOUR2]: [a.resource.id, b.resource.id] },
            {
                [JOUR]: { [a.resource.id]: 'attente' },
                [JOUR2]: { [a.resource.id]: 'attente', [b.resource.id]: 'attente' }
            }
        );
        await new Promise(r => setTimeout(r, 300));
        const deA = await liste(ea);
        expect(deA).toHaveLength(2);
        const deB = await liste(eb);
        expect(deB).toHaveLength(1);
        // Pas la notification d'un autre
        expect((await ea.delete(`/api/notifications/${deB[0].id}`)).status).toBe(404);
        expect((await ea.delete(`/api/notifications/${deA[0].id}`)).status).toBe(200);
        expect(await liste(ea)).toHaveLength(1);
        expect((await ea.post('/api/notifications/delete-mine')).data).toMatchObject({ success: true, deleted: 1 });
        expect(await liste(ea)).toHaveLength(0);
        expect(await liste(eb)).toHaveLength(1);
        expect((await ea.get('/api/notifications/count')).data).toEqual({ count: 0 });
    });
});
