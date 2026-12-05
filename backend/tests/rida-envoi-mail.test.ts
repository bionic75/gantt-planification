// RIDA, envoi des mails aux chefs de projet : mise en file (SMTP simulé), destinataires multiples, contenu recalculé
// par le serveur, adresses validées, propositions de destinataires parmi les comptes
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import { startSmtpSink } from './helpers/smtp-sink.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import type { SmtpSink } from './helpers/smtp-sink.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let smtp: SmtpSink;
let admin: Client;
let simple: Client;
let chef: { id: number; email: string; prenom: string; nom: string };
let ridaA: number;
let ridaVide: number;

beforeAll(async () => {
    smtp = await startSmtpSink();
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    const compte = await createUser(admin, { is_user: 1 });
    simple = await loginAs(server, compte, 'user');
    await accesRida(admin, true, compte.id);
    chef = (await createUser(admin, { is_user: 1 })) as typeof chef;
    ridaA = (await admin.post('/api/rida', { nom: '49_Angers', chef_projet_id: chef.id })).data.id;
    ridaVide = (await admin.post('/api/rida', { nom: 'SANS_LIGNE', chef_projet_id: chef.id })).data.id;
    await admin.post(`/api/rida/${ridaA}/lignes`, {
        description: 'Ligne à diffuser',
        diffusable: true,
        statut: 'En cours',
        notes_internes_ans: 'SECRET-ANS'
    });
});
afterAll(async () => {
    await server?.stop();
    await smtp?.stop();
});

const envoyer = (corps: object) => simple.post('/api/rida/export/mail/envoyer', { rida_ids: [ridaA], ...corps });
const configurer = () =>
    admin.post('/api/email-config', {
        host: '127.0.0.1',
        port: smtp.port,
        secure: false,
        user: 'robot@example.test',
        password: 'x'
    });
const motif = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('envoi des mails RIDA', () => {
    it('refusé tant que la messagerie n’est pas configurée', async () => {
        const r = await envoyer({});
        expect(r.status).toBe(500);
    });

    it('un mail par chef de projet, au chef par défaut ; contenu du serveur, notes internes absentes', async () => {
        await configurer();
        const r = await envoyer({});
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data).toMatchObject({ success: true, enqueued: 1, destinataires: [chef.email], sansDestinataire: [] });
        const mail = await smtp.waitFor(new RegExp(`To: ${motif(chef.email)}[\\s\\S]*Ligne à diffuser`), 15000);
        expect(mail).toContain('RIDA 49_Angers');
        expect(mail).not.toContain('SECRET-ANS');
        const suivi = (await admin.get(`/api/email-queue/status/${r.data.batchId}`)).data;
        expect(suivi.total).toBe(1);
    });

    it('plusieurs destinataires, comptes ou adresses extérieures : un seul mail adressé à tous', async () => {
        const r = await envoyer({ destinataires: [chef.email, 'externe@exemple.fr', chef.email] });
        expect(r.data).toMatchObject({ enqueued: 1, destinataires: [chef.email, 'externe@exemple.fr'] });
        await smtp.waitFor(new RegExp(`To: [^\\r\\n]*externe@exemple\\.fr`), 15000);
    });

    it('adresse invalide, liste trop longue, rien à envoyer : refusés', async () => {
        expect((await envoyer({ destinataires: ['pas-une-adresse'] })).status).toBe(400);
        const trop = Array.from({ length: 21 }, (_, i) => `x${i}@exemple.fr`);
        expect((await envoyer({ destinataires: trop })).status).toBe(400);
        expect((await envoyer({ destinataires: 'a@b.fr' })).status).toBe(400);
        const vide = await simple.post('/api/rida/export/mail/envoyer', { rida_ids: [ridaVide] });
        expect(vide.status).toBe(400);
        expect((await simple.post('/api/rida/export/mail/envoyer', { rida_ids: [] })).status).toBe(400);
    });

    it('propositions de destinataires : début du nom ou de l’adresse, au moins 2 lettres', async () => {
        const debut = chef.nom.slice(0, 3);
        const r = (await simple.get(`/api/rida/destinataires?q=${encodeURIComponent(debut)}`)).data as any[];
        expect(r.some(u => u.email === chef.email)).toBe(true);
        expect((await simple.get('/api/rida/destinataires?q=a')).data).toEqual([]);
        expect((await simple.get('/api/rida/destinataires')).data).toEqual([]);
    });
});
