import { logUserAction } from '../../services/action-log.ts';
import * as asana from './rida.asana.ts';
import * as importService from './import.service.ts';
import * as service from './rida.service.ts';
import * as exports_ from './rida.export.ts';
import * as fichier from './rida.fichier.ts';
import * as historique from './rida.historique.ts';
import * as tableau from './rida.tableau.service.ts';
import * as themes from './rida.theme.ts';

import { emailConfig } from '../../lib/mailer.ts';
import { getReusableTransporter } from '../../services/email-queue.ts';

import type { Request, Response } from 'express';

const userId = (req: Request) => req.session.userId as number;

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

export async function listThemes(_req: Request, res: Response) {
    res.json(await themes.listThemes());
}

export async function addTheme(req: Request, res: Response) {
    res.json({ id: await themes.addTheme(req.body ?? {}, userId(req)) });
}

export async function updateTheme(req: Request, res: Response) {
    await themes.updateTheme(req.params.id, req.body ?? {});
    res.json({ success: true });
}

export async function removeTheme(req: Request, res: Response) {
    await themes.deleteTheme(req.params.id);
    res.json({ success: true });
}

export async function themeDefaut(req: Request, res: Response) {
    await themes.definirThemeDefaut(req.body?.id);
    res.json({ success: true });
}

export async function modelesMail(_req: Request, res: Response) {
    res.json(await themes.listModeles());
}

export async function addModele(req: Request, res: Response) {
    res.json({ id: await themes.addModele(req.body ?? {}) });
}

export async function updateModele(req: Request, res: Response) {
    await themes.updateModele(req.params.id, req.body ?? {});
    res.json({ success: true });
}

export async function removeModele(req: Request, res: Response) {
    await themes.deleteModele(req.params.id);
    res.json({ success: true });
}

export async function exportExcel(req: Request, res: Response) {
    const r = await exports_.exporterExcel(req.body ?? {});
    logUserAction(req, 'RIDA : export Excel', {
        rida: r.nbRida,
        lignes: r.nbLignes,
        notes: req.body?.inclure_notes === true
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const nom = await fichier.nomFichierExport(r.ridaIds);
    res.setHeader(
        'Content-Disposition',
        `attachment; filename="${nom.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(nom)}`
    );
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(r.contenu);
}

export async function formatFichier(_req: Request, res: Response) {
    res.json(await fichier.lireFormat());
}

export async function saveFormatFichier(req: Request, res: Response) {
    const f = await fichier.enregistrerFormat(req.body);
    logUserAction(req, 'RIDA : format du nom de fichier', { blocs: f.blocs.length });
    res.json(f);
}

export async function apercuFormatFichier(req: Request, res: Response) {
    res.json(await fichier.apercuFormat(req.body));
}

export async function exportMail(req: Request, res: Response) {
    const mails = await exports_.preparerMails(req.body ?? {});
    const avecEml = req.body?.eml === true;
    res.json({
        mails: await Promise.all(
            mails.map(async m => ({
                ...m,
                ...(avecEml ? { eml: (await exports_.construireEml(m)).toString('base64') } : {})
            }))
        )
    });
}

export async function destinatairesMail(req: Request, res: Response) {
    res.json(await service.rechercherDestinataires(req.query.q));
}

export async function exportMailEnvoyer(req: Request, res: Response) {
    if (!emailConfig.user || !emailConfig.password || !getReusableTransporter())
        return res.status(500).json({ success: false, error: 'Configuration email non disponible' });
    const destinataires = exports_.adressesMail(req.body?.destinataires);
    const bilan = await exports_.envoyerMails(req.body ?? {}, destinataires, {
        nom: `${req.session.prenom || 'Admin'} ${req.session.nom || 'Système'}`.trim(),
        email: (req.session.email as string | undefined) ?? null
    });
    logUserAction(req, 'RIDA : envoi des mails', {
        mails: bilan.enqueued,
        destinataires: bilan.destinataires.length
    });
    res.json({ success: true, ...bilan });
}

export async function exportMailZip(req: Request, res: Response) {
    const mails = await exports_.preparerMails(req.body ?? {});
    logUserAction(req, 'RIDA : export des mails', { mails: mails.length, notes: req.body?.inclure_notes === true });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename=RIDA_mails_${service.aujourdhuiParis()}.zip`);
    res.send(await exports_.emlEnZip(mails));
}

// ---------- Synchronisation vers ASANA ----------

export async function asanaApercu(req: Request, res: Response) {
    res.json(await asana.apercu(req.params.id, req.body));
}

export async function asanaEnvoyer(req: Request, res: Response) {
    const rapport = await asana.envoyer(req.params.id, req.body, userId(req));
    logUserAction(req, 'RIDA : mise à jour ASANA', { rida: rapport.rida_id, ...rapport.totaux });
    res.json(rapport);
}

export async function asanaJournal(req: Request, res: Response) {
    res.json(await asana.listJournal(req.params.id));
}

export async function asanaJournalSupprimer(req: Request, res: Response) {
    const n = await asana.supprimerJournal(req.params.id, req.params.journalId);
    logUserAction(req, 'RIDA : journal ASANA effacé', { rida: req.params.id, entrees: n });
    res.json({ success: true, supprimees: n });
}

export async function asanaJournalDetail(req: Request, res: Response) {
    res.json(await asana.detailJournal(req.params.id, req.params.journalId));
}

export async function asanaCorrespondances(_req: Request, res: Response) {
    res.json(await asana.listCorrespondances());
}

export async function asanaSaveCorrespondance(req: Request, res: Response) {
    const r = await asana.saveCorrespondance(req.body);
    logUserAction(req, 'RIDA : correspondance porteur ASANA', { porteur: req.body?.porteur });
    res.json(r);
}

export async function asanaDeleteCorrespondance(req: Request, res: Response) {
    res.json(await asana.deleteCorrespondance(req.params.id));
}

export async function asanaUtilisateurs(_req: Request, res: Response) {
    res.json(await asana.utilisateursAsana());
}

export async function asanaProgression(req: Request, res: Response) {
    res.json(asana.progressionEnvoi(req.params.id));
}

export async function asanaProjets(_req: Request, res: Response) {
    res.json(await asana.projetsAsana());
}

export async function exportRelance(req: Request, res: Response) {
    const mails = await exports_.preparerRelance(req.body ?? {});
    const avecEml = req.body?.eml === true;
    logUserAction(req, 'RIDA : relance préparée', { porteur: req.body?.porteur, mails: mails.length });
    res.json({
        mails: await Promise.all(
            mails.map(async m => ({
                ...m,
                ...(avecEml ? { eml: (await exports_.construireEml(m)).toString('base64') } : {})
            }))
        )
    });
}

export async function asanaChamps(_req: Request, res: Response) {
    res.json(await asana.libellesChamps());
}

export async function asanaSaveChamps(req: Request, res: Response) {
    const r = await asana.saveLibellesChamps(req.body);
    logUserAction(req, 'RIDA : noms des champs ASANA', r);
    res.json(r);
}

export async function historiqueLigne(req: Request, res: Response) {
    res.json(await historique.historiqueLigne(req.params.id, req.params.ligneId));
}

export async function annulerModification(req: Request, res: Response) {
    const ligne = await historique.annulerModification(
        req.params.id,
        req.params.ligneId,
        req.params.histId,
        userId(req)
    );
    logUserAction(req, 'RIDA : modification de ligne annulée', { rida: req.params.id, ligne: req.params.ligneId });
    res.json(ligne);
}
