// Aide à l'affectation : déploiements des SAMU, étapes, disponibilités des ressources,
// liens avec les événements et la planification
import { prisma } from '../../db/prisma.ts';
import { idParam, sqlTimestamp } from '../../db/values.ts';
import { HttpError } from '../../lib/http-error.ts';
import { samuNumber as affSamuNumber } from '../../lib/samu.ts';
import { logUserAction } from '../../services/action-log.ts';
import { getJsonSetting, setSetting } from '../../services/settings.ts';
import {
    notifierAffectations,
    notifierAffectationsTemporaires,
    notifierEvenement
} from '../notifications/notifications.service.ts';
import { ACTIVITE_EVENEMENT } from '../schedule/schedule.service.ts';

import type { Request } from 'express';
export type ProjectRow = Awaited<ReturnType<typeof prisma.affectationProject.findMany>>[number];

export const AFF_STAGES = [
    { key: 'cadrage', label: 'Cadrage', kind: 'period', color: '#7e57c2' },
    { key: 'deploiement', label: 'Déploiement opérationnel', kind: 'period', color: '#1976d2' },
    { key: 'gel', label: 'Période(s) de gel', kind: 'periods', color: '#90a4ae' },
    { key: 'mise_en_service', label: 'Mise en service', kind: 'date', color: '#e53935' },
    { key: 'mise_en_production', label: 'Mise en production', kind: 'date', color: '#2e7d32' },
    // Jalons (une date, sans ressources expertes) enregistrés dans les périodes sous la forme { start, end } d'un jour
    { key: 'reunion_lancement', label: 'Réunion de lancement stratégique', kind: 'milestone', color: '#1565c0' },
    { key: 'visite_metier', label: 'Visite métier', kind: 'period', resources: true, color: '#ab47bc' },
    { key: 'visite_ob', label: 'Visite OB', kind: 'milestone', color: '#e65100' },
    { key: 'test_prerequis', label: 'Test des prérequis', kind: 'period', resources: true, color: '#26a69a' },
    { key: 'vft', label: 'VFT', kind: 'period', resources: true, color: '#43a047' },
    {
        key: 'formation_utilisateurs',
        label: 'Formation « Utilisateurs »',
        kind: 'period',
        resources: true,
        color: '#ef6c00'
    },
    { key: 'accompagnement', label: 'Accompagnement', kind: 'period', resources: true, color: '#00acc1' }
];

/**
 * Statut d'une journée d'affectation : « attente » (sablier, planification inchangée), « confirme » (planification en
 * « 2 - 9 » liée à l'événement de l'étape), « herite » (journée enregistrée avant ces statuts : « 2 - 3 », comme avant)
 */
export const STATUTS_JOURNEE = ['attente', 'confirme', 'herite'] as const;
export type StatutJournee = (typeof STATUTS_JOURNEE)[number];
const estStatut = (v: unknown): v is StatutJournee => (STATUTS_JOURNEE as readonly string[]).includes(String(v));
/** Statuts dont la journée est inscrite dans la planification */
const STATUTS_PLANIFIES: StatutJournee[] = ['confirme', 'herite'];

export const AFF_PERIOD_KEYS = AFF_STAGES.filter(s => s.kind !== 'date').map(s => s.key);

/** Rubriques dont les dates peuvent précéder le début du projet */
export const AFF_AVANT_DEBUT = ['reunion_lancement', 'visite_metier', 'visite_ob'];

/** Libellé d'une étape */
export const stageLabel = (key: string) => (AFF_STAGES.find(s => s.key === key) as any).label;

