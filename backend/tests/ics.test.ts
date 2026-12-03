// Invitations calendrier (audit de sécurité, lot 2) : une donnée saisie ne peut pas ajouter de ligne au fichier ICS
import { describe, expect, it } from 'vitest';
import { buildICS, formatDateICS, icsText } from '../src/lib/ics.ts';

describe('fichier ICS', () => {
    it('texte échappé selon la RFC 5545', () => {
        expect(icsText('a;b,c\\d\r\ne\nf')).toBe('a\\;b\\,c\\\\d\\ne\\nf');
        expect(icsText(null)).toBe('');
    });

    it('libellé, lieu, noms et adresses saisis : aucune ligne ajoutée', () => {
        const ics = buildICS({
            uid: 'u@test',
            summary: 'Déploiement\r\nATTENDEE:mailto:pirate@exterieur.example',
            description: 'Ligne 1\nBEGIN:VALARM',
            location: 'SAMU 13\nORGANIZER:mailto:pirate@exterieur.example',
            dtstart: '20270601T060000Z',
            dtend: '20270601T100000Z',
            organizer: 'chef@example.test\r\nX:y',
            organizerName: 'Chef"\r\nATTENDEE:mailto:pirate@exterieur.example',
            attendee: 'expert@example.test',
            attendeeName: 'Expert'
        });
        const lignes = ics.split('\r\n');
        const proprietes = lignes.map(l => l.split(/[:;]/)[0]);
        expect(proprietes).toEqual([
            'BEGIN',
            'VERSION',
            'PRODID',
            'METHOD',
            'CALSCALE',
            'BEGIN',
            'UID',
            'DTSTAMP',
            'LAST-MODIFIED',
            'DTSTART',
            'DTEND',
            'SUMMARY',
            'DESCRIPTION',
            'LOCATION',
            'ORGANIZER',
            'ATTENDEE',
            'SEQUENCE',
            'STATUS',
            'END',
            'END'
        ]);
        expect(ics).not.toContain('\nATTENDEE:mailto:pirate');
        expect(lignes.find(l => l.startsWith('ORGANIZER'))).toBe(
            'ORGANIZER;CN="ChefATTENDEE:mailto:pirate@exterieur.example":mailto:chef@example.testXy'
        );
        expect(lignes.find(l => l.startsWith('SUMMARY'))).toBe(
            'SUMMARY:Déploiement\\nATTENDEE:mailto:pirate@exterieur.example'
        );
    });
});

describe('horaires du rendez-vous', () => {
    it('heure de Paris convertie en UTC, quel que soit le fuseau du serveur', () => {
        expect(formatDateICS('2027-06-01', 8, 0)).toBe('20270601T060000Z');
        expect(formatDateICS('2027-01-15', 8, 0)).toBe('20270115T070000Z');
        // Jour du passage à l'heure d'été (28 mars 2027, 2 h → 3 h) : 14 h est déjà en heure d'été
        expect(formatDateICS('2027-03-28', 14, 0)).toBe('20270328T120000Z');
    });

    it('date de dernière modification présente', () => {
        const ics = buildICS({
            uid: 'u@test',
            summary: 's',
            dtstart: '20270601T060000Z',
            dtend: '20270601T100000Z',
            organizer: 'chef@example.test',
            organizerName: 'Chef',
            attendee: 'expert@example.test',
            attendeeName: 'Expert'
        });
        expect(ics).toMatch(/\r\nLAST-MODIFIED:\d{8}T\d{6}Z\r\n/);
    });
});
