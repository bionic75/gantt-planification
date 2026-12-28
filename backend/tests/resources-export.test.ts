// Extraction des ressources (CSV, Excel) : une ligne par période de MAD et par modification de taux
import { afterAll, beforeAll, expect, it } from 'vitest';
import { ADMIN, startServer } from './helpers/server.ts';
import { createResource, createUser, loginAs } from './helpers/fixtures.ts';
import type { TestServer } from './helpers/server.ts';
import type { Client } from './helpers/client.ts';

let server: TestServer;
let admin: Client;

beforeAll(async () => {
    server = await startServer();
    admin = await loginAs(server, ADMIN, 'admin');
});
afterAll(() => server?.stop());

const lignesDe = (csv: string, nom: string) => csv.split('\r\n').filter(l => l.startsWith(`"${nom}"`));

it('une ligne par période et par modification de taux, une seule pour une ressource sans historique', async () => {
    const avec = await createResource(admin, { nom: 'AAAHISTO' });
    await createResource(admin, { nom: 'AAASANS' });
    const base = `/api/resources/${avec.id}/mad-history`;
    for (const [date_debut, date_fin, taux] of [
        ['2010-01-01', '2010-06-30', 50],
        ['2010-07-01', '2010-12-31', 80]
    ]) {
        const r = await admin.post(base, { date_debut, date_fin, taux });
        expect(r.status, JSON.stringify(r.data)).toBe(200);
    }
    const periode = ((await admin.get(base)).data as any[])[0];
    const modif = await admin.post(`${base}/${periode.id}/particularites`, {
        taux: 20,
        date_debut: '2010-03-01',
        date_fin: '2010-03-31',
        motif: '=1+1'
    });
    expect(modif.status, JSON.stringify(modif.data)).toBe(200);

    const r = await admin.get('/api/resources/export?format=csv');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-disposition')).toMatch(/attachment; filename="ressources_\d{4}-\d{2}-\d{2}\.csv"/);
    const lignes = lignesDe(r.data, 'AAAHISTO');
    // la période en cours créée avec la ressource suit les deux périodes anciennes
    expect(lignes).toHaveLength(4);
    expect(lignes[0]).toContain('"Période 1";"MAD";"50";"";"01/01/2010";"30/06/2010"');
    expect(lignes[1]).toContain('"Modification de la période 1";"MAD";"20";"";"01/03/2010";"31/03/2010"');
    expect(lignes[1]).toContain(`"'=1+1"`);
    expect(lignes[2]).toContain('"Période 2";"MAD";"80"');
    expect(lignesDe(r.data, 'AAASANS')).toHaveLength(1);
});

it('classeur Excel ; réservé aux administrateurs et au profil RH', async () => {
    const xlsx = await admin.get('/api/resources/export?format=xlsx');
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get('content-type')).toContain('spreadsheetml');

    const user = await createUser(admin, { is_user: 1 });
    const client = await loginAs(server, user, 'user');
    expect((await client.get('/api/resources/export?format=csv')).status).toBe(403);
});
