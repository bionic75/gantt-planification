// Formations présentielles : envoi du planning en cours, en PDF, à une liste de contacts (un seul mail à tous)
import { HttpError, badRequest } from '../../lib/http-error.ts';
import { escapeHtml, escapeHtmlLines } from '../../lib/html.ts';
import { emailConfig, sendEmail } from '../../lib/mailer.ts';
import { adressesMail } from '../rida/rida.export.ts';
import { produire } from './formations.export.ts';

const texte = (nom: string, samu: string, message: string, compteur: string) =>
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#2c3e50;">' +
    (message ? `<p>${escapeHtmlLines(message)}</p>` : '<p>Bonjour,</p>') +
    `<p>Vous trouverez en pièce jointe le planning des formations présentielles du ${escapeHtml(samu)}.</p>` +
    `<p style="color:#1f3a5f;font-weight:bold;">${escapeHtml(compteur)}</p>` +
    `<p>${escapeHtml(nom)}</p></div>`;

export async function envoyer(corps: any, expediteur: { nom: string; email: string | null }) {
    const destinataires = adressesMail(corps?.destinataires);
    if (!destinataires.length) throw badRequest('Indiquez au moins un destinataire');
    if (!emailConfig.user || !emailConfig.password) throw new HttpError(500, 'Configuration email non disponible');
    const message = String(corps?.message ?? '')
        .trim()
        .slice(0, 4000);
    const { contenu, nom, doc } = await produire(corps?.samu_name, 'pdf');
    const sujet = `Planning des formations présentielles — ${doc.samu}`;
    await sendEmail(
        destinataires.join(', '),
        sujet,
        texte(expediteur.nom, doc.samu, message, doc.compteur),
        [{ filename: nom, content: contenu }],
        {
            fromName: expediteur.nom,
            replyTo: expediteur.email ?? undefined
        }
    );
    return { samu_name: doc.samu, destinataires: destinataires.length };
}
