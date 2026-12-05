// RIDA, format du nom des classeurs Excel : blocs, agrégation de plusieurs RIDA, motif des anciennes versions, API
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createUser, loginAs } from './helpers/fixtures.ts';
import { ADMIN, startServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';
import type { TestServer } from './helpers/server.ts';
import { accesRida } from './helpers/rida-acces.ts';
import {
    construireNom,
    FORMAT_PAR_DEFAUT,
    motifNom,
    normaliserFormat,
    type ContexteNom
} from '../src/modules/rida/rida.fichier.ts';

const ctx = (o: Partial<ContexteNom> = {}): ContexteNom => ({
    noms: ['49_Angers'],
    types: ['SAMU'],
    trigrammes: ['ABC'],
    jour: '2026-12-05',
    heure: '09:07',
    ...o
});

describe('construction du nom', () => {
    it('format par défaut : SI-SAMU_RIDA_<nom>_JJMMAAAA_HHMM_<trigramme>.xlsx', () => {
        expect(construireNom(FORMAT_PAR_DEFAUT, ctx())).toBe('SI-SAMU_RIDA_49_Angers_05122026_0907_ABC.xlsx');
    });

    it('blocs vides omis (pas de séparateur doublé), séparateur et ordre libres', () => {
        const f = normaliserFormat({
            blocs: [{ type: 'chef' }, { type: 'date' }, { type: 'texte', texte: 'RIDA' }],
            separateur: '-'
        });
        expect(construireNom(f, ctx({ trigrammes: [''] }))).toBe('05122026-RIDA.xlsx');
        expect(construireNom(f, ctx())).toBe('ABC-05122026-RIDA.xlsx');
    });

    it('plusieurs RIDA : noms agrégés, GLOBAL au-delà de 4 ou en mode global', () => {
        const trois = ctx({ noms: ['ARCHI', 'Métier', 'Support'], trigrammes: ['ABC', 'ABC', 'DEF'] });
        expect(construireNom(FORMAT_PAR_DEFAUT, trois)).toBe(
            'SI-SAMU_RIDA_ARCHI-Métier-Support_05122026_0907_ABC-DEF.xlsx'
        );
        const six = ctx({ noms: ['a', 'b', 'c', 'd', 'e', 'f'] });
        expect(construireNom(FORMAT_PAR_DEFAUT, six)).toContain('_GLOBAL_');
        const global = normaliserFormat({ ...FORMAT_PAR_DEFAUT, plusieurs: 'global' });
        expect(construireNom(global, trois)).toBe('SI-SAMU_RIDA_GLOBAL_05122026_0907_GLOBAL.xlsx');
    });

    it('caractères interdits dans un nom de fichier remplacés', () => {
        expect(construireNom(FORMAT_PAR_DEFAUT, ctx({ noms: ['a/b:c*d'] }))).toContain('_a-b-c-d_');
    });

    it('motif : retrouve les versions précédentes (autre date ou heure), pas un autre RIDA', () => {
        const m = motifNom(FORMAT_PAR_DEFAUT, ctx());
        expect(m.test('SI-SAMU_RIDA_49_Angers_01012026_2359_ABC.xlsx')).toBe(true);
        expect(m.test('SI-SAMU_RIDA_44_Nantes_01012026_2359_ABC.xlsx')).toBe(false);
    });

    it('configuration invalide refusée', () => {
        expect(() => normaliserFormat({ blocs: [] })).toThrow();
        expect(() => normaliserFormat({ blocs: [{ type: 'inconnu' }] })).toThrow();
        expect(() => normaliserFormat({ blocs: [{ type: 'texte', texte: ' ' }] })).toThrow();
        expect(() => normaliserFormat({ blocs: [{ type: 'nom' }], separateur: '@' })).toThrow();
    });
});

describe('API', () => {
    let server: TestServer;
    let admin: Client;
    let simple: Client;
    let ridaA: number;

    beforeAll(async () => {
        server = await startServer();
        admin = await loginAs(server, ADMIN, 'admin');
        const compte = await createUser(admin, { is_user: 1 });
        simple = await loginAs(server, compte, 'user');
        await accesRida(admin, true, compte.id);
        ridaA = (await admin.post('/api/rida', { nom: '49_Angers' })).data.id;
    });
    afterAll(() => server?.stop());

    const telecharger = async (client: Client) => {
        const res = await fetch(client.baseUrl + '/api/rida/export/xlsx', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Cookie: client.cookie },
            body: JSON.stringify({ rida_ids: [ridaA] })
        });
        return { status: res.status, disposition: res.headers.get('content-disposition') ?? '' };
    };

    it('lecture ouverte, écriture et aperçu réservés à l’administrateur', async () => {
        expect((await simple.get('/api/rida/format-fichier')).data).toEqual(FORMAT_PAR_DEFAUT);
        expect((await simple.put('/api/rida/format-fichier', FORMAT_PAR_DEFAUT)).status).toBe(403);
        expect((await simple.post('/api/rida/format-fichier/apercu', FORMAT_PAR_DEFAUT)).status).toBe(403);
        expect((await admin.put('/api/rida/format-fichier', { blocs: [] })).status).toBe(400);
    });

    it('le téléchargement porte le nom du format enregistré', async () => {
        const avant = await telecharger(simple);
        expect(avant.status).toBe(200);
        expect(decodeURIComponent(avant.disposition)).toMatch(/SI-SAMU_RIDA_49_Angers_\d{8}_\d{4}\.xlsx/);
        const f = {
            blocs: [{ type: 'texte', texte: 'Export' }, { type: 'nom' }, { type: 'date' }],
            separateur: '-',
            plusieurs: 'agreger'
        };
        expect((await admin.put('/api/rida/format-fichier', f)).status).toBe(200);
        const apres = await telecharger(simple);
        expect(decodeURIComponent(apres.disposition)).toMatch(/Export-49_Angers-\d{8}\.xlsx/);
    });

    it('aperçu : exemples pour un et pour plusieurs RIDA', async () => {
        const r = (await admin.post('/api/rida/format-fichier/apercu', FORMAT_PAR_DEFAUT)).data;
        expect(r.un).toMatch(/^SI-SAMU_RIDA_49_Angers_\d{8}_\d{4}\.xlsx$/);
        expect(r.plusieurs).toMatch(/\.xlsx$/);
    });
});
