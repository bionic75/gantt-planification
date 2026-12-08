// Planification des formations présentielles : un plan par SAMU, séquences enregistrées une à une, couleurs communes
import { randomUUID } from 'node:crypto';
import { prisma } from '../../db/prisma.ts';
import { sqlTimestamp } from '../../db/values.ts';
import { badRequest, notFound } from '../../lib/http-error.ts';
import { getJsonSetting, getSetting, setSetting } from '../../services/settings.ts';
import {
    calculer,
    genererPlanning,
    joursFeries,
    reporterExperts,
    sansDoublons,
    validerParametres,
    VARIANTES
} from './formations.calc.ts';
import { holidaysOfZone } from './ateliers.calc.ts';
import { BUILTIN_HOLIDAYS, zoneOfDepartment } from './ateliers.data.ts';
import type { Parametres, TypeSequence, Variante } from './formations.calc.ts';

const CLE_COULEURS = 'formation_couleurs';
export const COULEURS_DEFAUT: Record<TypeSequence, string> = {
    relais: '#f8cbad',
    ans_amu: '#b1a0c7',
    ans_autres: '#d9d2e9',
    seuls_amu: '#b7dee8',
    seuls_autres: '#daeef3'
};
const COULEUR = /^#[0-9a-f]{6}$/i;

export async function couleurs(): Promise<Record<TypeSequence, string>> {
    try {
        const stockees = JSON.parse((await getSetting(CLE_COULEURS)) || '{}');
        return { ...COULEURS_DEFAUT, ...stockees };
    } catch {
        return { ...COULEURS_DEFAUT };
    }
}

export async function enregistrerCouleurs(brut: unknown) {
    const saisies = Object.entries((brut ?? {}) as Record<string, unknown>);
    if (saisies.some(([k, v]) => !(k in COULEURS_DEFAUT) || !COULEUR.test(String(v))))
        throw badRequest('Couleur invalide (format #rrggbb)');
    const suivantes = { ...(await couleurs()), ...Object.fromEntries(saisies) };
    await setSetting(CLE_COULEURS, JSON.stringify(suivantes));
    return suivantes;
}

const samusDeployes = async () =>
    (await prisma.affectationProject.findMany({ select: { samu_name: true } }))
        .map(p => p.samu_name)
        .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));

export async function meta() {
    const projets = await prisma.affectationProject.findMany({
        select: { samu_name: true, date_mise_en_service: true }
    });
    const experts = await prisma.resource.findMany({ where: { actif: 1 }, select: { nom: true, prenom: true } });
    return {
        experts: experts
            .map(e => `${e.prenom} ${e.nom}`.trim())
            .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' })),
        samus: await samusDeployes(),
        misesEnService: Object.fromEntries(projets.map(p => [p.samu_name, p.date_mise_en_service || null])),
        couleurs: await couleurs()
    };
}

function parametresValides(brut: unknown): Parametres {
    const erreur = validerParametres(brut);
    if (erreur) throw badRequest(erreur);
    const p = brut as Parametres;
    // Seuls les champs connus sont conservés
    return {
        lundi: p.lundi,
        effectifs: {
            arm: p.effectifs.arm,
            mru: p.effectifs.mru,
            mrl: p.effectifs.mrl,
            osnp: p.effectifs.osnp,
            divers: p.effectifs.divers
        },
        dureeAmu: p.dureeAmu,
        dureeAutres: p.dureeAutres,
        ratio: p.ratio,
        relaisAmu: p.relaisAmu ?? null,
        relaisAutres: p.relaisAutres ?? null,
        salles: p.salles.map(s => ({ nom: s.nom.trim(), positions: s.positions })),
        experts: p.experts.map(e => e.trim().slice(0, 100)),
        experts2: (p.experts2 ?? []).map(e => e.trim().slice(0, 100)),
        nomsRelais: (p.nomsRelais ?? []).map(e => e.trim().slice(0, 100))
    };
}

const departementDe = (samu: unknown) => /\b(\d{1,3}|2[AB])\b/i.exec(String(samu ?? ''))?.[1]?.toUpperCase() ?? '';

export const calcul = (brut: any) => calculer(parametresValides(brut), departementDe(brut?.samu_name));

