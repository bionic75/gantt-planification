// RIDA › tableau du RIDA écrit dans le brief du projet ASANA (onglet Aperçu), sur demande. Le brief est un texte riche
// unique : le bloc « Tableau RIDA » est remplacé à chaque envoi, le reste du brief est conservé. Si ASANA refuse la
// table, le même contenu est écrit sous forme de liste. Les notes internes ANS ne sont jamais écrites.
import { asanaApi, asanaPaged } from '../affectation/asana.service.ts';
import { env } from '../../config/env.ts';
import { exporterExcel } from './rida.export.ts';
import { construireNom, contexteRidas, lireFormat, motifNom } from './rida.fichier.ts';
import type { prisma } from '../../db/prisma.ts';

type Ligne = Awaited<ReturnType<typeof prisma.ridaLigne.findMany>>[number];

export const TITRE_BRIEF = 'Tableau RIDA';
const MAX_LIGNES_BRIEF = 300;
const COLONNES = [
    'N°',
    'Type',
    'Origine',
    'Thématique',
    'Description',
    'Ouverture',
    'Cible',
    'Clôture',
    'Statut',
    'Priorité',
    'Porteur'
];

const echapper = (s: unknown) =>
    String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
const jour = (d: string | null) => {
    const [a, m, j] = (d ?? '').split('-');
    return a && m && j ? `${j}/${m}/${a}` : '';
};
const cellules = (l: Ligne) => [
    l.numero,
    l.type,
    [l.origine, l.origine_detail].filter(Boolean).join(' — '),
    l.thematique,
    l.description.replace(/\s+/g, ' ').trim(),
    jour(l.date_ouverture),
    jour(l.date_cible),
    jour(l.date_cloture),
    l.statut,
    l.priorite,
    l.porteur
];

function pied(lignes: Ligne[]) {
    const reste = lignes.length - MAX_LIGNES_BRIEF;
    return reste > 0 ? `\n… et ${reste} autre(s) ligne(s) dans l'application.` : '';
}

/** Bloc du brief : titre, mention de mise à jour, puis la table (ou une liste en repli) */
export function blocBrief(nom: string, lignes: Ligne[], forme: 'tableau' | 'liste' | 'texte', maintenant = new Date()) {
    const visibles = lignes.slice(0, MAX_LIGNES_BRIEF);
    // Texte riche ASANA : pas de <p>, les paragraphes sont séparés par des retours à la ligne
    const entete = `\n<h2>${TITRE_BRIEF} : ${echapper(nom)}</h2>\nMis à jour depuis l'application le ${echapper(
        maintenant.toLocaleDateString('fr-FR')
    )}. Ne rien écrire sous ce titre : le bloc est réécrit à chaque envoi.\n`;
    if (forme === 'texte')
        // Dernier recours : lignes de texte simples, sans aucune balise de liste ou de table
        return `${entete}${visibles.map(l => `\n${cellules(l).map(echapper).filter(Boolean).join(' | ')}`).join('')}${pied(lignes)}`;
    if (forme === 'liste')
        return `${entete}<ul>${visibles
            .map(l => `<li>${cellules(l).map(echapper).filter(Boolean).join(' | ')}</li>`)
            .join('')}</ul>${pied(lignes)}`;
    const tete = `<tr>${COLONNES.map(c => `<td><strong>${echapper(c)}</strong></td>`).join('')}</tr>`;
    const corps = visibles
        .map(
            l =>
                `<tr>${cellules(l)
                    .map(c => `<td>${echapper(c)}</td>`)
                    .join('')}</tr>`
        )
        .join('');
    return `${entete}<table>${tete}${corps}</table>${pied(lignes)}`;
}

/** Brief existant sans l'ancien bloc, suivi du nouveau (le bloc est toujours le dernier du brief) */
export function fusionnerBrief(existant: string, bloc: string) {
    const corps = /<body[^>]*>([\s\S]*)<\/body>/i.exec(existant)?.[1] ?? existant;
    const sans = corps.replace(new RegExp(`<h2>${TITRE_BRIEF}[\\s\\S]*$`), '').trimEnd();
    return `<body>${sans}${bloc}</body>`;
}

