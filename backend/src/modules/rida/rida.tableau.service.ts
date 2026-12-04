// RIDA, tableau avancé : journal de commentaires et mentions, duplication et ordre des lignes, règles de mise en forme
// conditionnelle, vues enregistrées, page « par porteur / mentionné »
import { prisma } from '../../db/prisma.ts';
import { flag, idParam, sqlTimestamp } from '../../db/values.ts';
import { badRequest, forbidden, notFound } from '../../lib/http-error.ts';
import { enLots, parLots } from '../../lib/lots.ts';
import { getSetting, setSetting } from '../../services/settings.ts';
import { mentionsDe } from './import.commentaires.ts';
import { journaliser } from './rida.historique.ts';
import { aujourdhuiParis } from './rida.service.ts';
import { STATUTS_FERMES } from './rida.referentiels.ts';

const MAX_TEXTE = 20000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const COULEUR = /^#[0-9a-fA-F]{6}$/;

const dateValide = (v: unknown) => {
    const s = String(v ?? '').trim();
    const d = new Date(`${s}T00:00:00Z`);
    return DATE.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

async function ligneDuRida(ridaId: unknown, ligneId: unknown) {
    const ligne = await prisma.ridaLigne.findFirst({ where: { id: idParam(ligneId), rida_id: idParam(ridaId) } });
    if (!ligne) throw notFound('Ligne introuvable');
    return ligne;
}

async function nomUtilisateur(userId: number) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { prenom: true, nom: true } });
    return u ? `${u.prenom} ${u.nom}`.trim() : '';
}

async function toucher(ligneId: number, userId: number) {
    await prisma.ridaLigne.update({
        where: { id: ligneId },
        data: { updated_by: userId, updated_at: sqlTimestamp() }
    });
}

// ---------- Commentaires et mentions ----------

export async function listCommentaires(ridaId: unknown, ligneId: unknown) {
    const ligne = await ligneDuRida(ridaId, ligneId);
    const commentaires = await prisma.ridaCommentaire.findMany({
        where: { ligne_id: ligne.id },
        orderBy: [{ date: 'desc' }, { id: 'desc' }]
    });
    const mentions = await prisma.ridaMention.findMany({
        where: { commentaire_id: { in: commentaires.map(c => c.id) } },
        orderBy: { id: 'asc' }
    });
    return commentaires.map(c => ({ ...c, mentions: mentions.filter(m => m.commentaire_id === c.id) }));
}

function donneesCommentaire(corps: any, complet: boolean) {
    const data: { texte?: string; date?: string } = {};
    if (complet || corps.texte !== undefined) {
        const texte = String(corps.texte ?? '').trim();
        if (!texte) throw badRequest('Le commentaire est vide');
        if (texte.length > MAX_TEXTE) throw badRequest(`Commentaire : ${MAX_TEXTE} caractères au plus`);
        data.texte = texte;
    }
    if (complet || corps.date !== undefined) {
        const d = String(corps.date ?? '').trim() || aujourdhuiParis();
        if (!dateValide(d)) throw badRequest('Date du commentaire invalide (AAAA-MM-JJ attendu)');
        data.date = d;
    }
    return data;
}

/** Aligne les mentions stockées sur le texte ; une mention déjà traitée le reste */
async function synchroniserMentions(commentaireId: number, texte: string) {
    const voulues = mentionsDe(texte);
    const existantes = await prisma.ridaMention.findMany({ where: { commentaire_id: commentaireId } });
    const retirees = existantes.filter(m => !voulues.includes(m.mention)).map(m => m.id);
    if (retirees.length) await prisma.ridaMention.deleteMany({ where: { id: { in: retirees } } });
    for (const mention of voulues)
        if (!existantes.some(m => m.mention === mention))
            await prisma.ridaMention.create({ data: { commentaire_id: commentaireId, mention } });
}

export async function addCommentaire(ridaId: unknown, ligneId: unknown, corps: any, userId: number) {
    const ligne = await ligneDuRida(ridaId, ligneId);
    const data = donneesCommentaire(corps, true);
    const c = await prisma.ridaCommentaire.create({
        data: { ligne_id: ligne.id, auteur_id: userId, auteur_nom: await nomUtilisateur(userId), ...data } as any
    });
    await synchroniserMentions(c.id, c.texte);
    await toucher(ligne.id, userId);
    return c.id;
}

