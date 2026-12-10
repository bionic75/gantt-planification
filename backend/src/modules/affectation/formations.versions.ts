// Plannings de formation enregistrés : photos figées du plan en cours, reprises à la demande
import { prisma } from '../../db/prisma.ts';
import { sqlTimestamp } from '../../db/values.ts';
import { badRequest, notFound } from '../../lib/http-error.ts';
import { oublier } from './formations.inscriptions.ts';
import { aFormer, relaisParDefaut, type Parametres } from './formations.calc.ts';

interface SequenceFigee {
    date: string;
    debut: string;
    fin: string;
    salle: number;
    population: string;
    type: string;
    formateurs: string;
    capacite: number;
    couleur: string | null;
    reference: string | null;
}
interface Contenu {
    parametres: Parametres;
    variante: string;
    sequences: SequenceFigee[];
}

/** Forme stable d'un planning, pour savoir si le plan en cours est déjà enregistré */
function figer(plan: { parametres: string; variante: string }, sequences: SequenceFigee[]): string {
    const contenu: Contenu = {
        parametres: JSON.parse(plan.parametres) as Parametres,
        variante: plan.variante,
        sequences: sequences
            .map(s => ({
                date: s.date,
                debut: s.debut,
                fin: s.fin,
                salle: s.salle,
                population: s.population,
                type: s.type,
                formateurs: s.formateurs,
                capacite: s.capacite,
                couleur: s.couleur,
                reference: s.reference
            }))
            .sort((a, b) => String(a.reference).localeCompare(String(b.reference)))
    };
    return JSON.stringify(contenu);
}

async function enCours(samu: unknown) {
    const plan = await prisma.formationPlan.findUnique({ where: { samu_name: String(samu ?? '') } });
    if (!plan) throw notFound('Plan de formation introuvable');
    const sequences = await prisma.formationSequence.findMany({ where: { plan_id: plan.id } });
    return { plan, sequences };
}

export async function estEnregistre(samu: string) {
    const { plan, sequences } = await enCours(samu);
    const contenu = figer(plan, sequences);
    return (await prisma.formationVersion.count({ where: { samu_name: plan.samu_name, contenu } })) > 0;
}

export async function creer(samu: unknown, auteur: string) {
    const { plan, sequences } = await enCours(samu);
    if (!sequences.length) throw badRequest('Aucun planning à enregistrer pour ce SAMU');
    const version = await prisma.formationVersion.create({
        data: { samu_name: plan.samu_name, contenu: figer(plan, sequences), auteur, created_at: sqlTimestamp() }
    });
    return { id: version.id, samu_name: plan.samu_name };
}

async function existante(id: unknown) {
    const version = await prisma.formationVersion.findUnique({ where: { id: Number(id) || 0 } });
    if (!version) throw notFound('Planning enregistré introuvable');
    return version;
}

/** Le plan en cours remplace le contenu d'un planning enregistré (date et auteur de la modification) */
export async function remplacer(id: unknown, auteur: string) {
    const version = await existante(id);
    const { plan, sequences } = await enCours(version.samu_name);
    if (!sequences.length) throw badRequest('Aucun planning à enregistrer pour ce SAMU');
    await prisma.formationVersion.update({
        where: { id: version.id },
        data: { contenu: figer(plan, sequences), auteur, created_at: sqlTimestamp() }
    });
    return { samu_name: version.samu_name };
}

export async function valider(id: unknown, valide: boolean) {
    const version = await existante(id);
    await prisma.$transaction([
        prisma.formationVersion.updateMany({ where: { samu_name: version.samu_name }, data: { valide: 0 } }),
        prisma.formationVersion.update({ where: { id: version.id }, data: { valide: valide ? 1 : 0 } })
    ]);
    return { samu_name: version.samu_name, valide };
}

/** Le planning enregistré redevient le plan en cours ; lui-même ne change pas */
export async function ouvrir(id: unknown) {
    const version = await existante(id);
    const { parametres, variante, sequences } = JSON.parse(version.contenu) as Contenu;
    const data = { parametres: JSON.stringify(parametres), variante, updated_at: sqlTimestamp() };
    await prisma.$transaction(async tx => {
        const plan = await tx.formationPlan.upsert({
            where: { samu_name: version.samu_name },
            create: { samu_name: version.samu_name, ...data },
            update: data
        });
        await tx.formationSequence.deleteMany({ where: { plan_id: plan.id } });
        await tx.formationSequence.createMany({ data: sequences.map(s => ({ ...s, plan_id: plan.id })) });
    });
    return { samu_name: version.samu_name };
}

