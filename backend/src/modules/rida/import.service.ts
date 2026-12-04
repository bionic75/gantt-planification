// Import du classeur de suivi dans les RIDA : analyse des onglets, aperçu des normalisations et des anomalies,
// import rejouable (une ligne déjà importée n'est jamais dupliquée ni écrasée sans choix explicite)
import { prisma } from '../../db/prisma.ts';
import { badRequest } from '../../lib/http-error.ts';
import { samuNumber } from '../../lib/samu.ts';
import { differences, journaliser, nomAuteur } from './rida.historique.ts';
import { aujourdhuiParis } from './rida.service.ts';
import { garantirReferentiels } from './rida.referentiels.ts';
import { decouperCommentaires } from './import.commentaires.ts';
import { extraireLignes, listerFeuilles, ouvrir, CHAMPS } from './import.classeur.ts';
import { lireDate, lireTag, nettoyer, proposer, separerOrigine, cle } from './import.normalisation.ts';
import type { Champ, FeuilleLue, LigneBrute, Mapping } from './import.classeur.ts';
import type { NatureImport } from './import.normalisation.ts';

const sansZeros = (n: unknown) =>
    String(n ?? '')
        .replace(/^0+(?=\d)/, '')
        .toUpperCase();
const MAX_OCTETS = 30 * 1024 * 1024;
const NATURES: NatureImport[] = ['statut', 'priorite', 'type', 'thematique', 'origine'];
const REFERENTIEL_DE: Record<NatureImport, string> = {
    statut: 'statut',
    priorite: 'priorite',
    type: 'type',
    thematique: 'thematique',
    origine: 'origine'
};

/** Règles choisies par l'utilisateur : par nature, valeur source (forme normalisée) → valeur cible ('' : laisser vide) */
export type Regles = Partial<Record<NatureImport, Record<string, string>>>;

export interface DemandeFeuille {
    nom: string;
    mapping?: Mapping;
    /** RIDA existant, ou RIDA à créer */
    ridaId?: number | null;
    /** Projet ASANA à relier au RIDA (identifiant) */
    asanaProjetGid?: string | null;
    creer?: { nom?: string; type?: 'samu' | 'transverse' | 'modele'; statut?: 'actif' | 'transverse' | 'historique' };
}

export function decoder(contenuBase64: unknown) {
    if (typeof contenuBase64 !== 'string' || !contenuBase64) throw badRequest('Fichier manquant');
    const tampon = Buffer.from(contenuBase64, 'base64');
    if (tampon.length > MAX_OCTETS) throw badRequest('Fichier trop volumineux (30 Mo au plus)');
    // Classeur .xlsx : archive ZIP (« PK ») ; tout autre contenu serait lu comme du texte
    if (tampon.length < 4 || tampon[0] !== 0x50 || tampon[1] !== 0x4b)
        throw badRequest('Fichier illisible : classeur Excel (.xlsx) attendu');
    try {
        return ouvrir(tampon);
    } catch {
        throw badRequest('Fichier illisible : classeur Excel (.xlsx) attendu');
    }
}

// ---------- Analyse ----------

export async function analyser(contenu: unknown) {
    const wb = decoder(contenu);
    const projets = await prisma.affectationProject.findMany({ select: { id: true, samu_name: true } });
    const ridas = await prisma.rida.findMany({ select: { id: true, nom: true, projet_id: true } });
    return {
        feuilles: listerFeuilles(wb).map(f => {
            const numero = /^(\d{2,3}[AB]?)_/.exec(f.nom)?.[1];
            const projet = numero
                ? projets.find(p => sansZeros(samuNumber(p.samu_name)) === sansZeros(numero))
                : undefined;
            const existant = ridas.find(r => cle(r.nom) === cle(f.nom));
            return {
                ...f,
                projet: projet ? { id: projet.id, nom: projet.samu_name } : null,
                ridaExistant: existant?.id ?? null
            };
        })
    };
}

// ---------- Conversion d'une ligne ----------

interface LigneConvertie {
    ligneExcel: number;
    numero: number | null;
    donnees: {
        diffusable: number;
        origine: string;
        origine_detail: string;
        type: string;
        thematique: string;
        description: string;
        date_ouverture: string | null;
        date_cible: string | null;
        date_cloture: string | null;
        statut: string;
        priorite: string;
        porteur: string;
        notes_internes_ans: string;
    };
    commentaires: ReturnType<typeof decouperCommentaires>;
    anomalies: string[];
}

