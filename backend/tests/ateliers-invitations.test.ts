// Ateliers métier : invitation envoyée verrouillée, replanification et annulation du rendez-vous
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, createWorkDir, startServer } from './helpers/server.ts';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { startSmtpSink } from './helpers/smtp-sink.ts';
import { isSqlite } from './helpers/test-db.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { SmtpSink } from './helpers/smtp-sink.ts';

let server: TestServer;
let admin: Client;
let smtp: SmtpSink;
const workDir = createWorkDir();

const emailConfig = (port: number) =>
    admin.post('/api/email-config', {
        host: '127.0.0.1',
        port,
        secure: false,
        user: 'robot@example.test',
        password: 'x'
    });

beforeAll(async () => {
    smtp = await startSmtpSink();
    server = await startServer({ workDir });
    // startServer sans administrateur imposé : compte par défaut
    admin = await loginAs(server, ADMIN, 'admin');
    await emailConfig(smtp.port);
});
afterAll(async () => {
    await server?.stop();
    await smtp?.stop();
});

const BASE = '/api/affectation/ateliers';

/** Rétroplanning enregistré, ateliers 1 et 4 planifiés */
async function retro(samu: string, nb = 3) {
    const dep = await admin.post('/api/affectation/projects', { samu_name: samu, date_debut: '2026-01-05' });
    expect(dep.status, JSON.stringify(dep.data)).toBe(200);
    const corps = {
        samu_name: samu,
        mep: '2031-06-10',
        nb,
        zone: 'C',
        lignes: { planifiees: { a1: '2031-04-07', a4: '2031-05-12' }, heures: { a1: '10:00' } }
    };
    const r = await admin.put(BASE, corps);
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const id = r.data.id as number;
    return { id, corps, url: (k: string) => `${BASE}/${id}/invitation/${k}` };
}
const lire = async (id: number) => (await admin.get(BASE)).data.retroplannings.find((r: any) => r.id === id).lignes;

/** Courriels reçus depuis le rang donné, lignes ICS dépliées */
const depuis = (n: number) => smtp.messages.slice(n).map(m => m.replace(/\r\n /g, ''));
const pour = (mails: string[], adresse: string) => mails.filter(m => new RegExp(`^To: .*${adresse}`, 'm').test(m));
const uidDe = (mail: string) => /UID:(\S+@planning-ans)/.exec(mail)?.[1];

describe('invitation envoyée : verrous', () => {
    it('second envoi, date, sondage, nombre d’ateliers et suppression refusés ou ignorés', async () => {
        const { id, corps, url } = await retro('SAMU-SAS 61', 4);
        const sondage = `${BASE}/${id}/sondages/a4`;
        const saved = await admin.put(sondage, {
            nom: 'Sondage a4',
            options: [{ date: '2031-05-19', heure: '09:00' }],
            destinataires: ['s@example.test']
        });
        const option = saved.data.sondage.options[0].id;
        expect((await admin.post(url('a4'), { emails: ['v@example.test'] })).status).toBe(200);

        const second = await admin.post(url('a4'), { emails: ['v@example.test'] });
        expect(second.status).toBe(400);
        expect(second.data.error).toContain('déjà');

        // Formulaire périmé : autre date, invitation absente
        await admin.put(BASE, { ...corps, lignes: { planifiees: { a1: '2031-04-08' }, invites: {} } });
        const l = await lire(id);
        expect(l.planifiees).toEqual({ a1: '2031-04-08', a4: '2031-05-12' });
        expect(l.invites.a4).toBeTruthy();
        expect(l.envois.a4).toMatchObject({ jour: '2031-05-12', to: ['v@example.test'], sequence: 0 });

        expect((await admin.post(`${sondage}/close`, { option_id: option })).status).toBe(400);

        const reduit = await admin.put(BASE, { ...corps, nb: 3 });
        expect(reduit.status).toBe(400);
        expect(reduit.data.error).toContain('Atelier 4');
        const supprime = await admin.delete(`${BASE}/${id}`);
        expect(supprime.status).toBe(400);
        expect(supprime.data.error).toContain('Atelier 4');
    });

    it('réouverture d’un sondage clôturé refusée ; réunion passée : suppression permise', async () => {
        const { id, corps, url } = await retro('SAMU-SAS 62');
        const sondage = `${BASE}/${id}/sondages/a1`;
        await admin.put(sondage, { nom: 'Sondage a1', options: [{ date: '2031-04-07' }], destinataires: [] });
        expect((await admin.post(`${sondage}/close`, {})).status).toBe(200);
        await admin.put(BASE, { ...corps, lignes: { planifiees: { a1: '2020-03-02' } } });
        expect((await admin.post(url('a1'), { emails: ['p@example.test'] })).status).toBe(200);
        expect((await admin.post(`${sondage}/reopen`, {})).status).toBe(400);
        expect((await admin.delete(`${BASE}/${id}`)).status).toBe(200);
    });
});

