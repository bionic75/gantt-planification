// RIDA › synchronisation vers ASANA (application → ASANA uniquement, jamais de lecture inverse) : une tâche par ligne,
// dans la section « RIDA » du projet ASANA du RIDA. Manuelle, avec aperçu, idempotente (asana_gid + empreinte du contenu),
// commentaires poussés une seule fois, journal consultable. Les notes internes ANS ne sont jamais envoyées.
import crypto from 'node:crypto';
import { prisma } from '../../db/prisma.ts';
import { idParam, sqlTimestamp } from '../../db/values.ts';
import { enLots } from '../../lib/lots.ts';
import { badRequest, HttpError, notFound } from '../../lib/http-error.ts';
import { getSetting, setSetting } from '../../services/settings.ts';
import { asanaApi, asanaPaged, asanaToken } from '../affectation/asana.service.ts';
import { backgroundAppUrl } from '../cra/cra.notifications.ts';
import { STATUTS_FERMES } from './rida.referentiels.ts';
import { ecrireBrief, joindreClasseur, type ResultatBrief, type ResultatPieceJointe } from './rida.asana.brief.ts';

export const NOM_SECTION = 'RIDA';
const MAX_TITRE = 120;
const MAX_DETAIL_JOURNAL = 2000;

const normaliser = (s: string) =>
    s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
const cle = (s: string) => s.trim().toLowerCase();

/** Un RIDA à la fois : un second clic pendant l'envoi serait un doublon de tâches */
const enCours = new Set<number>();

/** Avancement de l'envoi en cours, lu par l'écran pour montrer ce qui s'écrit */
export interface Progression {
    etape: string;
    total: number;
    faites: number;
    derniere: string;
}
const progressions = new Map<number, Progression>();
export const progressionEnvoi = (id: unknown) => progressions.get(idParam(id)) ?? null;

// ---------- Contenu poussé ----------

type LigneSync = Awaited<ReturnType<typeof prisma.ridaLigne.findMany>>[number];
type RidaSync = NonNullable<Awaited<ReturnType<typeof prisma.rida.findUnique>>>;

const aLaLigne = (s: string) => s.replace(/\s+/g, ' ').trim();

export function titreTache(l: Pick<LigneSync, 'type' | 'description'>) {
    const base = aLaLigne(l.description) || '(sans description)';
    const prefixe = `[${l.type}] `;
    const place = MAX_TITRE - prefixe.length;
    return prefixe + (base.length > place ? `${base.slice(0, place - 1).trimEnd()}…` : base);
}

/** Notes de la tâche : description complète, origine, thématique, statut. Jamais les notes internes ANS. */
export function notesTache(rida: Pick<RidaSync, 'nom'>, l: LigneSync) {
    const origine = [l.origine, l.origine_detail].filter(Boolean).join(' — ');
    return [
        l.description.trim(),
        '',
        `RIDA : ${rida.nom} — n° ${l.numero}`,
        `Type : ${l.type}`,
        origine ? `Origine : ${origine}` : '',
        l.thematique ? `Thématique : ${l.thematique}` : '',
        `Statut : ${l.statut}${l.priorite ? ` · Priorité : ${l.priorite}` : ''}`
    ]
        .filter((x, i) => x !== '' || i === 1)
        .join('\n');
}

export interface ChampAsana {
    gid: string;
    /** text | number | enum */
    sorte: string;
    options: Array<{ gid: string; nom: string }>;
}
type Champs = Partial<
    Record<
        | 'type'
        | 'statut'
        | 'priorite'
        | 'thematique'
        | 'numero'
        | 'origine'
        | 'porteur'
        | 'ouverture'
        | 'cloture'
        | 'diffusion',
        ChampAsana
    >
>;

