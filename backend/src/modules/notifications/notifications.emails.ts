// Emails des notifications : invitations d'affectation (avec ICS), demandes d'affectation, notifications Teams
import { gabaritMail, ligneInfo } from '../../lib/email-layout.ts';
import { escapeHtml as e, escapeHtmlLines } from '../../lib/html.ts';
import {
    ACTIVITY_LABELS,
    HALF_DAY_HOURS,
    buildICS,
    formatDateICS,
    generateICSUid,
    getCleanActivityLabel,
    getCleanOldActivityLabel
} from '../../lib/ics.ts';

/**
 * Corps HTML d'une invitation (nouvelle affectation, modification ou annulation) : gabarit commun du site
 */
export function buildInvitationHTML(
    attendeeName: string,
    requesterName: string,
    group: { activity: string; location?: string; slots: Array<{ date: string; period: string }> },
    type: 'new' | 'modified' | 'cancelled'
) {
    const isCancel = type === 'cancelled';
    const isModified = type === 'modified';
    const icone = isCancel ? 'annule-grand' : isModified ? 'modifie-grand' : 'mallette-grand';
    const titre = isCancel ? 'Affectation annulée' : isModified ? 'Affectation modifiée' : 'Nouvelle affectation';

    const creneaux = group.slots
        .map(s => {
            const [y, m, d] = s.date.split('-');
            const periode = s.period === 'AM' ? 'Matin (8h-12h)' : 'Après-midi (14h-18h)';
            return ligneInfo('calendrier', `<strong>${d}/${m}/${y}</strong> - ${periode}`);
        })
        .join('');
    const lieu =
        group.location && group.location !== '-'
            ? ligneInfo('lieu', `<strong>Localisation :</strong> ${e(group.location)}`)
            : '';

    return gabaritMail({
        icone,
        titre,
        corps: `<p style="margin:0;text-align:center;">Bonjour ${e(attendeeName)},<br><strong>${e(requesterName)}</strong> ${isCancel ? 'a annulé' : isModified ? 'a modifié' : 'vous a affecté'} :</p>`,
        infos: ligneInfo('mallette', `<strong>Activité :</strong> ${e(group.activity)}`) + lieu + creneaux,
        fin: `<p style="margin:0 0 14px;font-size:13px;color:#6b7a8d;">${isCancel ? 'Cette occurrence a été retirée de votre calendrier.' : 'Cette invitation a été ajoutée à votre calendrier Outlook.'}</p><p style="margin:0;">Cordialement,<br>${e(requesterName)}<br>Système de planification SI-SAMU</p>`
    });
}

export type AssignmentEmail = {
    type: string;
    to: string;
    attendeeName: string;
    subject: string;
    html: string;
    icsContent: string;
    icsMethod: string;
    icsFilename: string;
};

interface Participant {
    email: string;
    name: string;
}

/** Libellé d'activité d'un groupe de demi-journées, sans émoji */
const libelleActivite = (g: { activityCode?: string | number | null; activity?: string | null }) =>
    ACTIVITY_LABELS[g.activityCode as string] ||
    getCleanActivityLabel({ activityCode: g.activityCode, activity: g.activity });
const lieuUtile = (l: unknown) => (l && l !== '-' ? String(l) : '');
const resume = (libelle: string, organisateur: string) =>
    `Domaines des Urgences - Affectation – ${libelle} – ${organisateur}`;

interface GroupeRendezVous {
    activity: string;
    activityCode: string;
    location: string;
    slots: Array<{ date: string; period: string }>;
}

/** Début et fin du rendez-vous : première et dernière demi-journée du groupe (heures de Paris) */
function horaires(g: GroupeRendezVous) {
    const premier = g.slots[0]!;
    const dernier = g.slots[g.slots.length - 1]!;
    return {
        dtstart: formatDateICS(premier.date, HALF_DAY_HOURS[premier.period]!.start, 0),
        dtend: formatDateICS(dernier.date, HALF_DAY_HOURS[dernier.period]!.end, 0)
    };
}

/**
 * Invitation Outlook d'un bloc de demi-journées contiguës : nouveau rendez-vous, ou mise à jour du même rendez-vous
 * (même identifiant, version supérieure). L'organisateur est celui du rendez-vous d'origine ; `expediteur` est la
 * personne qui envoie ce courriel.
 */
