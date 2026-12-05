// Accès aux données du RIDA : un RIDA par projet de déploiement, des lignes (information, décision, action)
import { prisma } from '../../db/prisma.ts';
import { flag, idParam, isUniqueViolation, sqlTimestamp } from '../../db/values.ts';
import { badRequest, notFound } from '../../lib/http-error.ts';
import { estNature, garantirReferentiels, NATURES, STATUTS_FERMES } from './rida.referentiels.ts';
import type { Nature } from './rida.referentiels.ts';
import { themeExiste } from './rida.theme.ts';
import { differences, journaliser, supprimerHistoriqueDe } from './rida.historique.ts';
import { compteursCommentaires, supprimerCommentairesDe } from './rida.tableau.service.ts';

const TYPES_RIDA = ['samu', 'transverse', 'modele'];
const STATUTS_RIDA = ['actif', 'transverse', 'historique'];
const MAX_TEXTE = 20000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Validation ----------

const texte = (v: unknown, champ: string, max = 500) => {
    const s = String(v ?? '').trim();
    if (s.length > max) throw badRequest(`${champ} : ${max} caractères au plus`);
    return s;
};

function date(v: unknown, champ: string) {
    const s = String(v ?? '').trim();
    if (!s) return null;
    const d = new Date(`${s}T00:00:00Z`);
    if (!DATE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s)
        throw badRequest(`${champ} : date invalide (AAAA-MM-JJ attendu)`);
    return s;
}

/** Valeurs actives de chaque référentiel */
async function valeursActives() {
    await garantirReferentiels();
    const lignes = await prisma.ridaReferentiel.findMany({ where: { actif: 1 } });
    const parNature = new Map<string, Set<string>>(NATURES.map(n => [n, new Set()]));
    for (const l of lignes) parNature.get(l.nature)?.add(l.valeur);
    return parNature;
}

/** Données d'une ligne, validées ; seuls les champs présents sont retenus (modification partielle) */
async function donneesLigne(corps: any, complet: boolean) {
    const actives = await valeursActives();
    const data: Record<string, unknown> = {};
    const present = (k: string) => complet || corps[k] !== undefined;
    const choix = (k: Nature, requis: boolean) => {
        if (!present(k)) return;
        const v = texte(corps[k], k, 200);
        if (!v && !requis) data[k] = '';
        else if (!v) throw badRequest(`${k} : valeur obligatoire`);
        else if (!actives.get(k)?.has(v)) throw badRequest(`${k} : « ${v} » n'est pas dans le référentiel`);
        else data[k] = v;
    };
    choix('type', true);
    choix('statut', true);
    choix('origine', false);
    choix('thematique', false);
    choix('priorite', false);
    if (present('description')) data.description = texte(corps.description, 'description', MAX_TEXTE);
    if (present('origine_detail')) data.origine_detail = texte(corps.origine_detail, 'origine_detail', 200);
    if (present('porteur')) data.porteur = texte(corps.porteur, 'porteur', 200);
    if (present('notes_internes_ans'))
        data.notes_internes_ans = texte(corps.notes_internes_ans, 'notes_internes_ans', MAX_TEXTE);
    if (present('diffusable')) data.diffusable = flag(corps.diffusable);
    for (const k of ['date_ouverture', 'date_cible', 'date_cloture']) if (present(k)) data[k] = date(corps[k], k);
    return data;
}

// ---------- RIDA ----------

export const enRetard = (l: { date_cible: string | null; statut: string }, aujourdhui: string) =>
    !!l.date_cible && l.date_cible < aujourdhui && !STATUTS_FERMES.includes(l.statut);

/** Date du jour à Paris, AAAA-MM-JJ */
export const aujourdhuiParis = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());