/** Dimensionnement d'un planning enregistré, lu sans l'ouvrir (le plan en cours n'est pas touché) */
export async function dimensionnement(id: unknown) {
    const version = await existante(id);
    const { parametres } = JSON.parse(version.contenu) as Contenu;
    return { samu_name: version.samu_name, parametres };
}

/** Supprimer le dernier planning enregistré d'un SAMU retire aussi son plan en cours */
export async function supprimer(id: unknown) {
    const version = await existante(id);
    await prisma.formationVersion.delete({ where: { id: version.id } });
    const { samu_name } = version;
    if (!(await prisma.formationVersion.count({ where: { samu_name } }))) {
        const plan = await prisma.formationPlan.findUnique({ where: { samu_name } });
        if (plan)
            await prisma.$transaction([
                prisma.formationSequence.deleteMany({ where: { plan_id: plan.id } }),
                prisma.formationPlan.delete({ where: { id: plan.id } })
            ]);
        await oublier(samu_name);
    }
    return { samu_name };
}

/** Caractéristiques principales d'un planning ; les séquences mises de côté ne comptent pas */
export function resumer(parametres: Parametres, sequences: Array<Omit<SequenceFigee, 'formateurs' | 'reference'>>) {
    const places = sequences.filter(s => s.date);
    const dates = places.map(s => s.date).sort();
    const e = parametres.effectifs;
    const effectifs = { AMU: e.arm + e.mru, AUTRES: e.mrl + e.osnp + e.divers };
    // Agents à former : formateurs relais retirés de leur filière
    const demandes = aFormer(parametres);
    const formes = (['AMU', 'AUTRES'] as const).reduce(
        (total, population) =>
            total +
            Math.min(
                demandes[population],
                places.filter(s => s.population === population).reduce((n, s) => n + s.capacite, 0)
            ),
        0
    );
    // Numéro de semaine depuis le 1er janvier 1970 (un jeudi : décalage vers le lundi)
    const semaine = (d: string) => Math.floor((Date.parse(d) / 86400000 + 3) / 7);
    return {
        debut: dates[0] ?? null,
        fin: dates.at(-1) ?? null,
        sequences: places.length,
        semaines: new Set(dates.map(semaine)).size,
        apprenants: demandes.AMU + demandes.AUTRES,
        formes,
        jours: new Set(places.filter(s => s.population !== 'RELAIS').map(s => s.date)).size,
        relais:
            (parametres.relaisAmu ?? relaisParDefaut(effectifs.AMU)) +
            (parametres.relaisAutres ?? relaisParDefaut(effectifs.AUTRES)),
        salles: parametres.salles.filter(s => s.positions > 0).length
    };
}

/** Une ligne par planning enregistré (le plus récent d'abord), puis les plans jamais enregistrés */
export async function liste() {
    const versions = await prisma.formationVersion.findMany({ orderBy: { id: 'desc' } });
    const plans = await prisma.formationPlan.findMany();
    const sequences = await prisma.formationSequence.findMany();
    const lignes = versions.map(v => {
        const c = JSON.parse(v.contenu) as Contenu;
        return {
            id: v.id as number | null,
            samu_name: v.samu_name,
            variante: c.variante,
            auteur: v.auteur,
            created_at: v.created_at,
            valide: v.valide === 1,
            ...resumer(c.parametres, c.sequences)
        };
    });
    const brouillons = plans
        .filter(p => !versions.some(v => v.samu_name === p.samu_name))
        .map(p => ({
            id: null as number | null,
            samu_name: p.samu_name,
            variante: p.variante,
            auteur: '',
            created_at: null as string | null,
            valide: false,
            ...resumer(
                JSON.parse(p.parametres) as Parametres,
                sequences.filter(s => s.plan_id === p.id)
            )
        }));
    return { plans: [...lignes, ...brouillons] };
}