/** Jours fériés du département et vacances scolaires de sa zone (aucune zone outre-mer) */
export async function calendrier(samu: unknown) {
    const departement = departementDe(samu);
    const zone = zoneOfDepartment(departement);
    const annee = new Date().getFullYear();
    const feries = Object.fromEntries(
        Array.from({ length: 8 }, (_, i) => [...joursFeries(annee - 1 + i, departement)]).flat()
    );
    if (!zone) return { zone, feries, vacances: [] };
    const saisies = ((await getJsonSetting('school_holidays')) || {})[`zone${zone}`];
    const vacances = holidaysOfZone(zone, Array.isArray(saisies) ? saisies : []).map(v => ({
        debut: v.start,
        fin: v.end,
        nom: BUILTIN_HOLIDAYS.find(h => h[2] === zone && h[0] === v.start)?.[3] ?? 'Vacances scolaires'
    }));
    return { zone, feries, vacances };
}

/** Identifiant stable d'une séquence, auquel se rattacheront les inscriptions */
const nouvelleReference = () => `F-${randomUUID().slice(0, 8).toUpperCase()}`;

/** Sans variante : seul le dimensionnement est enregistré, le planning existant est conservé */
export async function enregistrer(corps: any) {
    const samu = String(corps?.samu_name ?? '').trim();
    if (!(await samusDeployes()).includes(samu)) throw badRequest('Ce SAMU ne figure pas dans les déploiements');
    const variante = corps?.variante as Variante | undefined;
    if (variante !== undefined && !VARIANTES.includes(variante)) throw badRequest('Proposition de planning inconnue');
    const parametres = parametresValides(corps?.parametres);
    const planning = variante ? genererPlanning(parametres, variante, departementDe(samu)) : null;

    return prisma.$transaction(async tx => {
        const existant = await tx.formationPlan.findUnique({ where: { samu_name: samu } });
        if (!planning && existant) {
            const horsSalle = await tx.formationSequence.count({
                where: { plan_id: existant.id, salle: { gte: parametres.salles.length } }
            });
            if (horsSalle) throw badRequest('Le planning utilise une salle supprimée : retenez un nouveau planning');
        }
        const data = {
            parametres: JSON.stringify(parametres),
            variante: variante ?? existant?.variante ?? '',
            // Un nouveau planning reste à valider
            valide: planning ? 0 : (existant?.valide ?? 0),
            updated_at: sqlTimestamp()
        };
        const plan = await tx.formationPlan.upsert({
            where: { samu_name: samu },
            create: { samu_name: samu, ...data },
            update: data
        });
        if (!planning && existant) {
            const ancien = JSON.parse(existant.parametres) as Parametres;
            const lues = await tx.formationSequence.findMany({ where: { plan_id: plan.id } });
            const sequences = lues.map(s => ({ ...s, formateurs: JSON.parse(s.formateurs) as string[] }));
            for (const s of sansDoublons(reporterExperts(sequences, ancien, parametres), parametres))
                await tx.formationSequence.update({
                    where: { id: s.id },
                    data: { formateurs: JSON.stringify(s.formateurs) }
                });
        }
        if (planning) {
            await tx.formationSequence.deleteMany({ where: { plan_id: plan.id } });
            await tx.formationSequence.createMany({
                data: planning.sequences.map(s => ({
                    ...s,
                    plan_id: plan.id,
                    reference: nouvelleReference(),
                    formateurs: JSON.stringify(s.formateurs)
                }))
            });
        }
        return { id: plan.id, samu_name: samu };
    });
}

const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

/** 30 minutes entre deux séquences d'une salle ; 1 heure libre entre 11h30 et 14h30 (mêmes règles à l'écran) */
function verifierPauses(s: { debut: string; fin: string }, autres: Array<{ debut: string; fin: string }>) {
    if (autres.some(a => minutes(a.debut) < minutes(s.fin) + 30 && minutes(s.debut) < minutes(a.fin) + 30))
        throw badRequest('Laissez au moins 30 minutes entre deux séquences d’une même salle');
    const jour = [s, ...autres];
    const libre = [690, 720, 750, 780, 810].some(t =>
        jour.every(x => minutes(x.fin) <= t || minutes(x.debut) >= t + 60)
    );
    if (!libre) throw badRequest('La pause méridienne doit durer au moins 1 heure');
}

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const POPULATIONS = ['RELAIS', 'AMU', 'AUTRES'] as const;

