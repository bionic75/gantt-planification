import QRCode from 'qrcode';
import { env } from '../../config/env.ts';
import { badRequest, forbidden, HttpError, notFound, unauthorized } from '../../lib/http-error.ts';
import { emailConfig, sendEmail } from '../../lib/mailer.ts';
import { PASSWORD_RULE, passwordStrengthError } from '../../lib/password.ts';
import { rejectRevokedSession } from '../../middlewares/auth.ts';
import { activeSessions, regenerateSession, revokeUserSessions } from '../../state/sessions.ts';
import { MFA_ICONES, RESET_ICONES, mfaCodeEmail, passwordResetLinkEmail } from './auth.emails.ts';
import * as auth from './auth.service.ts';
import {
    clearMfaFailures,
    consumeMfaAttempt,
    MAX_CODE_SENDS,
    mfaAccountLocked,
    recordMfaFailure,
    startMfaPending
} from './mfa-pending.ts';
import * as mfa from './mfa.service.ts';

import type { Request, Response } from 'express';
import type { Profile } from './auth.service.ts';

const tooManyAttempts = () => new HttpError(429, 'Trop de tentatives. Veuillez vous reconnecter.');

/** Essai de code autorisé : compte non bloqué (codes erronés), essais de cette connexion non épuisés */
function assertMfaAttempt(req: Request, userId: number) {
    if (mfaAccountLocked(userId)) {
        throw new HttpError(429, 'Trop de codes erronés pour ce compte. Réessayez dans 15 minutes.');
    }
    if (!consumeMfaAttempt(req)) throw tooManyAttempts();
}

/** Code erroné : compté pour le compte, puis refus */
function wrongCode(userId: number, message = 'Code invalide ou expiré') {
    recordMfaFailure(userId);
    return unauthorized(message);
}

// ---------- Appareil de confiance (dispense de double authentification) ----------

/** Cookie de l'appareil de confiance : jeton aléatoire, seule son empreinte est conservée en base */
const MFA_COOKIE = 'gantt.mfa';

/** Jeton « appareil de confiance » envoyé par le navigateur, ou null */
function deviceTokenOf(req: Request): string | null {
    for (const part of (req.headers.cookie || '').split(';')) {
        const [name, ...value] = part.trim().split('=');
        if (name === MFA_COOKIE) return decodeURIComponent(value.join('='));
    }
    return null;
}

/** Double authentification réussie : appareil de confiance pour la durée de la dispense configurée */
async function trustDevice(req: Request, res: Response, userId: number, frequency: string) {
    const token = await mfa.recordMfaValidation(userId);
    const maxAge = mfa.mfaValidityMs(frequency);
    if (maxAge > 0)
        res.cookie(MFA_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge, path: '/' });
}

const PROFILE_LABELS: Record<string, string> = {
    admin: 'Administrateur',
    expert: 'Expert métier',
    user: 'Utilisateur',
    chef_projet: 'Chef de projet',
    rh: 'RH'
};

// ---------- Ouverture de session ----------

/**
 * Ouvre la session (nouvel identifiant de session : prévient la fixation et efface une connexion MFA en attente)
 * et renvoie le profil de l'utilisateur au client.
 * @param mfaValidated double authentification faite (code ou appareil de confiance) : condition du passage à un profil
 *   qui y est soumis
 */
