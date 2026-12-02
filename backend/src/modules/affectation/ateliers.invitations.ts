// Ateliers métier : invitation à un atelier (courriel et calendrier), replanification et annulation du rendez-vous.
// Le détail de l'envoi en cours est conservé par jalon dans lignes.envois ; lignes.invites garde sa date.
import crypto from 'crypto';
import { prisma } from '../../db/prisma.ts';
import { idParam, sqlTimestamp } from '../../db/values.ts';
import { isEmail } from '../../lib/email.ts';
import { badRequest, notFound } from '../../lib/http-error.ts';
import { emailConfig, sendEmail } from '../../lib/mailer.ts';
import { computeRetroplanning, isValidDate } from './ateliers.calc.ts';
import {
    atelierFullName,
    atelierMailSubject,
    cleanTeamsLink,
    esc,
    estInvite,
    frDate,
    inviteIcs,
    mailOnBehalfHtml,
    mailSignatureHtml,
    parseJson,
    plusHour,
    RAPPEL_OPTIONS_TEAMS,
    toInput,
    validTime
} from './ateliers.service.ts';

/** Façon de replanifier un rendez-vous déjà envoyé */
export type ModeReplanification =
    /** Même rendez-vous mis à jour (un seul courriel) ; annulation aux destinataires retirés */
    | 'mise_a_jour'
    /** Nouveau rendez-vous, puis annulation de l'ancien à tous ses destinataires */
    | 'annulation';

export const MODE_REPLANIFICATION = 'mise_a_jour' as ModeReplanification;

export interface Personne {
    name: string;
    email: string | null;
}

/** Invitation en cours d'un jalon */
export interface Envoi {
    uid: string;
    sequence: number;
    organisateur_id: number | null;
    organisateur: Personne;
    /** Saisie d'origine (comptes et adresses libres), reprise par la fenêtre */
    userIds: number[];
    emails: string[];
    /** Adresses réellement destinataires : celles à prévenir d'une annulation */
    to: string[];
    teams: string;
    jour: string;
    heure: string | null;
    heure_fin: string | null;
    subject: string;
    message: string;
    sent_at: string;
    /** Organisateur mis en copie à l'envoi (absent : envoi antérieur, ou organisateur parmi les destinataires) */
    copie?: string | null;
}

const nouvelUid = (retroId: number, ligne: string) => `atelier-${retroId}-${ligne}-${crypto.randomUUID()}@planning-ans`;

/**
 * Identifiant et séquence du rendez-vous replanifié, et adresses auxquelles annuler l'ancien
 */
export function planReplanification(
    mode: ModeReplanification,
    ancien: Pick<Envoi, 'uid' | 'sequence' | 'to'>,
    nouveaux: string[],
    uid: string
) {
    if (mode === 'annulation') return { uid, sequence: 0, annules: ancien.to };
    const gardes = new Set(nouveaux.map(a => a.toLowerCase()));
    return {
        uid: ancien.uid,
        sequence: ancien.sequence + 1,
        annules: ancien.to.filter(a => !gardes.has(a.toLowerCase()))
    };
}