/** Séquence saisie, contrôlée par rapport au plan ; date vide : séquence mise de côté */
async function sequenceValide(corps: any, plan: { id: number; parametres: string }, id?: number) {
    const p = JSON.parse(plan.parametres) as Parametres;
    const date = String(corps?.date ?? '');
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))))
        throw badRequest('Date invalide');
    const debut = String(corps?.debut ?? '');
    const fin = String(corps?.fin ?? '');
    if (!HEURE.test(debut) || !HEURE.test(fin) || debut >= fin) throw badRequest('Horaires invalides');
    const salle = Number(corps?.salle);
    if (!Number.isInteger(salle) || !p.salles[salle]) throw badRequest('Salle inconnue');
    const population = corps?.population as (typeof POPULATIONS)[number];
    if (!POPULATIONS.includes(population)) throw badRequest('Population invalide');
    if (!Array.isArray(corps?.formateurs) || corps.formateurs.length > 6) throw badRequest('Formateurs invalides');
    const formateurs = (corps.formateurs as unknown[]).map(f => String(f).trim().slice(0, 100)).filter(Boolean);
    const couleur = corps?.couleur || null;
    if (couleur && !COULEUR.test(String(couleur))) throw badRequest('Couleur invalide (format #rrggbb)');

    // Contrôlé seulement si la place change : le contenu d'une séquence reste modifiable
    const actuelle = id ? await prisma.formationSequence.findUnique({ where: { id } }) : null;
    const deplacee =
        !actuelle ||
        actuelle.date !== date ||
        actuelle.debut !== debut ||
        actuelle.fin !== fin ||
        actuelle.salle !== salle;
    if (date && deplacee) {
        const autres = await prisma.formationSequence.findMany({
            where: { plan_id: plan.id, date, salle, ...(id ? { id: { not: id } } : {}) }
        });
        const occupee = autres.find(a => a.debut < fin && a.fin > debut);
        if (occupee) throw badRequest(`Salle déjà occupée de ${occupee.debut} à ${occupee.fin} ce jour-là`);
        verifierPauses({ debut, fin }, autres);
    }
    if (date && (deplacee || actuelle?.formateurs !== JSON.stringify(formateurs))) {
        const ailleurs = await prisma.formationSequence.findMany({
            where: {
                plan_id: plan.id,
                date,
                salle: { not: salle },
                debut: { lt: fin },
                fin: { gt: debut },
                ...(id ? { id: { not: id } } : {})
            }
        });
        const pris = new Set(ailleurs.flatMap(a => JSON.parse(a.formateurs) as string[]));
        const doublon = formateurs.find((f, i) => pris.has(f) || formateurs.indexOf(f) !== i);
        if (doublon) throw badRequest(`${doublon} est déjà mobilisé sur ce créneau`);
    }
    const type: TypeSequence =
        population === 'RELAIS'
            ? 'relais'
            : `${formateurs.some(f => !/^relais\b/i.test(f) && !p.nomsRelais?.includes(f)) ? 'ans' : 'seuls'}_${population === 'AMU' ? 'amu' : 'autres'}`;
    const positions = p.salles[salle].positions;
    return {
        date,
        debut,
        fin,
        salle,
        population,
        type,
        formateurs: JSON.stringify(formateurs),
        capacite: population === 'RELAIS' ? positions : Math.min(2 * p.ratio, positions),
        couleur
    };
}

async function sequenceExistante(id: unknown) {
    const sequence = await prisma.formationSequence.findUnique({ where: { id: Number(id) || 0 } });
    if (!sequence) throw notFound('Séquence introuvable');
    const plan = await prisma.formationPlan.findUnique({ where: { id: sequence.plan_id } });
    if (!plan) throw notFound('Plan de formation introuvable');
    return { sequence, plan };
}

const RELAIS_FIXE = 'La formation des relais est fixe : seuls ses formateurs et sa couleur se modifient';

const dater = (id: number) => prisma.formationPlan.update({ where: { id }, data: { updated_at: sqlTimestamp() } });

export async function ajouterSequence(corps: any) {
    const plan = await prisma.formationPlan.findUnique({ where: { samu_name: String(corps?.samu_name ?? '') } });
    if (!plan) throw notFound('Plan de formation introuvable');
    if (corps?.population === 'RELAIS') throw badRequest(RELAIS_FIXE);
    const data = await sequenceValide(corps, plan);
    // Une séquence supprimée puis restaurée reprend sa référence, si elle est libre
    const voulue = String(corps?.reference ?? '');
    const libre =
        /^F-[0-9A-F]{8}$/.test(voulue) && !(await prisma.formationSequence.count({ where: { reference: voulue } }));
    const reference = libre ? voulue : nouvelleReference();
    const sequence = await prisma.formationSequence.create({ data: { ...data, plan_id: plan.id, reference } });
    await dater(plan.id);
    return { id: sequence.id, samu_name: plan.samu_name };
}

