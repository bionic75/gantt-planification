// Import du classeur RIDA : analyse, aperçu, import rejouable, rapport, droits (classeur fabriqué par le test, puis
// classeur réel s'il est présent dans data/import)
import fs from 'fs';
import * as XLSX from 'xlsx';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';

let server: TestServer;
let admin: Client;

const ENTETE = [
    'ID',
    'Tag.',
    'Origine',
    'RIDA',
    'Thématique',
    "Description de l'action",
    "Date d'ouverture",
    'Date cible',
    'Date de clôture',
    'Statut',
    'Priorité',
    'Porteur',
    'Commentaires',
    'Prise de notes interne ANS (Ne pas diffuser)'
];

/** Classeur de test : un onglet standard, un ancien format, un onglet hors périmètre, une plage fantôme */
function classeur() {
    const wb = XLSX.utils.book_new();
    const standard = XLSX.utils.aoa_to_sheet([
        ENTETE,
        [
            '001',
            'X',
            'COSUI du 03/10/22',
            'Action',
            'Pilotage',
            'Première action',
            45000,
            45100,
            45090,
            'clos',
            'moyen',
            'ANS',
            '12/05 : fait\n20/03 : lancé @ES',
            'privé'
        ],
        [
            2,
            'x',
            null,
            'validation',
            'Repetition et bascule',
            'Décision prise',
            45000,
            'TBD',
            null,
            'N/A',
            'N/A',
            'ES/ANS',
            null,
            null
        ],
        [
            2,
            null,
            null,
            'Pilotage',
            'Juridique',
            'Numéro en double',
            45000,
            45010,
            null,
            'Clos',
            'ANS (SAS)',
            'ES',
            'texte libre',
            null
        ],
        [
            null,
            'peut-être',
            null,
            null,
            null,
            'Sans numéro ni type',
            null,
            null,
            null,
            'inconnu',
            null,
            null,
            null,
            null
        ],
        [null, null, null, null, null, null, null, null, null, 'En cours', null, 'ES', null, null]
    ]);
    XLSX.utils.book_append_sheet(wb, standard, '49_Angers');
    const ancien = XLSX.utils.aoa_to_sheet([
        [
            'ID',
            'RIDA',
            'Thématique',
            "Description de l'action",
            'Date cible',
            'Date Clôture',
            'Etat',
            'Porteur',
            'Commentaires'
        ],
        [1, 'A', 'IP&C', 'Action héritée', 45010, null, 'Clos', 'OBS - Sylvain', 'Report']
    ]);
    XLSX.utils.book_append_sheet(wb, ancien, '12_Rodez_RIDA');
    XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
            ['Risque', 'Impact'],
            ['x', 'y']
        ]),
        'Suivi_Risques'
    );
    const fantome = XLSX.utils.aoa_to_sheet([
        ENTETE,
        [1, null, null, 'Action', null, 'Ligne unique', 45000, null, null, 'En cours', null, 'ES', null, null]
    ]);
    // Plage déclarée bien plus grande que les données réelles (dans le classeur réel : jusqu'à 1 048 576 lignes)
    fantome['!ref'] = 'A1:R30000';
    XLSX.utils.book_append_sheet(wb, fantome, '46_Cahors');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }).toString('base64');
}

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
    await accesRida(admin);
});
afterAll(() => server?.stop());

describe('analyse', () => {
    it('onglets importables, hors périmètre, formats, plage fantôme ignorée', async () => {
        const r = await admin.post('/api/rida/import/analyse', { contenu: classeur() });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const f = Object.fromEntries(r.data.feuilles.map((x: any) => [x.nom, x]));
        expect(f['49_Angers']).toMatchObject({ format: 'standard', nbLignes: 4, type: 'samu' });
        expect(f['12_Rodez_RIDA']).toMatchObject({ format: 'herite', nbLignes: 1 });
        expect(f['Suivi_Risques'].format).toBe('hors');
        expect(f['46_Cahors']).toMatchObject({ format: 'standard', nbLignes: 1 });
    });

    it("réservé à l'administrateur ; fichier illisible refusé", async () => {
        const user = await createUser(admin, { is_user: 1 });
        await accesRida(admin, true, user.id);
        const client = await loginAs(server, user, 'user');
        expect((await client.post('/api/rida/import/analyse', { contenu: classeur() })).status).toBe(403);
        expect((await admin.post('/api/rida/import/analyse', { contenu: '' })).status).toBe(400);
        const pasUnClasseur = Buffer.from('pas un classeur').toString('base64');
        expect((await admin.post('/api/rida/import/analyse', { contenu: pasUnClasseur })).status).toBe(400);
    });
});