export function affIsoDate(v: unknown) {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(v + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Périodes JSON d'un déploiement telles qu'enregistrées, avec les besoins sans dates (objet vide si invalide) */
export function parsePeriodsBrut(json: string | null | undefined): Record<string, any[]> {
    try {
        return JSON.parse(json || '{}') || {};
    } catch {
        return {};
    }
}

/** Entrée sans dates : seul le nombre de ressources nécessaires est connu (dates pas encore paramétrées) */
export const affSansDates = (p: any) => !!p && !p.start && !p.end;

/** Périodes datées d'un déploiement (objet vide si invalide) : les besoins sans dates n'en font pas partie */
export function affPeriodesDatees(periods: Record<string, any[]>): Record<string, any[]> {
    const out: Record<string, any[]> = {};
    for (const [key, liste] of Object.entries(periods || {})) {
        const datees = (Array.isArray(liste) ? liste : []).filter(p => p && !affSansDates(p));
        if (datees.length) out[key] = datees;
    }
    return out;
}

export const parsePeriods = (json: string | null | undefined) => affPeriodesDatees(parsePeriodsBrut(json));

/** Nombre de ressources nécessaires par activité dont les dates ne sont pas encore définies */
export function affBesoinsSansDates(json: string | null | undefined): Record<string, number> {
    const out: Record<string, number> = {};
    const datees = parsePeriods(json);
    for (const [key, liste] of Object.entries(parsePeriodsBrut(json))) {
        const p = Array.isArray(liste) ? liste.find(affSansDates) : null;
        if (p && p.needed && !datees[key]) out[key] = Number(p.needed);
    }
    return out;
}

/** Nom affiché d'une ressource ou d'un compte : « Prénom NOM » */
const displayName = (r: { prenom: string | null; nom: string | null }) =>
    `${r.prenom || ''} ${(r.nom || '').toUpperCase()}`.trim();

/** Minuscules ASCII : comparaisons insensibles à la casse comme LIKE de SQLite */
const asciiLower = (s: string) => s.replace(/[A-Z]/g, c => c.toLowerCase());

// ---------- Couleurs et motifs des étapes ----------

// Motifs applicables en plus de la couleur (« gel » reste hachuré par défaut)
export const AFF_PATTERNS = ['none', 'diag', 'diag2', 'chevron', 'grid', 'dots', 'cross', 'hlines', 'vlines', 'zigzag'];

export async function affPatterns() {
    const saved = (await getJsonSetting('affectation_patterns')) || {};
    const out: Record<string, string> = {};
    for (const st of AFF_STAGES) {
        out[st.key] = AFF_PATTERNS.includes(saved[st.key]) ? saved[st.key] : st.key === 'gel' ? 'diag' : 'none';
    }
    return out;
}

export async function affColors() {
    const saved = (await getJsonSetting('affectation_colors')) || {};
    const colors: Record<string, string> = {};
    for (const st of AFF_STAGES)
        colors[st.key] = /^#[0-9a-fA-F]{6}$/.test(saved[st.key] || '') ? saved[st.key] : st.color;
    return colors;
}

/** Couleurs et motifs choisis par l'administrateur (format { colors, patterns } ou couleurs seules) */
export async function saveColors(body: any) {
    const input = body.colors && typeof body.colors === 'object' ? body.colors : body;
    const colors: Record<string, string> = {};
    for (const st of AFF_STAGES) {
        const c = input[st.key];
        if (c === undefined) continue;
        if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw new HttpError(400, `Couleur invalide pour « ${st.label} »`);
        colors[st.key] = c.toLowerCase();
    }
    const patterns: Record<string, string> = {};
    const pin = body.patterns && typeof body.patterns === 'object' ? body.patterns : {};
    for (const st of AFF_STAGES) {
        if (pin[st.key] === undefined) continue;
        if (!AFF_PATTERNS.includes(pin[st.key])) throw new HttpError(400, `Motif invalide pour « ${st.label} »`);
        patterns[st.key] = pin[st.key];
    }
    await setSetting('affectation_colors', JSON.stringify(colors));
    await setSetting('affectation_patterns', JSON.stringify(patterns));
}

// ---------- Déploiements ----------

/** Type de déploiement d'un SAMU (vignette de l'Administration) ; null : non qualifié */
export const TYPES_DEPLOIEMENT: Record<string, string> = {
    MIGRATION_V1_V3: 'Migration V1 → V3',
    MIGRATION_V2_V3: 'Migration V2 → V3',
    DEPLOIEMENT_V2: 'Déploiement V2',
    DEPLOIEMENT_V3: 'Déploiement V3'
};
const libelleType = (t: string | null | undefined) => (t ? (TYPES_DEPLOIEMENT[t] ?? t) : '—');

/** Validation : dates postérieures ou égales au début du projet, sauf les rubriques AFF_AVANT_DEBUT */
export function sanitizeAffProject(b: any) {
    if (!b || typeof b !== 'object') return { error: 'Données invalides' };
    const samu = String(b.samu_name || '').trim();
    if (!samu) return { error: 'Le nom du SAMU est obligatoire' };
    if (samu.length > 120) return { error: 'Nom du SAMU trop long' };
    if (!affIsoDate(b.date_debut)) return { error: 'La date de début du projet est obligatoire' };
    const debut = b.date_debut;
    const after = (d: string, label: string) =>
        d >= debut ? null : `${label} : la date ne peut pas précéder le début du projet (${debut})`;

    const out: {
        samu_name: string;
        location_id: number | null;
        chef_projet_id: number | null;
        date_debut: string;
        date_mise_en_service: string | null;
        date_mise_en_production: string | null;
        /** Absent de la requête (import Asana, ancien client) : valeur enregistrée conservée */
        type_deploiement?: string | null;
        periods: Record<string, any[]>;
    } = {
        samu_name: samu,
        location_id:
            Number.isInteger(Number(b.location_id)) && Number(b.location_id) > 0 ? Number(b.location_id) : null,
        chef_projet_id:
            Number.isInteger(Number(b.chef_projet_id)) && Number(b.chef_projet_id) > 0
                ? Number(b.chef_projet_id)
                : null,
        date_debut: debut,
        date_mise_en_service: null,
        date_mise_en_production: null,
        periods: {}
    };
    if (b.type_deploiement !== undefined) {
        const t = b.type_deploiement === null || b.type_deploiement === '' ? null : String(b.type_deploiement);
        if (t !== null && !(t in TYPES_DEPLOIEMENT)) return { error: 'Type de déploiement invalide' };
        out.type_deploiement = t;
    }
    for (const key of ['mise_en_service', 'mise_en_production']) {
        const v = b['date_' + key];
        if (v === null || v === undefined || v === '') continue;
        const label = stageLabel(key);
        if (!affIsoDate(v)) return { error: `${label} : date invalide` };
        const e = after(v, label);
        if (e) return { error: e };
        (out as any)['date_' + key] = v;
    }
    const src = b.periods && typeof b.periods === 'object' ? b.periods : {};
    for (const key of AFF_PERIOD_KEYS) {
        const def = AFF_STAGES.find(s => s.key === key) as any;
        const toutes = (Array.isArray(src[key]) ? src[key] : []).filter((p: any) => p);
        const list = toutes.filter((p: any) => p.start || p.end);
        // Dates pas encore paramétrées : le nombre de ressources nécessaires peut déjà être enregistré
        const sansDates = toutes.find((p: any) => !p.start && !p.end && p.needed);
        if (!list.length && def.resources && def.kind !== 'milestone' && sansDates) {
            const n = Number(sansDates.needed);
            if (!Number.isInteger(n) || n < 1 || n > 10) {
                return { error: `${def.label} : indiquez le nombre de ressources nécessaires (1 à 10)` };
            }
            out.periods[key] = [{ start: '', end: '', needed: n }];
            continue;
        }
        if (def.kind !== 'periods' && list.length > 1)
            return { error: `${def.label} : une seule période est possible` };
        if (list.length > 10) return { error: `${def.label} : trop de périodes` };
        const clean = [];
        for (const raw of list) {
            // Jalon : une seule date (début = fin)
            const p =
                def.kind === 'milestone' ? { ...raw, start: raw.start || raw.end, end: raw.start || raw.end } : raw;
            if (!affIsoDate(p.start) || !affIsoDate(p.end)) {
                return { error: `${def.label} : renseignez la date de début et la date de fin` };
            }
            if (p.end < p.start) return { error: `${def.label} : la date de fin précède la date de début` };
            const e = AFF_AVANT_DEBUT.includes(key) ? null : after(p.start, def.label);
            if (e) return { error: e };
            const item: { start: string; end: string; needed?: number } = { start: p.start, end: p.end };
            if (def.resources) {
                const n = Number(p.needed);
                if (!Number.isInteger(n) || n < 1 || n > 10) {
                    return { error: `${def.label} : indiquez le nombre de ressources nécessaires (1 à 10)` };
                }
                item.needed = n;
            }
            clean.push(item);
        }
        if (clean.length) out.periods[key] = clean;
    }
    return { value: out };
}

export type ProjectValues = NonNullable<ReturnType<typeof sanitizeAffProject>['value']>;

/**
 * Création (id null) ou modification d'un déploiement
 * @returns identifiant ; null si le déploiement à modifier n'existe pas
 */
export async function writeProject(
    id: number | null,
    v: ProjectValues,
    createdBy: number | null
): Promise<number | null> {
    const data = {
        samu_name: v.samu_name,
        location_id: v.location_id,
        chef_projet_id: v.chef_projet_id,
        date_debut: v.date_debut,
        date_mise_en_service: v.date_mise_en_service,
        date_mise_en_production: v.date_mise_en_production,
        ...(v.type_deploiement !== undefined ? { type_deploiement: v.type_deploiement } : {}),
        periods: JSON.stringify(v.periods)
    };
    if (id) {
        const { count } = await prisma.affectationProject.updateMany({
            where: { id },
            data: { ...data, updated_at: sqlTimestamp() }
        });
        return count ? id : null;
    }
    return (await prisma.affectationProject.create({ data: { ...data, created_by: createdBy } })).id;
}

export function getProject(id: unknown) {
    return prisma.affectationProject.findUnique({ where: { id: idParam(id) } });
}

/** Ressources affectées : { projectId: { stageKey: [resourceId] } } */
export async function affLoadAssignments() {
    const rows = await prisma.affectationAssignment.findMany({ orderBy: { id: 'asc' } });
    const map: Record<number, Record<string, number[]>> = {};
    for (const a of rows) ((map[a.project_id] ??= {})[a.stage_key] ??= []).push(a.resource_id);
    return map;
}

/** Journées d'intervention enregistrées : { projectId: { stageKey: { resourceId: [AAAA-MM-JJ] } } } */
export async function affLoadAssignmentDays() {
    const rows = await prisma.affectationAssignmentDay.findMany({ orderBy: [{ date: 'asc' }, { id: 'asc' }] });
    const map: Record<number, Record<string, Record<number, string[]>>> = {};
    for (const r of rows) (((map[r.project_id] ??= {})[r.stage_key] ??= {})[r.resource_id] ??= []).push(r.date);
    return map;
}

/** Statut des journées enregistrées : { projectId: { stageKey: { date: { resourceId: statut } } } } */
export async function affLoadAssignmentStatuts() {
    const rows = await prisma.affectationAssignmentDay.findMany({ orderBy: [{ date: 'asc' }, { id: 'asc' }] });
    const map: Record<number, Record<string, Record<string, Record<number, StatutJournee>>>> = {};
    for (const r of rows)
        (((map[r.project_id] ??= {})[r.stage_key] ??= {})[r.date] ??= {})[r.resource_id] = estStatut(r.statut)
            ? r.statut
            : 'herite';
    return map;
}

/**
 * Qui intervient chaque jour d'une étape : { AAAA-MM-JJ: [ressources] }. Une ressource affectée sans journée enregistrée
 * intervient sur tous les jours ouvrés de l'étape ; sinon uniquement sur ses journées.
 * @param resourceIds ressources affectées à l'étape
 * @param explicit journées enregistrées, par ressource
 */
export function affEffectiveDays(
    per: { start: string; end: string },
    resourceIds: number[],
    explicit: Record<number, string[]> | undefined
) {
    const out: Record<string, number[]> = {};
    const all = [...workingDays(per.start, per.end)];
    for (const rid of resourceIds) {
        const days = explicit && explicit[rid] ? explicit[rid].filter(d => d >= per.start && d <= per.end) : all;
        for (const d of days) (out[d] ??= []).push(rid);
    }
    return out;
}

/** Jours d'intervention de toutes les étapes affectées d'un déploiement : { stageKey: { date: [ressources] } } */
function affAssignmentDaysJson(
    periods: Record<string, any[]>,
    assigned: Record<string, number[]> | undefined,
    explicit: Record<string, Record<number, string[]>> | undefined
) {
    const out: Record<string, Record<string, number[]>> = {};
    for (const [stage, ids] of Object.entries(assigned || {})) {
        const per = periods[stage] && periods[stage][0];
        if (per && ids.length) out[stage] = affEffectiveDays(per, ids, explicit && explicit[stage]);
    }
    return out;
}

/**
 * Après modification : retrait des affectations sans objet (étape supprimée ou sans nombre de ressources, journées hors de
 * la nouvelle période, plus de ressources par jour que prévu)
 */
export async function affReconcileAssignments(projectId: number, brut: Record<string, any[]>) {
    const periods = affPeriodesDatees(brut);
    const rows = await prisma.affectationAssignment.findMany({
        where: { project_id: projectId },
        orderBy: { id: 'asc' }
    });
    const dayRows = await prisma.affectationAssignmentDay.findMany({
        where: { project_id: projectId },
        orderBy: [{ date: 'asc' }, { id: 'asc' }]
    });
    const explicit: Set<string> = new Set(dayRows.map(d => `${d.stage_key}|${d.resource_id}`));
    const counts: Record<string, number> = {};
    const toDelete: number[] = [];
    const daysToDelete: number[] = [];
    for (const a of rows) {
        const per = periods[a.stage_key] && periods[a.stage_key][0];
        const needed = per ? per.needed : 0;
        if (!needed || !explicit.has(`${a.stage_key}|${a.resource_id}`)) {
            // Sans journées enregistrées : toute l'étape, dans la limite du nombre de ressources
            counts[a.stage_key] = (counts[a.stage_key] || 0) + 1;
            if (!needed || counts[a.stage_key] > needed) toDelete.push(a.id);
        }
    }
    // Journées enregistrées : celles hors de la période et au-delà du nombre de ressources par jour sont retirées
    const perDay: Record<string, number> = {};
    const kept = new Set();
    for (const d of dayRows) {
        const per = periods[d.stage_key] && periods[d.stage_key][0];
        const needed = per ? per.needed : 0;
        const key = `${d.stage_key}|${d.date}`;
        if (!per || !needed || d.date < per.start || d.date > per.end) {
            daysToDelete.push(d.id);
            continue;
        }
        // Une journée « en attente » ne compte pas dans le nombre de ressources par jour
        if (d.statut !== 'attente') perDay[key] = (perDay[key] || 0) + 1;
        if ((perDay[key] || 0) > needed && d.statut !== 'attente') daysToDelete.push(d.id);
        else kept.add(`${d.stage_key}|${d.resource_id}`);
    }
    // Ressource aux journées enregistrées dont il ne reste aucune journée : plus affectée
    for (const a of rows)
        if (explicit.has(`${a.stage_key}|${a.resource_id}`) && !kept.has(`${a.stage_key}|${a.resource_id}`))
            toDelete.push(a.id);
    if (daysToDelete.length) await prisma.affectationAssignmentDay.deleteMany({ where: { id: { in: daysToDelete } } });
    if (toDelete.length) await prisma.affectationAssignment.deleteMany({ where: { id: { in: toDelete } } });
    // Journées orphelines (ressource supprimée de l'étape)
    const stillAssigned = new Set(
        rows.filter(a => !toDelete.includes(a.id)).map(a => `${a.stage_key}|${a.resource_id}`)
    );
    const orphans = dayRows.filter(
        d => !daysToDelete.includes(d.id) && !stillAssigned.has(`${d.stage_key}|${d.resource_id}`)
    );
    if (orphans.length)
        await prisma.affectationAssignmentDay.deleteMany({ where: { id: { in: orphans.map(o => o.id) } } });
}

/**
 * Avant une modification de dates par Asana : activités à ressources dont la période change, avec les experts
 * affectés et les événements correspondants (recherchés sur l'ancienne période)
 */
export async function affSnapshotPeriodChanges(
    proj: { id: number; samu_name: string; location_id: number | null },
    oldPeriods: Record<string, any[]>,
    newPeriods: Record<string, any[]>
) {
    const locId = await affProjectLocationId(proj);
    const [map, types, links] = await Promise.all([affStageTypeMap(), allEventTypes(), affEventLinks(proj.id)]);
    const out = [];
    for (const def of AFF_STAGES.filter(x => x.resources)) {
        const old = oldPeriods[def.key]?.[0];
        const nw = newPeriods[def.key]?.[0];
        if (!old || !nw || (old.start === nw.start && old.end === nw.end)) continue;
        const [rows, days] = await Promise.all([
            prisma.affectationAssignment.findMany({
                where: { project_id: proj.id, stage_key: def.key },
                select: { resource_id: true }
            }),
            prisma.affectationAssignmentDay.findMany({
                where: { project_id: proj.id, stage_key: def.key },
                select: { resource_id: true }
            })
        ]);
        const resourceIds = [...new Set([...rows, ...days].map(r => r.resource_id))];
        const events = await affStageEvents(
            proj,
            def.key,
            { start: old.start, end: old.end },
            links,
            map,
            types,
            locId
        );
        out.push({
            key: def.key,
            old: { start: String(old.start), end: String(old.end) },
            nw: { start: String(nw.start), end: String(nw.end) },
            resourceIds,
            events
        });
    }
    return out;
}

/**
 * Répercute le changement de dates d'activités (import Asana) : bornes totalement différentes = experts désaffectés
 * (planification remise en « 2 - Disponible / 2 - En attente d'affectation », retirés de l'événement) ; bornes en
 * recouvrement = désaffectation sur les seules journées hors recouvrement. Les bornes de l'événement suivent.
 */
export async function affApplyPeriodChanges(
    req: Request | null,
    proj: { id: number; samu_name: string },
    changes: Awaited<ReturnType<typeof affSnapshotPeriodChanges>>
) {
    const samuNo = affSamuNumber(proj.samu_name);
    const out: Array<{ key: string; total: boolean; experts: number; planningReset: number; evenements: number }> = [];
    for (const ch of changes) {
        const os = ch.old.start > ch.nw.start ? ch.old.start : ch.nw.start;
        const oe = ch.old.end < ch.nw.end ? ch.old.end : ch.nw.end;
        const total = os > oe;
        let planningReset = 0;
        if (ch.resourceIds.length) {
            const outside = new Set(calendarDays(ch.old.start, ch.old.end).filter(d => total || d < os || d > oe));
            planningReset = await affResetPlanning({
                resourceIds: ch.resourceIds,
                start: ch.old.start,
                end: ch.old.end,
                period: 'FULL',
                samuNo,
                days: outside
            });
            if (total) {
                if (ch.events.length) await removeResourcesFromEvents(ch.events, ch.resourceIds);
                await prisma.affectationAssignmentDay.deleteMany({
                    where: { project_id: proj.id, stage_key: ch.key }
                });
                await prisma.affectationAssignment.deleteMany({ where: { project_id: proj.id, stage_key: ch.key } });
            }
        }
        // Bornes de l'événement : un seul événement prend les nouvelles bornes, des parties sont recadrées sur celles-ci
        let evenements = 0;
        const evs = ch.events.length
            ? await prisma.customEvent.findMany({
                  where: { id: { in: ch.events.map(idParam) } },
                  select: { id: true, start_date: true, end_date: true }
              })
            : [];
        for (const e of evs) {
            const start = evs.length === 1 ? ch.nw.start : e.start_date < ch.nw.start ? ch.nw.start : e.start_date;
            const end = evs.length === 1 ? ch.nw.end : e.end_date > ch.nw.end ? ch.nw.end : e.end_date;
            if (start > end || (start === e.start_date && end === e.end_date)) continue;
            await prisma.customEvent.update({ where: { id: e.id }, data: { start_date: start, end_date: end } });
            evenements++;
        }
        out.push({ key: ch.key, total, experts: ch.resourceIds.length, planningReset, evenements });
    }
    if (req && out.some(o => o.experts || o.evenements))
        logUserAction(req, 'Dates modifiées par Asana : affectations et événements ajustés', {
            projectId: proj.id,
            activites: out
        });
    return out;
}

/**
 * Déploiements avec le nom du chef de projet et leur origine (import Asana)
 */
export async function loadProjectRows(where: { id?: number } = {}) {
    const projects = await prisma.affectationProject.findMany({
        where,
        orderBy: [{ date_debut: 'desc' }, { samu_name: 'asc' }, { id: 'asc' }]
    });
    const ids = projects.map(p => p.id);
    const [chefs, imported] = await Promise.all([
        prisma.user.findMany({
            where: { id: { in: projects.map(p => p.chef_projet_id).filter(id => id != null) } },
            select: { id: true, nom: true, prenom: true }
        }),
        prisma.affectationHistory.findMany({
            where: { project_id: { in: ids }, action: { in: ['import_asana_csv', 'import_asana_api'] } },
            select: { project_id: true },
            distinct: ['project_id']
        })
    ]);
    const chefById = new Map(chefs.map(u => [u.id, u]));
    const fromAsana = new Set(imported.map(h => h.project_id));
    // Rubriques dont la valeur vient d'Asana (dernière lecture mémorisée) ; null : projet repris avant ce suivi
    const instantanes = (await getJsonSetting('asana_snapshots')) || {};
    return projects.map(p => {
        const chef = p.chef_projet_id != null ? chefById.get(p.chef_projet_id) : undefined;
        return {
            ...p,
            chef_nom: chef?.nom ?? null,
            chef_prenom: chef?.prenom ?? null,
            from_asana: fromAsana.has(p.id),
            asana_keys: fromAsana.has(p.id) && instantanes[String(p.id)] ? Object.keys(instantanes[String(p.id)]) : null
        };
    });
}

export type ProjectWithRefs = Awaited<ReturnType<typeof loadProjectRows>>[number];

export function affRowToJson(
    r: ProjectWithRefs,
    assignments: Record<number, Record<string, number[]>>,
    assignmentDays: Record<number, Record<string, Record<number, string[]>>> = {},
    statuts: Record<number, Record<string, Record<string, Record<number, StatutJournee>>>> = {}
) {
    const periods = parsePeriods(r.periods);
    return {
        id: r.id,
        samu_name: r.samu_name,
        location_id: r.location_id,
        chef_projet_id: r.chef_projet_id,
        chef_projet_nom: r.chef_nom ? `${r.chef_nom} ${r.chef_prenom || ''}`.trim() : null,
        date_debut: r.date_debut,
        date_mise_en_service: r.date_mise_en_service,
        date_mise_en_production: r.date_mise_en_production,
        type_deploiement: r.type_deploiement ?? null,
        periods,
        besoins_sans_dates: affBesoinsSansDates(r.periods),
        assignments: (assignments && assignments[r.id]) || {},
        // Qui intervient chaque jour, étape par étape : { étape: { AAAA-MM-JJ: [ressources] } }
        assignment_days: affAssignmentDaysJson(periods, assignments && assignments[r.id], assignmentDays[r.id]),
        // Statut des journées enregistrées, étape par étape : { étape: { AAAA-MM-JJ: { ressource: statut } } }
        assignment_status: statuts[r.id] || {},
        updated_at: r.updated_at,
        from_asana: !!r.from_asana,
        asana_keys: r.asana_keys ?? null
    };
}

/** Déploiements (format de l'interface) */
export async function listProjects() {
    const [rows, map, days, statuts] = await Promise.all([
        loadProjectRows(),
        affLoadAssignments(),
        affLoadAssignmentDays(),
        affLoadAssignmentStatuts()
    ]);
    return rows.map(r => affRowToJson(r, map, days, statuts));
}

/** Un déploiement (format de l'interface) */
export async function projectJson(id: number) {
    const [row] = await loadProjectRows({ id });
    if (!row) throw new HttpError(500, 'Projet introuvable');
    return affRowToJson(
        row,
        await affLoadAssignments(),
        await affLoadAssignmentDays(),
        await affLoadAssignmentStatuts()
    );
}

/** Historique d'un déploiement (500 dernières entrées) */
export async function projectHistory(id: unknown) {
    const rows = await prisma.affectationHistory.findMany({
        where: { project_id: idParam(id) },
        orderBy: { id: 'desc' },
        take: 500
    });
    return rows.map(r => {
        const d = parsePeriodsBrut(r.details) as any;
        return {
            id: r.id,
            user: r.user_name,
            action: r.action,
            at: r.created_at,
            changes: d.changes || [],
            note: d.note || ''
        };
    });
}

/** Entrée de l'historique d'un déploiement (auteur : utilisateur connecté) */
export async function affHist(
    req: Request | null,
    projectId: number,
    samuName: string,
    action: string,
    details: unknown
) {
    try {
        const sess = ((req && req.session) || {}) as any;
        const who = `${sess.prenom || ''} ${sess.nom || ''}`.trim() || sess.username || 'Utilisateur';
        await prisma.affectationHistory.create({
            data: {
                project_id: projectId,
                samu_name: samuName || '',
                user_id: sess.userId || null,
                user_name: who,
                action,
                details: JSON.stringify(details || {})
            }
        });
    } catch (e: any) {
        console.error('Historique du déploiement :', e.message);
    }
}

export const affFd = (d: string | null | undefined) => (d ? String(d).split('-').reverse().join('/') : '—');

export const affFp = (p: any) =>
    p
        ? `${affFd(p.start)} → ${affFd(p.end)}${p.needed ? ` (${p.needed} ressource${p.needed > 1 ? 's' : ''})` : ''}`
        : '—';

/** Valeurs comparées dans l'historique */
export function affValuesOfRow(r: any) {
    return {
        samu_name: r.samu_name,
        chef_projet_id: r.chef_projet_id,
        date_debut: r.date_debut,
        date_mise_en_service: r.date_mise_en_service,
        date_mise_en_production: r.date_mise_en_production,
        type_deploiement: r.type_deploiement ?? null,
        periods: affPeriodesDatees(r.periodsObj || parsePeriodsBrut(r.periods))
    };
}

/** Différences entre deux états d'un déploiement (avant : null à la création) */
export async function affDiff(brutAvant: any, brutApres: any) {
    // Les besoins sans dates n'apparaissent pas dans l'historique des périodes
    const before = brutAvant && { ...brutAvant, periods: affPeriodesDatees(brutAvant.periods || {}) };
    const after = brutApres && { ...brutApres, periods: affPeriodesDatees(brutApres.periods || {}) };
    const ch: Array<{ label: string; from: string; to: string }> = [];
    const push = (label: string, from: unknown, to: unknown) => {
        if (String(from) !== String(to)) ch.push({ label, from: String(from), to: String(to) });
    };
    const nameOf = async (id: number | null | undefined) => {
        if (!id) return '—';
        const u = await prisma.user.findUnique({ where: { id }, select: { nom: true, prenom: true } });
        return u ? `${u.prenom} ${u.nom}` : `#${id}`;
    };
    push('Nom du SAMU', before ? before.samu_name : '—', after.samu_name);
    push('Chef de projet', await nameOf(before && before.chef_projet_id), await nameOf(after.chef_projet_id));
    if (after.type_deploiement !== undefined)
        push('Type de déploiement', libelleType(before?.type_deploiement), libelleType(after.type_deploiement));
    push('Début du projet', affFd(before && before.date_debut), affFd(after.date_debut));
    push('Mise en service', affFd(before && before.date_mise_en_service), affFd(after.date_mise_en_service));
    push('Mise en production', affFd(before && before.date_mise_en_production), affFd(after.date_mise_en_production));
    for (const k of AFF_PERIOD_KEYS) {
        const f = (list: any[] | undefined) => (list || []).map(affFp).join(' ; ') || '—';
        push(stageLabel(k), f(before && before.periods && before.periods[k]), f(after.periods && after.periods[k]));
    }
    return ch;
}

// ---------- Ressources et disponibilités ----------

export function listActiveUsers() {
    return prisma.user.findMany({
        where: { actif: 1 },
        select: { id: true, nom: true, prenom: true, trigramme: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }]
    });
}

export function listActiveResources() {
    return prisma.resource.findMany({
        where: { actif: 1 },
        select: { id: true, nom: true, prenom: true, trigramme: true, fonction: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }]
    });
}

