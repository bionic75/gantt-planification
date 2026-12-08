import { logUserAction } from '../../services/action-log.ts';
import * as svc from './formations.service.ts';
import * as versions from './formations.versions.ts';

import type { Request, Response } from 'express';

export async function meta(_req: Request, res: Response) {
    res.json(await svc.meta());
}

export async function calendrier(req: Request, res: Response) {
    res.json(await svc.calendrier(req.query.samu));
}

export async function calculer(req: Request, res: Response) {
    res.json(svc.calcul(req.body));
}

export async function liste(_req: Request, res: Response) {
    res.json(await versions.liste());
}

export async function plan(req: Request, res: Response) {
    res.json(await svc.lire(req.query.samu));
}

export async function supprimerPlan(req: Request, res: Response) {
    const r = await svc.supprimerPlan(req.query.samu);
    logUserAction(req, 'Formations : plan supprimé', { samu: r.samu_name });
    res.json({ success: true });
}

export async function enregistrer(req: Request, res: Response) {
    const r = await svc.enregistrer(req.body);
    const action = req.body?.variante ? 'planning enregistré' : 'dimensionnement enregistré';
    logUserAction(req, `Formations : ${action}`, { samu: r.samu_name });
    res.json({ id: r.id });
}

export async function ajouterSequence(req: Request, res: Response) {
    const r = await svc.ajouterSequence(req.body);
    logUserAction(req, 'Formations : séquence ajoutée', { samu: r.samu_name });
    res.json({ id: r.id });
}

export async function modifierSequence(req: Request, res: Response) {
    const r = await svc.modifierSequence(req.params.id, req.body);
    logUserAction(req, 'Formations : séquence modifiée', { samu: r.samu_name });
    res.json({ id: r.id });
}

export async function supprimerSequence(req: Request, res: Response) {
    const r = await svc.supprimerSequence(req.params.id);
    logUserAction(req, 'Formations : séquence supprimée', { samu: r.samu_name });
    res.json({ id: r.id });
}

export async function couleurs(req: Request, res: Response) {
    const c = await svc.enregistrerCouleurs(req.body?.couleurs);
    logUserAction(req, 'Formations : couleurs modifiées', {});
    res.json({ couleurs: c });
}

export async function enregistrerVersion(req: Request, res: Response) {
    const auteur = `${req.session.prenom ?? ''} ${req.session.nom ?? ''}`.trim();
    const r = await versions.creer(req.body?.samu_name, auteur);
    logUserAction(req, 'Formations : planning enregistré', { samu: r.samu_name });
    res.json({ id: r.id });
}

export async function remplacerVersion(req: Request, res: Response) {
    const auteur = `${req.session.prenom ?? ''} ${req.session.nom ?? ''}`.trim();
    const r = await versions.remplacer(req.params.id, auteur);
    logUserAction(req, 'Formations : planning enregistré modifié', { samu: r.samu_name });
    res.json({ success: true });
}

export async function validerVersion(req: Request, res: Response) {
    const r = await versions.valider(req.params.id, req.body?.valide === true);
    logUserAction(req, `Formations : planning ${r.valide ? 'validé' : 'dévalidé'}`, { samu: r.samu_name });
    res.json({ success: true });
}

export async function ouvrirVersion(req: Request, res: Response) {
    const r = await versions.ouvrir(req.params.id);
    logUserAction(req, 'Formations : planning repris', { samu: r.samu_name });
    res.json({ success: true });
}

export async function supprimerVersion(req: Request, res: Response) {
    const r = await versions.supprimer(req.params.id);
    logUserAction(req, 'Formations : planning enregistré supprimé', { samu: r.samu_name });
    res.json({ success: true });
}