export async function updateCommentaire(ridaId: unknown, ligneId: unknown, id: unknown, corps: any, userId: number) {
    const ligne = await ligneDuRida(ridaId, ligneId);
    const data = donneesCommentaire(corps, false);
    const r = await prisma.ridaCommentaire.updateMany({
        where: { id: idParam(id), ligne_id: ligne.id },
        data: { ...data, a_revoir: 0 }
    });
    if (!r.count) throw notFound('Commentaire introuvable');
    if (data.texte !== undefined) await synchroniserMentions(idParam(id), data.texte);
    await toucher(ligne.id, userId);
}

export async function deleteCommentaire(ridaId: unknown, ligneId: unknown, id: unknown, userId: number) {
    const ligne = await ligneDuRida(ridaId, ligneId);
    const cid = idParam(id);
    const c = await prisma.ridaCommentaire.findFirst({ where: { id: cid, ligne_id: ligne.id } });
    if (!c) throw notFound('Commentaire introuvable');
    await prisma.$transaction([
        prisma.ridaMention.deleteMany({ where: { commentaire_id: cid } }),
        prisma.ridaCommentaire.deleteMany({ where: { id: cid } })
    ]);
    await toucher(ligne.id, userId);
}

/** Supprime commentaires et mentions des lignes données (suppression d'une ligne ou d'un RIDA) */
export async function supprimerCommentairesDe(ligneIds: number[]) {
    if (!ligneIds.length) return;
    const ids = (
        await enLots(ligneIds, lot =>
            prisma.ridaCommentaire.findMany({ where: { ligne_id: { in: lot } }, select: { id: true } })
        )
    ).map(c => c.id);
    if (!ids.length) return;
    await parLots(ids, lot => prisma.ridaMention.deleteMany({ where: { commentaire_id: { in: lot } } }));
    await parLots(ids, lot => prisma.ridaCommentaire.deleteMany({ where: { id: { in: lot } } }));
}

/** Nombre de commentaires et de mentions à traiter par ligne d'un RIDA */
export async function compteursCommentaires(ridaId: number) {
    const lignes = await prisma.ridaLigne.findMany({ where: { rida_id: ridaId }, select: { id: true } });
    const ids = lignes.map(l => l.id);
    const commentaires = await enLots(ids, lot =>
        prisma.ridaCommentaire.findMany({
            where: { ligne_id: { in: lot } },
            select: { id: true, ligne_id: true, a_revoir: true }
        })
    );
    const mentions = await enLots(
        commentaires.map(c => c.id),
        lot =>
            prisma.ridaMention.findMany({
                where: { commentaire_id: { in: lot }, traitee: 0 },
                select: { commentaire_id: true }
            })
    );
    const ligneDe = new Map(commentaires.map(c => [c.id, c.ligne_id]));
    const resultat = new Map<number, { nb_commentaires: number; nb_mentions: number; a_revoir: number }>();
    const entree = (id: number) => {
        let e = resultat.get(id);
        if (!e) resultat.set(id, (e = { nb_commentaires: 0, nb_mentions: 0, a_revoir: 0 }));
        return e;
    };
    for (const c of commentaires) {
        entree(c.ligne_id).nb_commentaires++;
        if (c.a_revoir) entree(c.ligne_id).a_revoir++;
    }
    for (const m of mentions) entree(ligneDe.get(m.commentaire_id) as number).nb_mentions++;
    return resultat;
}

export async function traiterMention(id: unknown, traitee: unknown) {
    const r = await prisma.ridaMention.updateMany({ where: { id: idParam(id) }, data: { traitee: flag(traitee) } });
    if (!r.count) throw notFound('Mention introuvable');
}