export type CleChamp = keyof Champs;
export const CLES_CHAMPS: CleChamp[] = [
    'type',
    'statut',
    'priorite',
    'thematique',
    'numero',
    'origine',
    'porteur',
    'ouverture',
    'cloture',
    'diffusion'
];
/** Noms des champs personnalisés ASANA à remplir (modifiables par l'administrateur) */
export const LIBELLES_CHAMPS_DEFAUT: Record<CleChamp, string> = {
    type: 'Type',
    statut: 'Statut',
    priorite: 'Priorité',
    thematique: 'Thématique',
    numero: 'N° RIDA',
    origine: 'Origine',
    porteur: 'Porteur',
    ouverture: 'Ouverture',
    cloture: 'Clôture',
    diffusion: 'À diffuser'
};
const CLE_LIBELLES = 'rida_asana_champs';

/** Noms configurés ; un nom vide désactive le champ */
export async function libellesChamps(): Promise<Record<CleChamp, string>> {
    let stockes: Record<string, unknown> = {};
    try {
        stockes = JSON.parse((await getSetting(CLE_LIBELLES)) || '{}');
    } catch {
        /* réglage illisible : noms par défaut */
    }
    const r = { ...LIBELLES_CHAMPS_DEFAUT };
    for (const k of CLES_CHAMPS) if (typeof stockes[k] === 'string') r[k] = (stockes[k] as string).trim();
    return r;
}

export async function saveLibellesChamps(corps: any) {
    const avant = await libellesChamps();
    const r = { ...avant };
    for (const k of CLES_CHAMPS) {
        if (corps?.[k] === undefined) continue;
        const v = String(corps[k]).trim();
        if (v.length > 100) throw badRequest('Nom de champ trop long (100 caractères au plus)');
        r[k] = v;
    }
    const pris = CLES_CHAMPS.map(k => normaliser(r[k])).filter(Boolean);
    if (new Set(pris).size !== pris.length) throw badRequest('Deux champs ne peuvent pas porter le même nom');
    // Renommer dans ASANA avant d'enregistrer : en cas d'échec, les noms restent cohérents
    const renommes = corps?.renommer_asana_rida_id
        ? await renommerChampsAsana(corps.renommer_asana_rida_id, avant, r)
        : [];
    await setSetting(CLE_LIBELLES, JSON.stringify(r));
    return { ...r, renommes };
}

/**
 * Renomme dans ASANA les champs dont le nom configuré change. Un champ personnalisé appartient à
 * l'espace de travail : le renommage vaut pour tous les projets qui l'utilisent.
 */
async function renommerChampsAsana(ridaId: unknown, avant: Record<CleChamp, string>, apres: Record<CleChamp, string>) {
    const projet = gidProjet(await chargerRida(ridaId));
    if (!projet) throw badRequest("Ce RIDA n'a pas de projet ASANA : renseignez-le dans la liste des RIDA");
    const token = await asanaToken();
    const settings = await asanaPaged(
        token,
        `/projects/${encodeURIComponent(projet)}/custom_field_settings?opt_fields=custom_field.name`
    );
    const renommes: Array<{ ancien: string; nouveau: string }> = [];
    for (const k of CLES_CHAMPS) {
        if (!avant[k] || !apres[k] || normaliser(avant[k]) === normaliser(apres[k])) continue;
        const champ = settings.find(s => normaliser(String(s?.custom_field?.name ?? '')) === normaliser(avant[k]));
        if (!champ?.custom_field?.gid) continue;
        await asanaApi(token, `/custom_fields/${encodeURIComponent(String(champ.custom_field.gid))}`, {
            method: 'PUT',
            body: { data: { name: apres[k] } }
        });
        renommes.push({ ancien: String(champ.custom_field.name), nouveau: apres[k] });
    }
    return renommes;
}

/** Champs personnalisés du projet qui portent l'un des noms configurés ; les autres sont ignorés */
export function champsConnus(settings: any[], libelles: Record<CleChamp, string> = LIBELLES_CHAMPS_DEFAUT): Champs {
    const champs: Champs = {};
    for (const s of settings) {
        const c = s?.custom_field;
        const nom = normaliser(String(c?.name ?? ''));
        const cible = nom ? CLES_CHAMPS.find(k => normaliser(libelles[k]) === nom) : undefined;
        if (!c?.gid || !cible || champs[cible]) continue;
        champs[cible] = {
            gid: String(c.gid),
            sorte: String(c.resource_subtype ?? 'text'),
            options: (c.enum_options ?? [])
                .filter((o: any) => o?.enabled !== false)
                .map((o: any) => ({ gid: String(o.gid), nom: String(o.name ?? '') }))
        };
    }
    return champs;
}

