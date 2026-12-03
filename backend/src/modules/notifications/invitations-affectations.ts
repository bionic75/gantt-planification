// Invitations Outlook des affectations : un rendez-vous par bloc de demi-journées contiguës, mémorisé avec son
// identifiant et sa version pour être mis à jour (même identifiant) ou annulé quand l'affectation change.
import { prisma } from '../../db/prisma.ts';
import { sqlTimestamp } from '../../db/values.ts';
import { generateICSUid } from '../../lib/ics.ts';
import { enqueueEmail } from '../../services/email-queue.ts';
import { emailAnnulationAncienne, emailAnnulationRendezVous, emailRendezVous } from './notifications.emails.ts';
import { planifierInvitations } from './invitations-planification.ts';
import type { AssignmentEmail } from './notifications.emails.ts';
import type { BlocMemorise, Changement, Creneau } from './invitations-planification.ts';

export interface Organisateur {
    id: number | null;
    name: string;
    email: string;
}

export interface BilanInvitations {
    nouveaux: number;
    misesAJour: number;
    annulations: number;
    /** Courriels demandés (nouveaux, mises à jour et annulations) */
    prevus: number;
    /** Courriels effectivement mis en file */
    enfiles: number;
}

interface Expert {
    resourceId: number;
    email: string;
    nom: string;
    assignments: Changement[];
}

const lire = (valeur: unknown) => String(valeur ?? '').trim();

/** Experts de la requête : adresse présente, créneaux typés */
function experts(items: any[]): Expert[] {
    const liste: Expert[] = [];
    for (const item of items) {
        const email = lire(item?.email).toLowerCase();
        if (!email || !Number.isInteger(Number(item?.resourceId))) continue;
        const { expertNom, expertPrenom, expertName } = item;
        const nom =
            expertPrenom && expertNom
                ? `${expertPrenom} ${expertNom}`
                : expertName || expertPrenom || expertNom || 'Expert';
        liste.push({
            resourceId: Number(item.resourceId),
            email,
            nom,
            assignments: Array.isArray(item.assignments) ? item.assignments : []
        });
    }
    return liste;
}

const lireCreneaux = (json: string): Creneau[] => {
    try {
        const v = JSON.parse(json);
        return Array.isArray(v) ? v.map((s: any) => ({ date: String(s.date), period: String(s.period) })) : [];
    } catch {
        return [];
    }
};

/** Copie à l'organisateur du rendez-vous, s'il n'est pas déjà destinataire */
const copie = (organisateurEmail: string, destinataire: string) =>
    organisateurEmail && organisateurEmail.toLowerCase() !== destinataire.toLowerCase() ? organisateurEmail : undefined;

/**
 * Prépare et met en file les courriels d'invitation des experts, puis mémorise les rendez-vous : un bloc n'est
 * enregistré (ou mis à jour) que si son courriel a bien été mis en file.
 */