/** Page « par porteur / mentionné » : actions ouvertes par porteur, mentions non traitées */
export async function parPorteur() {
    const jour = aujourdhuiParis();
    const [ridas, lignes] = await Promise.all([
        prisma.rida.findMany({ where: { statut: { not: 'historique' } }, select: { id: true, nom: true } }),
        prisma.ridaLigne.findMany({ where: { statut: { notIn: STATUTS_FERMES } } })
    ]);
    const nomRida = new Map(ridas.map(r => [r.id, r.nom]));
    const ouvertes = lignes.filter(l => nomRida.has(l.rida_id));
    const idsLignes = ouvertes.map(l => l.id);
    const commentaires = await enLots(idsLignes, lot =>
        prisma.ridaCommentaire.findMany({
            where: { ligne_id: { in: lot } },
            select: { id: true, ligne_id: true, date: true, texte: true, auteur_nom: true }
        })
    );
    const mentions = await enLots(
        commentaires.map(c => c.id),
        lot => prisma.ridaMention.findMany({ where: { traitee: 0, commentaire_id: { in: lot } } })
    );
    const commentaireDe = new Map(commentaires.map(c => [c.id, c]));
    const ligneDe = new Map(ouvertes.map(l => [l.id, l]));

    const groupes = new Map<string, { porteur: string; actions: any[]; mentions: any[] }>();
    const groupe = (nom: string) => {
        let g = groupes.get(nom);
        if (!g) groupes.set(nom, (g = { porteur: nom, actions: [], mentions: [] }));
        return g;
    };
    for (const l of ouvertes) {
        const porteurs = l.porteur
            .split('/')
            .map(p => p.trim())
            .filter(Boolean);
        const action = {
            ligne_id: l.id,
            rida_id: l.rida_id,
            rida: nomRida.get(l.rida_id),
            numero: l.numero,
            type: l.type,
            description: l.description,
            statut: l.statut,
            priorite: l.priorite,
            date_cible: l.date_cible,
            en_retard: !!l.date_cible && l.date_cible < jour
        };
        for (const p of porteurs.length ? porteurs : ['(sans porteur)']) groupe(p).actions.push(action);
    }
    for (const m of mentions) {
        const c = commentaireDe.get(m.commentaire_id);
        const l = c && ligneDe.get(c.ligne_id);
        if (!c || !l) continue;
        groupe(m.mention).mentions.push({
            id: m.id,
            mention: m.mention,
            ligne_id: l.id,
            rida_id: l.rida_id,
            rida: nomRida.get(l.rida_id),
            numero: l.numero,
            date: c.date,
            auteur: c.auteur_nom,
            texte: c.texte
        });
    }
    return [...groupes.values()]
        .map(g => ({
            ...g,
            nb_en_retard: g.actions.filter(a => a.en_retard).length
        }))
        .sort((a, b) => a.porteur.localeCompare(b.porteur, 'fr'));
}

// ---------- Duplication et ordre ----------

export async function dupliquerLigne(ridaId: unknown, ligneId: unknown, userId: number) {
    const source = await ligneDuRida(ridaId, ligneId);
    return prisma.$transaction(async tx => {
        const rida = await tx.rida.update({
            where: { id: source.rida_id },
            data: { prochain_numero: { increment: 1 }, updated_by: userId, updated_at: sqlTimestamp() }
        });
        await tx.ridaLigne.updateMany({
            where: { rida_id: source.rida_id, ordre: { gt: source.ordre } },
            data: { ordre: { increment: 1 } }
        });
        const copie = await tx.ridaLigne.create({
            data: {
                rida_id: source.rida_id,
                numero: rida.prochain_numero - 1,
                diffusable: source.diffusable,
                origine: source.origine,
                origine_detail: source.origine_detail,
                type: source.type,
                thematique: source.thematique,
                description: source.description,
                date_ouverture: source.date_ouverture,
                date_cible: source.date_cible,
                statut: source.statut === 'Clos' || source.statut === 'Annulé' ? 'En cours' : source.statut,
                priorite: source.priorite,
                porteur: source.porteur,
                ordre: source.ordre + 1,
                created_by: userId,
                updated_by: userId
            }
        });
        await journaliser(
            {
                ligneId: copie.id,
                ridaId: source.rida_id,
                userId,
                action: 'creation',
                detail: `Ligne dupliquée de la ligne n° ${source.numero}`
            },
            tx
        );
        return copie;
    });
}

/** Nouvel ordre des lignes : la liste doit contenir exactement les lignes du RIDA */
export async function ordonnerLignes(ridaId: unknown, ids: unknown) {
    const rid = idParam(ridaId);
    if (!Array.isArray(ids)) throw badRequest("Liste d'identifiants attendue");
    const voulus = ids.map(idParam);
    const lignes = await prisma.ridaLigne.findMany({ where: { rida_id: rid }, select: { id: true } });
    if (
        new Set(voulus).size !== voulus.length ||
        voulus.length !== lignes.length ||
        !lignes.every(l => voulus.includes(l.id))
    )
        throw badRequest('La liste doit contenir toutes les lignes du RIDA, une fois chacune');
    await prisma.$transaction(
        voulus.map((id, i) => prisma.ridaLigne.update({ where: { id }, data: { ordre: i + 1 } }))
    );
}

// ---------- Règles de mise en forme conditionnelle ----------