function valeurChamp(champ: ChampAsana, valeur: string | number, avert: Set<string>, nom: string) {
    if (champ.sorte === 'date') return valeur ? { date: String(valeur) } : null;
    if (champ.sorte === 'number') return typeof valeur === 'number' ? valeur : Number(valeur) || null;
    if (champ.sorte === 'enum') {
        const o = champ.options.find(x => normaliser(x.nom) === normaliser(String(valeur)));
        if (!o && valeur !== '')
            avert.add(`Champ ASANA « ${nom} » : la valeur « ${valeur} » n'existe pas, champ laissé vide`);
        return o?.gid ?? null;
    }
    return String(valeur);
}

export interface Charge {
    name: string;
    notes: string;
    due_on: string | null;
    completed: boolean;
    assignee?: string;
    custom_fields?: Record<string, string | number | { date: string } | null>;
}

export function construireCharge(
    rida: Pick<RidaSync, 'nom'>,
    l: LigneSync,
    correspondances: Map<string, string>,
    champs: Champs,
    avert: Set<string>
): Charge {
    const charge: Charge = {
        name: titreTache(l),
        notes: notesTache(rida, l),
        due_on: l.date_cible || null,
        completed: STATUTS_FERMES.includes(l.statut)
    };
    const assigne = correspondances.get(cle(l.porteur));
    if (assigne) charge.assignee = assigne;
    else if (l.porteur.trim()) avert.add(`Porteur « ${l.porteur} » sans correspondance ASANA : tâche non assignée`);
    const valeurs: Array<[keyof Champs, string, string | number]> = [
        ['type', 'Type', l.type],
        ['statut', 'Statut', l.statut],
        ['priorite', 'Priorité', l.priorite],
        ['thematique', 'Thématique', l.thematique],
        ['numero', 'N° RIDA', l.numero],
        ['origine', 'Origine', l.origine],
        ['porteur', 'Porteur', l.porteur],
        ['ouverture', 'Ouverture', l.date_ouverture ?? ''],
        ['cloture', 'Clôture', l.date_cloture ?? ''],
        ['diffusion', 'À diffuser', l.diffusable ? 'Oui' : 'Non']
    ];
    for (const [k, nom, v] of valeurs) {
        const champ = champs[k];
        if (!champ) continue;
        const cf = (charge.custom_fields ??= {});
        cf[champ.gid] = valeurChamp(champ, v, avert, nom);
    }
    return charge;
}

export const empreinte = (c: Charge) =>
    crypto.createHash('sha256').update(JSON.stringify(c)).digest('hex').slice(0, 32);

/** Texte d'un commentaire poussé comme commentaire de tâche */
export function texteCommentaire(c: { date: string | null; auteur_nom: string; texte: string }) {
    const [a, m, j] = (c.date ?? '').split('-');
    const date = a && m && j ? `${j}/${m}/${a}` : 'sans date';
    return `[${date}]${c.auteur_nom ? ` ${c.auteur_nom} :` : ''} ${c.texte}`.trim();
}

// ---------- Correspondances porteur ↔ utilisateur ASANA (administrateur) ----------

export const listCorrespondances = () => prisma.ridaAsanaCorrespondance.findMany({ orderBy: { porteur: 'asc' } });