export interface Anomalie {
    feuille: string;
    ligne: number;
    message: string;
}

/** Valeur cible : règle de l'utilisateur, sinon proposition automatique */
function cibler(nature: NatureImport, brut: unknown, regles: Regles, referentiel: string[]) {
    const v = nettoyer(brut);
    if (!v) return { valeur: '', anomalie: '' };
    const regle = regles[nature]?.[cle(v)];
    if (regle !== undefined) return { valeur: regle, anomalie: '' };
    const p = proposer(nature, v, referentiel);
    if (p.cible !== null) return { valeur: p.cible, anomalie: '' };
    return { valeur: '', anomalie: `${nature} « ${v} » non reconnu${p.etat === 'arbitrer' ? ' (à arbitrer)' : ''}` };
}

function convertir(brute: LigneBrute, regles: Regles, referentiels: Record<NatureImport, string[]>): LigneConvertie {
    const anomalies: string[] = [];
    const note = (a: string) => a && anomalies.push(a);

    const numeroLu = Number.parseInt(nettoyer(brute.numero), 10);
    const numero = Number.isInteger(numeroLu) && numeroLu > 0 ? numeroLu : null;
    if (numero === null && nettoyer(brute.numero)) note(`numéro « ${nettoyer(brute.numero)} » illisible`);

    const tag = lireTag(brute.tag);
    if (tag.anomalie) note(`Tag « ${nettoyer(brute.tag)} » non reconnu`);

    const statut = cibler('statut', brute.statut, regles, referentiels.statut);
    const priorite = cibler('priorite', brute.priorite, regles, referentiels.priorite);
    const type = cibler('type', brute.type, regles, referentiels.type);
    const thematique = cibler('thematique', brute.thematique, regles, referentiels.thematique);
    note(statut.anomalie);
    note(priorite.anomalie);
    if (!nettoyer(brute.type)) note('type vide : Action par défaut');
    note(type.anomalie);

    const { origine: origineBrute, detail } = separerOrigine(brute.origine);
    const origine = cibler('origine', origineBrute, regles, referentiels.origine);

    const dates = (['date_ouverture', 'date_cible', 'date_cloture'] as const).map(c => {
        const d = lireDate(brute[c]);
        if (d.illisible) note(`${c.replace('date_', 'date ')} « ${nettoyer(brute[c])} » illisible`);
        return d.iso;
    });
    const [ouverture, cible, cloture] = dates;
    const statutFinal = statut.valeur || 'En cours';

    if (cible && ouverture && cible < ouverture) note("date cible antérieure à la date d'ouverture");
    if (cloture && statutFinal !== 'Clos' && statutFinal !== 'Annulé') note('date de clôture sans statut Clos');
    if (!cloture && statutFinal === 'Clos') note('statut Clos sans date de clôture');
    if (cloture && cloture > aujourdhuiParis()) note(`date de clôture aberrante (${cloture})`);

    const commentaires = decouperCommentaires(brute.commentaires, ouverture ?? cible);
    if (commentaires.some(c => c.aRevoir)) note('commentaires : dates à revoir');

    return {
        ligneExcel: brute.ligneExcel,
        numero,
        donnees: {
            diffusable: tag.diffusable ? 1 : 0,
            origine: origine.valeur,
            origine_detail: detail,
            type: type.valeur || 'Action',
            thematique: thematique.valeur,
            description: nettoyer(brute.description).length ? String(brute.description).trim() : '',
            date_ouverture: ouverture,
            date_cible: cible,
            date_cloture: cloture,
            statut: statutFinal,
            priorite: priorite.valeur,
            porteur: nettoyer(brute.porteur),
            notes_internes_ans: String(brute.notes ?? '').trim()
        },
        commentaires,
        anomalies
    };
}

async function valeursReferentiels(): Promise<Record<NatureImport, string[]>> {
    await garantirReferentiels();
    const lignes = await prisma.ridaReferentiel.findMany({ where: { actif: 1 } });
    return Object.fromEntries(NATURES.map(n => [n, lignes.filter(l => l.nature === n).map(l => l.valeur)])) as Record<
        NatureImport,
        string[]
    >;
}

// ---------- Aperçu ----------