export async function modifierSequence(id: unknown, corps: any) {
    const { sequence, plan } = await sequenceExistante(id);
    const data = await sequenceValide(corps, plan, sequence.id);
    const deplacee = (['date', 'debut', 'fin', 'salle', 'population'] as const).some(c => data[c] !== sequence[c]);
    if (deplacee && [sequence.population, data.population].includes('RELAIS')) throw badRequest(RELAIS_FIXE);
    await prisma.formationSequence.update({ where: { id: sequence.id }, data });
    await dater(plan.id);
    return { id: sequence.id, samu_name: plan.samu_name };
}

export async function supprimerSequence(id: unknown) {
    const { sequence, plan } = await sequenceExistante(id);
    if (sequence.population === 'RELAIS') throw badRequest(RELAIS_FIXE);
    await prisma.formationSequence.delete({ where: { id: sequence.id } });
    await dater(plan.id);
    return { id: sequence.id, samu_name: plan.samu_name };
}

export async function lire(samu: unknown) {
    const plan = await prisma.formationPlan.findUnique({ where: { samu_name: String(samu ?? '') } });
    if (!plan) return { plan: null };
    const sequences = await prisma.formationSequence.findMany({
        where: { plan_id: plan.id },
        orderBy: [{ date: 'asc' }, { salle: 'asc' }, { debut: 'asc' }]
    });
    // Séquences enregistrées avant l'ajout des références
    for (const s of sequences.filter(x => !x.reference)) {
        s.reference = nouvelleReference();
        await prisma.formationSequence.update({ where: { id: s.id }, data: { reference: s.reference } });
    }
    return {
        plan: {
            id: plan.id,
            variante: plan.variante,
            parametres: JSON.parse(plan.parametres) as Parametres,
            sequences: sequences.map(s => ({ ...s, formateurs: JSON.parse(s.formateurs) as string[] }))
        }
    };
}

/** Plans enregistrés, par ordre de démarrage */
export async function liste() {
    const plans = await prisma.formationPlan.findMany();
    const sequences = await prisma.formationSequence.findMany({ select: { plan_id: true, date: true } });
    return {
        plans: plans
            .map(p => {
                const dates = sequences.filter(s => s.plan_id === p.id).map(s => s.date);
                // Les séquences mises de côté (sans date) ne font pas partie du planning
                const places = dates.filter(Boolean).sort();
                const { effectifs } = JSON.parse(p.parametres) as Parametres;
                return {
                    samu_name: p.samu_name,
                    variante: p.variante,
                    debut: places[0] ?? null,
                    fin: places.at(-1) ?? null,
                    sequences: places.length,
                    valide: p.valide === 1,
                    apprenants: Object.values(effectifs).reduce((a, b) => a + b, 0),
                    updated_at: p.updated_at
                };
            })
            .sort((a, b) => (a.debut ?? '').localeCompare(b.debut ?? ''))
    };
}

export async function valider(corps: any) {
    const plan = await prisma.formationPlan.findUnique({ where: { samu_name: String(corps?.samu_name ?? '') } });
    if (!plan) throw notFound('Plan de formation introuvable');
    const valide = corps?.valide === true;
    if (valide && !(await prisma.formationSequence.count({ where: { plan_id: plan.id } })))
        throw badRequest('Aucun planning à valider pour ce SAMU');
    await prisma.formationPlan.update({
        where: { id: plan.id },
        data: { valide: valide ? 1 : 0, updated_at: sqlTimestamp() }
    });
    return { samu_name: plan.samu_name, valide };
}

export async function supprimerPlan(samu: unknown) {
    const plan = await prisma.formationPlan.findUnique({ where: { samu_name: String(samu ?? '') } });
    if (!plan) throw notFound('Plan de formation introuvable');
    await prisma.$transaction([
        prisma.formationSequence.deleteMany({ where: { plan_id: plan.id } }),
        prisma.formationPlan.delete({ where: { id: plan.id } })
    ]);
    return { samu_name: plan.samu_name };
}