/**
 * Ressources externes : utilisateurs actifs de l'application qui ne sont pas des experts listés. Elles sont repérées par
 * l'identifiant négatif -(identifiant de l'utilisateur) dans les affectations et les journées d'intervention.
 */
export async function listExternalUsers() {
    const experts = new Set((await listActiveResources()).map(r => r.id));
    const users = await prisma.user.findMany({
        where: { actif: 1 },
        select: { id: true, nom: true, prenom: true, trigramme: true, email: true, resource_id: true },
        orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }]
    });
    return users
        .filter(u => u.resource_id == null || !experts.has(u.resource_id))
        .map(u => ({
            id: -u.id,
            nom: u.nom,
            prenom: u.prenom,
            email: u.email,
            trigramme: u.trigramme || `${(u.prenom || '').charAt(0)}${(u.nom || '').slice(0, 2)}`.toUpperCase(),
            external: true
        }));
}

/** Identifiants d'affectation : experts (positifs) et ressources externes (négatifs, -identifiant d'utilisateur) */
const affIdsOk = (ids: number[]) => ids.every(n => Number.isInteger(n) && n !== 0);
const affSplitIds = (ids: number[]) => ({
    experts: ids.filter(n => n > 0),
    userIds: ids.filter(n => n < 0).map(n => -n)
});

/** Les ressources existent et sont actives (experts) ; les externes sont des utilisateurs actifs */
async function affAssertResources(ids: number[]) {
    const { experts, userIds } = affSplitIds(ids);
    if (
        experts.length &&
        (await prisma.resource.count({ where: { actif: 1, id: { in: experts } } })) !== experts.length
    )
        throw new HttpError(400, 'Ressource inconnue ou inactive');
    if (userIds.length && (await prisma.user.count({ where: { actif: 1, id: { in: userIds } } })) !== userIds.length)
        throw new HttpError(400, 'Utilisateur inconnu ou inactif');
}

/** Noms des ressources (« Prénom NOM ») par identifiant ; les ressources externes ont un identifiant négatif */
export async function resourceNames(ids: number[]) {
    if (!ids.length) return {};
    const { experts, userIds } = affSplitIds(ids);
    const rows = experts.length
        ? await prisma.resource.findMany({
              where: { id: { in: experts } },
              select: { id: true, nom: true, prenom: true }
          })
        : [];
    const users = userIds.length
        ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, nom: true, prenom: true } })
        : [];
    return Object.fromEntries([
        ...rows.map(r => [r.id, displayName(r)]),
        ...users.map(u => [-u.id, `${displayName(u)} (externe)`])
    ]);
}

/** Cellules de planification d'une période (clés « AAAA-MM-JJ_AM|PM »), éventuellement de certaines ressources */
function scheduleCells(per: { start: string; end: string }, resourceIds: number[] | null = null) {
    return prisma.scheduleData.findMany({
        where: {
            type: { in: ['available', 'activity', 'localisation'] },
            date_key: { gte: per.start, lte: per.end + '_ZZ' },
            ...(resourceIds ? { resource_id: { in: resourceIds } } : {})
        },
        select: { resource_id: true, date_key: true, type: true, value: true },
        orderBy: { id: 'asc' }
    });
}

/** Tous les jours (UTC) d'une période, week-ends compris */
function* calendarDays(start: string, end: string) {
    for (let t = Date.parse(start + 'T00:00:00Z'); t <= Date.parse(end + 'T00:00:00Z'); t += 86400000)
        yield new Date(t).toISOString().slice(0, 10);
}

const isWeekendDay = (d: string) => [0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay());

/** Jours ouvrés (UTC) d'une période */
function* workingDays(start: string, end: string) {
    for (let t = Date.parse(start + 'T00:00:00Z'); t <= Date.parse(end + 'T00:00:00Z'); t += 86400000) {
        const dow = new Date(t).getUTCDay();
        if (dow !== 0 && dow !== 6) yield new Date(t).toISOString().slice(0, 10);
    }
}

/**
 * Disponibilité des ressources sur la période d'une étape (demi-journées ouvrées), d'après la planification.
 * available : 1 indisponible, 2 disponible ANS, 3 congés ; activity : 1 indisponible, 2 en attente, 3/4 SAMU, 5-8 ANS
 */
export async function affComputeAvailability(row: { samu_name: string; periods: string }, stageKey: string) {
    const per = parsePeriods(row.periods)[stageKey]?.[0];
    if (!per) throw new HttpError(400, 'Étape sans période');
    const samuNo = affSamuNumber(row.samu_name);
    const slots: Record<number, Record<string, Record<string, string>>> = {};
    for (const r of await scheduleCells(per)) ((slots[r.resource_id] ??= {})[r.date_key] ??= {})[r.type] = r.value;
    // Journées affectables : tous les jours de l'étape, week-ends compris ; les compteurs ne portent que sur les jours ouvrés
    const dates = [...calendarDays(per.start, per.end)];
    const total = [...workingDays(per.start, per.end)].length * 2;
    const out: Record<string, any> = {};
    for (const [rid, days] of Object.entries(slots)) {
        const st = {
            free: 0,
            here: 0,
            other: 0,
            ans: 0,
            off: 0,
            leave: 0,
            others: [] as string[],
            // État de chaque journée (la pire des deux demi-journées) : free, here, ans, off, leave ou other (autre SAMU)
            byDay: {} as Record<string, string>
        };
        const otherSet = new Set();
        const rank = ['free', 'here', 'ans', 'off', 'leave', 'other'];
        const worse = (a: string | undefined, b: string) =>
            a === undefined || rank.indexOf(b) > rank.indexOf(a) ? b : a;
        for (const [dateKey, d] of Object.entries(days)) {
            const act = d.activity;
            const av = d.available;
            const weekend = isWeekendDay(dateKey.slice(0, 10));
            let state: string | null = null;
            if (av === '3') {
                if (!weekend) st.leave++;
                state = 'leave';
            } else if (av === '1' || act === '1') {
                if (!weekend) st.off++;
                state = 'off';
            } else if (act === '3' || act === '4') {
                if (affSamuNumber(d.localisation) === samuNo && samuNo) {
                    if (!weekend) st.here++;
                    state = 'here';
                } else {
                    if (!weekend) st.other++;
                    state = 'other';
                    if (!weekend)
                        otherSet.add(
                            String(d.localisation || 'SAMU')
                                .replace(/^[^A-Za-z0-9]+/, '')
                                .trim()
                        );
                }
            } else if (act === ACTIVITE_EVENEMENT) {
                // Journée confirmée pour ce SAMU : déjà sur ce SAMU ; autre événement : non affectable
                if (affSamuNumber(d.localisation) === samuNo && samuNo) {
                    if (!weekend) st.here++;
                    state = 'here';
                } else {
                    if (!weekend) st.off++;
                    state = 'off';
                }
            } else if (['5', '6', '7', '8'].includes(act)) {
                if (!weekend) st.ans++;
                state = 'ans';
            } else if (av === '2') {
                if (!weekend) st.free++; // disponible ANS, activité 2 ou non renseignée
                state = 'free';
            }
            if (state) {
                const day = dateKey.slice(0, 10);
                st.byDay[day] = worse(st.byDay[day], state);
            }
        }
        st.others = [...otherSet].sort() as string[];
        out[rid] = st;
    }
    for (const [rid, jours] of await affJoursAutresDeploiements(row.samu_name, per)) {
        const st = (out[rid] ??= { free: 0, here: 0, other: 0, ans: 0, off: 0, leave: 0, others: [], byDay: {} });
        for (const [day, samus] of jours) {
            if (st.byDay[day] !== 'other' && !isWeekendDay(day)) st.other += 2;
            st.byDay[day] = 'other';
            st.others = [...new Set([...st.others, ...samus])].sort();
        }
    }
    return { total, availability: out, per, dates };
}

/** Journées cochées dans la grille d'un autre SAMU sur la période : ressource → jour → SAMU */
async function affJoursAutresDeploiements(samuName: string, per: { start: string; end: string }) {
    const cle = (nom: string) => affSamuNumber(nom) || nom.trim();
    const projets = (await prisma.affectationProject.findMany({ orderBy: { id: 'asc' } })).filter(
        p => cle(p.samu_name) !== cle(samuName)
    );
    const affectations = await prisma.affectationAssignment.findMany({
        where: { project_id: { in: projets.map(p => p.id) }, resource_id: { gt: 0 } },
        select: { project_id: true, stage_key: true, resource_id: true }
    });
    const journees = await affLoadAssignmentDays();
    const statuts = await affLoadAssignmentStatuts();
    const out: Map<number, Map<string, Set<string>>> = new Map();
    for (const p of projets) {
        const parEtape: Record<string, number[]> = {};
        for (const a of affectations.filter(x => x.project_id === p.id))
            (parEtape[a.stage_key] ??= []).push(a.resource_id);
        const grilles = affAssignmentDaysJson(parsePeriods(p.periods), parEtape, journees[p.id] || undefined);
        for (const [etape, grille] of Object.entries(grilles))
            for (const [day, ids] of Object.entries(grille)) {
                if (day < per.start || day > per.end) continue;
                for (const rid of ids as number[]) {
                    // Une affectation temporaire (en attente) n'empêche pas d'affecter l'expert ailleurs le même jour
                    if (statuts[p.id]?.[etape]?.[day]?.[rid] === 'attente') continue;
                    if (!out.has(rid)) out.set(rid, new Map());
                    const jours = out.get(rid)!;
                    jours.set(day, (jours.get(day) ?? new Set()).add(p.samu_name));
                }
            }
    }
    return out;
}

/**
 * Experts engagés sur deux SAMU le même jour : cochés dans deux grilles, ou cochés dans une grille et posés sur un
 * autre SAMU dans la planification. Lecture seule : la correction reste à la main.
 */
export async function affDoublons() {
    const grille: Map<string, Set<string>> = new Map();
    // Tous les déploiements : aucun SAMU n'est écarté de la recherche
    const tout = await affJoursAutresDeploiements('', { start: '0000-00-00', end: '9999-99-99' });
    for (const [rid, jours] of tout) for (const [date, samus] of jours) grille.set(`${rid}|${date}`, new Set(samus));
    const ids = [...tout.keys()];
    const cellules: Record<string, Record<string, string>> = {};
    for (const c of await prisma.scheduleData.findMany({
        where: { resource_id: { in: ids }, type: { in: ['activity', 'localisation'] } },
        select: { resource_id: true, date_key: true, type: true, value: true }
    }))
        (cellules[`${c.resource_id}|${c.date_key}`] ??= {})[c.type] = c.value;

    const trouves = [];
    for (const [cle, samus] of grille) {
        const [rid, date] = cle.split('|');
        const planification: Set<string> = new Set();
        for (const h of ['AM', 'PM']) {
            const c = cellules[`${cle}_${h}`];
            const no = affSamuNumber(c?.localisation);
            if (c && (c.activity === '3' || c.activity === '4') && no) planification.add(no);
        }
        const engages = new Set([...[...samus].map(s => affSamuNumber(s) || s), ...planification]);
        if (engages.size > 1)
            trouves.push({
                resource_id: Number(rid),
                date,
                grille: [...samus].sort(),
                planification: [...planification].sort()
            });
    }
    const noms = await resourceNames([...new Set(trouves.map(t => t.resource_id))]);
    return trouves
        .map(t => ({ ...t, nom: noms[t.resource_id] || `#${t.resource_id}` }))
        .sort((a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom, 'fr'));
}