export async function apercu(contenu: unknown, demandes: DemandeFeuille[], regles: Regles = {}) {
    const wb = decoder(contenu);
    const referentiels = await valeursReferentiels();
    const lues = new Map(listerFeuilles(wb).map(f => [f.nom, f]));
    const inventaire: Record<NatureImport, Map<string, { source: string; nb: number }>> = Object.fromEntries(
        NATURES.map(n => [n, new Map()])
    ) as never;
    const anomalies: Anomalie[] = [];
    const feuilles = [];

    for (const d of demandes) {
        const feuille = lues.get(d.nom);
        if (!feuille || feuille.format === 'hors') throw badRequest(`Onglet « ${d.nom} » non importable`);
        const mapping = d.mapping ?? feuille.mapping;
        const { lignes, sansDescription } = extraireLignes(wb, d.nom, mapping);
        const vus = new Set<number>();
        let nbAnomalies = 0;
        for (const brute of lignes) {
            for (const nature of NATURES) {
                const champ = nature === 'origine' ? separerOrigine(brute.origine).origine : brute[nature as Champ];
                const v = nettoyer(champ);
                if (!v) continue;
                const e = inventaire[nature].get(cle(v));
                if (e) e.nb++;
                else inventaire[nature].set(cle(v), { source: v, nb: 1 });
            }
            const c = convertir(brute, regles, referentiels);
            if (c.numero !== null) {
                if (vus.has(c.numero)) c.anomalies.push(`numéro ${c.numero} en double`);
                vus.add(c.numero);
            }
            for (const message of c.anomalies) anomalies.push({ feuille: d.nom, ligne: c.ligneExcel, message });
            nbAnomalies += c.anomalies.length;
        }
        for (const ligne of sansDescription)
            anomalies.push({
                feuille: d.nom,
                ligne,
                message: 'description vide, autres champs renseignés (ligne ignorée)'
            });
        feuilles.push({ nom: d.nom, lignes: lignes.length, anomalies: nbAnomalies + sansDescription.length });
    }

    const valeurs = Object.fromEntries(
        NATURES.map(n => [
            n,
            [...inventaire[n].entries()]
                .map(([k, { source, nb }]) => {
                    const regle = regles[n]?.[k];
                    const p = proposer(n, source, referentiels[n]);
                    return {
                        source,
                        nb,
                        cible: regle !== undefined ? regle : (p.cible ?? ''),
                        etat: regle !== undefined ? 'ok' : p.etat
                    };
                })
                .sort((a, b) => b.nb - a.nb)
        ])
    );
    return { feuilles, valeurs, anomalies: anomalies.slice(0, 2000), nbAnomalies: anomalies.length };
}

// ---------- Import ----------

export interface OptionsImport {
    ecraser?: boolean;
}

interface BilanFeuille {
    feuille: string;
    rida: string;
    ridaId: number;
    lues: number;
    importees: number;
    dejaPresentes: number;
    misesAJour: number;
    renumerotees: number;
    commentaires: number;
    anomalies: Anomalie[];
}

/** Relie le RIDA au projet ASANA choisi à l'import (sans effacer un lien existant si rien n'est choisi) */
async function relierProjetAsana(cible: { id: number; nom: string }, gid: unknown) {
    const projet = typeof gid === 'string' ? gid.trim() : '';
    if (!/^\d{5,}$/.test(projet)) return cible;
    await prisma.rida.update({
        where: { id: cible.id },
        data: { asana_project_gid: projet, asana_project_url: `https://app.asana.com/0/${projet}` }
    });
    return cible;
}

async function ridaCible(d: DemandeFeuille, f: FeuilleLue, userId: number) {
    return relierProjetAsana(await ridaCibleSansLien(d, f, userId), d.asanaProjetGid);
}