export async function envoyerInvitations(
    items: any[],
    expediteur: Organisateur,
    batchId: string
): Promise<BilanInvitations> {
    const bilan: BilanInvitations = { nouveaux: 0, misesAJour: 0, annulations: 0, prevus: 0, enfiles: 0 };

    const mettreEnFile = async (courriel: AssignmentEmail, organisateurEmail: string, resourceId: number) => {
        bilan.prevus++;
        try {
            await enqueueEmail({
                batchId,
                recipientEmail: courriel.to,
                recipientName: courriel.attendeeName,
                ccEmails: copie(organisateurEmail, courriel.to),
                senderName: expediteur.name,
                senderEmail: expediteur.email,
                subject: courriel.subject,
                htmlBody: courriel.html,
                icsContent: courriel.icsContent,
                icsMethod: courriel.icsMethod,
                icsFilename: courriel.icsFilename,
                actionType: courriel.type,
                resourceId
            });
            bilan.enfiles++;
            return true;
        } catch (e: any) {
            console.error(`❌ Erreur enqueue pour ${courriel.to}:`, e.message);
            return false;
        }
    };

    for (const expert of experts(items)) {
        const lignes = await prisma.assignmentInvitation.findMany({
            where: { resource_id: expert.resourceId, attendee_email: expert.email, status: 'active' }
        });
        const blocs: BlocMemorise[] = lignes.map(l => ({
            id: l.id,
            slots: lireCreneaux(l.slots),
            activityCode: l.activity_code,
            activity: l.activity,
            location: l.location
        }));
        const attendee = { email: expert.email, name: expert.nom };
        const moi = { name: expediteur.name, email: expediteur.email };

        for (const action of planifierInvitations(blocs, expert.assignments)) {
            if (action.type === 'annulation_ancienne') {
                const modifiee = action.creneau.actionType === 'modified';
                await mettreEnFile(
                    emailAnnulationAncienne({ attendee, organisateur: moi, creneau: action.creneau, modifiee }),
                    expediteur.email,
                    expert.resourceId
                );
                bilan.annulations++;
                continue;
            }

            if (action.type === 'nouveau') {
                const { groupe } = action;
                const uid = generateICSUid();
                const courriel = emailRendezVous({
                    attendee,
                    organisateur: moi,
                    expediteur: expediteur.name,
                    groupe,
                    uid,
                    sequence: 0,
                    miseAJour: false
                });
                if (await mettreEnFile(courriel, expediteur.email, expert.resourceId)) {
                    await prisma.assignmentInvitation.create({
                        data: {
                            resource_id: expert.resourceId,
                            attendee_email: expert.email,
                            attendee_name: expert.nom,
                            uid,
                            sequence: 0,
                            status: 'active',
                            activity_code: groupe.activityCode,
                            activity: groupe.activity,
                            location: groupe.location,
                            slots: JSON.stringify(groupe.slots),
                            organizer_id: expediteur.id,
                            organizer_name: expediteur.name,
                            organizer_email: expediteur.email
                        }
                    });
                }
                bilan.nouveaux++;
                continue;
            }

            // Mise à jour ou annulation : le rendez-vous d'origine garde son organisateur (Outlook ignore les
            // changements d'un autre organisateur) ; le courriel dit qui a fait le changement
            const ligne = lignes.find(l => l.id === action.blocId)!;
            const organisateur = { name: ligne.organizer_name, email: ligne.organizer_email };
            const sequence = ligne.sequence + 1;
            if (action.type === 'mise_a_jour') {
                const { groupe } = action;
                const courriel = emailRendezVous({
                    attendee,
                    organisateur,
                    expediteur: expediteur.name,
                    groupe,
                    uid: ligne.uid,
                    sequence,
                    miseAJour: true
                });
                if (await mettreEnFile(courriel, ligne.organizer_email, expert.resourceId)) {
                    await prisma.assignmentInvitation.update({
                        where: { id: ligne.id },
                        data: {
                            sequence,
                            activity_code: groupe.activityCode,
                            activity: groupe.activity,
                            location: groupe.location,
                            slots: JSON.stringify(groupe.slots),
                            updated_at: sqlTimestamp()
                        }
                    });
                }
                bilan.misesAJour++;
            } else {
                const courriel = emailAnnulationRendezVous({
                    attendee,
                    organisateur,
                    expediteur: expediteur.name,
                    groupe: {
                        activity: ligne.activity,
                        activityCode: ligne.activity_code,
                        location: ligne.location,
                        slots: lireCreneaux(ligne.slots)
                    },
                    uid: ligne.uid,
                    sequence
                });
                if (await mettreEnFile(courriel, ligne.organizer_email, expert.resourceId)) {
                    await prisma.assignmentInvitation.update({
                        where: { id: ligne.id },
                        data: { sequence, status: 'cancelled', updated_at: sqlTimestamp() }
                    });
                }
                bilan.annulations++;
            }
        }
    }
    return bilan;
}