export interface ResultatBrief {
    etat: 'tableau' | 'liste' | 'texte' | 'erreur';
    message?: string;
}

/** Écrit le tableau dans le brief du projet (créé s'il n'existe pas). Ne lève jamais : le résultat est rapporté. */
export async function ecrireBrief(token: string, projet: string, nom: string, lignes: Ligne[]): Promise<ResultatBrief> {
    try {
        const p = await asanaApi(token, `/projects/${encodeURIComponent(projet)}?opt_fields=project_brief`);
        const gidBrief = p?.data?.project_brief?.gid ? String(p.data.project_brief.gid) : '';
        const existant = gidBrief
            ? String(
                  (await asanaApi(token, `/project_briefs/${encodeURIComponent(gidBrief)}?opt_fields=html_text`))?.data
                      ?.html_text ?? ''
              )
            : '';
        for (const forme of ['tableau', 'liste', 'texte'] as const) {
            const html = fusionnerBrief(existant, blocBrief(nom, lignes, forme));
            try {
                if (gidBrief)
                    await asanaApi(token, `/project_briefs/${encodeURIComponent(gidBrief)}`, {
                        method: 'PUT',
                        body: { data: { html_text: html } }
                    });
                else
                    await asanaApi(token, `/projects/${encodeURIComponent(projet)}/project_briefs`, {
                        method: 'POST',
                        body: { data: { html_text: html } }
                    });
                return { etat: forme };
            } catch (e) {
                if (forme === 'texte') throw e;
                // table refusée (texte riche invalide) : on retente en liste
            }
        }
        return { etat: 'erreur' };
    } catch (e) {
        return { etat: 'erreur', message: e instanceof Error ? e.message : 'Erreur inconnue' };
    }
}

export interface ResultatPieceJointe {
    etat: 'ok' | 'erreur';
    nom?: string;
    message?: string;
}

/** Classeur Excel du RIDA joint au projet (onglet Connaissances) ; l'ancienne version du même nom est retirée après
 *  l'envoi réussi de la nouvelle. Ne lève jamais : le résultat est rapporté. */
export async function joindreClasseur(token: string, projet: string, ridaId: number): Promise<ResultatPieceJointe> {
    try {
        const format = await lireFormat();
        const contexte = await contexteRidas([ridaId]);
        const fichier = construireNom(format, contexte);
        const ancien = motifNom(format, contexte);
        const { contenu } = await exporterExcel({ rida_ids: [ridaId] });
        const form = new FormData();
        form.set('parent', projet);
        form.set('name', fichier);
        form.set(
            'file',
            new Blob([new Uint8Array(contenu)], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            }),
            fichier
        );
        const r = await fetch(`${env.ASANA_API_BASE}/attachments`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            body: form,
            signal: AbortSignal.timeout(60000)
        });
        if (!r.ok) {
            let msg = '';
            try {
                msg = ((await r.json()) as any)?.errors?.[0]?.message ?? '';
            } catch {
                /* corps non JSON */
            }
            throw new Error(`Erreur Asana ${r.status}${msg ? ` — ${msg}` : ''}`);
        }
        const nouveau = String(((await r.json()) as any)?.data?.gid ?? '');
        // Anciennes versions du même nom : retirées (échec sans conséquence)
        try {
            const existantes = await asanaPaged(
                token,
                `/attachments?parent=${encodeURIComponent(projet)}&opt_fields=name`
            );
            for (const a of existantes)
                if (String(a.gid) !== nouveau && ancien.test(String(a.name)))
                    await asanaApi(token, `/attachments/${encodeURIComponent(String(a.gid))}`, { method: 'DELETE' });
        } catch {
            /* ancienne version conservée */
        }
        return { etat: 'ok', nom: fichier };
    } catch (e) {
        return { etat: 'erreur', message: e instanceof Error ? e.message : 'Erreur inconnue' };
    }
}