async function ridaCibleSansLien(
    d: DemandeFeuille,
    f: FeuilleLue,
    userId: number
): Promise<{ id: number; nom: string }> {
    if (d.ridaId) {
        const r = await prisma.rida.findUnique({ where: { id: d.ridaId } });
        if (!r) throw badRequest(`RIDA introuvable pour l'onglet « ${d.nom} »`);
        return { id: r.id, nom: r.nom };
    }
    const nom = nettoyer(d.creer?.nom) || d.nom;
    const existant = await prisma.rida.findUnique({ where: { nom } });
    if (existant) return { id: existant.id, nom: existant.nom };
    const numero = /^(\d{2,3}[AB]?)_/.exec(nom)?.[1];
    const projet = numero
        ? (await prisma.affectationProject.findMany({ select: { id: true, samu_name: true } })).find(
              p => sansZeros(samuNumber(p.samu_name)) === sansZeros(numero)
          )
        : undefined;
    const rida = await prisma.rida.create({
        data: {
            nom,
            type: d.creer?.type ?? f.type,
            statut: d.creer?.statut ?? f.statut,
            projet_id: projet?.id ?? null,
            created_by: userId,
            updated_by: userId
        }
    });
    return { id: rida.id, nom };
}

/** Valeurs nouvelles des référentiels (acceptées par l'utilisateur à l'aperçu) ; une valeur retirée est réactivée */
async function completerReferentiels(valeurs: Array<{ nature: string; valeur: string }>) {
    for (const { nature, valeur } of valeurs) {
        const existe = await prisma.ridaReferentiel.findFirst({ where: { nature, valeur } });
        if (existe) {
            if (!existe.actif) await prisma.ridaReferentiel.update({ where: { id: existe.id }, data: { actif: 1 } });
            continue;
        }
        const dernier = await prisma.ridaReferentiel.aggregate({ where: { nature }, _max: { ordre: true } });
        await prisma.ridaReferentiel.create({ data: { nature, valeur, ordre: (dernier._max.ordre ?? 0) + 1 } });
    }
}