export const CHAMPS_REGLE = [
    'statut',
    'type',
    'priorite',
    'porteur',
    'thematique',
    'origine',
    'date_cible',
    'en_retard',
    'diffusable'
];
const OPERATEURS = ['egal', 'different', 'contient', 'vide', 'non_vide', 'vrai'];
const CIBLES = ['ligne', 'cellule'];
const CLE_REGLES_INITIALES = 'rida_regles_initiales';

/** Règles reprises du classeur Excel (couleurs d'origine) */
const REGLES_INITIALES = [
    { nom: 'Décision', champ: 'type', valeur: 'Décision', cible: 'ligne', couleur_fond: '#EAF2F8' },
    { nom: 'Information', champ: 'type', valeur: 'Information', cible: 'ligne', couleur_fond: '#F4F6F6' },
    {
        nom: 'Annulé',
        champ: 'statut',
        valeur: 'Annulé',
        cible: 'ligne',
        couleur_texte: '#95A5A6',
        couleur_fond: '#F2F3F4',
        barre: 1
    },
    {
        nom: 'Date cible en retard',
        champ: 'en_retard',
        operateur: 'vrai',
        cible: 'cellule',
        couleur_texte: '#C0392B',
        gras: 1
    },
    { nom: 'Priorité haute', champ: 'priorite', valeur: 'Haute', cible: 'cellule', couleur_texte: '#C0392B', gras: 1 },
    { nom: 'Statut En cours', champ: 'statut', valeur: 'En cours', cible: 'cellule', couleur_fond: '#FFE699' },
    { nom: 'Statut A lancer', champ: 'statut', valeur: 'A lancer', cible: 'cellule', couleur_fond: '#BDD7EE' },
    { nom: 'Statut En attente', champ: 'statut', valeur: 'En attente', cible: 'cellule', couleur_fond: '#F8CBAD' },
    {
        nom: 'Statut Clos',
        champ: 'statut',
        valeur: 'Clos',
        cible: 'cellule',
        couleur_fond: '#00B050',
        couleur_texte: '#FFFFFF'
    }
];

/** Insère les règles d'origine une seule fois (l'administrateur peut ensuite toutes les supprimer) */
export async function garantirRegles() {
    if ((await getSetting(CLE_REGLES_INITIALES)) === '1') return;
    const existantes = await prisma.ridaRegleFormat.count();
    if (!existantes)
        for (const [i, r] of REGLES_INITIALES.entries()) {
            await prisma.ridaRegleFormat.create({
                data: { operateur: 'egal', ...r, ordre: i + 1 } as any
            });
        }
    await setSetting(CLE_REGLES_INITIALES, '1');
}

export async function listRegles(ridaId?: unknown) {
    await garantirRegles();
    const rid = ridaId === undefined || ridaId === '' ? null : idParam(ridaId);
    return prisma.ridaRegleFormat.findMany({
        where: rid === null ? {} : { OR: [{ rida_id: null }, { rida_id: rid }] },
        orderBy: [{ ordre: 'asc' }, { id: 'asc' }]
    });
}

function donneesRegle(corps: any, complet: boolean) {
    const data: Record<string, unknown> = {};
    const present = (k: string) => complet || corps[k] !== undefined;
    if (present('nom'))
        data.nom = String(corps.nom ?? '')
            .trim()
            .slice(0, 120);
    if (present('champ')) {
        if (!CHAMPS_REGLE.includes(corps.champ)) throw badRequest('Champ de la règle inconnu');
        data.champ = corps.champ;
    }
    if (present('operateur')) {
        if (!OPERATEURS.includes(corps.operateur ?? 'egal')) throw badRequest('Opérateur inconnu');
        data.operateur = corps.operateur ?? 'egal';
    }
    if (present('valeur'))
        data.valeur = String(corps.valeur ?? '')
            .trim()
            .slice(0, 200);
    if (present('cible')) {
        if (!CIBLES.includes(corps.cible ?? 'ligne')) throw badRequest('Cible inconnue (ligne ou cellule)');
        data.cible = corps.cible ?? 'ligne';
    }
    for (const k of ['couleur_texte', 'couleur_fond']) {
        if (!present(k)) continue;
        const c = String(corps[k] ?? '').trim();
        if (c && !COULEUR.test(c)) throw badRequest('Couleur invalide (#RRGGBB attendu)');
        data[k] = c || null;
    }
    if (present('barre')) data.barre = flag(corps.barre);
    if (present('gras')) data.gras = flag(corps.gras);
    if (present('actif')) data.actif = flag(corps.actif);
    if (corps.ordre !== undefined) data.ordre = Number.parseInt(corps.ordre, 10) || 0;
    if (corps.rida_id !== undefined) data.rida_id = corps.rida_id ? idParam(corps.rida_id) : null;
    return data;
}

