// RIDA : historique des modifications d'une ligne (qui, quand, quoi) et retour en arrière sur les dernières modifications
import { prisma } from '../../db/prisma.ts';
import { idParam, sqlTimestamp } from '../../db/values.ts';
import { badRequest, notFound } from '../../lib/http-error.ts';
import { parLots } from '../../lib/lots.ts';

/** Nombre de modifications qu'on peut défaire, par ligne */
export const ANNULATIONS_MAX = 5;
/** Entrées conservées par ligne (les plus anciennes sont écartées) */
const HISTORIQUE_MAX = 200;

export const CHAMPS_SUIVIS = [
    'diffusable',
    'origine',
    'origine_detail',
    'type',
    'thematique',
    'description',
    'date_ouverture',
    'date_cible',
    'date_cloture',
    'statut',
    'priorite',
    'porteur',
    'notes_internes_ans'
] as const;
type ChampSuivi = (typeof CHAMPS_SUIVIS)[number];
export interface Changement {
    champ: ChampSuivi;
    avant: string | number | null;
    apres: string | number | null;
}
type Action = 'creation' | 'modification' | 'import' | 'annulation';

const vide = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** Champs suivis dont la valeur diffère entre deux états d'une ligne */
export function differences(avant: Record<string, any>, apres: Record<string, any>): Changement[] {
    return CHAMPS_SUIVIS.filter(c => vide(avant[c]) !== vide(apres[c])).map(champ => ({
        champ,
        avant: avant[champ] ?? null,
        apres: apres[champ] ?? null
    }));
}

export async function nomAuteur(userId: number | null) {
    if (!userId) return '';
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { prenom: true, nom: true } });
    return u ? `${u.prenom} ${u.nom}`.trim() : '';
}

interface Entree {
    ligneId: number;
    ridaId: number;
    userId: number | null;
    action: Action;
    changements?: Changement[];
    detail?: string;
}

/** Enregistre une entrée ; `client` permet de rester dans la transaction de l'appelant */
export async function journaliser(e: Entree, client: any = prisma, auteurNom?: string, elaguer = true) {
    const entree = await client.ridaLigneHistorique.create({
        data: {
            ligne_id: e.ligneId,
            rida_id: e.ridaId,
            date: sqlTimestamp(),
            auteur_id: e.userId,
            auteur_nom: auteurNom ?? (await nomAuteur(e.userId)),
            action: e.action,
            changements: JSON.stringify(e.changements ?? []),
            detail: e.detail ?? ''
        }
    });
    if (!elaguer) return entree;
    const anciennes = await client.ridaLigneHistorique.findMany({
        where: { ligne_id: e.ligneId },
        orderBy: { id: 'desc' },
        skip: HISTORIQUE_MAX,
        select: { id: true }
    });
    if (anciennes.length)
        await client.ridaLigneHistorique.deleteMany({
            where: { id: { in: anciennes.map((a: { id: number }) => a.id) } }
        });
    return entree;
}

export async function supprimerHistoriqueDe(ligneIds: number[]) {
    await parLots(ligneIds, lot => prisma.ridaLigneHistorique.deleteMany({ where: { ligne_id: { in: lot } } }));
}

const lire = (changements: string): Changement[] => {
    try {
        return JSON.parse(changements);
    } catch {
        return [];
    }
};

/**
 * Entrée qu'on peut défaire maintenant : la plus récente non défaite parmi les ANNULATIONS_MAX dernières modifications
 * (création et annulations ne comptent pas).
 */
function annulable<T extends { id: number; action: string; annule_par: number | null }>(entrees: T[]): T | undefined {
    const fenetre = entrees.filter(e => e.action === 'modification' || e.action === 'import').slice(0, ANNULATIONS_MAX);
    return fenetre.find(e => e.annule_par === null);
}

async function ligneDuRida(ridaId: unknown, ligneId: unknown) {
    const ligne = await prisma.ridaLigne.findFirst({ where: { id: idParam(ligneId), rida_id: idParam(ridaId) } });
    if (!ligne) throw notFound('Ligne introuvable');
    return ligne;
}

export async function historiqueLigne(ridaId: unknown, ligneId: unknown) {
    const ligne = await ligneDuRida(ridaId, ligneId);
    const entrees = await prisma.ridaLigneHistorique.findMany({
        where: { ligne_id: ligne.id },
        orderBy: { id: 'desc' }
    });
    const cible = annulable(entrees);
    return entrees.map(e => ({
        id: e.id,
        date: e.date,
        auteur_id: e.auteur_id,
        auteur_nom: e.auteur_nom,
        action: e.action,
        detail: e.detail,
        changements: lire(e.changements),
        annulee: e.annule_par !== null,
        annulable: e.id === cible?.id
    }));
}

export async function annulerModification(ridaId: unknown, ligneId: unknown, histId: unknown, userId: number) {
    const ligne = await ligneDuRida(ridaId, ligneId);
    const id = idParam(histId);
    const auteur = await nomAuteur(userId);
    return prisma.$transaction(async tx => {
        const entrees = await tx.ridaLigneHistorique.findMany({
            where: { ligne_id: ligne.id },
            orderBy: { id: 'desc' }
        });
        const entree = entrees.find(e => e.id === id);
        if (!entree) throw notFound('Entrée introuvable');
        if (entree.annule_par !== null) throw badRequest('Cette modification est déjà annulée');
        if (entree.id !== annulable(entrees)?.id)
            throw badRequest(
                `Seule la plus récente des ${ANNULATIONS_MAX} dernières modifications peut être annulée (dans l'ordre, de la plus récente à la plus ancienne)`
            );
        const changements = lire(entree.changements);
        const data: Record<string, unknown> = {};
        for (const c of changements) data[c.champ] = c.avant;
        await tx.ridaLigne.update({
            where: { id: ligne.id },
            data: { ...data, updated_by: userId, updated_at: sqlTimestamp() } as any
        });
        const retour = await journaliser(
            {
                ligneId: ligne.id,
                ridaId: ligne.rida_id,
                userId,
                action: 'annulation',
                changements: changements.map(c => ({ champ: c.champ, avant: c.apres, apres: c.avant })),
                detail: `Annulation de la modification du ${entree.date ?? ''} par ${entree.auteur_nom || 'inconnu'}`
            },
            tx,
            auteur
        );
        await tx.ridaLigneHistorique.update({ where: { id: entree.id }, data: { annule_par: retour.id } });
        return tx.ridaLigne.findUnique({ where: { id: ligne.id } });
    });
}