export function emailRendezVous(p: {
    attendee: Participant;
    organisateur: Participant;
    expediteur: string;
    groupe: GroupeRendezVous;
    uid: string;
    sequence: number;
    miseAJour: boolean;
}): AssignmentEmail {
    const { attendee, organisateur, expediteur, groupe, uid, sequence, miseAJour } = p;
    const libelle = libelleActivite(groupe);
    const lieu = lieuUtile(groupe.location);
    const sujet = resume(libelle, organisateur.name);
    const creneaux = groupe.slots
        .map(s => {
            const [y, m, d] = s.date.split('-');
            return `${d}/${m}/${y} (${s.period === 'AM' ? 'Matin 8h-12h' : 'Apres-midi 14h-18h'})`;
        })
        .join('\n');
    return {
        type: miseAJour ? 'modified' : 'new',
        to: attendee.email,
        attendeeName: attendee.name,
        subject: sujet,
        html: buildInvitationHTML(
            attendee.name,
            expediteur,
            { activity: libelle, location: lieu, slots: groupe.slots },
            miseAJour ? 'modified' : 'new'
        ),
        icsContent: buildICS({
            uid,
            summary: sujet,
            description: `Affectation: ${libelle}\nLocalisation: ${lieu || 'Non precisee'}\nDemandeur: ${organisateur.name}\n\nCreneaux:\n${creneaux}`,
            location: lieu,
            ...horaires(groupe),
            organizer: organisateur.email,
            organizerName: organisateur.name,
            attendee: attendee.email,
            attendeeName: attendee.name,
            sequence,
            method: 'REQUEST'
        }),
        icsMethod: 'REQUEST',
        icsFilename: 'invitation.ics'
    };
}

/** Annulation d'un rendez-vous déjà envoyé : même identifiant, version supérieure, METHOD:CANCEL */
export function emailAnnulationRendezVous(p: {
    attendee: Participant;
    organisateur: Participant;
    expediteur: string;
    groupe: GroupeRendezVous;
    uid: string;
    sequence: number;
}): AssignmentEmail {
    const { attendee, organisateur, expediteur, groupe, uid, sequence } = p;
    const libelle = libelleActivite(groupe);
    const lieu = lieuUtile(groupe.location);
    const sujet = resume(libelle, organisateur.name);
    return {
        type: 'deleted',
        to: attendee.email,
        attendeeName: attendee.name,
        subject: `Annule: ${sujet}`,
        html: buildInvitationHTML(
            attendee.name,
            expediteur,
            { activity: libelle, location: lieu, slots: groupe.slots },
            'cancelled'
        ),
        icsContent: buildICS({
            uid,
            summary: sujet,
            description: `Annulation: cette affectation a ete retiree par ${expediteur}.`,
            location: lieu,
            ...horaires(groupe),
            organizer: organisateur.email,
            organizerName: organisateur.name,
            attendee: attendee.email,
            attendeeName: attendee.name,
            sequence,
            method: 'CANCEL'
        }),
        icsMethod: 'CANCEL',
        icsFilename: 'annulation.ics'
    };
}

/**
 * Annulation d'une demi-journée qui n'appartient à aucun rendez-vous mémorisé (invitation envoyée avant la mémorisation
 * des identifiants) : informative, Outlook ne peut pas la rattacher au rendez-vous d'origine
 */
