import { describe, expect, it } from 'vitest';
import { trierSamu } from './tri-samu';

const lignes = [
    { samu_name: 'SAMU-SAS 10', statut: 'En service', date: '2026-11-24' },
    { samu_name: 'SAMU-SAS 2', statut: '', date: '' },
    { samu_name: 'CAPTV 49', statut: 'En attente', date: '2027-10-05' }
];
const noms = (colonne: 'samu' | 'statut' | 'date', sens: 1 | -1) =>
    trierSamu(
        lignes,
        { colonne, sens },
        l => l.statut,
        l => l.date
    ).map(l => l.samu_name);

describe('tri des SAMU suivis', () => {
    it('par nom, numéros dans l’ordre numérique', () => {
        expect(noms('samu', 1)).toEqual(['CAPTV 49', 'SAMU-SAS 2', 'SAMU-SAS 10']);
        expect(noms('samu', -1)).toEqual(['SAMU-SAS 10', 'SAMU-SAS 2', 'CAPTV 49']);
    });

    it('par statut ou date : les valeurs vides restent en fin dans les deux sens', () => {
        expect(noms('statut', 1)).toEqual(['CAPTV 49', 'SAMU-SAS 10', 'SAMU-SAS 2']);
        expect(noms('date', 1)).toEqual(['SAMU-SAS 10', 'CAPTV 49', 'SAMU-SAS 2']);
        expect(noms('date', -1)).toEqual(['CAPTV 49', 'SAMU-SAS 10', 'SAMU-SAS 2']);
    });
});