async function completeLogin(req: Request, res: Response, user: any, profile: Profile, mfaValidated = false) {
    await new Promise((resolve, reject) => req.session.regenerate(err => (err ? reject(err) : resolve(undefined))));
    Object.assign(req.session, {
        mfaValidated,
        userId: user.id,
        username: user.username,
        nom: user.nom,
        prenom: user.prenom,
        activeProfile: profile,
        resourceId: user.resource_id,
        email: user.email,
        loginAt: Date.now(),
        // Mot de passe donné par un administrateur : l'application reste bloquée jusqu'à son remplacement
        mustChangePassword: user.must_change_password === 1
    });

    activeSessions.set(user.id, {
        lastActivity: Date.now(),
        profile,
        username: user.username,
        fullName: `${user.prenom || ''} ${user.nom || ''}`.trim() || user.username,
        profilePhoto: user.profile_photo || null
    });
    console.log(`🟢 Session active pour ${user.username} (userId: ${user.id})`);

    const logId = await auth.recordLogin(user, profile);
    if (logId !== null) req.session.logId = logId;

    const availableApps = await auth.getAvailableApps(user.id).catch(() => [] as string[]);
    const amoaCed = availableApps.includes('deplacements');
    res.json({
        success: true,
        user: {
            id: user.id,
            username: user.username,
            nom: user.nom,
            prenom: user.prenom,
            email: user.email,
            trigramme: user.trigramme || null,
            profilePhoto: user.profile_photo || null,
            activeProfile: profile,
            resourceId: user.resource_id,
            hasReportingAccess: profile === 'admin',
            is_admin: user.is_admin === 1,
            is_super_admin: user.is_admin === 1 && user.is_super_admin === 1,
            is_expert: user.is_expert === 1,
            is_user: user.is_user === 1,
            is_chef_projet: user.is_chef_projet === 1,
            is_rh: user.is_rh === 1,
            astreinte_volontaire: user.astreinte_volontaire === 1,
            astreinte_date_activation: user.astreinte_date_activation || null,
            defaultTab: user.default_tab || 'accueil',
            mustChangePassword: user.must_change_password === 1,
            availableApps,
            amoaCed,
            is_amoa_ced: amoaCed
        }
    });
}

/**
 * Après vérification du mot de passe : demande le MFA si le profil y est soumis et qu'aucune
 * vérification récente n'est valide, sinon ouvre la session.
 * @param [extra] champs supplémentaires de la réponse « MFA requis »
 */
async function loginOrRequireMfa(
    req: Request,
    res: Response,
    user: any,
    profile: Profile,
    extra: Record<string, unknown> = {}
) {
    const config = await mfa.getMfaConfig();
    if (mfa.profileRequiresMfa(config, profile, user.is_admin === 1 && user.is_super_admin === 1)) {
        // Dispense : double authentification récente faite depuis cet appareil (cookie « appareil de confiance »)
        if (await mfa.isMfaStillValid(user.id, config.frequency, deviceTokenOf(req))) {
            return completeLogin(req, res, user, profile, true);
        }
        startMfaPending(req, user.id, profile);
        return res.json({
            mfaRequired: true,
            mfaMethod: mfa.clientMfaMethod(config),
            totpConfigured: await mfa.isTotpConfigured(user.id),
            pendingUserId: user.id,
            ...extra
        });
    }
    await completeLogin(req, res, user, profile);
}

/**
 * Connexion. Sans profil : un compte à profil unique est connecté directement ; pour un compte à plusieurs
 * profils, la réponse { profileRequired, profiles } invite à en choisir un, puis à se reconnecter avec ce profil.
 * Les profils ne sont révélés qu'après vérification du mot de passe.
 */
export async function login(req: Request, res: Response) {
    const { username, password, profile } = req.body;
    if (!username || !password) throw badRequest('Identifiant et mot de passe requis');

    const user = await auth.authenticate(username, password);
    if (!user) throw unauthorized('Identifiants incorrects');
    const profiles = auth.profilesOf(user);
    if (profile) {
        if (!profiles.includes(profile)) throw forbidden('Profil non autorisé');
        return loginOrRequireMfa(req, res, user, profile);
    }
    if (profiles.length === 0) throw forbidden('Aucun profil disponible');
    // Profil choisi par le serveur : rappelé au client si la double authentification est demandée
    if (profiles.length === 1) return loginOrRequireMfa(req, res, user, profiles[0], { profile: profiles[0] });
    res.json({ profileRequired: true, profiles });
}

/** Application mobile : profil choisi automatiquement (admin > expert > user) */
export async function mobileLogin(req: Request, res: Response) {
    const { username, password } = req.body;
    if (!username || !password) throw badRequest('Username et password requis');

    const user = await auth.authenticate(username, password);
    if (!user) throw unauthorized('Identifiants incorrects');
    const profile = auth.profilesOf(user).find(p => p !== 'rh');
    if (!profile) throw forbidden('Aucun profil valide');
    // L'application mobile n'a pas d'écran de changement de mot de passe
    if (user.must_change_password === 1) {
        throw forbidden(
            'Mot de passe à changer : connectez-vous une première fois depuis un ordinateur pour choisir votre mot de passe.'
        );
    }

    await loginOrRequireMfa(req, res, user, profile, { pendingProfile: profile });
}