export async function saveCorrespondance(corps: any) {
    const porteur = String(corps?.porteur ?? '').trim();
    const gid = String(corps?.asana_user_gid ?? '').trim();
    if (!porteur || porteur.length > 120) throw badRequest('Porteur obligatoire (120 caractères au plus)');
    if (!/^\d{1,30}$/.test(gid)) throw badRequest("Identifiant d'utilisateur ASANA invalide");
    const nom = String(corps?.asana_user_nom ?? '')
        .trim()
        .slice(0, 200);
    const existant = (await listCorrespondances()).find(c => cle(c.porteur) === cle(porteur));
    if (existant)
        await prisma.ridaAsanaCorrespondance.update({
            where: { id: existant.id },
            data: { porteur, asana_user_gid: gid, asana_user_nom: nom }
        });
    else await prisma.ridaAsanaCorrespondance.create({ data: { porteur, asana_user_gid: gid, asana_user_nom: nom } });
    return { success: true };
}

export async function deleteCorrespondance(id: unknown) {
    await prisma.ridaAsanaCorrespondance.deleteMany({ where: { id: idParam(id) } });
    return { success: true };
}

/** Utilisateurs de l'espace de travail ASANA configuré, pour choisir une correspondance */
export async function utilisateursAsana() {
    const ws = await getSetting('asana_workspace_gid');
    if (!ws)
        throw badRequest("Espace de travail ASANA non configuré : voir la configuration Asana de l'administration");
    const liste = await asanaPaged(
        await asanaToken(),
        `/workspaces/${encodeURIComponent(ws)}/users?opt_fields=name,email`
    );
    return liste.map((u: any) => ({ gid: String(u.gid), nom: String(u.name ?? ''), email: String(u.email ?? '') }));
}

/** Projets ASANA de l'espace de travail configuré (non archivés), pour relier un RIDA à son projet */
export async function projetsAsana() {
    const ws = await getSetting('asana_workspace_gid');
    if (!ws)
        throw badRequest("Espace de travail ASANA non configuré : voir la configuration Asana de l'administration");
    const liste = await asanaPaged(
        await asanaToken(),
        `/projects?workspace=${encodeURIComponent(ws)}&archived=false&opt_fields=name,permalink_url`
    );
    return liste
        .map((p: any) => ({
            gid: String(p.gid),
            nom: String(p.name ?? ''),
            url: String(p.permalink_url ?? `https://app.asana.com/0/${p.gid}`)
        }))
        .sort((a: { nom: string }, b: { nom: string }) => a.nom.localeCompare(b.nom, 'fr'));
}

const PREFIXE_LIEN = 'Lien RIDA : ';

/** Pose (ou met à jour) dans la description du projet ASANA le lien vers le RIDA de l'application. Sans effet sur
 *  l'envoi si ASANA refuse : le lien est un confort, pas une donnée. */
async function poserLienRida(token: string, projet: string, rida: { id: number; nom: string }) {
    try {
        const url = `${backgroundAppUrl().replace(/\/$/, '')}/rida`;
        const ligne = `${PREFIXE_LIEN}${rida.nom} — ${url}`;
        const r = await asanaApi(token, `/projects/${encodeURIComponent(projet)}?opt_fields=notes`);
        const notes = String(r?.data?.notes ?? '');
        const lignes = notes.split('\n');
        const i = lignes.findIndex(l => l.startsWith(PREFIXE_LIEN));
        if (i >= 0) lignes[i] = ligne;
        else lignes.push(ligne);
        const nouvelles = lignes.join('\n').replace(/^\n+/, '');
        if (nouvelles !== notes)
            await asanaApi(token, `/projects/${encodeURIComponent(projet)}`, {
                method: 'PUT',
                body: { data: { notes: nouvelles } }
            });
    } catch {
        /* confort seulement */
    }
}

// ---------- Plan et exécution ----------

export type Portee = 'tout' | 'modifiees' | 'selection';
export type Action = 'creation' | 'maj' | 'ignoree';

export interface ResultatLigne {
    ligne_id: number;
    numero: number;
    titre: string;
    action: Action;
    /** Commentaires à pousser (aperçu) ou poussés (envoi) */
    commentaires: number;
    /** Pourquoi la ligne est ignorée, ou précision sur l'action */
    raison?: string;
    resultat?: 'ok' | 'erreur';
    message?: string;
}