export async function listRidas() {
    const [ridas, lignes, users, envois] = await Promise.all([
        prisma.rida.findMany({ orderBy: [{ nom: 'asc' }] }),
        prisma.ridaLigne.findMany({
            select: {
                rida_id: true,
                statut: true,
                date_cible: true,
                diffusable: true,
                updated_at: true,
                asana_gid: true,
                asana_synced_at: true
            }
        }),
        prisma.user.findMany({ select: { id: true, prenom: true, nom: true } }),
        prisma.ridaSyncJournal.findMany({
            orderBy: { id: 'asc' },
            select: { rida_id: true, debut: true, nb_erreurs: true }
        })
    ]);
    const nomsUsers = new Map(users.map(u => [u.id, `${u.prenom} ${u.nom}`.trim()]));
    const jour = aujourdhuiParis();
    const dernierEnvoi = new Map(envois.map(e => [e.rida_id, e]));
    return ridas.map(r => {
        const siennes = lignes.filter(l => l.rida_id === r.id);
        const ouvertes = siennes.filter(l => !STATUTS_FERMES.includes(l.statut));
        return {
            ...r,
            chef_projet_nom: r.chef_projet_id ? (nomsUsers.get(r.chef_projet_id) ?? null) : null,
            nb_lignes: siennes.length,
            nb_ouvertes: ouvertes.length,
            nb_en_retard: siennes.filter(l => enRetard(l, jour)).length,
            nb_a_diffuser: ouvertes.filter(l => l.diffusable === 1).length,
            // État ASANA : dernier envoi, ses erreurs, lignes jamais envoyées ou modifiées depuis
            asana_derniere_synchro: dernierEnvoi.get(r.id)?.debut ?? null,
            asana_erreurs: dernierEnvoi.get(r.id)?.nb_erreurs ?? 0,
            asana_a_envoyer: siennes.filter(
                l => !l.asana_gid || !l.asana_synced_at || (l.updated_at ?? '') > l.asana_synced_at
            ).length,
            derniere_maj: siennes.reduce<string | null>(
                (m, l) => (l.updated_at && (!m || l.updated_at > m) ? l.updated_at : m),
                null
            )
        };
    });
}

async function chefProjet(v: unknown) {
    if (v === null || v === undefined || v === '') return null;
    const id = idParam(v);
    const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!user) throw badRequest('Chef de projet inconnu');
    return id;
}

export async function createRida(corps: any, userId: number) {
    const nom = texte(corps.nom, 'nom', 120);
    if (!nom) throw badRequest('Le nom du RIDA est obligatoire');
    const type = String(corps.type ?? 'samu');
    if (!TYPES_RIDA.includes(type)) throw badRequest('Type de RIDA invalide');
    const statut = String(corps.statut ?? (type === 'transverse' ? 'transverse' : 'actif'));
    if (!STATUTS_RIDA.includes(statut)) throw badRequest('Statut de RIDA invalide');
    try {
        const rida = await prisma.rida.create({
            data: {
                nom,
                type,
                statut,
                projet_id: corps.projet_id ? idParam(corps.projet_id) : null,
                chef_projet_id: await chefProjet(corps.chef_projet_id),
                created_by: userId,
                updated_by: userId
            }
        });
        return rida.id;
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest(`Un RIDA « ${nom} » existe déjà`);
        throw e;
    }
}

export async function updateRida(id: unknown, corps: any, userId: number) {
    const ridaId = idParam(id);
    const data: Record<string, unknown> = { updated_by: userId, updated_at: sqlTimestamp() };
    if (corps.nom !== undefined) {
        const nom = texte(corps.nom, 'nom', 120);
        if (!nom) throw badRequest('Le nom du RIDA est obligatoire');
        data.nom = nom;
    }
    if (corps.statut !== undefined) {
        if (!STATUTS_RIDA.includes(String(corps.statut))) throw badRequest('Statut de RIDA invalide');
        data.statut = corps.statut;
    }
    if (corps.chef_projet_id !== undefined) data.chef_projet_id = await chefProjet(corps.chef_projet_id);
    if (corps.theme_id !== undefined) data.theme_id = await themeExiste(corps.theme_id);
    if (corps.asana_project_url !== undefined)
        data.asana_project_url = texte(corps.asana_project_url, 'asana_project_url', 500) || null;
    if (corps.asana_project_gid !== undefined) {
        data.asana_project_gid = texte(corps.asana_project_gid, 'asana_project_gid', 100) || null;
        // Autre projet ASANA : la section « RIDA » est à retrouver (ou créer) dans ce projet
        data.asana_section_gid = null;
    }
    try {
        await prisma.rida.update({ where: { id: ridaId }, data });
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest('Un RIDA porte déjà ce nom');
        if ((e as { code?: string }).code === 'P2025') throw notFound('RIDA introuvable');
        throw e;
    }
}

