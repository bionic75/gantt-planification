import { describe, expect, it } from 'vitest';
import { colonnesInitiales, COLONNES_EXPORT, demandeMail, emlVersBlob, lienMailto, nomEml } from './exports';

describe('colonnesInitiales', () => {
    it('sans choix : tout sauf les notes internes ANS', () => {
        const c = colonnesInitiales();
        expect(c).toContain('description');
        expect(c).toContain('commentaires');
        expect(c).not.toContain('notes_internes_ans');
    });
    it("reprend les colonnes visibles à l'écran, jamais les notes", () => {
        expect(colonnesInitiales(['numero', 'statut', 'notes_internes_ans'])).toEqual([
            'numero',
            'statut',
            'commentaires'
        ]);
    });
    it('14 colonnes proposées', () => expect(COLONNES_EXPORT).toHaveLength(14));
});

describe('demandeMail', () => {
    it("destinataire saisi seulement s'il est renseigné", () => {
        expect(demandeMail({ rida_ids: [1] }, [2, 3]).destinataire).toBeUndefined();
        expect(demandeMail({ rida_ids: [1] }, [2], ' a@b.fr ')).toMatchObject({
            rida_ids: [2],
            destinataire: 'a@b.fr'
        });
    });
});

describe('lienMailto', () => {
    it("encode le sujet, garde l'arobase", () => {
        expect(lienMailto('a.b@sante.fr', 'RIDA 49 & suite')).toBe(
            'mailto:a.b@sante.fr?subject=RIDA%2049%20%26%20suite'
        );
    });
});

describe('emlVersBlob / nomEml', () => {
    it('décode le base64', async () => {
        const b = emlVersBlob(btoa('Subject: test'));
        expect(b.type).toBe('message/rfc822');
        expect(await b.text()).toBe('Subject: test');
    });
    it('nom de fichier sûr', () => {
        expect(nomEml(['49_Angers', '75 Paris'], 'Jean D.')).toBe('49_Angers_75_Paris_Jean_D..eml');
    });
});