describe('replanification puis annulation', () => {
    it('mise à jour du même rendez-vous, annulation au destinataire retiré, puis annulation et nouvel envoi', async () => {
        const { id, url } = await retro('SAMU-SAS 63');
        let n = smtp.messages.length;
        await admin.post(url('a1'), { emails: ['garde@example.test', 'retire@example.test'], subject: 'Atelier 63' });
        const uid = uidDe(depuis(n)[0]!)!;
        expect(uid).toBeTruthy();

        expect((await admin.put(url('a1'), { emails: ['garde@example.test'], jour: '2031-13-01' })).status).toBe(400);
        const mauvaiseFin = await admin.put(url('a1'), {
            emails: ['garde@example.test'],
            jour: '2031-04-14',
            heure: '14:00',
            heure_fin: '13:00'
        });
        expect(mauvaiseFin.status).toBe(400);

        n = smtp.messages.length;
        const r = await admin.put(url('a1'), {
            emails: ['GARDE@example.test', 'ajoute@example.test'],
            jour: '2031-04-14',
            heure: '14:00',
            heure_fin: '16:00',
            subject: 'Atelier 63',
            message: 'Nouvel horaire'
        });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data).toMatchObject({ sent: 2, annules: 1, nonPrevenus: [] });
        const maj = depuis(n);
        expect(maj).toHaveLength(2);
        const invitation = pour(maj, 'ajoute@example.test')[0]!;
        expect(invitation).toContain('METHOD:REQUEST');
        expect(invitation).toContain(`UID:${uid}`);
        expect(invitation).toContain('SEQUENCE:1');
        expect(invitation).toContain('DTSTART;TZID=Europe/Paris:20310414T140000');
        const retrait = pour(maj, 'retire@example.test')[0]!;
        expect(retrait).toContain('METHOD:CANCEL');
        expect(retrait).toContain('Subject: Annulé : Atelier 63');
        expect(retrait).toContain(`UID:${uid}`);
        expect(retrait).not.toContain('garde@example.test');

        let l = await lire(id);
        expect(l.planifiees.a1).toBe('2031-04-14');
        expect(l.heures.a1).toBe('14:00');
        expect(l.envois.a1).toMatchObject({ uid, sequence: 1, heure_fin: '16:00', message: 'Nouvel horaire' });

        n = smtp.messages.length;
        const a = await admin.post(`${url('a1')}/annulation`, { message: 'Reporté' });
        expect(a.status, JSON.stringify(a.data)).toBe(200);
        expect(a.data.sent).toBe(2);
        const annulation = depuis(n)[0]!;
        expect(annulation).toContain('METHOD:CANCEL');
        expect(annulation).toContain('STATUS:CANCELLED');
        expect(annulation).toContain('SEQUENCE:2');
        expect(annulation).toContain(`UID:${uid}`);
        expect(annulation).toContain('DTSTART;TZID=Europe/Paris:20310414T140000');
        expect(annulation).toContain('Reporté');
        l = await lire(id);
        expect(l.invites.a1).toBeUndefined();
        expect(l.envois.a1).toBeUndefined();
        expect(l.planifiees.a1).toBe('2031-04-14');

        expect((await admin.post(`${url('a1')}/annulation`, {})).status).toBe(400);
        expect((await admin.put(url('a1'), { emails: ['garde@example.test'], jour: '2031-04-15' })).status).toBe(400);

        n = smtp.messages.length;
        expect((await admin.post(url('a1'), { emails: ['garde@example.test'] })).status).toBe(200);
        expect(uidDe(depuis(n)[0]!)).not.toBe(uid);
    });

    it('envoi impossible : rien ne change', async () => {
        const { id, url } = await retro('SAMU-SAS 64');
        await admin.post(url('a1'), { emails: ['e@example.test'] });
        const avant = await lire(id);
        await emailConfig(1);
        const maj = await admin.put(url('a1'), { emails: ['e@example.test'], jour: '2031-04-14' });
        const annul = await admin.post(`${url('a1')}/annulation`, {});
        await emailConfig(smtp.port);
        expect(maj.status).toBe(400);
        expect(maj.data.error).toContain('Envoi impossible');
        expect(annul.status).toBe(400);
        expect(await lire(id)).toEqual(avant);
    });

    it('deux envois simultanés : un seul rendez-vous créé', async () => {
        const { url } = await retro('SAMU-SAS 68');
        const n = smtp.messages.length;
        const reponses = await Promise.all([
            admin.post(url('a1'), { emails: ['double@example.test'] }),
            admin.post(url('a1'), { emails: ['double@example.test'] })
        ]);
        expect(reponses.map(r => r.status).sort()).toEqual([200, 400]);
        expect(depuis(n)).toHaveLength(1);
    });

    it('réservé aux administrateurs', async () => {
        const { url } = await retro('SAMU-SAS 65');
        await admin.post(url('a1'), { emails: ['e@example.test'] });
        const user = await createUser(admin, { is_user: 1 });
        const client = await loginAs(server, user, 'user');
        expect((await client.put(url('a1'), { emails: ['e@example.test'], jour: '2031-04-14' })).status).toBe(403);
        expect((await client.post(`${url('a1')}/annulation`, {})).status).toBe(403);
    });
});