export async function logout(req: Request, res: Response) {
    const { userId, username } = req.session;
    if (userId) {
        activeSessions.delete(userId);
        console.log(`🔴 Session terminée pour ${username} (userId: ${userId})`);
        auth.recordLogout(userId, username);
    }
    // Réponse après la suppression de la session en base : une requête suivante ne doit plus être authentifiée
    await new Promise(resolve => req.session.destroy(resolve));
    res.json({ success: true });
}

export async function checkSession(req: Request, res: Response) {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({ authenticated: false });
    }
    if (rejectRevokedSession(req, res)) return;
    const { userId } = req.session;
    const userData = await auth.getSessionUserData(userId).catch(err => {
        console.error('Erreur récupération données session:', err);
        return null;
    });
    const availableApps = await auth.getAvailableApps(userId).catch(() => [] as string[]);
    res.json({
        userId,
        username: req.session.username,
        nom: req.session.nom,
        prenom: req.session.prenom,
        email: userData?.email || null,
        activeProfile: req.session.activeProfile,
        resourceId: req.session.resourceId,
        trigramme: userData?.trigramme || null,
        profilePhoto: userData?.profile_photo || null,
        availableApps,
        amoaCed: availableApps.includes('deplacements'),
        is_amoa_ced: availableApps.includes('deplacements'),
        is_admin: userData?.is_admin === 1,
        is_super_admin: userData?.is_admin === 1 && userData?.is_super_admin === 1,
        is_expert: userData?.is_expert === 1,
        is_user: userData?.is_user === 1,
        is_chef_projet: userData?.is_chef_projet === 1,
        is_rh: userData?.is_rh === 1,
        astreinte_volontaire: userData?.astreinte_volontaire === 1,
        astreinte_date_activation: userData?.astreinte_date_activation || null,
        // Onglet ouvert à la connexion (fenêtre « Mon profil »)
        defaultTab: userData?.default_tab || 'accueil',
        mustChangePassword: !!req.session.mustChangePassword
    });
}

/** Changer de profil sans se déconnecter */
export async function switchProfile(req: Request, res: Response) {
    const { profile } = req.body;
    const userId = req.session.userId as number;
    const profiles = await auth.getUserProfiles(userId);
    if (!profiles) throw new HttpError(500, 'Utilisateur introuvable');
    if (!profiles.includes(profile)) throw forbidden('Profil non autorisé');

    // Profil soumis à la double authentification : elle doit avoir été faite pour cette session, ou depuis cet appareil
    const config = await mfa.getMfaConfig();
    if (mfa.profileRequiresMfa(config, profile, await mfa.isSuperAdmin(userId)) && !req.session.mfaValidated) {
        if (!(await mfa.isMfaStillValid(userId, config.frequency, deviceTokenOf(req)))) {
            throw forbidden(
                `Le profil « ${PROFILE_LABELS[profile] || profile} » demande la double authentification : déconnectez-vous puis reconnectez-vous en choisissant ce profil.`
            );
        }
        req.session.mfaValidated = true;
    }
    // Changement de droits : nouvel identifiant de session
    await regenerateSession(req);
    req.session.activeProfile = profile;
    const tracked = activeSessions.get(userId);
    if (tracked) tracked.profile = profile;
    console.log(`🔄 ${req.session.username} a switché vers le profil: ${profile}`);
    res.json({ success: true, activeProfile: profile });
}

// ---------- Mot de passe oublié ----------

const RESET_REQUESTED_MESSAGE =
    "Si un compte actif correspond à cet identifiant, un email contenant un lien de réinitialisation vient d'être envoyé à l'adresse associée. Le lien est valable 1 heure. Sans email reçu, contactez un administrateur.";
const INVALID_RESET_LINK = 'Lien de réinitialisation invalide ou expiré. Faites une nouvelle demande.';

/**
 * Envoie un lien de réinitialisation à usage unique. Le mot de passe actuel n'est pas modifié.
 * La réponse est identique que le compte existe ou non (pas de divulgation des identifiants),
 * et l'email est envoyé après la réponse (temps de réponse indépendant du compte).
 */
