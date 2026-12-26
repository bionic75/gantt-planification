// Double authentification : configuration, codes par email, TOTP (RFC 6238)
import crypto from 'crypto';
import { prisma } from '../../db/prisma.ts';
import { idParam, sqlTimestamp } from '../../db/values.ts';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Durée de validité d'une vérification MFA selon la fréquence configurée */
const MFA_VALIDITY_MS = { always: 0, daily: DAY_MS, weekly: 7 * DAY_MS, monthly: 30 * DAY_MS };

// ---------- Configuration ----------

/** @returns configuration MFA (ou null si jamais enregistrée) */
export async function getMfaConfig(): Promise<any> {
    const row = await prisma.setting.findUnique({ where: { key: 'mfa_config' } });
    return row ? JSON.parse(row.value) : null;
}

export async function saveMfaConfig(config: unknown) {
    const value = JSON.stringify(config) ?? 'null';
    await prisma.setting.upsert({
        where: { key: 'mfa_config' },
        update: { value },
        create: { key: 'mfa_config', value }
    });
}

/**
 * Le profil est-il soumis au MFA ? Chaque profil a sa case ; le profil RH n'est soumis que si la sienne est cochée.
 * @param superAdmin l'utilisateur est super administrateur (profil « admin ») : choix propre, sinon il suit « Administrateurs »
 */
export function profileRequiresMfa(config: any, profile: string, superAdmin = false) {
    if (!config || !config.enabled) return false;
    if (profile === 'admin')
        return !!(superAdmin ? (config.profileSuperAdmin ?? config.profileAdmin) : config.profileAdmin);
    if (profile === 'expert') return !!config.profileExpert;
    if (profile === 'user') return !!config.profileUser;
    // Chef de projet : choix propre ; sans choix enregistré (configuration antérieure), il suit « Utilisateurs »
    if (profile === 'chef_projet') return !!(config.profileChefProjet ?? config.profileUser);
    if (profile === 'rh') return !!config.profileRH;
    return false;
}

/** L'utilisateur est-il super administrateur ? */
export async function isSuperAdmin(userId: number) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { is_admin: true, is_super_admin: true } });
    return u?.is_admin === 1 && u?.is_super_admin === 1;
}

/** Méthode proposée au client : 'email', 'totp' ou 'choice' */
export const clientMfaMethod = (config: any) => (config.method === 'both' ? 'choice' : config.method);

/** Méthodes acceptées par la configuration (« email » par défaut, comme l'écran d'administration) */
export function allowedMethods(config: any) {
    const method = config?.method || 'email';
    return { email: method === 'email' || method === 'both', totp: method === 'totp' || method === 'both', method };
}

// ---------- Validations (appareil de confiance) ----------

/** Durée de la dispense de double authentification (0 : à chaque connexion) */
export const mfaValidityMs = (frequency: string) =>
    MFA_VALIDITY_MS[frequency as keyof typeof MFA_VALIDITY_MS] ?? DAY_MS;

const deviceHash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Une vérification MFA récente faite depuis cet appareil (jeton du cookie « appareil de confiance ») dispense-t-elle
 * d'en demander une nouvelle ? Sans jeton, ou jeton d'un autre compte : non.
 */
export async function isMfaStillValid(userId: number, frequency: string, deviceToken: string | null) {
    if (!deviceToken) return false;
    const row = await prisma.mfaValidation.findFirst({
        where: { user_id: userId, device_hash: deviceHash(deviceToken) },
        orderBy: { validated_at: 'desc' },
        select: { validated_at: true }
    });
    if (!row || !row.validated_at) return false;
    // validated_at : « AAAA-MM-JJ HH:MM:SS » en UTC
    return Date.now() - new Date(`${row.validated_at.replace(' ', 'T')}Z`).getTime() < mfaValidityMs(frequency);
}

/**
 * Enregistre une vérification réussie ; renvoie le jeton de l'appareil, à déposer dans le cookie « appareil de
 * confiance » (seule son empreinte est conservée en base)
 */
export async function recordMfaValidation(userId: number) {
    const token = crypto.randomBytes(32).toString('base64url');
    await prisma.mfaValidation.create({
        data: { user_id: userId, validated_at: sqlTimestamp(), device_hash: deviceHash(token) }
    });
    return token;
}

/** Supprime TOTP, validations et codes en attente d'un utilisateur (changement de téléphone) */
export async function resetUserMfa(userId: string | number) {
    const id = idParam(userId);
    await prisma.$transaction([
        prisma.user.updateMany({ where: { id }, data: { totp_secret: null } }),
        prisma.mfaValidation.deleteMany({ where: { user_id: id } }),
        prisma.mfaCode.deleteMany({ where: { user_id: id } })
    ]);
}

