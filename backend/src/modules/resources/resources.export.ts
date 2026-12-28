// Extraction des ressources (CSV ou Excel) : une ligne par période de mise à disposition (renouvellement) et par
// modification de taux à l'intérieur d'une période ; une seule ligne pour une ressource sans historique
import * as XLSX from 'xlsx';
import { csvCell, csvSafe } from '../../lib/csv.ts';
import { prisma } from '../../db/prisma.ts';

const COLONNES = [
    'Nom',
    'Prénom',
    'Trigramme',
    'Courriel',
    'Téléphone',
    'Fonction',
    'SAMU',
    'ES de rattachement',
    'SAMU principal(aux)',
    'SAMU secondaire(s)',
    'Actif',
    'Ligne de contrat',
    'Type',
    'Taux (%)',
    'Jours maximum',
    'Début',
    'Fin',
    'Astreintes HO',
    'Astreintes HNO',
    'Astreintes APD',
    'Motif'
];

const dateFr = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const ouiNon = (v: number | null | undefined) => (v ? 'Oui' : 'Non');

async function lignes(): Promise<Array<Array<string | number>>> {
    const tri = [{ date_debut: 'asc' as const }, { id: 'asc' as const }];
    const [ressources, periodes, modifications, affectations] = await Promise.all([
        prisma.resource.findMany({ orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }] }),
        prisma.resourceMadHistory.findMany({ orderBy: tri }),
        prisma.resourceMadParticularite.findMany({ orderBy: tri }),
        prisma.resourceSamuAssignment.findMany({ orderBy: { samu: 'asc' } })
    ]);
    return ressources.flatMap(r => {
        const samu = (role: string) =>
            affectations
                .filter(a => a.resource_id === r.id && a.role === role)
                .map(a => a.samu)
                .join(', ');
        const identite = [
            r.nom,
            r.prenom,
            r.trigramme,
            r.email ?? '',
            r.telephone ?? '',
            r.fonction ?? '',
            r.samu,
            r.es_rattachement ?? '',
            samu('principal'),
            samu('secondaire'),
            ouiNon(r.actif)
        ];
        const contrat = periodes
            .filter(p => p.resource_id === r.id)
            .flatMap((p, i) => {
                const type = p.volante ? 'MAD volante' : 'MAD';
                const astreintes = [ouiNon(p.astreinte_ho), ouiNon(p.astreinte_hno), ouiNon(p.astreinte_apd)];
                return [
                    [
                        `Période ${i + 1}`,
                        type,
                        p.taux,
                        p.jours_max ?? '',
                        dateFr(p.date_debut),
                        dateFr(p.date_fin),
                        ...astreintes,
                        ''
                    ],
                    ...modifications
                        .filter(m => m.mad_history_id === p.id)
                        .map(m => [
                            `Modification de la période ${i + 1}`,
                            type,
                            m.taux,
                            '',
                            dateFr(m.date_debut),
                            dateFr(m.date_fin),
                            ...astreintes,
                            m.motif ?? ''
                        ])
                ];
            });
        const vide = Array(COLONNES.length - identite.length).fill('');
        return (contrat.length ? contrat : [vide]).map(c => [...identite, ...c]);
    });
}

/** Fichier à télécharger : CSV pour Excel français (BOM, « ; ») ou classeur .xlsx */
export async function exporter(format: 'csv' | 'xlsx') {
    const tableau = [COLONNES, ...(await lignes())];
    if (format === 'csv') {
        return '\ufeff' + tableau.map(l => l.map(csvCell).join(';')).join('\r\n') + '\r\n';
    }
    // Textes neutralisés comme en CSV (pas de formule à l'ouverture)
    const feuille = XLSX.utils.aoa_to_sheet(tableau.map(l => l.map(v => (typeof v === 'number' ? v : csvSafe(v)))));
    feuille['!cols'] = COLONNES.map(c => ({ wch: Math.max(14, c.length + 2) }));
    const classeur = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(classeur, feuille, 'Ressources');
    return XLSX.write(classeur, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