export interface Rapport {
    rida_id: number;
    mode: 'apercu' | 'envoi';
    projet_gid: string;
    section: 'existante' | 'a_creer' | 'creee';
    lignes: ResultatLigne[];
    orphelines: Array<{ gid: string; nom: string }>;
    avertissements: string[];
    totaux: {
        creees: number;
        maj: number;
        ignorees: number;
        erreurs: number;
        orphelines: number;
        commentaires: number;
    };
    journal_id?: number;
    /** Tableau écrit dans le brief du projet (sur demande) */
    brief?: ResultatBrief;
    /** Classeur Excel joint au projet (sur demande) */
    piece_jointe?: ResultatPieceJointe;
}

const GID_URL = /\/(?:0|project)\/(\d{5,})/;
export function gidProjet(rida: Pick<RidaSync, 'asana_project_gid' | 'asana_project_url'>) {
    return rida.asana_project_gid || GID_URL.exec(rida.asana_project_url ?? '')?.[1] || '';
}

async function chargerRida(id: unknown) {
    const rida = await prisma.rida.findUnique({ where: { id: idParam(id) } });
    if (!rida) throw notFound('RIDA introuvable');
    return rida;
}

async function sectionDe(token: string, rida: RidaSync, projet: string) {
    const sections = await asanaPaged(token, `/projects/${encodeURIComponent(projet)}/sections?opt_fields=name`);
    const trouvee =
        sections.find((s: any) => String(s.gid) === rida.asana_section_gid) ??
        sections.find((s: any) => cle(String(s.name ?? '')) === cle(NOM_SECTION));
    return trouvee ? String(trouvee.gid) : '';
}

interface Contexte {
    rida: RidaSync;
    projet: string;
    token: string;
    sectionGid: string;
    champs: Champs;
    correspondances: Map<string, string>;
    lignes: LigneSync[];
    commentairesEnAttente: Map<number, Array<{ id: number; date: string | null; auteur_nom: string; texte: string }>>;
}

async function contexte(id: unknown): Promise<Contexte> {
    const rida = await chargerRida(id);
    const projet = gidProjet(rida);
    if (!projet) throw badRequest("Ce RIDA n'a pas de projet ASANA : renseignez-le dans la liste des RIDA");
    const token = await asanaToken();
    const [sectionGid, settings, corr, lignes] = await Promise.all([
        sectionDe(token, rida, projet),
        asanaPaged(
            token,
            `/projects/${encodeURIComponent(projet)}/custom_field_settings?opt_fields=custom_field.name,custom_field.resource_subtype,custom_field.enum_options.name,custom_field.enum_options.enabled`
        ),
        listCorrespondances(),
        prisma.ridaLigne.findMany({ where: { rida_id: rida.id }, orderBy: [{ ordre: 'asc' }, { numero: 'asc' }] })
    ]);
    const attente = (
        await enLots(
            lignes.map(l => l.id),
            lot => prisma.ridaCommentaire.findMany({ where: { ligne_id: { in: lot }, asana_gid: null } })
        )
    ).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.id - b.id);
    const parLigne = new Map<number, Contexte['commentairesEnAttente'] extends Map<number, infer V> ? V : never>();
    for (const c of attente) parLigne.set(c.ligne_id, [...(parLigne.get(c.ligne_id) ?? []), c]);
    return {
        rida,
        projet,
        token,
        sectionGid,
        champs: champsConnus(settings, await libellesChamps()),
        correspondances: new Map(corr.map(c => [cle(c.porteur), c.asana_user_gid])),
        lignes,
        commentairesEnAttente: parLigne
    };
}

function choisirLignes(ctx: Contexte, portee: Portee, ids: unknown) {
    if (portee === 'selection') {
        const voulues = new Set(Array.isArray(ids) ? ids.map(Number) : []);
        if (!voulues.size) throw badRequest('Aucune ligne sélectionnée');
        return ctx.lignes.filter(l => voulues.has(l.id));
    }
    return ctx.lignes;
}