export async function importer(
    contenu: unknown,
    nomFichier: string,
    demandes: DemandeFeuille[],
    regles: Regles,
    options: OptionsImport,
    userId: number
) {
    const wb = decoder(contenu);
    const lues = new Map(listerFeuilles(wb).map(f => [f.nom, f]));
    const referentiels = await valeursReferentiels();
    const bilans: BilanFeuille[] = [];

    for (const d of demandes) {
        const feuille = lues.get(d.nom);
        if (!feuille || feuille.format === 'hors') throw badRequest(`Onglet « ${d.nom} » non importable`);
        const { lignes, sansDescription } = extraireLignes(wb, d.nom, d.mapping ?? feuille.mapping);
        const convertis = lignes.map(b => convertir(b, regles, referentiels));

        // Valeurs de liste nouvelles : ajoutées au référentiel (l'utilisateur les a validées à l'aperçu)
        const nouvelles: Array<{ nature: string; valeur: string }> = [];
        for (const c of convertis) {
            for (const n of ['origine', 'type', 'thematique', 'statut', 'priorite'] as const) {
                const v = c.donnees[n];
                if (
                    v &&
                    !referentiels[n].includes(v) &&
                    !nouvelles.some(x => x.nature === REFERENTIEL_DE[n] && x.valeur === v)
                )
                    nouvelles.push({ nature: REFERENTIEL_DE[n], valeur: v });
            }
        }
        await completerReferentiels(nouvelles);
        for (const n of nouvelles) referentiels[n.nature as NatureImport].push(n.valeur);

        const cible = await ridaCible(d, feuille, userId);
        const bilan: BilanFeuille = {
            feuille: d.nom,
            rida: cible.nom,
            ridaId: cible.id,
            lues: lignes.length,
            importees: 0,
            dejaPresentes: 0,
            misesAJour: 0,
            renumerotees: 0,
            commentaires: 0,
            anomalies: sansDescription.map(ligne => ({
                feuille: d.nom,
                ligne,
                message: 'description vide (ligne ignorée)'
            }))
        };

        const auteur = await nomAuteur(userId);
        await prisma.$transaction(
            async tx => {
                const existantes = await tx.ridaLigne.findMany({ where: { rida_id: cible.id } });
                const pris = new Set(existantes.map(l => l.numero));
                let prochain = Math.max(0, ...pris) + 1;
                const dernierOrdre = Math.max(0, ...existantes.map(l => l.ordre));
                let ordre = dernierOrdre;
                const vusFeuille = new Set<number>();
                const consommees = new Set<number>();

                for (const c of convertis) {
                    for (const message of c.anomalies)
                        bilan.anomalies.push({ feuille: d.nom, ligne: c.ligneExcel, message });
                    // Déjà importée : même description et même numéro ; une ligne renumérotée à l'import (numéro absent ou
                    // déjà pris) est retrouvée par sa seule description
                    const candidates = existantes.filter(
                        l => !consommees.has(l.id) && cle(l.description) === cle(c.donnees.description)
                    );
                    const doublon =
                        candidates.find(l => l.numero === c.numero) ??
                        (c.numero === null || existantes.some(l => l.numero === c.numero) ? candidates[0] : undefined);
                    if (doublon) consommees.add(doublon.id);
                    if (doublon) {
                        if (options.ecraser) {
                            const misAJour = await tx.ridaLigne.update({
                                where: { id: doublon.id },
                                data: { ...c.donnees, updated_by: userId }
                            });
                            const changements = differences(doublon, misAJour);
                            if (changements.length)
                                await journaliser(
                                    {
                                        ligneId: doublon.id,
                                        ridaId: cible.id,
                                        userId,
                                        action: 'import',
                                        changements,
                                        detail: 'Écrasée par un nouvel import du classeur'
                                    },
                                    tx,
                                    auteur
                                );
                            bilan.misesAJour++;
                        } else bilan.dejaPresentes++;
                        continue;
                    }
                    let numero = c.numero;
                    if (numero === null || pris.has(numero) || vusFeuille.has(numero)) {
                        numero = prochain;
                        bilan.renumerotees++;
                        if (c.numero !== null)
                            bilan.anomalies.push({
                                feuille: d.nom,
                                ligne: c.ligneExcel,
                                message: `numéro ${c.numero} déjà pris : ligne importée sous le n° ${numero}`
                            });
                    }
                    pris.add(numero);
                    vusFeuille.add(numero);
                    prochain = Math.max(prochain, numero + 1);
                    const ligne = await tx.ridaLigne.create({
                        data: {
                            ...c.donnees,
                            rida_id: cible.id,
                            numero,
                            ordre: ++ordre,
                            created_by: userId,
                            updated_by: userId
                        }
                    });
                    await journaliser(
                        {
                            ligneId: ligne.id,
                            ridaId: cible.id,
                            userId,
                            action: 'creation',
                            detail: 'Import du classeur Excel'
                        },
                        tx,
                        auteur,
                        false
                    );
                    // Journal : les entrées sont enregistrées de la plus ancienne à la plus récente
                    for (const e of [...c.commentaires].reverse()) {
                        const commentaire = await tx.ridaCommentaire.create({
                            data: { ligne_id: ligne.id, date: e.date, texte: e.texte, a_revoir: e.aRevoir ? 1 : 0 }
                        });
                        bilan.commentaires++;
                        for (const mention of e.mentions)
                            await tx.ridaMention.create({ data: { commentaire_id: commentaire.id, mention } });
                    }
                    bilan.importees++;
                }
                await tx.rida.update({
                    where: { id: cible.id },
                    data: { prochain_numero: prochain, updated_by: userId }
                });
            },
            { timeout: 120000, maxWait: 30000 }
        );
        bilans.push(bilan);
    }

    const rapport = {
        fichier: nomFichier,
        date: new Date().toISOString(),
        feuilles: bilans,
        total: {
            lues: bilans.reduce((n, b) => n + b.lues, 0),
            importees: bilans.reduce((n, b) => n + b.importees, 0),
            dejaPresentes: bilans.reduce((n, b) => n + b.dejaPresentes, 0),
            misesAJour: bilans.reduce((n, b) => n + b.misesAJour, 0),
            anomalies: bilans.reduce((n, b) => n + b.anomalies.length, 0)
        }
    };
    const log = await prisma.ridaImportLog.create({
        data: { user_id: userId, fichier: nomFichier.slice(0, 200), rapport: JSON.stringify(rapport) }
    });
    return { id: log.id, ...rapport };
}

export async function journal() {
    const lignes = await prisma.ridaImportLog.findMany({ orderBy: { id: 'desc' }, take: 50 });
    return lignes.map(l => ({
        id: l.id,
        fichier: l.fichier,
        created_at: l.created_at,
        total: JSON.parse(l.rapport).total
    }));
}

export async function rapport(id: number) {
    const l = await prisma.ridaImportLog.findUnique({ where: { id } });
    if (!l) throw badRequest('Rapport introuvable');
    return { id: l.id, ...JSON.parse(l.rapport) };
}

export { CHAMPS };
