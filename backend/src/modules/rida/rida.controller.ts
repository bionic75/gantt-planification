import { logUserAction } from '../../services/action-log.ts';
import * as importService from './import.service.ts';
import * as service from './rida.service.ts';
import * as tableau from './rida.tableau.service.ts';

import type { Request, Response } from 'express';

const userId = (req: Request) => req.session.userId as number;

export async function parametres(_req: Request, res: Response) {
    res.json({ actif: await service.ridaActive() });
}

export async function modifierParametres(req: Request, res: Response) {
    const actif = req.body?.actif === true || req.body?.actif === 1;
    await service.activer(actif);
    logUserAction(req, actif ? 'RIDA : application activée' : 'RIDA : application désactivée');
    res.json({ actif });
}

export async function list(_req: Request, res: Response) {
    res.json(await service.listRidas());
}

export async function detail(req: Request, res: Response) {
    res.json(await service.getRida(req.params.id));
}

export async function create(req: Request, res: Response) {
    const id = await service.createRida(req.body, userId(req));
    logUserAction(req, 'RIDA : créé', { id, nom: req.body?.nom });
    res.json({ id });
}

export async function update(req: Request, res: Response) {
    await service.updateRida(req.params.id, req.body, userId(req));
    res.json({ success: true });
}

export async function remove(req: Request, res: Response) {
    await service.deleteRida(req.params.id);
    logUserAction(req, 'RIDA : supprimé', { id: req.params.id });
    res.json({ success: true });
}

export async function lignes(req: Request, res: Response) {
    res.json(await service.listLignes(req.params.id));
}

export async function createLigne(req: Request, res: Response) {
    res.json(await service.createLigne(req.params.id, req.body, userId(req)));
}

export async function updateLigne(req: Request, res: Response) {
    res.json(await service.updateLigne(req.params.id, req.params.ligneId, req.body, userId(req)));
}

export async function removeLigne(req: Request, res: Response) {
    await service.deleteLigne(req.params.id, req.params.ligneId);
    res.json({ success: true });
}

export async function referentiels(_req: Request, res: Response) {
    res.json(await service.listReferentiels());
}

export async function addReferentiel(req: Request, res: Response) {
    res.json({ id: await service.addReferentiel(req.body) });
}

export async function updateReferentiel(req: Request, res: Response) {
    await service.updateReferentiel(req.params.id, req.body);
    res.json({ success: true });
}

export async function utilisateurs(_req: Request, res: Response) {
    res.json(await service.listUtilisateurs());
}

// ---------- Import du classeur Excel ----------

export async function importAnalyser(req: Request, res: Response) {
    res.json(await importService.analyser(req.body?.contenu));
}

export async function importApercu(req: Request, res: Response) {
    res.json(await importService.apercu(req.body?.contenu, req.body?.feuilles ?? [], req.body?.regles ?? {}));
}

export async function importExecuter(req: Request, res: Response) {
    const rapport = await importService.importer(
        req.body?.contenu,
        String(req.body?.fichier ?? ''),
        req.body?.feuilles ?? [],
        req.body?.regles ?? {},
        { ecraser: req.body?.ecraser === true },
        userId(req)
    );
    logUserAction(req, 'RIDA : import du classeur', { fichier: rapport.fichier, importees: rapport.total.importees });
    res.json(rapport);
}

export async function importJournal(_req: Request, res: Response) {
    res.json(await importService.journal());
}

export async function importRapport(req: Request, res: Response) {
    res.json(await importService.rapport(Number(req.params.id)));
}

const estAdmin = (req: Request) => req.session.activeProfile === 'admin';

export async function commentaires(req: Request, res: Response) {
    res.json(await tableau.listCommentaires(req.params.id, req.params.ligneId));
}

export async function addCommentaire(req: Request, res: Response) {
    res.json({ id: await tableau.addCommentaire(req.params.id, req.params.ligneId, req.body, userId(req)) });
}

export async function updateCommentaire(req: Request, res: Response) {
    await tableau.updateCommentaire(req.params.id, req.params.ligneId, req.params.commentaireId, req.body, userId(req));
    res.json({ success: true });
}

export async function removeCommentaire(req: Request, res: Response) {
    await tableau.deleteCommentaire(req.params.id, req.params.ligneId, req.params.commentaireId, userId(req));
    res.json({ success: true });
}

export async function dupliquerLigne(req: Request, res: Response) {
    res.json(await tableau.dupliquerLigne(req.params.id, req.params.ligneId, userId(req)));
}

export async function ordonnerLignes(req: Request, res: Response) {
    await tableau.ordonnerLignes(req.params.id, req.body?.ids);
    res.json({ success: true });
}

export async function parPorteur(_req: Request, res: Response) {
    res.json(await tableau.parPorteur());
}

export async function traiterMention(req: Request, res: Response) {
    await tableau.traiterMention(req.params.mentionId, req.body?.traitee);
    res.json({ success: true });
}

export async function regles(req: Request, res: Response) {
    res.json(await tableau.listRegles(req.query.rida));
}

export async function addRegle(req: Request, res: Response) {
    res.json({ id: await tableau.addRegle(req.body) });
}

export async function updateRegle(req: Request, res: Response) {
    await tableau.updateRegle(req.params.id, req.body);
    res.json({ success: true });
}

export async function removeRegle(req: Request, res: Response) {
    await tableau.deleteRegle(req.params.id);
    res.json({ success: true });
}

export async function vues(req: Request, res: Response) {
    res.json(await tableau.listVues(userId(req), req.query.rida));
}

export async function addVue(req: Request, res: Response) {
    res.json({ id: await tableau.addVue(req.body, userId(req)) });
}

export async function updateVue(req: Request, res: Response) {
    await tableau.updateVue(req.params.id, req.body, userId(req), estAdmin(req));
    res.json({ success: true });
}

export async function removeVue(req: Request, res: Response) {
    await tableau.deleteVue(req.params.id, userId(req), estAdmin(req));
    res.json({ success: true });
}