/** Comptes actifs et adresses libres → adresses distinctes (casse ignorée) */
async function adresses(userIds: unknown, emails: unknown) {
    const ids = (Array.isArray(userIds) ? userIds : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    const users = ids.length
        ? await prisma.user.findMany({ where: { id: { in: ids }, actif: 1 }, select: { email: true } })
        : [];
    const invalid: string[] = [];
    const extra = (Array.isArray(emails) ? emails : [])
        .map(e => String(e || '').trim())
        .filter(Boolean)
        .filter(e => (isEmail(e) ? true : (invalid.push(e), false)));
    if (invalid.length) throw badRequest(`Adresse(s) e-mail invalide(s) : ${invalid.join(', ')}`);
    const to = [
        ...new Map(
            [...users.map(u => u.email), ...extra].filter((e): e is string => isEmail(e)).map(e => [e.toLowerCase(), e])
        ).values()
    ];
    return { userIds: ids, emails: extra, to };
}

/** Adresse à mettre en copie : celle de l'organisateur, s'il n'est pas déjà destinataire */
const copieOrganisateur = ({ organisateur, to }: Pick<Envoi, 'organisateur' | 'to'>) => {
    const a = organisateur.email;
    return a && isEmail(a) && !to.some(d => d.toLowerCase() === a.toLowerCase()) ? a : null;
};

/** Toutes les adresses ayant reçu un rendez-vous : destinataires et organisateur en copie */
const audience = (e: Pick<Envoi, 'to' | 'copie'>) => (e.copie ? [...e.to, e.copie] : e.to);

/** Jalons dont un courriel est en cours d'envoi (un seul processus serveur) */
const enCours = new Set<string>();

/**
 * Une seule opération à la fois par jalon : deux envois simultanés créeraient un rendez-vous que l'application ne
 * pourrait plus annuler
 */
async function seul<T>(id: unknown, ligne: string, action: () => Promise<T>) {
    const cle = `${idParam(id)}:${ligne}`;
    if (enCours.has(cle)) throw badRequest('Un envoi est déjà en cours pour ce jalon');
    enCours.add(cle);
    try {
        return await action();
    } finally {
        enCours.delete(cle);
    }
}

/** Rétroplanning et jalon calculé */
async function charger(id: unknown, ligne: string) {
    const row = await prisma.atelierRetroplanning.findUnique({ where: { id: idParam(id) } });
    if (!row) throw notFound('Rétroplanning introuvable');
    const lignes = parseJson(row.lignes);
    const { rows } = computeRetroplanning(await toInput({ ...row, lignes }));
    const j = rows.find(r => r.key === ligne);
    if (!j) throw notFound('Jalon introuvable');
    return { row, lignes, j };
}
type Contexte = Awaited<ReturnType<typeof charger>>;

/**
 * Invitation en cours. Envoyée par une version antérieure (date d'envoi seule) : identifiant reconstitué, date et heure
 * du jalon, destinataires retenus pour le SAMU.
 */
async function envoiEnCours({ row, lignes, j }: Contexte, ligne: string, moi: Personne): Promise<Envoi> {
    if (!estInvite(lignes, ligne)) throw badRequest('Aucune invitation en cours pour ce jalon');
    if (lignes.envois?.[ligne]) return lignes.envois[ligne];
    const heure = validTime(lignes.heures?.[ligne]) ? lignes.heures[ligne] : null;
    return {
        uid: `atelier-${row.id}-${ligne}@planning-ans`,
        sequence: 0,
        organisateur_id: null,
        organisateur: moi,
        ...(await adresses(lignes.destinataires?.userIds, lignes.destinataires?.emails)),
        teams: lignes.teams || '',
        // Date effacée depuis l'envoi : le rendez-vous se retrouve par son identifiant
        jour: j.planifiee || j.proposee || '',
        heure,
        heure_fin: heure ? plusHour(heure) : null,
        subject: atelierMailSubject(row.samu_name, ligne, j.jalon, j.contenu),
        message: '',
        sent_at: lignes.invites[ligne]
    };
}

/** Nouvel envoi d'après la fenêtre : organisateur, destinataires, lien Teams, horaire, objet, message */
async function saisie(
    { row, j }: Contexte,
    ligne: string,
    body: any,
    moi: Personne,
    jour: string,
    heure: string | null
): Promise<Omit<Envoi, 'uid' | 'sequence' | 'sent_at' | 'copie'>> {
    const destinataires = await adresses(body.userIds, body.emails);
    if (!destinataires.to.length) throw badRequest('Choisissez au moins un destinataire');
    const teams = cleanTeamsLink(body.teams);
    if (String(body.teams || '').trim() && !teams) throw badRequest('Le lien Teams doit être une adresse https valide');
    // Organisateur : l'identité choisie dans la fenêtre, à défaut la personne connectée
    const orgId = Number(body.organisateur_id) > 0 ? Number(body.organisateur_id) : null;
    const orgUser = orgId
        ? await prisma.user.findUnique({ where: { id: orgId }, select: { nom: true, prenom: true, email: true } })
        : null;
    return {
        organisateur_id: orgUser ? orgId : null,
        organisateur: orgUser
            ? { name: `${orgUser.prenom || ''} ${(orgUser.nom || '').toUpperCase()}`.trim(), email: orgUser.email }
            : moi,
        ...destinataires,
        teams,
        jour,
        heure,
        heure_fin: heure
            ? validTime(body.heure_fin) && body.heure_fin > heure
                ? body.heure_fin
                : plusHour(heure)
            : null,
        subject: String(body.subject || '').trim() || atelierMailSubject(row.samu_name, ligne, j.jalon, j.contenu),
        message: String(body.message || '').trim()
    };
}

/** Courriel avec sa partie calendrier : invitation, mise à jour ou annulation */
async function courriel(
    { row, j }: Contexte,
    ligne: string,
    e: Envoi,
    to: string[],
    type: 'invitation' | 'mise_a_jour' | 'annulation',
    mot = e.message,
    copie: string | null = null
) {
    const annulation = type === 'annulation';
    const method = annulation ? 'CANCEL' : 'REQUEST';
    const { organisateur: org, teams } = e;
    const replyTo = org.email && isEmail(org.email) ? org.email : undefined;
    const horaire = e.heure ? ` de ${e.heure} à ${e.heure_fin}` : '';
    const subject = annulation ? `Annulé : ${e.subject}` : e.subject;
    const annonce = {
        invitation: '',
        mise_a_jour: 'Ce rendez-vous a été modifié.',
        annulation: 'Ce rendez-vous est annulé.'
    }[type];
    const description = [
        annonce,
        `${row.samu_name} — ${j.jalon}`,
        j.contenu,
        mot,
        !annulation && teams ? `Rejoindre la réunion Microsoft Teams : ${teams}` : '',
        !annulation && teams ? RAPPEL_OPTIONS_TEAMS : ''
    ]
        .filter(Boolean)
        .join('\n\n');
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:640px;">
        ${mailOnBehalfHtml(org.name)}
        ${annonce ? `<p style="margin:0 0 10px;font-weight:700;color:${annulation ? '#b3261e' : '#b26a00'};">${annonce}</p>` : ''}
        <h2 style="color:#1d70b7;margin:0 0 8px;">${esc(atelierFullName(ligne, j.jalon, j.contenu))} — ${esc(row.samu_name)}</h2>
        <p style="margin:0 0 6px;"><strong>${esc(frDate(e.jour))}${esc(horaire)}</strong></p>
        <p style="margin:0 0 12px;">${esc(j.contenu)}</p>
        ${mot ? `<p>${esc(mot).replace(/\n/g, '<br>')}</p>` : ''}
        ${!annulation && teams ? `<p style="margin:16px 0;"><a href="${esc(teams)}" style="background:#464eb8;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;">Rejoindre la réunion Teams</a></p><p style="font-size:12px;color:#666;">Lien : ${esc(teams)}</p><p style="font-size:12px;color:#666;">${esc(RAPPEL_OPTIONS_TEAMS)}</p>` : ''}
        <p style="font-size:12px;color:#666;margin-top:14px;">${annulation ? 'Le fichier (.ics) joint retire cet atelier de votre agenda.' : "L'invitation (.ics) jointe ajoute cet atelier à votre agenda."}</p>
        ${mailSignatureHtml(org.name)}
    </div>`;
    const ics = inviteIcs({
        uid: e.uid,
        summary: subject,
        description,
        day: e.jour,
        start: e.heure,
        end: e.heure_fin,
        teams: annulation ? '' : teams,
        // Organisateur = adresse d'envoi (comme l'expéditeur du mail) : le client de messagerie affiche alors les boutons Accepter / Refuser
        organizer: { name: org.name, email: emailConfig.user || replyTo || '' },
        attendees: copie ? [...to, copie] : to,
        method,
        sequence: e.sequence
    });
    // Partie text/calendar que Outlook et Gmail reconnaissent, avec le fichier .ics en pièce jointe
    await sendEmail(to.join(', '), subject, html, [], {
        cc: copie || undefined,
        replyTo,
        fromName: org.name,
        icalEvent: {
            method,
            content: ics,
            filename: `${annulation ? 'Annulation' : 'Invitation'}_${row.samu_name.replace(/\W+/g, '_')}_${ligne}.ics`
        }
    });
}

/** Inscrit (ou efface) l'envoi d'un jalon, sur les données relues après l'envoi des courriels */
async function inscrire(id: number, ligne: string, envoi: Envoi | null) {
    const row = await prisma.atelierRetroplanning.findUnique({ where: { id } });
    if (!row) return;
    const lignes = parseJson(row.lignes);
    const invites = { ...(lignes.invites || {}) };
    const envois = { ...(lignes.envois || {}) };
    if (envoi) {
        invites[ligne] = envoi.sent_at;
        envois[ligne] = envoi;
        lignes.planifiees = { ...(lignes.planifiees || {}), [ligne]: envoi.jour };
        lignes.heures = { ...(lignes.heures || {}) };
        if (envoi.heure) lignes.heures[ligne] = envoi.heure;
        else delete lignes.heures[ligne];
        // Lien Teams et destinataires proposés pour les autres ateliers de ce SAMU
        if (envoi.teams) lignes.teams = envoi.teams;
        lignes.destinataires = { userIds: envoi.userIds, emails: envoi.emails };
    } else {
        delete invites[ligne];
        delete envois[ligne];
    }
    await prisma.atelierRetroplanning.update({
        where: { id },
        data: { lignes: JSON.stringify({ ...lignes, invites, envois }), updated_at: sqlTimestamp() }
    });
}

/**
 * Envoie l'invitation à un atelier planifié (e-mail + .ics avec le lien Teams) et inscrit l'envoi sur le jalon
 * @param ligne clé du jalon
 */
async function envoyerJalon(id: unknown, ligne: string, body: any, moi: Personne) {
    const ctx = await charger(id, ligne);
    const { row, lignes, j } = ctx;
    if (!j.planifiee) throw badRequest("Renseignez d'abord la date réellement planifiée de ce jalon");
    if (estInvite(lignes, ligne))
        throw badRequest('Une invitation est déjà envoyée pour ce jalon : replanifiez-la ou annulez-la');
    const heure = validTime(lignes.heures?.[ligne]) ? lignes.heures[ligne] : null;
    const nouveau = await saisie(ctx, ligne, body, moi, j.planifiee, heure);
    const envoi: Envoi = {
        ...nouveau,
        copie: copieOrganisateur(nouveau),
        uid: nouvelUid(row.id, ligne),
        sequence: 0,
        sent_at: sqlTimestamp()
    };
    await courriel(ctx, ligne, envoi, envoi.to, 'invitation', envoi.message, envoi.copie);
    await inscrire(row.id, ligne, envoi);
    return { sent: envoi.to.length, samu_name: row.samu_name, jalon: j.jalon };
}

/**
 * Replanifie un rendez-vous envoyé : nouvelle invitation, puis annulation aux adresses qui ne le gardent pas. Si la
 * première échoue, rien ne change ; si la seconde échoue, les adresses à prévenir sont renvoyées.
 */
async function replanifierJalon(id: unknown, ligne: string, body: any, moi: Personne) {
    const ctx = await charger(id, ligne);
    const { row, j } = ctx;
    const ancien = await envoiEnCours(ctx, ligne, moi);
    const jour = String(body.jour || '');
    if (!isValidDate(jour)) throw badRequest('Renseignez la date du rendez-vous');
    const heure = String(body.heure || '');
    if (heure && !validTime(heure)) throw badRequest('Heure de début invalide');
    if (heure && body.heure_fin && !(validTime(body.heure_fin) && body.heure_fin > heure))
        throw badRequest('L’heure de fin doit suivre l’heure de début');
    const nouveau = await saisie(ctx, ligne, body, moi, jour, heure || null);
    const copie = copieOrganisateur(nouveau);
    const plan = planReplanification(
        MODE_REPLANIFICATION,
        { ...ancien, to: audience(ancien) },
        audience({ to: nouveau.to, copie }),
        nouvelUid(row.id, ligne)
    );
    const envoi: Envoi = { ...nouveau, copie, uid: plan.uid, sequence: plan.sequence, sent_at: sqlTimestamp() };
    const type = plan.uid === ancien.uid ? 'mise_a_jour' : 'invitation';
    await courriel(ctx, ligne, envoi, envoi.to, type, envoi.message, copie);
    await inscrire(row.id, ligne, envoi);
    let nonPrevenus: string[] = [];
    if (plan.annules.length) {
        try {
            const annule = { ...ancien, sequence: ancien.sequence + 1 };
            await courriel(ctx, ligne, annule, plan.annules, 'annulation', '');
        } catch (e) {
            console.error('Annulation non envoyée :', (e as Error).message);
            nonPrevenus = plan.annules;
        }
    }
    return {
        sent: envoi.to.length,
        annules: plan.annules.length - nonPrevenus.length,
        nonPrevenus,
        samu_name: row.samu_name,
        jalon: j.jalon
    };
}

/** Annule le rendez-vous auprès de ses destinataires ; la date planifiée est conservée et redevient modifiable */
async function annulerJalon(id: unknown, ligne: string, body: any, moi: Personne) {
    const ctx = await charger(id, ligne);
    const { row, j } = ctx;
    const ancien = await envoiEnCours(ctx, ligne, moi);
    if (!ancien.to.length || !ancien.jour)
        throw badRequest(
            'Aucun destinataire connu pour cette invitation : utilisez « Replanifier » pour les saisir, puis annulez'
        );
    const annule = { ...ancien, sequence: ancien.sequence + 1 };
    const mot = String(body.message || '').trim();
    // Invitation d'avant le suivi des envois : son organisateur est inconnu, personne n'est mis en copie
    const copie = ctx.lignes.envois?.[ligne] ? copieOrganisateur(ancien) : null;
    await courriel(ctx, ligne, annule, ancien.to, 'annulation', mot, copie);
    await inscrire(row.id, ligne, null);
    return { sent: ancien.to.length, samu_name: row.samu_name, jalon: j.jalon };
}

/** Opérations ouvertes aux routes, une à la fois par jalon */
const exclusive =
    <T>(action: (id: unknown, ligne: string, body: any, moi: Personne) => Promise<T>) =>
    (id: unknown, ligne: string, body: any, moi: Personne) =>
        seul(id, ligne, () => action(id, ligne, body, moi));

export const envoyer = exclusive(envoyerJalon);
export const replanifier = exclusive(replanifierJalon);
export const annuler = exclusive(annulerJalon);