function planifier(ctx: Contexte, portee: Portee, ids: unknown, avert: Set<string>) {
    const retenues = choisirLignes(ctx, portee, ids);
    const charges = new Map<number, Charge>();
    const lignes: ResultatLigne[] = retenues.map(l => {
        const charge = construireCharge(ctx.rida, l, ctx.correspondances, ctx.champs, avert);
        charges.set(l.id, charge);
        const commentaires = ctx.commentairesEnAttente.get(l.id)?.length ?? 0;
        const base = { ligne_id: l.id, numero: l.numero, titre: charge.name, commentaires };
        if (!l.asana_gid) return { ...base, action: 'creation' as const };
        const change = l.asana_hash !== empreinte(charge);
        if (portee === 'selection' || change)
            return { ...base, action: 'maj' as const, ...(change ? {} : { raison: 'mise à jour forcée (sélection)' }) };
        if (commentaires) return { ...base, action: 'maj' as const, raison: 'nouveaux commentaires seulement' };
        return { ...base, action: 'ignoree' as const, raison: 'inchangée depuis la dernière synchronisation' };
    });
    return { lignes, charges };
}

async function orphelines(ctx: Contexte, ridaId: number) {
    if (!ctx.sectionGid) return [];
    // Identifiants relus en base : un envoi vient peut-être de créer des tâches
    const lignes = await prisma.ridaLigne.findMany({ where: { rida_id: ridaId }, select: { asana_gid: true } });
    const connus = new Set(lignes.map(l => l.asana_gid).filter(Boolean));
    const taches = await asanaPaged(ctx.token, `/sections/${encodeURIComponent(ctx.sectionGid)}/tasks?opt_fields=name`);
    return taches
        .filter((t: any) => !connus.has(String(t.gid)))
        .map((t: any) => ({ gid: String(t.gid), nom: String(t.name ?? '') }));
}

const totaux = (lignes: ResultatLigne[], nbOrphelines: number, envoi: boolean): Rapport['totaux'] => ({
    creees: lignes.filter(l => l.action === 'creation' && (!envoi || l.resultat === 'ok')).length,
    maj: lignes.filter(l => l.action === 'maj' && (!envoi || l.resultat === 'ok')).length,
    ignorees: lignes.filter(l => l.action === 'ignoree').length,
    erreurs: lignes.filter(l => l.resultat === 'erreur').length,
    orphelines: nbOrphelines,
    commentaires: lignes.reduce((n, l) => n + (!envoi || l.resultat === 'ok' ? l.commentaires : 0), 0)
});

/** Aperçu : ce qui serait créé, mis à jour ou ignoré. Aucune écriture, ni dans ASANA ni dans l'application. */
export async function apercu(id: unknown, corps: any): Promise<Rapport> {
    const portee = lirePortee(corps);
    const ctx = await contexte(id);
    const avert = new Set<string>();
    const { lignes } = planifier(ctx, portee, corps?.lignes, avert);
    const orph = portee === 'selection' ? [] : await orphelines(ctx, ctx.rida.id);
    return {
        rida_id: ctx.rida.id,
        mode: 'apercu',
        projet_gid: ctx.projet,
        section: ctx.sectionGid ? 'existante' : 'a_creer',
        lignes,
        orphelines: orph,
        avertissements: [...avert],
        totaux: totaux(lignes, orph.length, false)
    };
}

function lirePortee(corps: any): Portee {
    const p = String(corps?.portee ?? 'modifiees');
    if (p !== 'tout' && p !== 'modifiees' && p !== 'selection') throw badRequest('Portée de synchronisation invalide');
    return p;
}

const messageErreur = (e: unknown) => (e instanceof Error ? e.message : 'Erreur inconnue');

