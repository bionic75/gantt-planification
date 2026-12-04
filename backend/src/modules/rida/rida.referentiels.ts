// Référentiels du RIDA : listes de choix paramétrables (valeurs initiales reprises du classeur de suivi)
import { prisma } from '../../db/prisma.ts';

export const NATURES = ['origine', 'type', 'thematique', 'statut', 'priorite'] as const;
export type Nature = (typeof NATURES)[number];

export const estNature = (v: unknown): v is Nature => NATURES.includes(v as Nature);

/** Statuts après lesquels une ligne n'est plus à traiter (ni en retard) */
export const STATUTS_FERMES = ['Clos', 'Annulé'];

interface Valeur {
    valeur: string;
    couleur?: string;
}

export const VALEURS_INITIALES: Record<Nature, Valeur[]> = {
    origine: ['COSUI', 'COTECH', 'COPIL', 'Atelier', 'Visite de site', 'Réunion de lancement'].map(valeur => ({
        valeur
    })),
    type: [{ valeur: 'Information' }, { valeur: 'Décision' }, { valeur: 'Action' }],
    thematique: [
        'Cadrage',
        'Déploiement SF4',
        'Répétition et bascule',
        'Accompagnement au changement',
        'Sécurité',
        'Juridique'
    ].map(valeur => ({ valeur })),
    statut: [
        { valeur: 'En cours' },
        { valeur: 'A lancer' },
        { valeur: 'En attente' },
        { valeur: 'Clos', couleur: '#00B050' },
        { valeur: 'Annulé' }
    ],
    priorite: [{ valeur: 'Faible' }, { valeur: 'Moyenne' }, { valeur: 'Haute' }]
};

/** Crée les valeurs initiales d'une nature encore vide (jamais celles qu'un administrateur a retirées) */
export async function garantirReferentiels() {
    for (const nature of NATURES) {
        if ((await prisma.ridaReferentiel.count({ where: { nature } })) > 0) continue;
        await prisma.ridaReferentiel.createMany({
            data: VALEURS_INITIALES[nature].map((v, ordre) => ({
                nature,
                valeur: v.valeur,
                couleur: v.couleur ?? null,
                ordre
            }))
        });
    }
}