const AFF_MOTIFS: Record<string, string> = {
    ans: 'activité ANS',
    off: 'indisponible',
    leave: 'congés',
    vide: 'planification non renseignée'
};

/**
 * Journées nouvellement cochées : l'expert doit être disponible (2-2) ou déjà posé sur ce SAMU (2-3, 2-4). Une
 * activité ANS ne peut être dépassée que par un administrateur. Les ressources externes n'ont pas de planification.
 */
async function affVerifierAffectables(
    row: { samu_name: string; periods: string },
    stageKey: string,
    ajouts: Map<number, string[]>,
    admin: boolean
) {
    const av = (await affComputeAvailability(row, stageKey)).availability;
    const ailleurs: Record<number, string[]> = {};
    const refus: Record<number, string[]> = {};
    const samus: Record<number, Set<string>> = {};
    for (const [rid, dates] of ajouts) {
        if (rid < 0) continue;
        for (const date of [...dates].sort()) {
            const etat = av[rid]?.byDay?.[date] ?? 'vide';
            if (etat === 'free' || etat === 'here' || (etat === 'ans' && admin)) continue;
            if (etat === 'other') {
                (ailleurs[rid] ??= []).push(affFd(date));
                for (const s of av[rid].others as string[]) (samus[rid] ??= new Set()).add(s);
            } else (refus[rid] ??= []).push(`${affFd(date)} : ${AFF_MOTIFS[etat]}`);
        }
    }
    const bloques = [...new Set([...Object.keys(ailleurs), ...Object.keys(refus)].map(Number))];
    if (!bloques.length) return;
    const noms = await resourceNames(bloques);
    const messages: string[] = [];
    const pris = Object.keys(ailleurs).map(Number);
    if (pris.length)
        messages.push(
            `Déjà affecté(e) à un autre SAMU ces jours-là : ${pris
                .map(r => `${noms[r]} (${[...(samus[r] ?? [])].join(', ')} — ${ailleurs[r].join(', ')})`)
                .join(' ; ')}.`
        );
    const autres = Object.keys(refus).map(Number);
    if (autres.length)
        messages.push(`Non affectable : ${autres.map(r => `${noms[r]} (${refus[r].join(', ')})`).join(' ; ')}.`);
    throw new HttpError(409, messages.join(' '));
}

/** Journées d'intervention d'une étape, ressource par ressource */
async function affJoursEtape(
    projectId: number,
    stageKey: string,
    per: any,
    statuts: StatutJournee[] = STATUTS_PLANIFIES
): Promise<Map<number, Set<string>>> {
    const where = { project_id: projectId, stage_key: stageKey };
    const ids = (await prisma.affectationAssignment.findMany({ where, orderBy: { id: 'asc' } })).map(
        a => a.resource_id
    );
    const explicit: Record<number, string[]> = {};
    const statutDe = new Map<string, string>();
    for (const d of await prisma.affectationAssignmentDay.findMany({ where })) {
        (explicit[d.resource_id] ??= []).push(d.date);
        statutDe.set(`${d.resource_id}|${d.date}`, d.statut);
    }
    const out: Map<number, Set<string>> = new Map();
    for (const [day, list] of Object.entries(affEffectiveDays(per, ids, explicit)))
        for (const rid of list as number[]) {
            // Journée sans ligne enregistrée (étape entière) : « herite »
            if (!(statuts as string[]).includes(statutDe.get(`${rid}|${day}`) ?? 'herite')) continue;
            out.set(rid, (out.get(rid) ?? new Set()).add(day));
        }
    return out;
}

/**
 * Toute modification de la grille est inscrite aussitôt dans la planification, quel que soit le profil de son auteur :
 * journées ajoutées en situation sur le SAMU (une activité ANS dépassée est écrasée), journées retirées remises en
 * « Disponible / En attente d'affectation »
 */
export async function affInscrirePlanification(
    projectId: number,
    stageKey: string,
    avant: Map<number, Set<string>>,
    authorUserId: number,
    avantConfirmes?: Set<string>
) {
    const c = await affSyncCompute(projectId, stageKey);
    const apres = await affJoursEtape(projectId, stageKey, c.per);
    const ajoutee = (rid: number, key: string) => !avant.get(rid)?.has(key.slice(0, 10));
    for (const r of c.resources)
        for (const x of r.conflicts)
            if (x.reason.startsWith('Activité ANS') && ajoutee(r.id, x.key)) r.toWrite.push(x.key);
    // Seules les journées ajoutées sont écrites : le reste de la planification n'est pas touché
    for (const r of c.resources) r.toWrite = r.toWrite.filter(key => ajoutee(r.id, key));
    await writeStagePlanning(
        c,
        c.resources.map(r => r.id),
        authorUserId
    );
    if (avantConfirmes) await affPoserConfirmees(c, avantConfirmes, authorUserId);

    // Une journée reste en situation si une autre étape de ce déploiement la couvre
    const proj = c.proj;
    const autres: Set<string> = new Set();
    for (const key of Object.keys(parsePeriods(proj.periods))) {
        const per = parsePeriods(proj.periods)[key]?.[0];
        if (key === stageKey || !per) continue;
        for (const [rid, days] of await affJoursEtape(projectId, key, per))
            for (const day of days) autres.add(`${rid}|${day}`);
    }
    for (const [rid, days] of avant) {
        const retirees = [...days].filter(d => !apres.get(rid)?.has(d) && !autres.has(`${rid}|${d}`));
        if (rid < 0 || !retirees.length) continue;
        await affResetPlanning({
            resourceIds: [rid],
            start: c.per.start,
            end: c.per.end,
            period: 'FULL',
            samuNo: c.samuNo,
            days: new Set(retirees)
        });
    }
}

/**
 * Journées passées en « confirmé » : demi-journées inscrites en « 2 - 9 » (activité Événement), localisation du SAMU ;
 * une demi-journée en congés, déjà prise par un autre SAMU ou par un autre événement n'est pas modifiée
 */
async function affPoserConfirmees(
    c: Awaited<ReturnType<typeof affSyncCompute>>,
    avantConfirmes: Set<string>,
    authorUserId: number
) {
    const lignes = await prisma.affectationAssignmentDay.findMany({
        where: { project_id: c.proj.id, stage_key: c.stageKey, statut: 'confirme' }
    });
    const nouvelles = lignes.filter(l => !avantConfirmes.has(`${l.resource_id}|${l.date}`) && l.resource_id > 0);
    if (!nouvelles.length) return;
    const author = await prisma.user.findUnique({ where: { id: authorUserId }, select: { prenom: true, nom: true } });
    const authorName = author ? `${author.prenom}.${author.nom}` : '';
    const posees: Array<{ resourceId: number; dateKey: string; activity: unknown; location: string }> = [];
    for (const l of nouvelles)
        for (const h of ['AM', 'PM']) {
            const key = `${l.date}_${h}`;
            const cell: Record<string, string> = {};
            for (const x of await prisma.scheduleData.findMany({
                where: {
                    resource_id: l.resource_id,
                    date_key: key,
                    type: { in: ['available', 'activity', 'localisation'] }
                },
                select: { type: true, value: true }
            }))
                cell[x.type] = x.value;
            const autreSamu =
                (cell.activity === '3' || cell.activity === '4' || cell.activity === ACTIVITE_EVENEMENT) &&
                affSamuNumber(cell.localisation) !== c.samuNo;
            if (cell.available === '3' || autreSamu) continue;
            await setScheduleCell(l.resource_id, key, 'available', '2');
            await setScheduleCell(l.resource_id, key, 'activity', ACTIVITE_EVENEMENT);
            await setScheduleCell(l.resource_id, key, 'localisation', c.samuLoc);
            if (authorName) await setScheduleCell(l.resource_id, key, 'author', authorName);
            posees.push({ resourceId: l.resource_id, dateKey: key, activity: ACTIVITE_EVENEMENT, location: c.samuLoc });
        }
    void notifierAffectations(posees, {
        userId: authorUserId,
        name: author ? `${author.prenom} ${author.nom}` : 'Admin Système'
    });
}

/**
 * Événement de l'étape (créé s'il manque) : les experts ayant au moins une journée confirmée en deviennent participants,
 * ce qui relie leurs demi-journées « 9 - Événement » à l'événement ; ceux qui n'en ont plus (ni journée « 2 - 3 »)
 * en sont retirés
 */
async function affSynchroniserEvenementConfirmees(
    projectId: number,
    stageKey: string,
    authorUserId: number,
    avant: number[]
) {
    const lignes = await prisma.affectationAssignmentDay.findMany({
        where: { project_id: projectId, stage_key: stageKey }
    });
    const avecStatut = (rid: number, ...st: string[]) =>
        lignes.some(l => l.resource_id === rid && st.includes(l.statut));
    const toutes = [...new Set([...lignes.map(l => l.resource_id), ...avant])].filter(r => r > 0);
    const confirmees = toutes.filter(r => avecStatut(r, 'confirme'));
    const c = await affSyncCompute(projectId, stageKey);
    let eventId = c.event.existing?.id ?? null;
    if (!eventId && confirmees.length)
        eventId = await createActivityEvent({
            label: c.event.label,
            start: c.per.start,
            end: c.per.end,
            config: c.event.config,
            createdBy: authorUserId,
            locationId: c.locationId || null,
            typeId: c.event.typeId
        });
    if (!eventId) return;
    const users = async (rids: number[]) =>
        (
            await prisma.user.findMany({
                where: { resource_id: { in: rids }, actif: 1 },
                select: { id: true }
            })
        ).map(u => u.id);
    if (confirmees.length) {
        const ids = await users(confirmees);
        const deja = (
            await prisma.customEventParticipant.findMany({ where: { event_id: eventId }, select: { user_id: true } })
        ).map(p => p.user_id);
        await addEventParticipants(eventId, ids);
        // Experts rattachés à l'événement par cette confirmation : prévenus dans leurs nouveautés
        const nouveaux = ids.filter(i => !deja.includes(i));
        if (nouveaux.length)
            void notifierEvenement(
                nouveaux,
                {
                    label: c.event.label,
                    startDate: c.per.start,
                    endDate: c.per.end,
                    period: 'FULL',
                    locationId: c.locationId || null
                },
                { userId: authorUserId }
            );
        await affAddEventLink(projectId, stageKey, eventId);
    }
    const retirees = toutes.filter(r => !avecStatut(r, 'confirme', 'herite'));
    if (retirees.length) await removeResourcesFromEvents([eventId], retirees);
}

/**
 * Affectation des ressources d'une étape (dans la limite du nombre prévu) ; une ressource déjà affectée à un
 * autre SAMU sur la période n'est pas affectable
 */
export async function setAssignments(
    projectId: number,
    stage: any,
    resourceIds: unknown,
    auteur: { userId: number; admin: boolean }
): Promise<{ samuName: string; before: number[]; ids: number[] }> {
    const ids = [...new Set((Array.isArray(resourceIds) ? resourceIds : []).map(Number))];
    if (!affIdsOk(ids)) throw new HttpError(400, 'Ressources invalides');
    const row = await prisma.affectationProject.findUnique({
        where: { id: projectId },
        select: { samu_name: true, periods: true }
    });
    if (!row) throw new HttpError(404, 'Projet introuvable');
    const needed = parsePeriods(row.periods)[stage.key]?.[0]?.needed || 0;
    if (!needed) throw new HttpError(400, "Cette étape n'a pas de nombre de ressources défini");
    if (ids.length > needed) throw new HttpError(400, `${stage.label} : ${needed} ressource(s) maximum`);
    if (ids.length) await affAssertResources(ids);
    const before = (
        await prisma.affectationAssignment.findMany({
            where: { project_id: projectId, stage_key: stage.key },
            select: { resource_id: true },
            orderBy: { id: 'asc' }
        })
    ).map(x => x.resource_id);
    const per = parsePeriods(row.periods)[stage.key][0];
    const avant = await affJoursEtape(projectId, stage.key, per);
    await affVerifierAffectables(
        row,
        stage.key,
        new Map(ids.filter(id => !before.includes(id)).map(id => [id, [...workingDays(per.start, per.end)]])),
        auteur.admin
    );
    // Affecter l'étape entière : chaque ressource intervient sur tous les jours ouvrés (journées enregistrées effacées)
    await prisma.$transaction([
        prisma.affectationAssignmentDay.deleteMany({ where: { project_id: projectId, stage_key: stage.key } }),
        prisma.affectationAssignment.deleteMany({ where: { project_id: projectId, stage_key: stage.key } }),
        prisma.affectationAssignment.createMany({
            data: ids.map(resource_id => ({ project_id: projectId, stage_key: stage.key, resource_id }))
        })
    ]);
    await affInscrirePlanification(projectId, stage.key, avant, auteur.userId);
    return { samuName: row.samu_name, before, ids };
}

/**
 * Journées d'intervention d'une étape : { AAAA-MM-JJ: [ressources] }, tous les jours de la période (week-ends compris), au plus
 * « nombre de ressources » par jour. Les ressources retenues sont l'ensemble des intervenants de l'étape ; une journée
 * déjà prise par un autre SAMU dans la planification est refusée (sauf si la ressource y était déjà affectée ici).
 */