export async function deleteRida(id: unknown) {
    const ridaId = idParam(id);
    const lignes = await prisma.ridaLigne.findMany({ where: { rida_id: ridaId }, select: { id: true } });
    await supprimerCommentairesDe(lignes.map(l => l.id));
    await supprimerHistoriqueDe(lignes.map(l => l.id));
    await prisma.$transaction([
        prisma.ridaLigne.deleteMany({ where: { rida_id: ridaId } }),
        prisma.ridaSyncJournal.deleteMany({ where: { rida_id: ridaId } }),
        prisma.rida.deleteMany({ where: { id: ridaId } })
    ]);
}

// ---------- Lignes ----------

async function existe(ridaId: number) {
    if (!(await prisma.rida.findUnique({ where: { id: ridaId }, select: { id: true } })))
        throw notFound('RIDA introuvable');
}

export async function getRida(id: unknown) {
    const ridaId = idParam(id);
    const rida = (await listRidas()).find(r => r.id === ridaId);
    if (!rida) throw notFound('RIDA introuvable');
    return rida;
}

export async function listLignes(id: unknown) {
    const ridaId = idParam(id);
    await existe(ridaId);
    const jour = aujourdhuiParis();
    const lignes = await prisma.ridaLigne.findMany({
        where: { rida_id: ridaId },
        orderBy: [{ ordre: 'asc' }, { numero: 'asc' }]
    });
    const compteurs = await compteursCommentaires(ridaId);
    return lignes.map(l => ({
        ...l,
        en_retard: enRetard(l, jour),
        ...(compteurs.get(l.id) ?? { nb_commentaires: 0, nb_mentions: 0, a_revoir: 0 })
    }));
}

export async function createLigne(id: unknown, corps: any, userId: number) {
    const ridaId = idParam(id);
    await existe(ridaId);
    const data = await donneesLigne({ type: 'Action', statut: 'En cours', ...corps }, true);
    return prisma.$transaction(async tx => {
        const rida = await tx.rida.update({
            where: { id: ridaId },
            data: { prochain_numero: { increment: 1 }, updated_by: userId, updated_at: sqlTimestamp() }
        });
        const numero = rida.prochain_numero - 1;
        const dernier = await tx.ridaLigne.aggregate({ where: { rida_id: ridaId }, _max: { ordre: true } });
        const ligne = await tx.ridaLigne.create({
            data: {
                ...(data as object),
                rida_id: ridaId,
                numero,
                ordre: (dernier._max.ordre ?? 0) + 1,
                created_by: userId,
                updated_by: userId
            } as any
        });
        await journaliser({ ligneId: ligne.id, ridaId, userId, action: 'creation' }, tx);
        return ligne;
    });
}

export async function updateLigne(ridaId: unknown, ligneId: unknown, corps: any, userId: number) {
    const data = await donneesLigne(corps, false);
    const avant = await prisma.ridaLigne.findFirst({ where: { id: idParam(ligneId), rida_id: idParam(ridaId) } });
    if (!avant) throw notFound('Ligne introuvable');
    await prisma.ridaLigne.update({
        where: { id: avant.id },
        data: { ...(data as object), updated_by: userId, updated_at: sqlTimestamp() } as any
    });
    const apres = await prisma.ridaLigne.findUnique({ where: { id: avant.id } });
    const changements = differences(avant, apres ?? avant);
    if (changements.length)
        await journaliser({ ligneId: avant.id, ridaId: avant.rida_id, userId, action: 'modification', changements });
    return apres;
}