/** Envoi vers ASANA, ligne par ligne : une erreur n'arrête pas les autres (sauf jeton refusé) */
export async function envoyer(id: unknown, corps: any, userId: number): Promise<Rapport> {
    const portee = lirePortee(corps);
    const ridaId = idParam(id);
    if (enCours.has(ridaId)) throw new HttpError(409, 'Une synchronisation de ce RIDA est déjà en cours');
    enCours.add(ridaId);
    try {
        const ctx = await contexte(ridaId);
        const avert = new Set<string>();
        const { lignes, charges } = planifier(ctx, portee, corps?.lignes, avert);
        // Mode « tableau » : aucune tâche n'est créée ni modifiée, seuls le brief et le classeur sont publiés
        const avecTaches = corps?.taches !== false;
        if (!avecTaches)
            for (const l of lignes) {
                l.action = 'ignoree';
                l.raison = 'tâches non publiées (mode tableau)';
            }
        const suivi: Progression = {
            etape: avecTaches ? 'Écriture des tâches dans ASANA' : 'Préparation',
            total: lignes.filter(l => l.action !== 'ignoree').length,
            faites: 0,
            derniere: ''
        };
        progressions.set(ridaId, suivi);

        let sectionGid = ctx.sectionGid;
        let section: Rapport['section'] = sectionGid ? 'existante' : 'a_creer';
        const aTraiter = lignes.filter(l => l.action !== 'ignoree');
        if (!sectionGid && aTraiter.length) {
            const r = await asanaApi(ctx.token, `/projects/${encodeURIComponent(ctx.projet)}/sections`, {
                method: 'POST',
                body: { data: { name: NOM_SECTION } }
            });
            sectionGid = String(r.data.gid);
            section = 'creee';
        }
        if (sectionGid && sectionGid !== ctx.rida.asana_section_gid)
            await prisma.rida.update({ where: { id: ridaId }, data: { asana_section_gid: sectionGid } });

        let interrompu = false;
        for (const res of lignes) {
            if (res.action === 'ignoree') continue;
            if (interrompu) {
                res.resultat = 'erreur';
                res.message = 'Non traitée : jeton ASANA refusé';
                continue;
            }
            const ligne = ctx.lignes.find(l => l.id === res.ligne_id)!;
            const charge = charges.get(ligne.id)!;
            try {
                let gid = ligne.asana_gid ?? '';
                if (gid) {
                    try {
                        await asanaApi(ctx.token, `/tasks/${encodeURIComponent(gid)}`, {
                            method: 'PUT',
                            body: { data: charge }
                        });
                    } catch (e) {
                        if ((e as any).statutAsana !== 404) throw e;
                        gid = '';
                        res.action = 'creation';
                        res.raison = 'tâche supprimée dans ASANA : recréée';
                    }
                }
                if (!gid) {
                    // ASANA n'accepte pas « memberships » à la création : la tâche est créée dans le projet, puis rangée
                    // dans la section
                    const r = await asanaApi(ctx.token, '/tasks', {
                        method: 'POST',
                        body: { data: { ...charge, projects: [ctx.projet] } }
                    });
                    gid = String(r.data.gid);
                    await prisma.ridaLigne.update({ where: { id: ligne.id }, data: { asana_gid: gid } });
                    try {
                        await asanaApi(ctx.token, `/sections/${encodeURIComponent(sectionGid)}/addTask`, {
                            method: 'POST',
                            body: { data: { task: gid } }
                        });
                    } catch (e) {
                        avert.add(
                            `Tâche « ${charge.name} » créée mais non rangée dans la section RIDA : ${messageErreur(e)}`
                        );
                    }
                }
                // Mémorisé tout de suite : si un commentaire échoue, la tâche n'est pas recréée au prochain envoi
                await prisma.ridaLigne.update({
                    where: { id: ligne.id },
                    data: { asana_gid: gid, asana_hash: empreinte(charge), asana_synced_at: sqlTimestamp() }
                });
                let poses = 0;
                for (const c of ctx.commentairesEnAttente.get(ligne.id) ?? []) {
                    const r = await asanaApi(ctx.token, `/tasks/${encodeURIComponent(gid)}/stories`, {
                        method: 'POST',
                        body: { data: { text: texteCommentaire(c) } }
                    });
                    await prisma.ridaCommentaire.update({
                        where: { id: c.id },
                        data: { asana_gid: String(r.data.gid) }
                    });
                    poses++;
                }
                res.commentaires = poses;
                res.resultat = 'ok';
            } catch (e) {
                res.resultat = 'erreur';
                res.message = messageErreur(e);
                if ((e as any).statutAsana === 401) interrompu = true;
            }
            suivi.faites++;
            suivi.derniere = charge.name;
        }

        suivi.etape = "Lien vers l'application dans la description du projet";
        if (!interrompu) await poserLienRida(ctx.token, ctx.projet, { id: ridaId, nom: ctx.rida.nom });
        if (corps?.brief === true) suivi.etape = 'Écriture du tableau dans le brief du projet';
        const brief =
            !interrompu && corps?.brief === true
                ? await ecrireBrief(
                      ctx.token,
                      ctx.projet,
                      ctx.rida.nom,
                      await prisma.ridaLigne.findMany({ where: { rida_id: ridaId }, orderBy: { numero: 'asc' } })
                  )
                : undefined;

        if (corps?.piece_jointe === true) suivi.etape = 'Envoi du classeur Excel (onglet Connaissances)';
        const piece_jointe =
            !interrompu && corps?.piece_jointe === true
                ? await joindreClasseur(ctx.token, ctx.projet, ridaId)
                : undefined;
        suivi.etape = 'Journal';

        const orph = portee === 'selection' ? [] : await orphelines({ ...ctx, sectionGid }, ridaId).catch(() => []);
        const t = totaux(lignes, orph.length, true);
        const detail = lignes.filter(l => l.action !== 'ignoree' || l.resultat).slice(0, MAX_DETAIL_JOURNAL);
        const journal = await prisma.ridaSyncJournal.create({
            data: {
                rida_id: ridaId,
                mode: 'envoi',
                auteur_id: userId,
                nb_creees: t.creees,
                nb_maj: t.maj,
                nb_ignorees: t.ignorees,
                nb_erreurs: t.erreurs,
                nb_orphelines: t.orphelines,
                nb_commentaires: t.commentaires,
                detail: JSON.stringify({
                    lignes: detail,
                    orphelines: orph,
                    avertissements: [...avert],
                    brief,
                    piece_jointe
                })
            }
        });
        return {
            rida_id: ridaId,
            mode: 'envoi',
            projet_gid: ctx.projet,
            section,
            lignes,
            orphelines: orph,
            avertissements: [...avert],
            totaux: t,
            journal_id: journal.id,
            brief,
            piece_jointe
        };
    } finally {
        enCours.delete(ridaId);
        progressions.delete(ridaId);
    }
}