export async function forgotPassword(req: Request, res: Response) {
    const { username } = req.body;
    if (!username || typeof username !== 'string') throw badRequest('Identifiant requis');

    const reset = await auth.createPasswordResetToken(username);
    res.json({ success: true, message: RESET_REQUESTED_MESSAGE });
    if (!reset) return;

    const { user, token } = reset;
    // Jamais l'en-tête Host (contrôlable par le client) : APP_URL est obligatoire en production
    const link = `${env.APP_URL || `${req.protocol}://${req.get('host')}`}/?reset_token=${token}`;
    sendEmail(
        user.email,
        'Réinitialisation de votre mot de passe',
        passwordResetLinkEmail({ prenom: user.prenom, nom: user.nom, username: user.username, link }),
        RESET_ICONES
    ).catch(err => console.error(`Erreur envoi lien de réinitialisation (userId ${user.id}):`, err.message));
}

/** Vérifie un lien avant d'afficher le formulaire de nouveau mot de passe */
export async function checkResetToken(req: Request, res: Response) {
    if (!(await auth.findValidResetToken(req.body.token))) throw badRequest(INVALID_RESET_LINK);
    res.json({ valid: true, passwordRule: PASSWORD_RULE });
}

/** Définit le nouveau mot de passe à partir d'un lien valide ; les sessions ouvertes du compte sont fermées */
export async function resetPassword(req: Request, res: Response) {
    const { token, newPassword } = req.body;
    const reset = await auth.findValidResetToken(token);
    if (!reset) throw badRequest(INVALID_RESET_LINK);

    const weakness = passwordStrengthError(newPassword);
    if (weakness) throw badRequest(weakness);
    if (!(await auth.applyPasswordReset(reset, newPassword))) throw badRequest(INVALID_RESET_LINK);

    await revokeUserSessions(reset.user.id);
    res.json({ success: true, message: 'Mot de passe modifié. Vous pouvez vous connecter.' });
}

// ---------- MFA : administration ----------

export async function getMfaConfig(req: Request, res: Response) {
    res.json({ config: (await mfa.getMfaConfig()) || {} });
}

export async function saveMfaConfig(req: Request, res: Response) {
    await mfa.saveMfaConfig(req.body.config);
    console.log('🔐 Configuration MFA sauvegardée:', req.body.config);
    res.json({ success: true });
}

export async function resetUserTotp(req: Request, res: Response) {
    await mfa.resetUserMfa(req.params.userId);
    console.log(`🔐 TOTP réinitialisé pour userId: ${req.params.userId}`);
    res.json({ success: true });
}

export async function resetAllMfa(req: Request, res: Response) {
    await mfa.resetAllMfa();
    console.log('🔐 MFA réinitialisé pour tous les utilisateurs');
    res.json({ success: true });
}

// ---------- MFA : vérification (connexion en attente, voir mfa-pending.ts) ----------

const pendingOf = (req: Request) => req.mfaPending as NonNullable<Request['mfaPending']>;

export async function sendMfaCode(req: Request, res: Response) {
    const pending = pendingOf(req);
    if (pending.codeSends >= MAX_CODE_SENDS) {
        throw new HttpError(429, 'Trop de demandes de code. Veuillez vous reconnecter.');
    }
    pending.codeSends++;

    const user = await auth.getUserContact(pending.userId);
    if (!user || !user.email) throw badRequest('Utilisateur sans email');
    if (!emailConfig.user || !emailConfig.password) {
        throw new HttpError(
            500,
            'Configuration SMTP non renseignée dans Administration → Configuration Email. Veuillez utiliser le code TOTP (QR code) à la place.'
        );
    }

    const code = await mfa.createEmailCode(pending.userId);
    try {
        await sendEmail(
            user.email,
            '🔐 Code de vérification - Planning ANS',
            mfaCodeEmail({ prenom: user.prenom, code }),
            MFA_ICONES
        );
    } catch (error: any) {
        console.error('Erreur envoi code MFA:', error);
        let msg = error.message;
        if (error.code === 'ETIMEDOUT' || msg.includes('timeout')) {
            msg = `Impossible de joindre le serveur SMTP (${emailConfig.host}:${emailConfig.port}). Vérifiez la configuration email dans Administration, ou utilisez le code TOTP (QR code) à la place.`;
        } else if (error.code === 'EAUTH' || msg.includes('auth')) {
            msg = `Authentification SMTP échouée. Vérifiez l'email et le mot de passe dans Administration → Configuration Email.`;
        }
        throw new HttpError(500, msg);
    }
    console.log(`🔐 Code MFA envoyé à ${user.email}`);
    res.json({ success: true });
}

