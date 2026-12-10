// Formations présentielles : inscriptions des apprenants, saisies par le SAMU (lien sans compte) ou par un expert.
// Le planning de référence est la ligne « Validée » du SAMU : ni un brouillon ni une ancienne version consultée.
import { randomBytes } from 'node:crypto';
import { prisma } from '../../db/prisma.ts';
import { idParam, sqlTimestamp } from '../../db/values.ts';
import { isEmail } from '../../lib/email.ts';
import { badRequest, HttpError, notFound } from '../../lib/http-error.ts';

export const PROFILS = ['ARM', 'MRU', 'MRL', 'OSNP', 'Divers'];
/** Le lien expire ce nombre de jours après la dernière séquence */
const JOURS_VALIDITE = 30;

interface Sequence {
    reference: string;
    date: string;
    debut: string;
    fin: string;
    salle: number;
    population: string;
    formateurs: string;
    capacite: number;
}
interface Contenu {
    parametres: { salles: Array<{ nom: string }> };
    sequences: Sequence[];
}

const jour = (d: string) => d.split('-').reverse().join('/');

/** Séquences datées du planning validé, ou null s'il n'y en a pas */
export async function planningValide(samu: string) {
    const version = await prisma.formationVersion.findFirst({ where: { samu_name: samu, valide: 1 } });
    if (!version) return null;
    const { parametres, sequences } = JSON.parse(version.contenu) as Contenu;
    return sequences
        .filter(s => s.date && s.reference)
        .sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut) || a.salle - b.salle)
        .map(s => ({
            reference: s.reference,
            date: s.date,
            debut: s.debut,
            fin: s.fin,
            salle: parametres.salles[s.salle]?.nom || `Salle ${s.salle + 1}`,
            population: s.population,
            formateurs: JSON.parse(s.formateurs) as string[],
            capacite: s.capacite
        }));
}

/** Les séances de la formation des relais forment une seule formation : un relais est inscrit une fois,
 *  sur la première séance relais, et figure sur toutes */
const RELAIS = 'RELAIS';
const referencesRelais = (sequences: Array<{ reference: string; population: string }>) =>
    sequences.filter(s => s.population === RELAIS).map(s => s.reference);

/** Séquences et inscrits ; « orphelins » : inscrits à une séquence qui n'est plus au planning.
 *  Vue publique (lien du SAMU) : sans la formation des relais */
export async function etat(samu: string, publique = false) {
    const toutes = (await planningValide(samu)) ?? [];
    const relais = new Set(referencesRelais(toutes));
    const sequences = publique ? toutes.filter(s => !relais.has(s.reference)) : toutes;
    const groupe = (reference: string) => (relais.has(reference) ? [...relais] : [reference]);
    const inscrits = await prisma.formationInscription.findMany({
        where: { samu_name: samu },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }]
    });
    const vue = (i: (typeof inscrits)[number], s?: { date: string; debut: string; population: string }) => ({
        id: i.id,
        reference: i.reference,
        nom: i.nom,
        prenom: i.prenom,
        profil: i.profil,
        email: i.email ?? '',
        /** Horaire à l'inscription, s'il a changé depuis */
        avant:
            !s || (s.population !== RELAIS && (s.date !== i.date || s.debut !== i.debut))
                ? `${jour(i.date)} à ${i.debut}`
                : null
    });
    const connues = new Set(toutes.map(s => s.reference));
    return {
        samu,
        sequences: sequences.map(s => ({
            ...s,
            inscrits: inscrits.filter(i => groupe(s.reference).includes(i.reference)).map(i => vue(i, s))
        })),
        orphelins: inscrits.filter(i => !connues.has(i.reference)).map(i => vue(i))
    };
}

export async function gestion(samu: unknown) {
    const nom = String(samu ?? '');
    const lien = await prisma.formationLien.findUnique({ where: { samu_name: nom } });
    const historique = await prisma.formationHistorique.findMany({
        where: { samu_name: nom },
        orderBy: { id: 'desc' }
    });
    return {
        ...(await etat(nom)),
        valide: (await planningValide(nom)) !== null,
        lien: lien && { token: lien.token, expiration: await expiration(nom) },
        historique
    };
}

async function expiration(samu: string) {
    const derniere = (await planningValide(samu))?.at(-1)?.date;
    if (!derniere) return null;
    return new Date(Date.parse(`${derniere}T00:00:00Z`) + JOURS_VALIDITE * 86400000).toISOString().slice(0, 10);
}

/** Crée le lien du SAMU, ou le renouvelle (l'ancien cesse de répondre) */
export async function creerLien(samu: unknown, auteur: string) {
    const nom = String(samu ?? '');
    if (!(await planningValide(nom))) throw badRequest('Cochez d’abord « Validé » sur le planning de ce SAMU');
    const data = { token: randomBytes(24).toString('base64url'), auteur, created_at: sqlTimestamp() };
    await prisma.formationLien.upsert({ where: { samu_name: nom }, create: { samu_name: nom, ...data }, update: data });
    return { samu_name: nom, token: data.token };
}

export async function revoquerLien(samu: unknown) {
    const nom = String(samu ?? '');
    await prisma.formationLien.deleteMany({ where: { samu_name: nom } });
    return { samu_name: nom };
}

