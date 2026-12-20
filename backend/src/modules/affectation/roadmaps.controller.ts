// Roadmap des déploiements sauvegardée : PDF et PowerPoint générés ensemble, rangés dans DB_PATH/roadmaps ; la base garde
// le nom du fichier, l'horodatage de la génération et le nom de la personne
import fs from 'fs';
import path from 'path';
import { env } from '../../config/env.ts';
import { prisma } from '../../db/prisma.ts';
import { idParam } from '../../db/values.ts';
import { HttpError } from '../../lib/http-error.ts';
import { logUserAction } from '../../services/action-log.ts';
import { produireExports } from './export.controller.ts';

import type { Request, Response } from 'express';

const TYPES = {
    pdf: { ext: 'pdf', mime: 'application/pdf' },
    pptx: { ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
} as const;

const dossier = () => path.resolve(env.DB_PATH, 'roadmaps');
const chemin = (nom: string, ext: string) => path.join(dossier(), `${nom}.${ext}`);

/** Nom de fichier sûr : ni séparateur de chemin ni caractère interdit, accents conservés, 120 caractères au plus */
export function nomSur(brut: unknown) {
    const nom = String(brut ?? '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
        .replace(/\s+/g, ' ')
        .replace(/^[.\s_]+|[.\s_]+$/g, '')
        .slice(0, 120)
        .trim();
    return nom || 'Roadmap';
}

/** Nom libre : celui demandé, sinon suivi de « _2 », « _3 »… */
async function nomLibre(base: string) {
    for (let i = 1; i < 1000; i++) {
        const nom = i === 1 ? base : `${base}_${i}`;
        const pris = await prisma.roadmapSauvegarde.findUnique({ where: { nom_fichier: nom } });
        if (!pris && !fs.existsSync(chemin(nom, 'pdf')) && !fs.existsSync(chemin(nom, 'pptx'))) return nom;
    }
    throw new HttpError(409, 'Nom de fichier déjà utilisé');
}

export async function lister(_req: Request, res: Response) {
    const lignes = await prisma.roadmapSauvegarde.findMany({ orderBy: { generated_at: 'desc' } });
    res.json({
        roadmaps: lignes.map(l => ({
            id: l.id,
            nom_fichier: l.nom_fichier,
            generated_at: l.generated_at,
            auteur: l.auteur
        }))
    });
}

/** Sauvegarde : mêmes paramètres que l'export (html, wMm, hMm, tpl) et fileName, le nom demandé */
export async function sauvegarder(req: Request, res: Response) {
    const { pdf, pptx, pages } = await produireExports(req);
    const user = await prisma.user.findUnique({
        where: { id: req.session.userId as number },
        select: { nom: true, prenom: true, username: true }
    });
    const auteur = user ? `${user.prenom} ${user.nom}`.trim() || user.username : String(req.session.username ?? '');
    const nom = await nomLibre(nomSur(req.body?.fileName));
    fs.mkdirSync(dossier(), { recursive: true });
    fs.writeFileSync(chemin(nom, 'pdf'), pdf);
    fs.writeFileSync(chemin(nom, 'pptx'), pptx);
    try {
        const l = await prisma.roadmapSauvegarde.create({
            data: {
                nom_fichier: nom,
                generated_at: new Date().toISOString(),
                auteur,
                user_id: req.session.userId as number
            }
        });
        logUserAction(req, 'Sauvegarde de la Roadmap des déploiements', { fichier: nom, pages });
        res.json({ id: l.id, nom_fichier: l.nom_fichier, generated_at: l.generated_at, auteur: l.auteur });
    } catch (e) {
        // Ligne non créée : fichiers retirés, pas de fichier orphelin
        for (const ext of ['pdf', 'pptx']) fs.rmSync(chemin(nom, ext), { force: true });
        throw e;
    }
}

/** Fichier : PDF affiché dans la page (aperçu), ou téléchargé avec ?download=1 */
export async function fichier(req: Request, res: Response) {
    const type = TYPES[req.params.type as keyof typeof TYPES];
    if (!type) throw new HttpError(404, 'Type de fichier inconnu');
    const l = await prisma.roadmapSauvegarde.findUnique({ where: { id: idParam(req.params.id) } });
    if (!l) throw new HttpError(404, 'Roadmap introuvable');
    const f = chemin(l.nom_fichier, type.ext);
    if (!fs.existsSync(f)) throw new HttpError(404, 'Fichier introuvable sur le serveur');
    const telecharger = req.query.download === '1' || type.ext !== 'pdf';
    res.setHeader('Content-Type', type.mime);
    res.setHeader(
        'Content-Disposition',
        `${telecharger ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(`${l.nom_fichier}.${type.ext}`)}`
    );
    res.sendFile(f);
}

/** Suppression de la ligne et des deux fichiers */
export async function supprimer(req: Request, res: Response) {
    const l = await prisma.roadmapSauvegarde.findUnique({ where: { id: idParam(req.params.id) } });
    if (!l) throw new HttpError(404, 'Roadmap introuvable');
    await prisma.roadmapSauvegarde.delete({ where: { id: l.id } });
    for (const ext of ['pdf', 'pptx']) fs.rmSync(chemin(l.nom_fichier, ext), { force: true });
    logUserAction(req, 'Suppression d’une Roadmap sauvegardée', { fichier: l.nom_fichier });
    res.json({ success: true });
}