export async function resetAllMfa() {
    await prisma.$transaction([
        prisma.user.updateMany({ data: { totp_secret: null } }),
        prisma.mfaValidation.deleteMany(),
        prisma.mfaCode.deleteMany()
    ]);
}

// ---------- Codes par email ----------

/** Erreurs tolérées sur un même code email : au-delà, il est supprimé (un nouveau code doit être demandé) */
const MAX_EMAIL_CODE_FAILURES = 5;
/** Erreurs sur le code email en cours, par compte (en mémoire) */
const emailCodeFailures = new Map<number, number>();

/** Génère et enregistre un code à 6 chiffres valable 10 minutes */
export async function createEmailCode(userId: number) {
    const code = crypto.randomInt(100000, 1000000).toString();
    const expires_at = new Date(Date.now() + EMAIL_CODE_TTL_MS).toISOString();
    // Un seul code par compte : le précédent est remplacé
    await prisma.$transaction([
        prisma.mfaCode.deleteMany({ where: { user_id: userId } }),
        prisma.mfaCode.create({ data: { user_id: userId, code, expires_at } })
    ]);
    emailCodeFailures.delete(userId);
    return code;
}

/** Vérifie un code email non expiré et le consomme ; un code faux 5 fois est supprimé */
export async function consumeEmailCode(userId: number, code: string) {
    const row = await prisma.mfaCode.findFirst({ where: { user_id: userId } });
    if (!row) return false;
    if (row.code !== code) {
        const failures = (emailCodeFailures.get(userId) ?? 0) + 1;
        if (failures >= MAX_EMAIL_CODE_FAILURES) {
            await prisma.mfaCode.deleteMany({ where: { user_id: userId } });
            emailCodeFailures.delete(userId);
        } else emailCodeFailures.set(userId, failures);
        return false;
    }
    // expires_at est stocké en ISO 8601 : comparaison faite en JS
    if (new Date(row.expires_at).getTime() <= Date.now()) return false;
    await prisma.mfaCode.deleteMany({ where: { user_id: userId } });
    emailCodeFailures.delete(userId);
    return true;
}

// ---------- TOTP ----------

export async function isTotpConfigured(userId: number) {
    return (await getTotpSecret(userId)) !== null;
}

export async function getTotpSecret(userId: number) {
    const row = await prisma.user.findUnique({ where: { id: userId }, select: { totp_secret: true } });
    return row?.totp_secret ?? null;
}

export async function saveTotpSecret(userId: number, secret: string) {
    await prisma.user.update({ where: { id: userId }, data: { totp_secret: secret } });
}

/** Secret base32 de 32 caractères (160 bits) */
export function generateTotpSecret() {
    let secret = '';
    for (let i = 0; i < 32; i++) secret += BASE32.charAt(crypto.randomInt(BASE32.length));
    return secret;
}

/**
 * Code TOTP (HMAC-SHA1, 6 chiffres) pour un compteur donné
 */
export function generateTotpCode(secret: string, counter: number) {
    let bits = '';
    for (const c of secret.toUpperCase()) bits += BASE32.indexOf(c).toString(2).padStart(5, '0');
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));

    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigInt64BE(BigInt(counter));
    const hash = crypto.createHmac('sha1', Buffer.from(bytes)).update(counterBuffer).digest();

    const offset = hash[hash.length - 1] & 0xf;
    const binary =
        ((hash[offset] & 0x7f) << 24) |
        ((hash[offset + 1] & 0xff) << 16) |
        ((hash[offset + 2] & 0xff) << 8) |
        (hash[offset + 3] & 0xff);
    return (binary % 1000000).toString().padStart(6, '0');
}

/** Dernière fenêtre de 30 s dont le code a été accepté, par compte (en mémoire) : un code ne sert qu'une fois */
const lastTotpStep = new Map<number, number>();

/**
 * Accepte le code de la fenêtre de 30 s courante et des deux fenêtres adjacentes, à condition qu'il soit plus récent
 * que le dernier code accepté pour ce compte : un code intercepté ou vu par-dessus l'épaule ne peut pas être rejoué
 * dans les 90 secondes où il reste valable.
 */
export function verifyTotp(userId: number, secret: string, code: string) {
    const step = Math.floor(Date.now() / 1000 / 30);
    for (let i = -1; i <= 1; i++) {
        if (generateTotpCode(secret, step + i) !== code) continue;
        if (step + i <= (lastTotpStep.get(userId) ?? -1)) return false;
        lastTotpStep.set(userId, step + i);
        return true;
    }
    return false;
}

/** URL otpauth:// à encoder en QR code dans l'application d'authentification */
export const otpauthUrl = (username: string, secret: string) =>
    `otpauth://totp/Planning%20ANS:${encodeURIComponent(username)}?secret=${secret}&issuer=Planning%20ANS`;