describe('aperçu et import', () => {
    it('aperçu : valeurs à valider et anomalies, sans rien écrire', async () => {
        const r = await admin.post('/api/rida/import/apercu', {
            contenu: classeur(),
            feuilles: [{ nom: '49_Angers' }]
        });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        const statuts = Object.fromEntries(r.data.valeurs.statut.map((v: any) => [v.source, v]));
        expect(statuts.clos).toMatchObject({ cible: 'Clos', etat: 'ok' });
        expect(statuts['N/A'].etat).toBe('arbitrer');
        expect(statuts.inconnu.etat).toBe('anomalie');
        const types = Object.fromEntries(r.data.valeurs.type.map((v: any) => [v.source, v]));
        expect(types.Pilotage.etat).toBe('arbitrer');
        const messages = r.data.anomalies.map((a: any) => a.message).join(' | ');
        expect(messages).toContain('en double');
        expect(messages).toContain('Tag « peut-être »');
        expect(messages).toContain('illisible');
        expect(messages).toContain('statut Clos sans date de clôture');
        expect(messages).toContain('description vide');
        expect((await admin.get('/api/rida')).data.some((x: any) => x.nom === '49_Angers')).toBe(false);
    });

    it('import : lignes normalisées, journal, rapport ; rejouable sans doublon', async () => {
        const regles = { statut: { 'n/a': 'En attente', inconnu: 'En cours' }, type: { pilotage: 'Information' } };
        const corps = {
            contenu: classeur(),
            fichier: 'test.xlsx',
            feuilles: [{ nom: '49_Angers' }, { nom: '12_Rodez_RIDA' }],
            regles
        };
        const r = await admin.post('/api/rida/import/executer', corps);
        expect(r.status, JSON.stringify(r.data)).toBe(200);
        expect(r.data.total).toMatchObject({ lues: 5, importees: 5, dejaPresentes: 0 });

        const rida = (await admin.get('/api/rida')).data.find((x: any) => x.nom === '49_Angers');
        expect(rida).toBeTruthy();
        const lignes = (await admin.get(`/api/rida/${rida.id}/lignes`)).data;
        expect(lignes.map((l: any) => l.numero)).toEqual([1, 2, 3, 4]);
        expect(lignes[0]).toMatchObject({
            diffusable: 1,
            origine: 'COSUI',
            origine_detail: '03/10/22',
            type: 'Action',
            thematique: 'Pilotage',
            statut: 'Clos',
            priorite: 'Moyenne',
            porteur: 'ANS',
            notes_internes_ans: 'privé'
        });
        expect(lignes[1]).toMatchObject({
            type: 'Décision',
            thematique: 'Répétition et bascule',
            statut: 'En attente',
            priorite: ''
        });
        expect(lignes[2]).toMatchObject({ type: 'Information', numero: 3 });
        expect(lignes[3]).toMatchObject({ diffusable: 0, type: 'Action', statut: 'En cours' });
        expect((await admin.post(`/api/rida/${rida.id}/lignes`, { description: 'suite' })).data.numero).toBe(5);

        // Projet ASANA choisi à l'import : relie le RIDA (adresse déduite), un identifiant invalide est ignoré
        await admin.post('/api/rida/import/executer', {
            ...corps,
            feuilles: [
                { nom: '49_Angers', asanaProjetGid: '7001001' },
                { nom: '12_Rodez_RIDA', asanaProjetGid: 'pas-un-gid' }
            ]
        });
        const relie = (await admin.get('/api/rida')).data;
        expect(relie.find((x: any) => x.nom === '49_Angers')).toMatchObject({
            asana_project_gid: '7001001',
            asana_project_url: 'https://app.asana.com/0/7001001'
        });
        expect(relie.find((x: any) => x.nom === '12_Rodez_RIDA').asana_project_gid).toBeFalsy();

        const rejeu = await admin.post('/api/rida/import/executer', corps);
        expect(rejeu.data.total).toMatchObject({ importees: 0, dejaPresentes: 5 });
        expect((await admin.get(`/api/rida/${rida.id}/lignes`)).data).toHaveLength(5);

        // Historique : création tracée à l'import ; un nouvel import avec écrasement trace la modification
        const histo = async () =>
            (await admin.get(`/api/rida/${rida.id}/lignes/${lignes[0].id}/historique`)).data as any[];
        expect((await histo()).map(e => e.action)).toEqual(['creation']);
        await admin.put(`/api/rida/${rida.id}/lignes/${lignes[0].id}`, { porteur: 'ZZ' });
        const ecrase = await admin.post('/api/rida/import/executer', { ...corps, ecraser: true });
        expect(ecrase.data.total.misesAJour).toBeGreaterThan(0);
        const [dernier] = await histo();
        expect(dernier).toMatchObject({ action: 'import' });
        expect(dernier.changements).toEqual([{ champ: 'porteur', avant: 'ZZ', apres: 'ANS' }]);

        const journal = (await admin.get('/api/rida/import/journal')).data;
        expect(journal[0].total).toBeTruthy();
        expect((await admin.get(`/api/rida/import/journal/${r.data.id}`)).data.feuilles).toHaveLength(2);
    });

    it("une valeur de liste nouvelle validée à l'aperçu est ajoutée au référentiel", async () => {
        const ref = (await admin.get('/api/rida/referentiels')).data;
        expect(ref.thematique.map((v: any) => v.valeur)).toContain('Juridique');
    });
});

