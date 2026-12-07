import { logUserAction } from '../../services/action-log.ts';
import * as svc from './formations.service.ts';

import type { Request, Response } from 'express';

export async function meta(_req: Request, res: Response) {
    res.json(await svc.meta());
}

export async function calculer(req: Request, res: Response) {
    res.json(svc.calcul(req.body));
}

export async function liste(_req: Request, res: Response) {
    res.json(await svc.liste());
}

export async function plan(req: Request, res: Response) {
    res.json(await svc.lire(req.query.samu));
}

export async function enregistrer(req: Request, res: Response) {
    const r = await svc.enregistrer(req.body);
    logUserAction(req, 'Formations : planning enregistré', { samu: r.samu_name });
    res.json({ id: r.id });
}

export async function couleurs(req: Request, res: Response) {
    const c = await svc.enregistrerCouleurs(req.body?.couleurs);
    logUserAction(req, 'Formations : couleurs modifiées', {});
    res.json({ couleurs: c });
}