export function emailAnnulationAncienne(p: {
    attendee: Participant;
    organisateur: Participant;
    creneau: any;
    modifiee: boolean;
}): AssignmentEmail {
    const { attendee, organisateur, creneau: a, modifiee } = p;
    const libelle = getCleanOldActivityLabel(a);
    const lieu = lieuUtile(a.oldLocation) || lieuUtile(a.location);
    const sujet = resume(libelle, organisateur.name);
    const groupe = { activity: libelle, location: lieu, slots: [a] };
    return {
        type: modifiee ? 'cancel_modify' : 'deleted',
        to: attendee.email,
        attendeeName: attendee.name,
        subject: `Annule: ${sujet}`,
        html: buildInvitationHTML(attendee.name, organisateur.name, groupe, 'cancelled'),
        icsContent: buildICS({
            uid: generateICSUid(),
            summary: sujet,
            description: modifiee
                ? `Annulation: cette affectation a ete modifiee par ${organisateur.name}.`
                : `Cette affectation a ete supprimee par ${organisateur.name}.`,
            location: lieu,
            dtstart: formatDateICS(a.date, HALF_DAY_HOURS[a.period]!.start, 0),
            dtend: formatDateICS(a.date, HALF_DAY_HOURS[a.period]!.end, 0),
            organizer: organisateur.email,
            organizerName: organisateur.name,
            attendee: attendee.email,
            attendeeName: attendee.name,
            sequence: 1,
            method: 'CANCEL'
        }),
        icsMethod: 'CANCEL',
        icsFilename: 'annulation.ics'
    };
}

/**
 * Demande d'affectation adressée à un expert
 */
export const assignmentRequestEmail = ({
    fromName,
    fromEmail,
    subject,
    startDateFormatted,
    endDateFormatted,
    personalizedMessage
}: {
    fromName: unknown;
    fromEmail: string;
    subject: string;
    startDateFormatted: string;
    endDateFormatted: string;
    personalizedMessage: string;
}) => `
                        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f5f5f5;">
                            <div style="background-color: white; padding: 30px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                                <h2 style="color: #1D70B7; border-bottom: 2px solid #1D70B7; padding-bottom: 10px;">Demande d'affectation</h2>
                                <div style="margin: 20px 0; padding: 15px; background-color: #e3f2fd; border-left: 4px solid #2196f3; border-radius: 4px;">
                                    <p style="margin: 5px 0;"><strong>De:</strong> ${e(fromName)} (${e(fromEmail)})</p>
                                    <p style="margin: 5px 0;"><strong>Début:</strong> ${e(startDateFormatted)}</p>
                                    <p style="margin: 5px 0;"><strong>Fin:</strong> ${e(endDateFormatted)}</p>
                                </div>
                                <div style="margin: 20px 0; padding: 15px; background-color: #f9f9f9; border-radius: 4px; line-height: 1.8;">
                                    ${personalizedMessage
                                        .split('\n')
                                        .map(line =>
                                            line.trim() === ''
                                                ? '<br>'
                                                : `<p style="margin: 0 0 10px 0;">${e(line)}</p>`
                                        )
                                        .join('')}
                                </div>
                                <div style="text-align: center; margin: 25px 0;">
                                    <a href="mailto:${e(fromEmail)}?subject=${encodeURIComponent('Re: ' + subject)}"
                                       style="display: inline-block; padding: 12px 30px; background-color: #27ae60; color: white; text-decoration: none; border-radius: 5px; font-weight: bold;">
                                        📧 Répondre à ${e(fromName)}
                                    </a>
                                </div>
                                <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;">
                                <p style="color: #7f8c8d; font-size: 12px; text-align: center; margin: 0;">Système SI-SAMU de planification des ressources</p>
                            </div>
                        </div>`;

/**
 * Message d'une notification Teams selon son type ; null pour un type inconnu
 * @param type affectation | demande | astreinte | evenement
 * @param options demande : experts contactés et période (notification depuis l'interface)
 */