// ---------- Journal ----------

export async function listJournal(id: unknown) {
    const ridaId = idParam(id);
    const entrees = await prisma.ridaSyncJournal.findMany({
        where: { rida_id: ridaId },
        orderBy: { id: 'desc' },
        take: 50
    });
    const auteurs = await prisma.user.findMany({
        where: { id: { in: entrees.map(e => e.auteur_id).filter((x): x is number => x !== null) } },
        select: { id: true, prenom: true, nom: true }
    });
    const nom = new Map(auteurs.map(a => [a.id, `${a.prenom} ${a.nom}`.trim()]));
    return entrees.map(({ detail: _detail, ...e }) => ({ ...e, auteur_nom: nom.get(e.auteur_id ?? -1) ?? '' }));
}

/** Efface une entrée du journal, ou tout le journal du RIDA. Les tâches ASANA et leurs liens ne sont pas touchés. */
export async function supprimerJournal(id: unknown, journalId?: unknown) {
    const where = { rida_id: idParam(id), ...(journalId === undefined ? {} : { id: idParam(journalId) }) };
    const { count } = await prisma.ridaSyncJournal.deleteMany({ where });
    if (journalId !== undefined && !count) throw notFound('Entrée de journal introuvable');
    return count;
}

export async function detailJournal(id: unknown, journalId: unknown) {
    const e = await prisma.ridaSyncJournal.findFirst({ where: { id: idParam(journalId), rida_id: idParam(id) } });
    if (!e) throw notFound('Entrée de journal introuvable');
    let detail: unknown = {};
    try {
        detail = JSON.parse(e.detail);
    } catch {
        /* détail illisible : entrée affichée sans lignes */
    }
    return { ...e, detail };
}