describe('organisateur en copie', () => {
    const copie = (mail: string) => /^Cc: (.*)$/m.exec(mail)?.[1] ?? '';
    const organisateur = async () => {
        const u = await createUser(admin, {
            is_user: 1,
            email: `orga${Math.random().toString(36).slice(2)}@example.test`
        });
        const id = (await admin.get('/api/users')).data.find((x: any) => x.username === u.username).id;
        return { id: id as number, email: u.email as string };
    };

    it('en copie du courriel et participant ; pas de doublon s’il est destinataire', async () => {
        const { url } = await retro('SAMU-SAS 51');
        const o = await organisateur();
        let n = smtp.messages.length;
        await admin.post(url('a1'), { emails: ['d@example.test'], organisateur_id: o.id });
        const mail = depuis(n)[0]!;
        expect(copie(mail)).toContain(o.email);
        expect(mail).toContain(`mailto:${o.email}`);
        expect(mail).toMatch(new RegExp(`ATTENDEE[^\r\n]*mailto:${o.email}`));

        n = smtp.messages.length;
        await admin.post(url('a4'), { emails: [o.email.toUpperCase()], organisateur_id: o.id });
        expect(copie(depuis(n)[0]!)).toBe('');
    });

    it('destinataire retiré : annulation sans copie ; organisateur remplacé : annulé lui aussi', async () => {
        const { url } = await retro('SAMU-SAS 52');
        const ancien = await organisateur();
        const nouveau = await organisateur();
        await admin.post(url('a1'), { emails: ['g@example.test', 'r@example.test'], organisateur_id: ancien.id });

        let n = smtp.messages.length;
        await admin.put(url('a1'), { emails: ['g@example.test'], organisateur_id: ancien.id, jour: '2031-04-14' });
        const [maj, retrait] = depuis(n);
        expect(copie(maj!)).toContain(ancien.email);
        expect(retrait).toContain('METHOD:CANCEL');
        expect(retrait).not.toContain(ancien.email.toUpperCase());
        expect(copie(retrait!)).toBe('');
        expect(pour([retrait!], ancien.email)).toHaveLength(0);

        n = smtp.messages.length;
        const r = await admin.put(url('a1'), {
            emails: ['g@example.test'],
            organisateur_id: nouveau.id,
            jour: '2031-04-15'
        });
        expect(r.data).toMatchObject({ sent: 1, annules: 1 });
        const [maj2, retrait2] = depuis(n);
        expect(copie(maj2!)).toContain(nouveau.email);
        expect(retrait2).toContain('METHOD:CANCEL');
        expect(pour([retrait2!], ancien.email)).toHaveLength(1);

        n = smtp.messages.length;
        await admin.post(`${url('a1')}/annulation`, {});
        expect(copie(depuis(n)[0]!)).toContain(nouveau.email);
    });
});