/** SAMU désigné par un jeton encore valable ; même réponse pour un jeton inconnu, révoqué ou expiré */
export async function samuDuJeton(token: unknown) {
    const lien = await prisma.formationLien.findUnique({ where: { token: String(token ?? '') } });
    const fin = lien ? await expiration(lien.samu_name) : null;
    if (!lien || (fin && new Date().toISOString().slice(0, 10) > fin))
        throw notFound('Ce lien d’inscription n’est plus valable');
    return lien.samu_name;
}

const champ = (v: unknown, libelle: string) => {
    const t = String(v ?? '')
        .trim()
        .slice(0, 100);
    if (!t) throw badRequest(`${libelle} obligatoire`);
    return t;
};

function saisie(corps: any) {
    const profil = String(corps?.profil ?? '');
    if (!PROFILS.includes(profil)) throw badRequest('Profil invalide');
    const email = String(corps?.email ?? '').trim();
    if (email && (email.length > 200 || !isEmail(email))) throw badRequest('Adresse mail invalide');
    return {
        nom: champ(corps?.nom, 'Nom'),
        prenom: champ(corps?.prenom, 'Prénom'),
        profil,
        email: email || null
    };
}

const decrire = (i: { nom: string; prenom: string; profil: string; email: string | null }) =>
    [`${i.prenom} ${i.nom}`, i.profil, i.email].filter(Boolean).join(', ');

/** Écritures traitées une à une : le contrôle de la capacité ne peut pas être doublé par une saisie simultanée */
let file: Promise<unknown> = Promise.resolve();
const aLaSuite = <T>(action: () => Promise<T>) => {
    const suite = file.then(action);
    file = suite.catch(() => undefined);
    return suite;
};

const tracer = (
    i: { id: number; samu_name: string; reference: string },
    action: string,
    auteur: string,
    ancienne: string | null,
    nouvelle: string | null
) =>
    prisma.formationHistorique.create({
        data: {
            samu_name: i.samu_name,
            inscription_id: i.id,
            reference: i.reference,
            action,
            auteur,
            ancienne,
            nouvelle,
            created_at: sqlTimestamp()
        }
    });

export const ajouter = (samu: string, corps: any, auteur: unknown, publique = false) =>
    aLaSuite(async () => {
        const par = champ(auteur, 'Votre nom');
        const data = saisie(corps);
        const sequences = (await planningValide(samu)) ?? [];
        let sequence = sequences.find(s => s.reference === String(corps?.reference));
        if (!sequence || (publique && sequence.population === RELAIS)) throw notFound('Séquence introuvable');
        const relais = referencesRelais(sequences);
        const groupe = sequence.population === RELAIS ? relais : [sequence.reference];
        if (sequence.population === RELAIS) sequence = sequences.find(s => s.reference === relais[0])!;
        const { reference, date, debut } = sequence;
        const pris = await prisma.formationInscription.count({
            where: { samu_name: samu, reference: { in: groupe } }
        });
        if (pris >= sequence.capacite) throw new HttpError(409, 'Cette séquence est complète');
        const i = await prisma.formationInscription.create({
            data: { ...data, samu_name: samu, reference, date, debut }
        });
        await tracer(i, 'ajout', par, null, decrire(i));
        return { id: i.id };
    });

async function inscription(samu: string, id: unknown, publique: boolean) {
    const i = await prisma.formationInscription.findUnique({ where: { id: idParam(id) } });
    const relais = publique && referencesRelais((await planningValide(samu)) ?? []).includes(i?.reference ?? '');
    if (!i || i.samu_name !== samu || relais) throw notFound('Inscription introuvable');
    return i;
}

export const modifier = (samu: string, id: unknown, corps: any, auteur: unknown, publique = false) =>
    aLaSuite(async () => {
        const par = champ(auteur, 'Votre nom');
        const avant = await inscription(samu, id, publique);
        const apres = await prisma.formationInscription.update({ where: { id: avant.id }, data: saisie(corps) });
        await tracer(apres, 'modification', par, decrire(avant), decrire(apres));
        return { id: apres.id };
    });

export const retirer = (samu: string, id: unknown, auteur: unknown, publique = false) =>
    aLaSuite(async () => {
        const par = champ(auteur, 'Votre nom');
        const avant = await inscription(samu, id, publique);
        await prisma.formationInscription.delete({ where: { id: avant.id } });
        await tracer(avant, 'retrait', par, decrire(avant), null);
        return { id: avant.id };
    });

/** Effacement définitif (administrateur) d'un apprenant ou de tous : leurs noms quittent aussi l'historique */
export async function effacer(samu: unknown, id?: unknown) {
    const nom = String(samu ?? '');
    const un = id === undefined ? null : idParam(id);
    await prisma.$transaction([
        prisma.formationInscription.deleteMany({ where: { samu_name: nom, ...(un ? { id: un } : {}) } }),
        prisma.formationHistorique.deleteMany({ where: { samu_name: nom, ...(un ? { inscription_id: un } : {}) } })
    ]);
    return { samu_name: nom };
}

export const aDesInscrits = async (samu: string) =>
    (await prisma.formationInscription.count({ where: { samu_name: samu } })) > 0;

/** Plan du SAMU supprimé : lien, apprenants et historique disparaissent avec lui */
export async function oublier(samu: string) {
    await revoquerLien(samu);
    await effacer(samu);
}
