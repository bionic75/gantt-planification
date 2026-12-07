// Planification des formations présentielles : un plan par SAMU, séquences enregistrées une à une, couleurs communes
import { prisma } from '../../db/prisma.ts';
import { sqlTimestamp } from '../../db/values.ts';
import { badRequest } from '../../lib/http-error.ts';
import { getSetting, setSetting } from '../../services/settings.ts';
import { calculer, genererPlanning, validerParametres, VARIANTES } from './formations.calc.ts';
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
        experts2: (p.experts2 ?? []).map(e => e.trim().slice(0, 100))
    };
}

export const calcul = (brut: unknown) => calculer(parametresValides(brut));

export async function enregistrer(corps: any) {
    const samu = String(corps?.samu_name ?? '').trim();
    if (!(await samusDeployes()).includes(samu)) throw badRequest('Ce SAMU ne figure pas dans les déploiements');
    const variante = corps?.variante as Variante;
    if (!VARIANTES.includes(variante)) throw badRequest('Proposition de planning inconnue');
    const parametres = parametresValides(corps?.parametres);
    const planning = genererPlanning(parametres, variante);

    return prisma.$transaction(async tx => {
        const data = { parametres: JSON.stringify(parametres), variante, updated_at: sqlTimestamp() };
        const plan = await tx.formationPlan.upsert({
            where: { samu_name: samu },
            create: { samu_name: samu, ...data },
            update: data
        });
        await tx.formationSequence.deleteMany({ where: { plan_id: plan.id } });
        await tx.formationSequence.createMany({
            data: planning.sequences.map(s => ({ ...s, plan_id: plan.id, formateurs: JSON.stringify(s.formateurs) }))
        });
        return { id: plan.id, samu_name: samu };
    });
}

export async function lire(samu: unknown) {
    const plan = await prisma.formationPlan.findUnique({ where: { samu_name: String(samu ?? '') } });
    if (!plan) return { plan: null };
    const sequences = await prisma.formationSequence.findMany({
        where: { plan_id: plan.id },
        orderBy: [{ date: 'asc' }, { salle: 'asc' }, { debut: 'asc' }]
    });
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
                const dates = sequences
                    .filter(s => s.plan_id === p.id)
                    .map(s => s.date)
                    .sort();
                const { effectifs } = JSON.parse(p.parametres) as Parametres;
                return {
                    samu_name: p.samu_name,
                    variante: p.variante,
                    debut: dates[0] ?? null,
                    fin: dates.at(-1) ?? null,
                    sequences: dates.length,
                    apprenants: Object.values(effectifs).reduce((a, b) => a + b, 0),
                    updated_at: p.updated_at
                };
            })
            .sort((a, b) => (a.debut ?? '').localeCompare(b.debut ?? ''))
    };
}