export async function setAssignmentDays(
    projectId: number,
    stage: any,
    rawDays: unknown,
    auteur: { userId: number; admin: boolean },
    rawStatuts?: unknown
): Promise<{
    samuName: string;
    before: number[];
    ids: number[];
    days: Record<string, number[]>;
    statuts: Record<string, Record<number, StatutJournee>>;
}> {
    const row = await prisma.affectationProject.findUnique({
        where: { id: projectId },
        select: { samu_name: true, periods: true }
    });
    if (!row) throw new HttpError(404, 'Projet introuvable');
    const per = parsePeriods(row.periods)[stage.key]?.[0];
    const needed = per?.needed || 0;
    if (!per || !needed) throw new HttpError(400, "Cette étape n'a pas de nombre de ressources défini");
    if (!rawDays || typeof rawDays !== 'object' || Array.isArray(rawDays))
        throw new HttpError(400, 'Journées invalides');
    // Statut de chaque journée cochée : sans indication, « herite » (journée inscrite en « 2 - 3 », comme avant)
    if (rawStatuts != null && (typeof rawStatuts !== 'object' || Array.isArray(rawStatuts)))
        throw new HttpError(400, 'Statuts invalides');
    const demandes = (rawStatuts ?? {}) as Record<string, Record<string, unknown>>;
    const statutDe = (rid: number, date: string): StatutJournee => {
        const v = demandes[date]?.[String(rid)];
        if (v === undefined || v === null) return 'herite';
        if (!estStatut(v)) throw new HttpError(400, 'Statut invalide');
        return v;
    };
    const allowed = new Set(calendarDays(per.start, per.end));
    const byResource: Map<number, string[]> = new Map();
    for (const [date, ids] of Object.entries(rawDays as Record<string, unknown>)) {
        if (!allowed.has(date)) throw new HttpError(400, `${affFd(date)} : jour hors de la période de l'étape`);
        const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number))];
        if (!affIdsOk(list)) throw new HttpError(400, 'Ressources invalides');
        // Les journées « en attente » ne comptent pas dans le nombre de ressources par jour
        if (list.filter(rid => statutDe(rid, date) !== 'attente').length > needed)
            throw new HttpError(400, `${stage.label} : ${needed} ressource(s) maximum par jour (${affFd(date)})`);
        for (const rid of list) byResource.set(rid, [...(byResource.get(rid) || []), date]);
    }
    const ids = [...byResource.keys()].sort((a, b) => a - b);
    if (ids.length) await affAssertResources(ids);
    const statuts: Record<string, Record<number, StatutJournee>> = {};
    for (const [rid, dates] of byResource) for (const date of dates) (statuts[date] ??= {})[rid] = statutDe(rid, date);
    // Jours déjà affectés ici avant la modification
    const beforeRows = await prisma.affectationAssignment.findMany({
        where: { project_id: projectId, stage_key: stage.key },
        select: { resource_id: true },
        orderBy: { id: 'asc' }
    });
    const before = beforeRows.map(x => x.resource_id);
    const beforeDayRows = await prisma.affectationAssignmentDay.findMany({
        where: { project_id: projectId, stage_key: stage.key }
    });
    const explicit: Record<number, string[]> = {};
    for (const d of beforeDayRows) (explicit[d.resource_id] ??= []).push(d.date);
    const beforeDays = affEffectiveDays(per, before, explicit);
    const hadBefore = (rid: number, date: string) => (beforeDays[date] || []).includes(rid);
    const avant = await affJoursEtape(projectId, stage.key, per);
    const avantConfirmes = new Set(
        beforeDayRows.filter(d => d.statut === 'confirme').map(d => `${d.resource_id}|${d.date}`)
    );
    const ajouts = [...byResource].map(
        ([rid, dates]) => [rid, dates.filter(date => !hadBefore(rid, date))] as [number, string[]]
    );
    await affVerifierAffectables(row, stage.key, new Map(ajouts), auteur.admin);
    await prisma.$transaction([
        prisma.affectationAssignmentDay.deleteMany({ where: { project_id: projectId, stage_key: stage.key } }),
        prisma.affectationAssignment.deleteMany({ where: { project_id: projectId, stage_key: stage.key } }),
        prisma.affectationAssignment.createMany({
            data: ids.map(resource_id => ({ project_id: projectId, stage_key: stage.key, resource_id }))
        }),
        prisma.affectationAssignmentDay.createMany({
            data: [...byResource].flatMap(([resource_id, dates]) =>
                dates.map(date => ({
                    project_id: projectId,
                    stage_key: stage.key,
                    resource_id,
                    date,
                    statut: statuts[date][resource_id]
                }))
            )
        })
    ]);
    await affInscrirePlanification(projectId, stage.key, avant, auteur.userId, avantConfirmes);
    await affSynchroniserEvenementConfirmees(projectId, stage.key, auteur.userId, before);
    // Journées passées en attente par cette modification : l'expert est prévenu de son affectation temporaire
    const dejaEnAttente = new Set(
        beforeDayRows.filter(d => d.statut === 'attente').map(d => `${d.resource_id}|${d.date}`)
    );
    const temporaires = [...byResource].flatMap(([resourceId, dates]) =>
        dates
            .filter(date => statuts[date][resourceId] === 'attente' && !dejaEnAttente.has(`${resourceId}|${date}`))
            .map(date => ({ resourceId, date, libelle: stage.label, localisation: row.samu_name }))
    );
    if (temporaires.length) void notifierAffectationsTemporaires(temporaires, { userId: auteur.userId });
    const after: Record<number, string[]> = Object.fromEntries(byResource);
    return { samuName: row.samu_name, before, ids, days: affEffectiveDays(per, ids, after), statuts };
}

// ---------- Activités et événements ----------

export const AFF_STAGE_EVENT = {
    reunion_lancement: {
        label: 'REUNION LANCEMENT',
        config: { bgColor: '#1565c0', textColor: '#ffffff', borderColor: '#0d47a1' }
    },
    visite_ob: {
        label: 'VISITE OB',
        config: { bgColor: '#e65100', textColor: '#ffffff', borderColor: '#bf360c' }
    },
    visite_metier: {
        label: 'VISITE METIER',
        config: { bgColor: '#7b1fa2', textColor: '#ffffff', borderColor: '#4a0072' }
    },
    test_prerequis: {
        label: 'VERIF PREREQUIS',
        config: { bgColor: '#546e7a', textColor: '#ffffff', borderColor: '#263238' }
    },
    vft: { label: 'VFT SUR SITE', config: { bgColor: '#2e7d32', textColor: '#ffffff', borderColor: '#1b5e20' } },
    formation_utilisateurs: {
        label: 'FORMATION',
        config: { bgColor: '#ffea00', textColor: '#0008ff', borderColor: '#000000' }
    },
    accompagnement: {
        label: 'ACCOMP. POST DÉM.',
        config: { bgColor: '#ffea00', textColor: '#c2059a', borderColor: '#000000' }
    }
} as Record<string, { label: string; config: Record<string, string> }>;

// Correspondance entre les activités (étapes reliées aux événements) et les types d'événements :
// type, icône, libellé court et couleurs des événements créés par la synchronisation vers la planification
export const AFF_STAGE_TYPE_KEY = 'aff_stage_event_types';

/** Codes des types d'événements par défaut */
export const AFF_STAGE_TYPE_DEFAULT = {
    mise_en_service: 'mes',
    mise_en_production: 'mep',
    reunion_lancement: 'reunionLancement',
    visite_metier: 'visiteMetier',
    visite_ob: 'visiteOb',
    test_prerequis: 'verifPrereq',
    vft: 'vftSite',
    formation_utilisateurs: 'formation',
    accompagnement: 'apd'
} as Record<string, string>;

/** Activités reliées à des événements */
export const AFF_EVENT_KEYS = [
    'mise_en_service',
    'mise_en_production',
    'reunion_lancement',
    'visite_metier',
    'visite_ob',
    'test_prerequis',
    'vft',
    'formation_utilisateurs',
    'accompagnement'
];

/** Activité → type d'événement (choix enregistré, sinon type par défaut, sinon « Autre(s) ») */
export async function affStageTypeMap() {
    const saved = (await getJsonSetting(AFF_STAGE_TYPE_KEY)) || {};
    const types = await prisma.eventType.findMany({ select: { id: true, code: true }, orderBy: { id: 'asc' } });
    const out: Record<string, number | null> = {};
    for (const st of AFF_STAGES.filter(x => AFF_EVENT_KEYS.includes(x.key))) {
        const sv = Number(saved[st.key]);
        const byId = types.find(t => t.id === sv);
        const def = types.find(t => t.code === AFF_STAGE_TYPE_DEFAULT[st.key]) || types.find(t => t.code === 'autre');
        out[st.key] = (byId || def)?.id || null;
    }
    return out;
}

/** Enregistre la correspondance activités / types (types existants uniquement) */
export async function saveStageTypeMap(raw: any) {
    const types = await prisma.eventType.findMany({ select: { id: true } });
    const clean: Record<string, number> = {};
    for (const st of AFF_STAGES.filter(x => AFF_EVENT_KEYS.includes(x.key))) {
        const id = Number(raw[st.key]);
        if (types.some(t => t.id === id)) clean[st.key] = id;
    }
    await setSetting(AFF_STAGE_TYPE_KEY, JSON.stringify(clean));
    return clean;
}

export const allEventTypes = () => prisma.eventType.findMany({ orderBy: { id: 'asc' } });

export const sortedEventTypes = () =>
    prisma.eventType.findMany({
        orderBy: [{ is_other: 'asc' }, { sort_order: 'asc' }, { label_long: 'asc' }, { id: 'asc' }]
    });

/** Liens explicites déploiement / activité / événement (paramètre JSON) */
export const AFF_EVLINK_KEY = 'aff_event_links';

/** Activités dont l'événement peut être découpé en plusieurs parties (séparées de plusieurs jours) */
export const AFF_MULTI_EVENT_KEYS = ['vft', 'formation_utilisateurs', 'accompagnement'];

/** Événements liés à une activité : ancien format (un identifiant) ou liste d'identifiants */
export const affLinkIds = (v: unknown) =>
    (Array.isArray(v) ? v : [v]).map(Number).filter(n => Number.isInteger(n) && n > 0);

export async function affEventLinks(depId: number) {
    const all = (await getJsonSetting(AFF_EVLINK_KEY)) || {};
    return all[String(depId)] || {};
}

/** Remplace les événements liés à une activité (un seul hors activités découpables) */
export async function affSetEventLinks(depId: number, key: string, eventIds: number[]) {
    const all = (await getJsonSetting(AFF_EVLINK_KEY)) || {};
    const cur = (all[String(depId)] = all[String(depId)] || {});
    const ids = [...new Set(affLinkIds(eventIds))].slice(0, AFF_MULTI_EVENT_KEYS.includes(key) ? 50 : 1);
    if (ids.length) cur[key] = AFF_MULTI_EVENT_KEYS.includes(key) ? ids : ids[0];
    else delete cur[key];
    if (!Object.keys(cur).length) delete all[String(depId)];
    await setSetting(AFF_EVLINK_KEY, JSON.stringify(all));
}

export async function affSetEventLink(depId: number, key: string, eventId: number | null) {
    await affSetEventLinks(depId, key, eventId ? [eventId] : []);
}

/** Ajoute une partie aux événements liés à une activité (remplace l'événement lié hors activités découpables) */
export async function affAddEventLink(depId: number, key: string, eventId: number) {
    const cur = AFF_MULTI_EVENT_KEYS.includes(key) ? affLinkIds((await affEventLinks(depId))[key]) : [];
    await affSetEventLinks(depId, key, [...cur, eventId]);
}

/**
 * Jours ouvrés couverts par les parties (au moins deux événements liés) d'une activité découpable, dans la période
 * de l'activité ; null sinon (toute la période compte)
 */
export async function affPartDays(
    depId: number,
    key: string,
    per: { start: string; end: string }
): Promise<Set<string> | null> {
    if (!AFF_MULTI_EVENT_KEYS.includes(key)) return null;
    const ids = affLinkIds((await affEventLinks(depId))[key]);
    if (!ids.length) return null;
    const evs = await prisma.customEvent.findMany({
        where: { id: { in: ids.map(idParam) } },
        select: { start_date: true, end_date: true }
    });
    // Un seul événement lié : pas de jours « entre les parties », toute la période de l'activité compte
    if (evs.length < 2) return null;
    const days: Set<string> = new Set();
    for (const e of evs) {
        const from = e.start_date > per.start ? e.start_date : per.start;
        const end = e.end_date || e.start_date;
        const to = end < per.end ? end : per.end;
        if (from <= to) for (const d of workingDays(from, to)) days.add(d);
    }
    return days;
}

/** Retire les données propres à un déploiement d'un paramètre JSON indexé par déploiement */
export async function forgetProjectSetting(key: string, depId: number) {
    const all = await getJsonSetting(key);
    if (all && all[String(depId)]) {
        delete all[String(depId)];
        await setSetting(key, JSON.stringify(all));
    }
}

/** Lieu d'un déploiement : sa localisation, à défaut celle du même nom, puis celle du même numéro de SAMU (« SAMU-SAS 56 ») */
export async function affProjectLocationId(proj: { location_id: number | null; samu_name: string }) {
    if (proj.location_id) return proj.location_id;
    const exact = await prisma.location.findFirst({
        where: { libelle_court: proj.samu_name },
        select: { id: true },
        orderBy: { id: 'asc' }
    });
    if (exact) return exact.id;
    const no = affSamuNumber(proj.samu_name);
    if (!no) return null;
    const locs = await prisma.location.findMany({ select: { id: true, libelle_court: true }, orderBy: { id: 'asc' } });
    const loc =
        locs.find(l => affSamuNumber(l.libelle_court) === no && /SAS/i.test(l.libelle_court)) ||
        locs.find(l => affSamuNumber(l.libelle_court) === no);
    return loc ? loc.id : null;
}