describe('classeur réel (data/import)', () => {
    const chemin = new URL('../../data/import/SF4_Pilotage_deploiement_VF2.xlsx', import.meta.url);
    it.skipIf(!fs.existsSync(chemin))(
        'aucune ligne perdue : lignes lues = lignes importées, onglet par onglet',
        async () => {
            const contenu = fs.readFileSync(chemin).toString('base64');
            const analyse = (await admin.post('/api/rida/import/analyse', { contenu })).data.feuilles.filter(
                (f: any) => f.format !== 'hors' && f.nbLignes > 0
            );
            expect(analyse.length).toBeGreaterThan(30);
            const nouveaux = analyse.map((f: any) => ({ nom: f.nom, creer: { nom: `REEL_${f.nom}` } }));
            const apercu = await admin.post('/api/rida/import/apercu', { contenu, feuilles: nouveaux });
            expect(apercu.status, JSON.stringify(apercu.data).slice(0, 500)).toBe(200);
            const regles: Record<string, Record<string, string>> = { statut: {} };
            for (const v of apercu.data.valeurs.statut)
                if (v.etat !== 'ok') regles.statut[v.source.toLowerCase()] = 'En cours';
            const r = await admin.post('/api/rida/import/executer', {
                contenu,
                fichier: 'reel.xlsx',
                feuilles: nouveaux,
                regles
            });
            expect(r.status, JSON.stringify(r.data).slice(0, 500)).toBe(200);
            for (const b of r.data.feuilles) {
                const attendu = analyse.find((f: any) => f.nom === b.feuille).nbLignes;
                expect(b.importees + b.dejaPresentes, b.feuille).toBe(attendu);
            }
            if (process.env.RIDA_SORTIE)
                fs.writeFileSync(
                    process.env.RIDA_SORTIE,
                    JSON.stringify({
                        total: r.data.total,
                        valeurs: apercu.data.valeurs,
                        feuilles: r.data.feuilles.map((b: any) => ({
                            f: b.feuille,
                            lues: b.lues,
                            imp: b.importees,
                            ren: b.renumerotees,
                            com: b.commentaires,
                            anom: b.anomalies.length
                        })),
                        anomalies: apercu.data.anomalies.slice(0, 40),
                        nb: apercu.data.nbAnomalies
                    })
                );
        },
        300000
    );
});