export function teamsMessage(
    type: string,
    data: any,
    { detailedRequest }: { detailedRequest: boolean }
): { subject: string; color: string; content: string } | null {
    switch (type) {
        case 'affectation':
            return {
                subject: '📅 Nouvelle affectation',
                color: '#3498db',
                content: `
                    <p><strong>Expert :</strong> ${e(data.expert || 'Non spécifié')}</p>
                    <p><strong>Activité :</strong> ${e(data.activity || 'Non spécifiée')}</p>
                    <p><strong>Date :</strong> ${e(data.date || 'Non spécifiée')}</p>
                    <p><strong>Période :</strong> ${e(data.period || 'Non spécifiée')}</p>
                    ${data.location ? `<p><strong>Localisation :</strong> ${e(data.location)}</p>` : ''}
                `
            };
        case 'demande':
            return {
                subject: "✉️ Demande d'affectation",
                color: '#27ae60',
                content: detailedRequest
                    ? `
                    <p><strong>De :</strong> ${e(data.from || 'Non spécifié')}</p>
                    <p><strong>Objet :</strong> ${e(data.subject || 'Non spécifié')}</p>
                    ${data.experts ? `<p><strong>Expert(s) contacté(s) :</strong> ${e(data.experts)}</p>` : ''}
                    ${data.startDate ? `<p><strong>Période demandée :</strong></p><p style="margin-left: 15px;">📅 Du ${e(data.startDate)}<br>📅 Au ${e(data.endDate)}</p>` : ''}
                    <p><strong>Message :</strong></p>
                    <div style="background: #ffffff; border: 1px solid #e0e0e0; padding: 12px; border-radius: 5px; margin-top: 5px; color: #333333; line-height: 1.6;">
                        ${escapeHtmlLines(data.message)}
                    </div>
                `
                    : `
                    <p><strong>De :</strong> ${e(data.from || 'Non spécifié')}</p>
                    <p><strong>Objet :</strong> ${e(data.subject || 'Non spécifié')}</p>
                    <p><strong>Message :</strong></p>
                    <div style="background: #f5f5f5; padding: 10px; border-radius: 5px; margin-top: 5px;">
                        ${escapeHtmlLines(String(data.message || '').substring(0, 500))}
                    </div>
                `
            };
        case 'astreinte':
            return {
                subject: '🔔 Nouvelle astreinte/HNO',
                color: '#9c27b0',
                content: `
                    <p><strong>Expert :</strong> ${e(data.expert || 'Non spécifié')}</p>
                    <p><strong>Type :</strong> ${data.type === 'hno' ? 'HNO (Heures Non Ouvrées)' : data.type === 'activite_courante' ? 'Activité courante' : 'Astreinte'}</p>
                    <p><strong>Date :</strong> ${e(data.date || 'Non spécifiée')}</p>
                    ${data.heureDebut ? `<p><strong>Horaires :</strong> ${e(data.heureDebut)} - ${e(data.heureFin)}</p>` : ''}
                `
            };
        case 'evenement':
            return {
                subject: '📆 Nouvel événement',
                color: '#ff9800',
                content: `
                    <p><strong>Événement :</strong> ${e(data.name || 'Non spécifié')}</p>
                    <p><strong>Date :</strong> ${e(data.date || 'Non spécifiée')}</p>
                    ${data.createdBy ? `<p><strong>Créé par :</strong> ${e(data.createdBy)}</p>` : ''}
                `
            };
        default:
            return null;
    }
}

/** Mise en page d'un message Teams (bandeau coloré) */
export const teamsCardHtml = (title: string, color: string, content: string) => `
                <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f5f5f5;">
                    <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                        <div style="background: linear-gradient(135deg, ${color} 0%, ${color}dd 100%); color: white; padding: 20px; text-align: center;">
                            <h2 style="margin: 0;">${e(title)}</h2>
                        </div>
                        <div style="padding: 25px;">
                            ${content}
                            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
                            <p style="font-size: 12px; color: #999; text-align: center;">
                                📅 Application de Planification des Experts - ANS
                            </p>
                        </div>
                    </div>
                </div>
            `;

/** Message de test du canal Teams */
export const TEAMS_TEST_HTML = `
                <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f5f5f5;">
                    <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
                        <div style="background: linear-gradient(135deg, #00bcd4 0%, #0097a7 100%); color: white; padding: 20px; text-align: center;">
                            <h2 style="margin: 0;">🧪 Test de notification</h2>
                        </div>
                        <div style="padding: 25px;">
                            <p style="font-size: 16px; color: #333;">
                                ✅ <strong>Félicitations !</strong>
                            </p>
                            <p style="color: #666;">
                                Si vous voyez ce message, la connexion entre l'application <strong>Planning ANS</strong> et votre canal Teams fonctionne correctement.
                            </p>
                            <p style="color: #666;">
                                Les notifications automatiques seront désormais envoyées ici selon la configuration choisie.
                            </p>
                            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
                            <p style="font-size: 12px; color: #999; text-align: center;">
                                📅 Application de Planification des Experts - ANS
                            </p>
                        </div>
                    </div>
                </div>
            `;