/** Invitation envoyée par une version antérieure : seuls la date d'envoi et les destinataires du SAMU sont connus */
describe.skipIf(!isSqlite)('invitation envoyée avant cette version', () => {
    function vieillir(id: number, changer: (lignes: any) => void) {
        const db = new DatabaseSync(path.join(workDir, 'data', 'data.db'));
        // Le serveur de test écrit dans la même base : attendre qu'il la libère
        db.exec('PRAGMA busy_timeout = 5000');
        const row = db.prepare('SELECT lignes FROM atelier_retroplannings WHERE id = ?').get(id) as { lignes: string };
        const lignes = JSON.parse(row.lignes);
        changer(lignes);
        db.prepare('UPDATE atelier_retroplannings SET lignes = ? WHERE id = ?').run(JSON.stringify(lignes), id);
        db.close();
    }

    it('annulée avec l’identifiant reconstitué, aux destinataires du SAMU', async () => {
        const { id, url } = await retro('SAMU-SAS 66');
        vieillir(id, l => {
            l.invites = { a1: '2030-01-01 10:00:00' };
            l.destinataires = { userIds: [], emails: ['ancien@example.test'] };
        });
        const n = smtp.messages.length;
        const r = await admin.post(`${url('a1')}/annulation`, {});
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const mail = depuis(n)[0]!;
        expect(mail).toContain(`UID:atelier-${id}-a1@planning-ans`);
        expect(mail).toContain('SEQUENCE:1');
        // La personne qui annule n'avait rien reçu : pas de copie
        expect(mail).not.toMatch(/^Cc:/m);
        expect(pour(depuis(n), 'ancien@example.test')).toHaveLength(1);
    });

    it('replanifiée avec un autre organisateur : rien à la personne qui n’avait rien reçu', async () => {
        const { id, url } = await retro('SAMU-SAS 53');
        vieillir(id, l => {
            l.invites = { a1: '2030-01-01 10:00:00' };
            l.destinataires = { userIds: [], emails: ['ancien@example.test'] };
        });
        const u = await createUser(admin, { is_user: 1, email: 'orga53@example.test' });
        const orga = (await admin.get('/api/users')).data.find((x: any) => x.username === u.username).id;
        const n = smtp.messages.length;
        const r = await admin.put(url('a1'), {
            emails: ['ancien@example.test'],
            organisateur_id: orga,
            jour: '2031-04-14'
        });
        expect(r.data).toMatchObject({ annules: 0 });
        expect(depuis(n)).toHaveLength(1);
    });

    it('date effacée après l’envoi : toujours annulable', async () => {
        const { id, url } = await retro('SAMU-SAS 69');
        vieillir(id, l => {
            l.invites = { a1: '2030-01-01 10:00:00' };
            l.destinataires = { userIds: [], emails: ['ancien@example.test'] };
            delete l.planifiees.a1;
        });
        const n = smtp.messages.length;
        const r = await admin.post(`${url('a1')}/annulation`, {});
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(depuis(n)[0]).toContain(`UID:atelier-${id}-a1@planning-ans`);
    });

    it('sans destinataire connu : annulation refusée avec la marche à suivre', async () => {
        const { id, url } = await retro('SAMU-SAS 67');
        vieillir(id, l => {
            l.invites = { a1: '2030-01-01 10:00:00' };
            l.destinataires = { userIds: [], emails: [] };
        });
        const r = await admin.post(`${url('a1')}/annulation`, {});
        expect(r.status).toBe(400);
        expect(r.data.error).toContain('Replanifier');
    });
});
