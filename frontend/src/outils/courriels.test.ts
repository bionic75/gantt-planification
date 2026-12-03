import { describe, expect, it } from 'vitest';
import { erreurEnvoi, listeDestinataires, messageEnvoi, questionEnvoi } from './courriels';

describe('liste des destinataires', () => {
    it('noms, à défaut adresses ; jusqu’à 5 puis « et N autre(s) »', () => {
        expect(listeDestinataires(['Léa Martin', { nom: 'Paul Durand' }, { email: 'a@b.fr' }])).toBe(
            'Léa Martin, Paul Durand, a@b.fr'
        );
        expect(listeDestinataires(['A', 'B', 'C', 'D', 'E', 'F'])).toBe('A, B, C, D, E et 1 autre');
        expect(listeDestinataires(['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toBe('A, B, C, D, E et 2 autres');
    });
    it('nom et adresse vides : « ? »', () => {
        expect(listeDestinataires([{}])).toBe('?');
    });
});

describe('question avant envoi', () => {
    it('un destinataire, puis plusieurs', () => {
        expect(questionEnvoi(['Léa Martin'])).toBe('Un courriel sera envoyé à 1 destinataire : Léa Martin.');
        expect(questionEnvoi(['A', 'B'])).toBe('Un courriel sera envoyé à 2 destinataires : A, B.');
    });
    it('objet du courriel indiqué', () => {
        expect(questionEnvoi(['A'], 'Invitation atelier')).toBe(
            'Un courriel « Invitation atelier » sera envoyé à 1 destinataire : A.'
        );
    });
    it('destinataires déterminés par le serveur', () => {
        expect(questionEnvoi(null, 'Planning HO')).toBe(
            'Un courriel « Planning HO » sera envoyé aux destinataires configurés.'
        );
    });
    it('nombre seul, sans noms connus', () => {
        expect(questionEnvoi(12)).toBe('Un courriel sera envoyé à 12 destinataires.');
        expect(questionEnvoi(1)).toBe('Un courriel sera envoyé à 1 destinataire.');
    });
});

describe('message après envoi', () => {
    it('tout est parti', () => {
        expect(messageEnvoi({ envoyes: 2, total: 2, destinataires: ['A', 'B'] })).toEqual({
            type: 'success',
            texte: '✅ Courriel envoyé à 2 destinataires : A, B.'
        });
        expect(messageEnvoi({ envoyes: 1, total: 1 })).toEqual({
            type: 'success',
            texte: '✅ Courriel envoyé à 1 destinataire.'
        });
    });
    it('envoi partiel : nombre et échecs', () => {
        expect(messageEnvoi({ envoyes: 2, total: 3, echecs: ['C'] })).toEqual({
            type: 'warning',
            texte: '⚠️ Courriel envoyé à 2 destinataires sur 3. Échec pour : C.'
        });
        expect(messageEnvoi({ envoyes: 1, total: 3 })).toEqual({
            type: 'warning',
            texte: '⚠️ Courriel envoyé à 1 destinataire sur 3.'
        });
    });
    it('rien n’est parti', () => {
        expect(messageEnvoi({ envoyes: 0, total: 2, echecs: ['A', 'B'] })).toEqual({
            type: 'error',
            texte: '❌ Aucun courriel envoyé. Échec pour : A, B.'
        });
        expect(messageEnvoi({ envoyes: 0, total: 0 })).toEqual({ type: 'error', texte: '❌ Aucun courriel envoyé.' });
    });
});

describe('erreur d’envoi', () => {
    it('avec ou sans détail du serveur', () => {
        expect(erreurEnvoi()).toBe('❌ Aucun courriel envoyé.');
        expect(erreurEnvoi('Adresse invalide.')).toBe('❌ Aucun courriel envoyé. Adresse invalide.');
        expect(erreurEnvoi('Configuration email non définie')).toBe(
            '❌ Aucun courriel envoyé. Configuration email non définie.'
        );
    });
});