export async function deleteLigne(ridaId: unknown, ligneId: unknown) {
    const ligne = await prisma.ridaLigne.findFirst({ where: { id: idParam(ligneId), rida_id: idParam(ridaId) } });
    if (ligne) await supprimerCommentairesDe([ligne.id]);
    if (ligne) await supprimerHistoriqueDe([ligne.id]);
    const r = await prisma.ridaLigne.deleteMany({ where: { id: idParam(ligneId), rida_id: idParam(ridaId) } });
    if (!r.count) throw notFound('Ligne introuvable');
}

// ---------- Référentiels ----------

export async function listReferentiels() {
    await garantirReferentiels();
    const lignes = await prisma.ridaReferentiel.findMany({
        orderBy: [{ nature: 'asc' }, { ordre: 'asc' }, { id: 'asc' }]
    });
    return Object.fromEntries(NATURES.map(n => [n, lignes.filter(l => l.nature === n)]));
}

export async function addReferentiel(corps: any) {
    if (!estNature(corps.nature)) throw badRequest('Référentiel inconnu');
    const valeur = texte(corps.valeur, 'valeur', 200);
    if (!valeur) throw badRequest('Valeur obligatoire');
    const couleur = texte(corps.couleur, 'couleur', 20);
    if (couleur && !/^#[0-9a-fA-F]{6}$/.test(couleur)) throw badRequest('Couleur invalide (#RRGGBB attendu)');
    const dernier = await prisma.ridaReferentiel.aggregate({ where: { nature: corps.nature }, _max: { ordre: true } });
    try {
        return (
            await prisma.ridaReferentiel.create({
                data: { nature: corps.nature, valeur, couleur: couleur || null, ordre: (dernier._max.ordre ?? 0) + 1 }
            })
        ).id;
    } catch (e) {
        if (isUniqueViolation(e)) throw badRequest(`« ${valeur} » existe déjà dans ce référentiel`);
        throw e;
    }
}

export async function updateReferentiel(id: unknown, corps: any) {
    const data: Record<string, unknown> = {};
    if (corps.actif !== undefined) data.actif = flag(corps.actif);
    if (corps.ordre !== undefined) data.ordre = Number.parseInt(corps.ordre, 10) || 0;
    if (corps.couleur !== undefined) {
        const c = texte(corps.couleur, 'couleur', 20);
        if (c && !/^#[0-9a-fA-F]{6}$/.test(c)) throw badRequest('Couleur invalide (#RRGGBB attendu)');
        data.couleur = c || null;
    }
    const r = await prisma.ridaReferentiel.updateMany({ where: { id: idParam(id) }, data });
    if (!r.count) throw notFound('Valeur introuvable');
}

/** Comptes actifs proposés comme chef de projet (identité seulement) */
/** Comptes actifs dont le nom ou l'adresse commence par la saisie (proposition de destinataires du mail) */
export async function rechercherDestinataires(q: unknown) {
    const saisie = String(q ?? '')
        .trim()
        .toLowerCase();
    if (saisie.length < 2) return [];
    const users = await prisma.user.findMany({
        where: { actif: 1 },
        select: { prenom: true, nom: true, email: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }]
    });
    return users
        .filter(u => u.email)
        .map(u => ({ nom: `${u.prenom} ${u.nom}`.trim(), email: String(u.email) }))
        .filter(u => [u.nom, u.email, ...u.nom.split(/\s+/)].some(mot => mot.toLowerCase().startsWith(saisie)))
        .slice(0, 10);
}

export async function listUtilisateurs() {
    const users = await prisma.user.findMany({
        where: { actif: 1 },
        select: { id: true, prenom: true, nom: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }]
    });
    return users.map(u => ({ id: u.id, nom: `${u.prenom} ${u.nom}`.trim() }));
}