export const affNormTxt = (t: unknown) =>
    String(t || '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

/**
 * Événements d'une activité : celui relié explicitement, sinon ceux du même lieu et du même type
 * (ou de l'ancien libellé du gabarit) qui recoupent la période de l'activité
 */
export async function affStageEvents(
    proj: any,
    key: string,
    per: { start: string; end: string } | null,
    links: Record<string, number>,
    map: Record<string, number | null>,
    types: Array<{ id: number; label_long: string }>,
    locId: number | null
): Promise<number[]> {
    const evs: number[] = [];
    const linkIds = affLinkIds(links[key]);
    if (linkIds.length) {
        const rows = await prisma.customEvent.findMany({
            where: { id: { in: linkIds.map(idParam) } },
            select: { id: true }
        });
        for (const id of linkIds) if (rows.some(r => r.id === id)) evs.push(id);
    }
    if (locId && per) {
        const t = types.find(x => x.id === map[key]);
        const tpl = AFF_STAGE_EVENT[key]?.label;
        const legacy = [t && t.label_long, tpl].filter(Boolean).map(affNormTxt);
        const rows = await prisma.customEvent.findMany({
            where: { location_id: locId, start_date: { lte: per.end }, end_date: { gte: per.start } },
            select: { id: true, label: true, type_id: true },
            orderBy: { id: 'asc' }
        });
        for (const e of rows) {
            const match = e.type_id ? e.type_id === (t && t.id) : legacy.some(l => affNormTxt(e.label).startsWith(l));
            if (match && !evs.includes(e.id)) evs.push(e.id);
        }
    }
    return evs;
}

/** Comptes participant à des événements (resource_id renseigné), par ordre d'inscription */
async function participantUsers(eventIds: number[]) {
    const parts = await prisma.customEventParticipant.findMany({
        where: { event_id: { in: eventIds } },
        select: { event_id: true, user_id: true },
        orderBy: { id: 'asc' }
    });
    const users = await prisma.user.findMany({
        where: { id: { in: parts.map(p => p.user_id) } },
        select: { id: true, nom: true, prenom: true, resource_id: true }
    });
    const byId = new Map(users.map(u => [u.id, u]));
    return parts
        .filter(p => byId.has(p.user_id))
        .map(p => ({
            event_id: p.event_id,
            user: byId.get(p.user_id) as NonNullable<ReturnType<typeof byId.get>>
        }));
}

/**
 * Affectations complétées d'après les participants des événements de l'activité (ajouts seulement). Un participant
 * n'est ajouté que sur les jours ouvrés de son événement où le nombre de ressources par jour n'est pas atteint ;
 * ces journées sont enregistrées, comme dans la grille d'affectation.
 * @returns ressources ajoutées, ressources sans jour disponible
 */
export async function affSyncStageFromEvents(
    req: Request | null,
    proj: ProjectRow,
    key: string,
    ctx: any
): Promise<{ added: number[]; full: number[] }> {
    const per = parsePeriods(proj.periods)[key]?.[0];
    if (!per || !per.needed) return { added: [], full: [] };
    const evs = await affStageEvents(proj, key, per, await affEventLinks(proj.id), ctx.map, ctx.types, ctx.locId);
    if (!evs.length) return { added: [], full: [] };
    const evDates = new Map(
        (
            await prisma.customEvent.findMany({
                where: { id: { in: evs } },
                select: { id: true, start_date: true, end_date: true }
            })
        ).map(e => [e.id, e])
    );
    // Jours ouvrés de la période où chaque participant est inscrit à un événement de l'activité
    const wanted: Map<number, Set<string>> = new Map();
    for (const p of await participantUsers(evs)) {
        const rid = p.user.resource_id;
        const ev = evDates.get(p.event_id);
        if (rid == null || !ev) continue;
        const from = ev.start_date > per.start ? ev.start_date : per.start;
        const evEnd = ev.end_date || ev.start_date;
        const to = evEnd < per.end ? evEnd : per.end;
        const days = wanted.get(rid) ?? new Set();
        for (const d of workingDays(from, to)) days.add(d);
        wanted.set(rid, days);
    }
    const active = new Set(
        (
            await prisma.resource.findMany({
                where: { id: { in: [...wanted.keys()] }, actif: 1 },
                select: { id: true }
            })
        ).map(r => r.id)
    );
    const cur = (
        await prisma.affectationAssignment.findMany({
            where: { project_id: proj.id, stage_key: key },
            select: { resource_id: true },
            orderBy: { id: 'asc' }
        })
    ).map(x => x.resource_id);
    const explicit: Record<number, string[]> = {};
    for (const d of await prisma.affectationAssignmentDay.findMany({
        where: { project_id: proj.id, stage_key: key }
    }))
        (explicit[d.resource_id] ??= []).push(d.date);
    const taken = affEffectiveDays(per, cur, explicit);
    await retirerAttente(proj.id, key, taken);
    const dispo = (await affComputeAvailability(proj, key)).availability;
    const avant = await affJoursEtape(proj.id, key, per);
    const toAdd: Array<{ rid: number; days: string[] }> = [];
    const full: number[] = [];
    for (const [rid, days] of wanted) {
        if (!active.has(rid) || cur.includes(rid)) continue;
        const free = [...days]
            .sort()
            .filter(d => (taken[d] || []).length < per.needed && dispo[rid]?.byDay?.[d] !== 'other');
        if (!free.length) {
            full.push(rid);
            continue;
        }
        for (const d of free) (taken[d] ??= []).push(rid);
        toAdd.push({ rid, days: free });
    }
    if (!toAdd.length) return { added: [], full };
    await prisma.$transaction([
        prisma.affectationAssignment.createMany({
            data: toAdd.map(a => ({ project_id: proj.id, stage_key: key, resource_id: a.rid }))
        }),
        prisma.affectationAssignmentDay.createMany({
            data: toAdd.flatMap(a =>
                a.days.map(date => ({ project_id: proj.id, stage_key: key, resource_id: a.rid, date }))
            )
        })
    ]);
    await affInscrirePlanification(proj.id, key, avant, req?.session.userId ?? 0);
    const added = toAdd.map(a => a.rid);
    const names = await resourceNames([...cur, ...added]);
    const list = (a: number[]) => a.map(i => names[i] || `#${i}`).join(', ') || '—';
    await affHist(req, proj.id, proj.samu_name, 'affectation', {
        changes: [
            {
                label: `${stageLabel(key)} — ressources (depuis les participants de l'événement)`,
                from: list(cur),
                to:
                    list([...cur, ...added]) +
                    ` (${toAdd.map(a => `${names[a.rid] || `#${a.rid}`} : ${a.days.length} jour(s)`).join(', ')})`
            }
        ]
    });
    return { added, full };
}

/** Étapes à ressources des déploiements auxquelles un événement est rattaché (lien explicite, ou même lieu et même type) */
export async function affStagesOfEvent(eventId: number) {
    const out: Array<{ project: number; samu: string; stage: string; label: string }> = [];
    const ctx = { map: await affStageTypeMap(), types: await allEventTypes() };
    for (const proj of await prisma.affectationProject.findMany({ orderBy: { id: 'asc' } })) {
        const locId = await affProjectLocationId(proj);
        const links = await affEventLinks(proj.id);
        const periods = parsePeriods(proj.periods);
        for (const def of AFF_STAGES.filter(x => x.resources && AFF_EVENT_KEYS.includes(x.key))) {
            const per = periods[def.key]?.[0];
            if (!per || !per.needed) continue;
            if ((await affStageEvents(proj, def.key, per, links, ctx.map, ctx.types, locId)).includes(eventId))
                out.push({ project: proj.id, samu: proj.samu_name, stage: def.key, label: def.label });
        }
    }
    return out;
}

/** Retire une ressource de l'affectation d'une activité de déploiement (affectation et journées enregistrées) */
export async function affUnassignResourceFromStage(projectId: number, stageKey: string, resourceId: number) {
    await prisma.affectationAssignmentDay.deleteMany({
        where: { project_id: projectId, stage_key: stageKey, resource_id: resourceId }
    });
    await prisma.affectationAssignment.deleteMany({
        where: { project_id: projectId, stage_key: stageKey, resource_id: resourceId }
    });
}

/**
 * Parmi des étapes de déploiements, celles où la ressource est affectée
 */
export async function affAssignedAmong<T extends { project: number; stage: string }>(
    resourceId: number,
    stages: T[]
): Promise<T[]> {
    if (!stages.length) return [];
    const rows = await prisma.affectationAssignment.findMany({
        where: { resource_id: resourceId, OR: stages.map(s => ({ project_id: s.project, stage_key: s.stage })) },
        select: { project_id: true, stage_key: true }
    });
    return stages.filter(s => rows.some(r => r.project_id === s.project && r.stage_key === s.stage));
}

/** Synchronisation des affectations depuis les événements, pour tous les déploiements ou un seul */
export async function affSyncAllFromEvents(req: Request | null, onlyProjectId: number | null = null) {
    const ctx = { map: await affStageTypeMap(), types: await allEventTypes() };
    const projs = await prisma.affectationProject.findMany({
        where: onlyProjectId ? { id: onlyProjectId } : {},
        orderBy: { id: 'asc' }
    });
    const out = [];
    for (const proj of projs) {
        const locId = await affProjectLocationId(proj);
        for (const key of AFF_EVENT_KEYS.filter(k => AFF_STAGES.find(x => x.key === k && x.resources))) {
            const r = await affSyncStageFromEvents(req, proj, key, { ...ctx, locId });
            if (r.added.length) out.push({ project: proj.id, samu: proj.samu_name, stage: key, added: r.added });
        }
    }
    return out;
}

/** Photographie d'un événement (dates, lieu, ressources participantes) */
export async function affEventSnapshot(eventId: number) {
    const ev = await prisma.customEvent.findUnique({
        where: { id: eventId },
        select: {
            id: true,
            label: true,
            start_date: true,
            end_date: true,
            period: true,
            location_id: true,
            type_id: true
        }
    });
    if (!ev) return null;
    const loc =
        ev.location_id != null
            ? await prisma.location.findUnique({ where: { id: ev.location_id }, select: { libelle_court: true } })
            : null;
    const resourceIds = [
        ...new Set((await participantUsers([eventId])).map(p => p.user.resource_id).filter(id => id != null))
    ];
    return { ...ev, loc: loc ? loc.libelle_court : null, resourceIds: resourceIds as number[] };
}

export type EventSnapshot = NonNullable<Awaited<ReturnType<typeof affEventSnapshot>>>;

/**
 * Remise en situation de la planification après suppression d'un événement : seules les demi-journées posées
 * par l'affectation sur ce SAMU (activité 3 ou 4 et localisation de ce SAMU) sont concernées
 */
export async function affResetPlanningForEvent(snap: EventSnapshot | null, req: Request) {
    if (!snap) return 0;
    const n = await affResetPlanning({
        resourceIds: snap.resourceIds,
        start: snap.start_date,
        end: snap.end_date,
        period: snap.period,
        samuNo: affSamuNumber(snap.loc)
    });
    if (n) {
        logUserAction(req, "Planification remise en situation après suppression d'un événement", {
            evenement: snap.id,
            label: snap.label,
            demiJournees: n
        });
    }
    return n;
}

/**
 * Affectations du planning des déploiements retirées après la suppression d'un événement : les journées confirmées
 * (ou « 2 - 3 ») des participants, sur les dates de l'événement, pour l'activité de ce type de ce SAMU. Les journées
 * seulement en attente n'étaient pas dans l'événement : elles restent.
 */
export async function affRetirerAffectationsEvenement(snap: EventSnapshot | null) {
    if (!snap || !snap.resourceIds.length) return 0;
    const fin = snap.end_date || snap.start_date;
    // Activités concernées : celles auxquelles l'événement est relié, à défaut celles de son type pour le SAMU de son lieu
    const cibles: Array<{ id: number; stage_key: string }> = [];
    const no = affSamuNumber(snap.loc);
    const map = await affStageTypeMap();
    for (const p of await prisma.affectationProject.findMany({ select: { id: true, samu_name: true } })) {
        const liens = await affEventLinks(p.id);
        for (const k of AFF_EVENT_KEYS) {
            const lie = affLinkIds(liens[k]).includes(snap.id);
            const parType = !!no && affSamuNumber(p.samu_name) === no && map[k] != null && map[k] === snap.type_id;
            if (lie || parType) cibles.push({ id: p.id, stage_key: k });
        }
    }
    let n = 0;
    for (const p of cibles) {
        {
            const stage_key = p.stage_key;
            const { count } = await prisma.affectationAssignmentDay.deleteMany({
                where: {
                    project_id: p.id,
                    stage_key,
                    resource_id: { in: snap.resourceIds },
                    date: { gte: snap.start_date, lte: fin },
                    statut: { not: 'attente' }
                }
            });
            n += count;
            const restants = await prisma.affectationAssignmentDay.findMany({
                where: { project_id: p.id, stage_key, resource_id: { in: snap.resourceIds } },
                select: { resource_id: true }
            });
            const gardes = new Set(restants.map(r => r.resource_id));
            const { count: retires } = await prisma.affectationAssignment.deleteMany({
                where: {
                    project_id: p.id,
                    stage_key,
                    resource_id: { in: snap.resourceIds.filter(r => !gardes.has(r)) }
                }
            });
            n += retires;
        }
    }
    return n;
}

/** Cellule de planification créée ou remplacée, marquée « à notifier » */
function setScheduleCell(resource_id: number, date_key: string, type: string, value: string) {
    return prisma.scheduleData.upsert({
        where: { resource_id_date_key_type: { resource_id, date_key, type } },
        create: { resource_id, date_key, type, value, notification: '1' },
        update: { value, notification: '1' }
    });
}

/**
 * Demi-journées remises en « 2 - Disponible / 2 - En attente d'affectation » (localisation et auteur effacés)
 * @returns nombre de demi-journées remises en situation
 */
export async function affResetPlanning(snap: {
    resourceIds: number[];
    start: string;
    end: string;
    period: string | null;
    samuNo: string | null;
    days?: Set<string> | null;
}): Promise<number> {
    if (!snap || !snap.resourceIds.length || !snap.samuNo) return 0;
    const halves = snap.period === 'AM' ? ['AM'] : snap.period === 'PM' ? ['PM'] : ['AM', 'PM'];
    let n = 0;
    for (const rid of snap.resourceIds) {
        for (const day of calendarDays(snap.start, snap.end)) {
            if (snap.days && !snap.days.has(day)) continue;
            for (const h of halves) {
                const key = `${day}_${h}`;
                const cells = await prisma.scheduleData.findMany({
                    where: { resource_id: rid, date_key: key, type: { in: ['activity', 'localisation'] } },
                    select: { type: true, value: true }
                });
                const act = cells.find(c => c.type === 'activity')?.value;
                const loc = cells.find(c => c.type === 'localisation')?.value;
                if (!(act === '3' || act === '4' || act === ACTIVITE_EVENEMENT) || affSamuNumber(loc) !== snap.samuNo)
                    continue;
                await setScheduleCell(rid, key, 'available', '2');
                await setScheduleCell(rid, key, 'activity', '2');
                await prisma.scheduleData.deleteMany({
                    where: { resource_id: rid, date_key: key, type: { in: ['localisation', 'author'] } }
                });
                n++;
            }
        }
    }
    return n;
}

export const AFF_STAGE_ACTIVITY = {
    visite_metier: '3',
    test_prerequis: '3',
    vft: '3',
    formation_utilisateurs: '3',
    accompagnement: '3'
} as Record<string, string>;

/**
 * Synchronisation d'une étape vers la planification : demi-journées à renseigner et conflits par ressource
 * affectée, événement correspondant (existant ou à créer)
 */
export async function affSyncCompute(projectId: number, stageKey: string) {
    const def = AFF_STAGES.find(x => x.key === stageKey && x.resources);
    if (!def) throw new HttpError(400, 'Étape sans ressources');
    const proj = await prisma.affectationProject.findUnique({ where: { id: projectId } });
    if (!proj) throw new HttpError(404, 'Projet introuvable');
    const per = parsePeriods(proj.periods)[stageKey]?.[0];
    if (!per) throw new HttpError(400, 'Étape sans période');
    const samuNo = affSamuNumber(proj.samu_name);
    const samuLoc = '🚨 SAMU ' + (samuNo || String(proj.samu_name || '').trim());
    let locationId = proj.location_id;
    if (!locationId) {
        const loc = await prisma.location.findFirst({
            where: { libelle_court: proj.samu_name },
            select: { id: true },
            orderBy: { id: 'asc' }
        });
        locationId = loc ? loc.id : null;
    }

    // Ressources affectées (une ligne par compte actif rattaché, ou une ligne sans compte), par nom
    // Une ressource dont toutes les journées sont « en attente » n'intervient pas encore : ni planification, ni participation
    const enAttente = await affRessourcesEnAttente(projectId, stageKey);
    const assignments = (
        await prisma.affectationAssignment.findMany({
            where: { project_id: projectId, stage_key: stageKey },
            orderBy: { id: 'asc' }
        })
    ).filter(a => !enAttente.has(a.resource_id));
    const resources = await prisma.resource.findMany({
        where: { id: { in: assignments.map(a => a.resource_id) } },
        select: { id: true, nom: true, prenom: true }
    });
    const users = await prisma.user.findMany({
        where: { resource_id: { in: resources.map(r => r.id) }, actif: 1 },
        select: { id: true, resource_id: true },
        orderBy: { id: 'asc' }
    });
    const resById = new Map(resources.map(r => [r.id, r]));
    const assigned = assignments
        .filter(a => resById.has(a.resource_id))
        .flatMap(a => {
            const r = resById.get(a.resource_id) as NonNullable<ReturnType<typeof resById.get>>;
            const linked = users.filter(u => u.resource_id === r.id);
            return (linked.length ? linked : [null]).map(u => ({
                id: r.id,
                nom: r.nom,
                prenom: r.prenom,
                user_id: u ? u.id : null
            }));
        })
        .sort((a, b) => (a.nom === b.nom ? 0 : a.nom < b.nom ? -1 : 1));

    // Les écarts se mesurent sur la seule période de l'étape (celle de l'événement)
    const span = per;
    const cells: Record<number, Record<string, Record<string, string>>> = {};
    if (assigned.length) {
        for (const r of await scheduleCells(
            span,
            assigned.map(a => a.id)
        )) {
            ((cells[r.resource_id] ??= {})[r.date_key] ??= {})[r.type] = r.value;
        }
    }
    const activity = AFF_STAGE_ACTIVITY[stageKey] || '3';
    // Seules les journées d'intervention de chaque ressource alimentent la planification
    const dayRows = await prisma.affectationAssignmentDay.findMany({
        where: { project_id: projectId, stage_key: stageKey }
    });
    const explicit: Record<number, string[]> = {};
    for (const d of dayRows) (explicit[d.resource_id] ??= []).push(d.date);
    const effective = affEffectiveDays(
        per,
        assignments.map(a => a.resource_id),
        explicit
    );
    // Journées « en attente » ou « confirmées » : hors de ce calcul (rien à poser en « 2 - 3 » ; une confirmée est « 2 - 9 »)
    const autreStatut = new Set(
        dayRows.filter(d => d.statut === 'attente' || d.statut === 'confirme').map(d => `${d.resource_id}|${d.date}`)
    );
    for (const [day, list] of Object.entries(effective))
        effective[day] = list.filter(rid => !autreStatut.has(`${rid}|${day}`));
    // Journées d'intervention de toutes les étapes du déploiement : une demi-journée posée pour ce SAMU hors de ces
    // journées n'a plus d'affectation qui la justifie
    const idsByStage: Record<string, number[]> = {};
    for (const a of await prisma.affectationAssignment.findMany({
        where: { project_id: projectId },
        select: { stage_key: true, resource_id: true }
    }))
        (idsByStage[a.stage_key] ??= []).push(a.resource_id);
    const covered = Object.values(
        affAssignmentDaysJson(
            parsePeriods(proj.periods),
            idsByStage,
            (await affLoadAssignmentDays())[projectId] || undefined
        )
    );
    // Activité en plusieurs parties : seuls les jours des parties comptent, pas les jours qui les séparent
    const partDays = await affPartDays(projectId, stageKey, per);
    const plan = assigned.map(a => {
        const toWrite: string[] = [];
        const conflicts: Array<{ key: string; reason: string; forceable: boolean }> = [];
        const extra: string[] = [];
        /** @type état de chaque demi-journée à afficher */
        const states: Record<string, { s: string; reason?: string }> = {};
        let done = 0;
        for (const day of calendarDays(span.start, span.end)) {
            if (
                day < per.start ||
                day > per.end ||
                (partDays && !explicit[a.id] && !partDays.has(day)) ||
                !(effective[day] || []).includes(a.id)
            ) {
                if (!covered.some(m => (m[day] || []).includes(a.id)))
                    for (const h of ['AM', 'PM']) {
                        const c = (cells[a.id] || {})[`${day}_${h}`] || {};
                        if ((c.activity === '3' || c.activity === '4') && affSamuNumber(c.localisation) === samuNo) {
                            extra.push(`${day}_${h}`);
                            states[`${day}_${h}`] = { s: 'extra' };
                        }
                    }
                continue;
            }
            for (const h of ['AM', 'PM']) {
                const key = `${day}_${h}`;
                const c = (cells[a.id] || {})[key] || {};
                if ((c.activity === '3' || c.activity === '4') && affSamuNumber(c.localisation) === samuNo) {
                    done++;
                    states[key] = { s: 'ok' };
                    continue;
                }
                // forceable : la planification peut être écrasée (indisponibilité, activité ANS) ; congés et autre SAMU, non
                if (c.available === '3') conflicts.push({ key, reason: 'Congés', forceable: false });
                else if (c.available === '1' || c.activity === '1')
                    conflicts.push({ key, reason: 'Indisponible', forceable: true });
                else if (c.activity === '3' || c.activity === '4') {
                    conflicts.push({
                        key,
                        reason:
                            'Affecté(e) à ' + String(c.localisation || 'un autre SAMU').replace(/^[^A-Za-z0-9]+/, ''),
                        forceable: false
                    });
                } else if (['5', '6', '7', '8'].includes(c.activity)) {
                    conflicts.push({ key, reason: 'Activité ANS (' + c.activity + ')', forceable: true });
                } else toWrite.push(key);
            }
        }
        for (const k of toWrite) states[k] = { s: 'write' };
        for (const x of conflicts) states[x.key] = { s: 'conflict', reason: x.reason };
        return { id: a.id, nom: a.nom, prenom: a.prenom, user_id: a.user_id, toWrite, done, conflicts, extra, states };
    });

    const tpl = AFF_STAGE_EVENT[stageKey];
    const typeId = (await affStageTypeMap())[stageKey];
    const evType = typeId ? await prisma.eventType.findUnique({ where: { id: typeId } }) : null;
    // Libellé de l'événement créé : libellé court du type (à défaut le long)
    const evLabel = evType ? evType.label_short || evType.label_long : tpl.label;
    const evConfig = evType
        ? { bgColor: evType.bg_color, textColor: evType.text_color, borderColor: evType.border_color }
        : tpl.config;
    // Événement déjà présent : même lieu, même période, même type (ou libellé du gabarit / du type)
    const candidates = await prisma.customEvent.findMany({
        where: { location_id: locationId, start_date: { lte: per.end }, end_date: { gte: per.start } },
        select: { id: true, label: true, start_date: true, end_date: true, type_id: true },
        orderBy: { id: 'asc' }
    });
    const prefixes = [tpl.label, evType?.label_long, evLabel].filter(x => x != null).map(x => asciiLower(x));
    const existing = candidates.find(
        e => e.type_id === (typeId || -1) || prefixes.some(p => asciiLower(e.label).startsWith(p))
    );
    let existingEvent = null;
    if (existing) {
        const parts = await prisma.customEventParticipant.findMany({
            where: { event_id: existing.id },
            select: { user_id: true },
            orderBy: { id: 'asc' }
        });
        existingEvent = {
            id: existing.id,
            label: existing.label,
            start_date: existing.start_date,
            end_date: existing.end_date,
            participants: parts.map(x => x.user_id)
        };
    }
    return {
        proj,
        stageKey,
        per,
        span,
        samuLoc,
        samuNo,
        locationId,
        activity,
        resources: plan,
        event: {
            label: evLabel,
            config: evConfig,
            typeId: typeId || null,
            typeLong: evType ? evType.label_long : null,
            typeShort: evType ? evType.label_short : '',
            existing: existingEvent
        }
    };
}

/** Planification de l'étape renseignée pour les ressources choisies ; renvoie le nombre de demi-journées */
export async function writeStagePlanning(
    c: Awaited<ReturnType<typeof affSyncCompute>>,
    resourceIds: number[],
    authorUserId: number
) {
    const author = await prisma.user.findUnique({ where: { id: authorUserId }, select: { prenom: true, nom: true } });
    const authorName = author ? `${author.prenom}.${author.nom}` : '';
    let n = 0;
    const posees: Array<{ resourceId: number; dateKey: string; activity: unknown; location: string }> = [];
    for (const r of c.resources.filter(x => resourceIds.includes(x.id))) {
        for (const key of r.toWrite) {
            await setScheduleCell(r.id, key, 'available', '2');
            await setScheduleCell(r.id, key, 'activity', c.activity);
            await setScheduleCell(r.id, key, 'localisation', c.samuLoc);
            if (authorName) await setScheduleCell(r.id, key, 'author', authorName);
            posees.push({ resourceId: r.id, dateKey: key, activity: c.activity, location: c.samuLoc });
            n++;
        }
    }
    // Experts notifiés de leurs nouvelles affectations (sauf l'auteur lui-même)
    void notifierAffectations(posees, {
        userId: authorUserId,
        name: author ? `${author.prenom} ${author.nom}` : 'Admin Système'
    });
    return n;
}

/**
 * Demi-journées posées pour ce SAMU sans journée d'affectation correspondante, remises en « Disponible / En attente
 * d'affectation » (localisation et auteur effacés) pour les ressources indiquées
 * @returns nombre de demi-journées remises en situation
 */
export async function clearStageExtraPlanning(
    c: Awaited<ReturnType<typeof affSyncCompute>>,
    resourceIds: number[]
): Promise<number> {
    let n = 0;
    for (const r of c.resources.filter(x => resourceIds.includes(x.id))) {
        for (const key of r.extra) {
            await setScheduleCell(r.id, key, 'available', '2');
            await setScheduleCell(r.id, key, 'activity', '2');
            await prisma.scheduleData.deleteMany({
                where: { resource_id: r.id, date_key: key, type: { in: ['localisation', 'author'] } }
            });
            n++;
        }
    }
    return n;
}

/**
 * Journées d'intervention d'une ressource sur l'étape, matérialisées en lignes enregistrées (sans ligne, elle
 * intervient sur tous les jours ouvrés) puis modifiées
 * @returns nombre de journées retirées ou ajoutées
 */
async function changeStageDays(
    c: Awaited<ReturnType<typeof affSyncCompute>>,
    resourceId: number,
    dates: string[],
    mode: 'drop' | 'add'
): Promise<number> {
    const where = { project_id: c.proj.id, stage_key: c.stageKey, resource_id: resourceId };
    const rows = await prisma.affectationAssignmentDay.findMany({ where });
    const statutAvant = new Map(rows.map(r => [r.date, r.statut]));
    const current = new Set(rows.length ? rows.map(r => r.date) : [...workingDays(c.per.start, c.per.end)]);
    let changed = 0;
    if (mode === 'drop') {
        for (const d of dates) if (current.delete(d)) changed++;
    } else {
        // Ajout : dans la période de l'étape et dans la limite des ressources par jour
        const stage = { project_id: c.proj.id, stage_key: c.stageKey };
        const others = await prisma.affectationAssignment.findMany({
            where: { ...stage, resource_id: { not: resourceId } },
            select: { resource_id: true }
        });
        const explicit: Record<number, string[]> = {};
        for (const d of await prisma.affectationAssignmentDay.findMany({ where: stage }))
            (explicit[d.resource_id] ??= []).push(d.date);
        const taken = affEffectiveDays(
            c.per,
            others.map(o => o.resource_id),
            explicit
        );
        await retirerAttente(c.proj.id, c.stageKey, taken);
        for (const d of dates)
            if (d >= c.per.start && d <= c.per.end && !current.has(d) && (taken[d] || []).length < c.per.needed) {
                current.add(d);
                changed++;
            }
    }
    const kept = [...current].sort();
    await prisma.$transaction([
        prisma.affectationAssignmentDay.deleteMany({ where }),
        prisma.affectationAssignmentDay.createMany({
            data: kept.map(date => ({ ...where, date, statut: statutAvant.get(date) ?? 'herite' }))
        }),
        ...(kept.length ? [] : [prisma.affectationAssignment.deleteMany({ where })])
    ]);
    return changed;
}

/**
 * Écarts entre l'aide à l'affectation (grille) et la planification, résolus au choix pour chaque ressource :
 * - conflits : « force » écrase la planification (indisponibilité, activité ANS) ; « drop » retire la journée de la grille
 * - demi-journées en trop : « clear » les remet en Disponible ; « add » les ajoute à la grille
 * @param choices identifiants de ressources
 */
export async function resolveStageGaps(
    c: Awaited<ReturnType<typeof affSyncCompute>>,
    choices: { force?: number[]; drop?: number[]; clear?: number[]; add?: number[] },
    authorUserId: number
): Promise<{ forced: number; dropped: number; cleared: number; added: number }> {
    const author = await prisma.user.findUnique({ where: { id: authorUserId }, select: { prenom: true, nom: true } });
    const authorName = author ? `${author.prenom}.${author.nom}` : '';
    const out = { forced: 0, dropped: 0, cleared: 0, added: 0 };
    const posees: Array<{ resourceId: number; dateKey: string; activity: unknown; location: string }> = [];
    const days = (keys: string[]) => [...new Set(keys.map(k => k.slice(0, 10)))];
    for (const r of c.resources) {
        if ((choices.force || []).includes(r.id))
            for (const { key } of r.conflicts.filter(x => x.forceable)) {
                await setScheduleCell(r.id, key, 'available', '2');
                await setScheduleCell(r.id, key, 'activity', c.activity);
                await setScheduleCell(r.id, key, 'localisation', c.samuLoc);
                if (authorName) await setScheduleCell(r.id, key, 'author', authorName);
                posees.push({ resourceId: r.id, dateKey: key, activity: c.activity, location: c.samuLoc });
                out.forced++;
            }
        if ((choices.drop || []).includes(r.id) && r.conflicts.length)
            out.dropped += await changeStageDays(c, r.id, days(r.conflicts.map(x => x.key)), 'drop');
        if ((choices.add || []).includes(r.id) && r.extra.length)
            out.added += await changeStageDays(c, r.id, days(r.extra), 'add');
    }
    out.cleared = await clearStageExtraPlanning(
        c,
        (choices.clear || []).filter(id => !(choices.add || []).includes(id))
    );
    void notifierAffectations(posees, {
        userId: authorUserId,
        name: author ? `${author.prenom} ${author.nom}` : 'Admin Système'
    });
    return out;
}

/** Ajout de participants à un événement (doublons ignorés) */
export async function addEventParticipants(eventId: number, userIds: number[]) {
    for (const user_id of userIds) {
        await prisma.customEventParticipant.upsert({
            where: { event_id_user_id: { event_id: eventId, user_id } },
            create: { event_id: eventId, user_id },
            update: {}
        });
    }
}

/**
 * Création d'un événement d'activité
 */
export async function createActivityEvent(e: {
    label: string;
    start: string;
    end: string;
    config: unknown;
    createdBy: number;
    locationId: number | null;
    typeId: number | null;
    grist?: number;
}) {
    const ev = await prisma.customEvent.create({
        data: {
            label: e.label,
            start_date: e.start,
            end_date: e.end,
            config: JSON.stringify(e.config),
            created_by: e.createdBy,
            period: 'FULL',
            location_id: e.locationId,
            type_id: e.typeId,
            ...(e.grist !== undefined ? { grist: e.grist } : {})
        }
    });
    return ev.id;
}

/**
 * Journées « en attente de confirmation » de tous les déploiements (sablier de la planification) : ressource, date, SAMU
 * et étape ; les ressources externes (identifiant négatif) n'ont pas de planification
 */
export async function affJoursEnAttente() {
    const rows = await prisma.affectationAssignmentDay.findMany({
        where: { statut: 'attente', resource_id: { gt: 0 } },
        select: { project_id: true, stage_key: true, resource_id: true, date: true },
        orderBy: [{ date: 'asc' }, { id: 'asc' }]
    });
    const projets = new Map(
        (
            await prisma.affectationProject.findMany({
                where: { id: { in: [...new Set(rows.map(r => r.project_id))] } },
                select: { id: true, samu_name: true }
            })
        ).map(p => [p.id, p.samu_name])
    );
    return rows.map(r => ({
        resource_id: r.resource_id,
        date: r.date,
        samu: projets.get(r.project_id) ?? '',
        // Localisation provisoire affichée dans la planification (même forme que celle d'une journée confirmée)
        localisation:
            '🚨 SAMU ' + (affSamuNumber(projets.get(r.project_id)) || String(projets.get(r.project_id) ?? '').trim()),
        etape: AFF_STAGES.find(x => x.key === r.stage_key)?.label ?? r.stage_key
    }));
}

/** Retire d'un décompte par jour { date: [ressources] } les journées « en attente » (elles ne comptent pas) */
async function retirerAttente(projectId: number, stageKey: string, parJour: Record<string, number[]>) {
    const attente = new Set(
        (
            await prisma.affectationAssignmentDay.findMany({
                where: { project_id: projectId, stage_key: stageKey, statut: 'attente' },
                select: { resource_id: true, date: true }
            })
        ).map(d => `${d.resource_id}|${d.date}`)
    );
    for (const [day, list] of Object.entries(parJour)) parJour[day] = list.filter(rid => !attente.has(`${rid}|${day}`));
}

/** Ressources dont toutes les journées de l'étape sont « en attente » : pas encore intervenantes, ni participantes */
async function affRessourcesEnAttente(projectId: number, key: string) {
    const par: Map<number, boolean> = new Map();
    for (const d of await prisma.affectationAssignmentDay.findMany({
        where: { project_id: projectId, stage_key: key },
        select: { resource_id: true, statut: true }
    }))
        par.set(d.resource_id, (par.get(d.resource_id) ?? true) && d.statut === 'attente');
    return new Set([...par].filter(([, tout]) => tout).map(([rid]) => rid));
}

/** Comptes actifs des ressources affectées à une étape (hors ressources dont toutes les journées sont en attente) */
export async function stageAssignedUsers(projectId: number, key: string) {
    const enAttente = await affRessourcesEnAttente(projectId, key);
    const assignments = (
        await prisma.affectationAssignment.findMany({
            where: { project_id: projectId, stage_key: key },
            select: { resource_id: true }
        })
    ).filter(a => !enAttente.has(a.resource_id));
    const resources = await prisma.resource.findMany({
        where: { id: { in: assignments.map(a => a.resource_id) } },
        select: { id: true }
    });
    const externalIds = assignments.filter(a => a.resource_id < 0).map(a => -a.resource_id);
    const users = await prisma.user.findMany({
        where: { OR: [{ resource_id: { in: resources.map(r => r.id) } }, { id: { in: externalIds } }], actif: 1 },
        select: { id: true },
        orderBy: { id: 'asc' }
    });
    return users.map(u => u.id);
}

/** Ressources retirées des participants d'événements ; renvoie le nombre de participations supprimées */
export async function removeResourcesFromEvents(eventIds: number[], resourceIds: number[]) {
    const users = await prisma.user.findMany({
        where: {
            OR: [
                { resource_id: { in: resourceIds.filter(n => n > 0) } },
                { id: { in: resourceIds.filter(n => n < 0).map(n => -n) } }
            ]
        },
        select: { id: true }
    });
    const { count } = await prisma.customEventParticipant.deleteMany({
        where: { event_id: { in: eventIds }, user_id: { in: users.map(u => u.id) } }
    });
    return count;
}

/** Suppression d'un événement et de ses participants */
export async function deleteEvent(eventId: number) {
    await prisma.$transaction([
        prisma.customEventParticipant.deleteMany({ where: { event_id: eventId } }),
        prisma.customEventExternalParticipant.deleteMany({ where: { event_id: eventId } }),
        prisma.customEvent.deleteMany({ where: { id: eventId } })
    ]);
}

/** Événements liés à un déploiement : reliés explicitement, ou du même lieu / type sur la période d'une activité */
export async function affLinkedEvents(proj: ProjectRow) {
    const locId = await affProjectLocationId(proj);
    const map = await affStageTypeMap();
    const types = await allEventTypes();
    const links = await affEventLinks(proj.id);
    const periods = parsePeriods(proj.periods);
    const ids = new Set();
    for (const key of AFF_EVENT_KEYS) {
        const date = key === 'mise_en_service' || key === 'mise_en_production' ? (proj as any)['date_' + key] : null;
        const per = date
            ? { start: date, end: date }
            : key === 'mise_en_service' || key === 'mise_en_production'
              ? null
              : periods[key]?.[0];
        for (const id of await affStageEvents(proj, key, per || null, links, map, types, locId)) ids.add(id);
    }
    const out = [];
    for (const id of ids) {
        const snap = await affEventSnapshot(id as number);
        if (snap) out.push(snap);
    }
    return out.sort((a, b) => a.start_date.localeCompare(b.start_date));
}

export async function eventExists(eventId: number) {
    return !!(await prisma.customEvent.findUnique({ where: { id: eventId }, select: { id: true } }));
}

/**
 * Événements des activités de tous les déploiements : événements du lieu de chaque déploiement dont le type
 * correspond à une activité (hors « Autre(s) »), avec la période prévue de l'activité
 */
export async function listStageEvents() {
    const map = await affStageTypeMap();
    const types = await allEventTypes();
    const typeById = Object.fromEntries(types.map(t => [t.id, t]));
    const stageByType: Record<number, string> = {};
    for (const key of AFF_EVENT_KEYS) {
        const t = map[key] != null ? typeById[map[key] as number] : undefined;
        if (t && !t.is_other && !stageByType[t.id]) stageByType[t.id] = key;
    }
    const typeIds = Object.keys(stageByType).map(Number);
    const projects = (await prisma.affectationProject.findMany({ orderBy: { id: 'asc' } })).sort((a, b) => {
        const x = asciiLower(a.samu_name);
        const y = asciiLower(b.samu_name);
        return x === y ? a.id - b.id : x < y ? -1 : 1;
    });
    const out = [];
    const explicitDays = await affLoadAssignmentDays();
    if (typeIds.length) {
        for (const proj of projects) {
            const locId = await affProjectLocationId(proj);
            if (!locId) continue;
            const periods = parsePeriods(proj.periods);
            const evs = await prisma.customEvent.findMany({
                where: { location_id: locId, type_id: { in: typeIds } },
                select: { id: true, label: true, start_date: true, end_date: true, period: true, type_id: true },
                orderBy: [{ start_date: 'asc' }, { id: 'asc' }]
            });
            if (!evs.length) continue;
            const parts = (await participantUsers(evs.map(e => e.id))).sort(
                (a, b) =>
                    (a.user.nom === b.user.nom ? 0 : a.user.nom < b.user.nom ? -1 : 1) ||
                    (a.user.prenom === b.user.prenom ? 0 : a.user.prenom < b.user.prenom ? -1 : 1)
            );
            for (const e of evs) {
                const key = stageByType[e.type_id as number];
                const t = typeById[e.type_id as number];
                const dd =
                    key === 'mise_en_service' || key === 'mise_en_production' ? (proj as any)['date_' + key] : null;
                const per = dd ? { start: dd, end: dd } : periods[key]?.[0];
                // Participants qui n'interviennent que certains jours de l'activité : { nom: « 01/03, 02/03 » }
                const partialDays: Record<string, string> = {};
                const mine = per && !dd ? explicitDays[proj.id]?.[key] : undefined;
                if (per && mine) {
                    const total = [...workingDays(per.start, per.end)].length;
                    for (const x of parts.filter(x => x.event_id === e.id)) {
                        const days = (x.user.resource_id != null && mine[x.user.resource_id]) || null;
                        const inRange = days ? days.filter(d => d >= per.start && d <= per.end) : [];
                        if (inRange.length && inRange.length < total)
                            partialDays[`${x.user.prenom || ''} ${x.user.nom || ''}`.trim()] = inRange
                                .map(d => `${d.slice(8)}/${d.slice(5, 7)}`)
                                .join(', ');
                    }
                }
                out.push({
                    id: e.id,
                    project_id: proj.id,
                    samu: proj.samu_name,
                    label: e.label,
                    start: e.start_date,
                    end: e.end_date || e.start_date,
                    period: e.period,
                    stage: key,
                    stage_label: AFF_STAGES.find(x => x.key === key)?.label || key,
                    type: {
                        id: t.id,
                        label: t.label_long,
                        short: t.label_short,
                        icon: t.icon,
                        bg: t.bg_color,
                        color: t.text_color,
                        border: t.border_color
                    },
                    participants: parts
                        .filter(x => x.event_id === e.id)
                        .map(x => `${x.user.prenom || ''} ${x.user.nom || ''}`.trim())
                        .filter(Boolean),
                    participants_jours: partialDays,
                    planned: per ? { start: per.start, end: per.end } : null
                });
            }
        }
    }
    out.sort(
        (a, b) =>
            String(a.start).localeCompare(String(b.start)) || a.samu.localeCompare(b.samu, 'fr', { numeric: true })
    );
    return {
        events: out,
        stages: AFF_EVENT_KEYS.filter(k => {
            const t = map[k] != null ? typeById[map[k] as number] : undefined;
            return t && !t.is_other;
        }).map(k => ({ key: k, label: typeById[map[k] as number].label_long })),
        samus: projects.map(p => p.samu_name)
    };
}

/** Événements du lieu d'un déploiement, répartis par activité : correspondants (type ou libellé) et autres */
export async function eventCandidates(proj: ProjectRow) {
    const locId = await affProjectLocationId(proj);
    const map = await affStageTypeMap();
    const types = await allEventTypes();
    const events = locId
        ? await prisma.customEvent.findMany({
              where: { location_id: locId },
              select: { id: true, label: true, start_date: true, end_date: true, period: true, type_id: true },
              orderBy: [{ start_date: 'asc' }, { id: 'asc' }]
          })
        : [];
    const counts = events.length
        ? await prisma.customEventParticipant.groupBy({
              by: ['event_id'],
              where: { event_id: { in: events.map(e => e.id) } },
              _count: { _all: true }
          })
        : [];
    const pc = Object.fromEntries(counts.map(p => [p.event_id, p._count._all]));
    const links = await affEventLinks(proj.id);
    const out: Record<string, any> = {};
    for (const key of AFF_EVENT_KEYS) {
        const t = types.find(x => x.id === map[key]);
        const tplLabel = AFF_STAGE_EVENT[key]?.label || (key === 'mise_en_service' ? 'MISE EN SERVICE' : '');
        const legacy = [t && t.label_long, tplLabel].filter(Boolean).map(affNormTxt);
        const isMatch = (e: { type_id: number | null; label: string }) =>
            e.type_id ? e.type_id === (t && t.id) : legacy.some(l => affNormTxt(e.label).startsWith(l));
        const fmt = (e: (typeof events)[number]) => ({
            id: e.id,
            label: e.label,
            start: e.start_date,
            end: e.end_date,
            participants: pc[e.id] || 0,
            type: types.find(x => x.id === e.type_id)?.label_long || null
        });
        const linkIds = affLinkIds(links[key]);
        const linked = events.find(e => linkIds.includes(e.id));
        out[key] = {
            multi: AFF_MULTI_EVENT_KEYS.includes(key),
            linkedIds: linkIds.filter(id => events.some(e => e.id === id)),
            typeId: t ? t.id : null,
            typeLong: t ? t.label_long : null,
            typeShort: t?.label_short || null,
            matching: events.filter(isMatch).map(fmt),
            others: events.filter(e => !isMatch(e)).map(fmt),
            linked: linked ? linked.id : null
        };
    }
    return { samu: proj.samu_name, locationId: locId, candidates: out };
}

/** Participants (« Prénom NOM ») d'événements */
export async function eventParticipantNames(eventIds: number[]) {
    return (await participantUsers(eventIds)).map(p => ({ event_id: p.event_id, name: displayName(p.user) }));
}

/** Suppression d'un déploiement, de ses affectations et de ses données propres (liens, remplacements Asana) */
export async function deleteProject(id: number) {
    await prisma.$transaction([
        prisma.affectationProject.deleteMany({ where: { id } }),
        prisma.affectationAssignment.deleteMany({ where: { project_id: id } }),
        prisma.affectationAssignmentDay.deleteMany({ where: { project_id: id } }),
        // L'historique suit le déploiement : un identifiant réattribué ne doit pas hériter de l'historique d'un autre
        prisma.affectationHistory.deleteMany({ where: { project_id: id } })
    ]);
    for (const key of [AFF_EVLINK_KEY, 'asana_task_overrides', 'asana_snapshots']) {
        try {
            await forgetProjectSetting(key, id);
        } catch {
            /* ignoré */
        }
    }
}
