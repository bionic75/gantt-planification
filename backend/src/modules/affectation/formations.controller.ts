import { logUserAction } from '../../services/action-log.ts';
import { deleteSettings, setSetting } from '../../services/settings.ts';
import { affTplMeta, affTplRecord } from './export.service.ts';
import * as svc from './formations.service.ts';
import * as versions from './formations.versions.ts';
import * as exports_ from './formations.export.ts';
import * as mail from './formations.mail.ts';
import * as inscriptions from './formations.inscriptions.ts';
import { emargement as feuilles } from './formations.emargement.ts';
import { rechercherDestinataires } from '../rida/rida.service.ts';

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

export async function exporter(req: Request, res: Response) {
    const f = await exports_.produire(req.query.samu, req.query.format);
    logUserAction(req, 'Formations : planning exporté', { samu: f.doc.samu, format: String(req.query.format) });
    res.setHeader('Content-Type', f.type);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(f.nom)}"`);
    res.send(f.contenu);
}

export async function copie(req: Request, res: Response) {
    const contenu = await exports_.image(await exports_.document(req.query.samu));
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(contenu);
}

export async function destinataires(req: Request, res: Response) {
    res.json(await rechercherDestinataires(req.query.q));
}

export async function envoyer(req: Request, res: Response) {
    const r = await mail.envoyer(req.body, {
        nom: `${req.session.prenom ?? ''} ${req.session.nom ?? ''}`.trim(),
        email: (req.session.email as string | undefined) ?? null
    });
    logUserAction(req, 'Formations : planning envoyé par mail', { samu: r.samu_name, destinataires: r.destinataires });
    res.json({ success: true, destinataires: r.destinataires });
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

export async function lireVersion(req: Request, res: Response) {
    res.json(await versions.dimensionnement(req.params.id));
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

const auteurDe = (req: Request) => `${req.session.prenom ?? ''} ${req.session.nom ?? ''}`.trim();

export async function gestionInscriptions(req: Request, res: Response) {
    res.json(await inscriptions.gestion(req.query.samu));
}

export async function creerLien(req: Request, res: Response) {
    const r = await inscriptions.creerLien(req.body?.samu_name, auteurDe(req));
    logUserAction(req, 'Formations : lien d’inscription créé', { samu: r.samu_name });
    res.json({ token: r.token });
}

export async function revoquerLien(req: Request, res: Response) {
    const r = await inscriptions.revoquerLien(req.query.samu);
    logUserAction(req, 'Formations : lien d’inscription révoqué', { samu: r.samu_name });
    res.json({ success: true });
}

/** Saisie depuis la plateforme : l'auteur est le compte connecté */
export async function inscrire(req: Request, res: Response) {
    res.json(await inscriptions.ajouter(String(req.body?.samu_name ?? ''), req.body, auteurDe(req)));
}

export async function modifierInscription(req: Request, res: Response) {
    res.json(await inscriptions.modifier(String(req.body?.samu_name ?? ''), req.params.id, req.body, auteurDe(req)));
}

export async function retirerInscription(req: Request, res: Response) {
    res.json(await inscriptions.retirer(String(req.query.samu ?? ''), req.params.id, auteurDe(req)));
}

export async function effacerInscriptions(req: Request, res: Response) {
    const r = await inscriptions.effacer(req.query.samu, req.params.id);
    logUserAction(req, 'Formations : apprenants effacés', { samu: r.samu_name });
    res.json({ success: true });
}

export async function emargement(req: Request, res: Response) {
    const contenu = await feuilles(req.query.samu, req.query.reference);
    logUserAction(req, 'Formations : feuilles d’émargement', { samu: String(req.query.samu) });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="Emargement.pdf"');
    res.send(contenu);
}

// Page du SAMU : accès sans compte, limité au SAMU désigné par le jeton
const prive = (res: Response) => res.setHeader('Cache-Control', 'no-store');

export async function pageSamu(req: Request, res: Response) {
    const samu = await inscriptions.samuDuJeton(req.params.token);
    prive(res);
    res.json(await inscriptions.etat(samu, true));
}

export async function pageInscrire(req: Request, res: Response) {
    const samu = await inscriptions.samuDuJeton(req.params.token);
    res.json(await inscriptions.ajouter(samu, req.body, req.body?.saisi_par, true));
}

export async function pageModifier(req: Request, res: Response) {
    const samu = await inscriptions.samuDuJeton(req.params.token);
    res.json(await inscriptions.modifier(samu, req.params.id, req.body, req.body?.saisi_par, true));
}

export async function pageRetirer(req: Request, res: Response) {
    const samu = await inscriptions.samuDuJeton(req.params.token);
    res.json(await inscriptions.retirer(samu, req.params.id, req.body?.saisi_par, true));
}

// ---------- Modèle d'export (PowerPoint) ----------

export async function modele(_req: Request, res: Response) {
    res.json(affTplMeta(await exports_.lireModele()));
}

export async function importerModele(req: Request, res: Response) {
    const rec = await affTplRecord(req.body, req.session?.username ?? null);
    await setSetting(exports_.CLE_MODELE, JSON.stringify(rec));
    logUserAction(req, "Import du modèle d'export des formations", { name: rec.name, size: rec.size });
    res.json(affTplMeta(rec));
}

export async function supprimerModele(req: Request, res: Response) {
    await deleteSettings([exports_.CLE_MODELE]);
    logUserAction(req, "Suppression du modèle d'export des formations", {});
    res.json({ exists: false });
}