/** Valide un code email ou TOTP et ouvre la session */
export async function verifyMfa(req: Request, res: Response) {
    const { userId, profile } = pendingOf(req);
    const code = String(req.body.code || '');
    assertMfaAttempt(req, userId);

    // Seules les méthodes de la configuration sont acceptées
    const config = await mfa.getMfaConfig();
    const methods = mfa.allowedMethods(config);
    let valid = methods.email && (await mfa.consumeEmailCode(userId, code));
    if (!valid && methods.totp) {
        const secret = await mfa.getTotpSecret(userId);
        valid = !!secret && mfa.verifyTotp(userId, secret, code);
    }
    if (!valid) throw wrongCode(userId);
    clearMfaFailures(userId);

    await trustDevice(req, res, userId, config.frequency);
    await completeLogin(req, res, await auth.getUserForLogin(userId), profile, true);
}

export async function totpStatus(req: Request, res: Response) {
    res.json({ configured: await mfa.isTotpConfigured(pendingOf(req).userId) });
}

/**
 * Enregistrement d'une application d'authentification autorisé ? Méthode « email » : jamais ; « au choix » : après un
 * code email validé pendant cette connexion (preuve de l'accès à la boîte du compte) ; « application » seule : premier
 * enregistrement sur le seul mot de passe (aucun autre facteur disponible).
 */
async function assertTotpEnrolmentAllowed(pending: NonNullable<Request['mfaPending']>) {
    const methods = mfa.allowedMethods(await mfa.getMfaConfig());
    if (!methods.totp) {
        throw forbidden(
            "La double authentification se fait par code email : l'application d'authentification n'est pas utilisée."
        );
    }
    if (methods.email && !pending.emailVerified) {
        throw forbidden(
            "Saisissez d'abord le code reçu par email pour enregistrer une application d'authentification."
        );
    }
}

/**
 * Méthode « au choix », application non encore enregistrée : le code reçu par email autorise son enregistrement
 * (la connexion reste en attente jusqu'à la confirmation de l'application)
 */
export async function unlockTotp(req: Request, res: Response) {
    const pending = pendingOf(req);
    const methods = mfa.allowedMethods(await mfa.getMfaConfig());
    if (!methods.email || !methods.totp)
        throw forbidden('Étape non prévue par la configuration de la double authentification');
    if (await mfa.isTotpConfigured(pending.userId)) {
        throw forbidden('TOTP déjà configuré. Contactez un administrateur pour le réinitialiser.');
    }
    assertMfaAttempt(req, pending.userId);
    if (!(await mfa.consumeEmailCode(pending.userId, String(req.body.code || '')))) {
        throw wrongCode(pending.userId);
    }
    clearMfaFailures(pending.userId);
    pending.emailVerified = true;
    res.json({ success: true });
}

/** Génère un secret TOTP (gardé en session jusqu'à confirmation) et son QR code */
export async function setupTotp(req: Request, res: Response) {
    const pending = pendingOf(req);
    await assertTotpEnrolmentAllowed(pending);
    // Un TOTP déjà configuré ne peut être remplacé qu'après réinitialisation par un administrateur
    if (await mfa.isTotpConfigured(pending.userId)) {
        throw forbidden('TOTP déjà configuré. Contactez un administrateur pour le réinitialiser.');
    }
    const user = await auth.getUserForLogin(pending.userId);
    if (!user) throw notFound('Utilisateur non trouvé');

    const secret = mfa.generateTotpSecret();
    pending.totpSecret = secret;
    res.json({ secret, qrCode: await QRCode.toDataURL(mfa.otpauthUrl(user.username, secret)) });
}

/** Confirme la configuration TOTP par un premier code et ouvre la session */
export async function confirmTotp(req: Request, res: Response) {
    const pending = pendingOf(req);
    const { userId, profile, totpSecret: secret } = pending;
    const code = String(req.body.code || '');

    await assertTotpEnrolmentAllowed(pending);
    if (!secret) throw badRequest('Aucune configuration TOTP en cours.');
    assertMfaAttempt(req, userId);
    if (!mfa.verifyTotp(userId, secret, code)) throw wrongCode(userId, 'Code invalide');
    clearMfaFailures(userId);

    await mfa.saveTotpSecret(userId, secret);
    await trustDevice(req, res, userId, (await mfa.getMfaConfig()).frequency);
    console.log(`🔐 TOTP configuré pour l'utilisateur ${userId}`);
    await completeLogin(req, res, await auth.getUserForLogin(userId), profile, true);
}