export async function addRegle(corps: any) {
    await garantirRegles();
    const data = donneesRegle({ operateur: 'egal', cible: 'ligne', actif: 1, ...corps }, true);
    const dernier = await prisma.ridaRegleFormat.aggregate({ _max: { ordre: true } });
    return (await prisma.ridaRegleFormat.create({ data: { ...data, ordre: (dernier._max.ordre ?? 0) + 1 } as any })).id;
}

export async function updateRegle(id: unknown, corps: any) {
    const r = await prisma.ridaRegleFormat.updateMany({ where: { id: idParam(id) }, data: donneesRegle(corps, false) });
    if (!r.count) throw notFound('Règle introuvable');
}

export async function deleteRegle(id: unknown) {
    const r = await prisma.ridaRegleFormat.deleteMany({ where: { id: idParam(id) } });
    if (!r.count) throw notFound('Règle introuvable');
}

// ---------- Vues enregistrées ----------

function configVue(v: unknown) {
    const texte = typeof v === 'string' ? v : JSON.stringify(v ?? null);
    if (texte.length > MAX_TEXTE) throw badRequest('Configuration de la vue trop longue');
    let obj: unknown;
    try {
        obj = JSON.parse(texte);
    } catch {
        throw badRequest('Configuration de la vue illisible');
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw badRequest('Configuration de la vue invalide');
    return texte;
}

export async function listVues(userId: number, ridaId?: unknown) {
    const rid = ridaId === undefined || ridaId === '' ? null : idParam(ridaId);
    const vues = await prisma.ridaVue.findMany({
        where: {
            AND: [
                { OR: [{ partagee: 1 }, { auteur_id: userId }] },
                rid === null ? {} : { OR: [{ rida_id: null }, { rida_id: rid }] }
            ]
        },
        orderBy: [{ nom: 'asc' }]
    });
    const auteurs = await prisma.user.findMany({
        where: { id: { in: vues.map(v => v.auteur_id).filter((x): x is number => x !== null) } },
        select: { id: true, prenom: true, nom: true }
    });
    const noms = new Map(auteurs.map(a => [a.id, `${a.prenom} ${a.nom}`.trim()]));
    return vues.map(v => ({
        ...v,
        config: JSON.parse(v.config),
        auteur_nom: v.auteur_id ? (noms.get(v.auteur_id) ?? '') : '',
        mienne: v.auteur_id === userId
    }));
}

export async function addVue(corps: any, userId: number) {
    const nom = String(corps.nom ?? '').trim();
    if (!nom || nom.length > 120) throw badRequest('Nom de la vue obligatoire (120 caractères au plus)');
    return (
        await prisma.ridaVue.create({
            data: {
                nom,
                rida_id: corps.rida_id ? idParam(corps.rida_id) : null,
                config: configVue(corps.config),
                partagee: flag(corps.partagee),
                auteur_id: userId
            }
        })
    ).id;
}

async function vueModifiable(id: unknown, userId: number, admin: boolean) {
    const vue = await prisma.ridaVue.findUnique({ where: { id: idParam(id) } });
    if (!vue) throw notFound('Vue introuvable');
    if (vue.auteur_id !== userId && !admin)
        throw forbidden("Seul l'auteur de la vue (ou un administrateur) peut la modifier");
    return vue;
}

export async function updateVue(id: unknown, corps: any, userId: number, admin: boolean) {
    const vue = await vueModifiable(id, userId, admin);
    const data: Record<string, unknown> = {};
    if (corps.nom !== undefined) {
        const nom = String(corps.nom).trim();
        if (!nom || nom.length > 120) throw badRequest('Nom de la vue obligatoire (120 caractères au plus)');
        data.nom = nom;
    }
    if (corps.config !== undefined) data.config = configVue(corps.config);
    if (corps.partagee !== undefined) data.partagee = flag(corps.partagee);
    await prisma.ridaVue.update({ where: { id: vue.id }, data });
}

export async function deleteVue(id: unknown, userId: number, admin: boolean) {
    const vue = await vueModifiable(id, userId, admin);
    await prisma.ridaVue.delete({ where: { id: vue.id } });
}
