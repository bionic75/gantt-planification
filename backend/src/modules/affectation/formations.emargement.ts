// Formations présentielles : feuilles d'émargement en PDF, une page par séquence
import { escapeHtml as e } from '../../lib/html.ts';
import { notFound } from '../../lib/http-error.ts';
import { pdfDepuisHtml } from './formations.export.ts';
import { etat } from './formations.inscriptions.ts';

const LIGNES_LIBRES = 4;
const POPULATIONS: Record<string, string> = {
    RELAIS: 'Formation des relais',
    AMU: 'Filière AMU',
    AUTRES: 'Filière Autres'
};

export async function emargement(samu: unknown, reference?: unknown) {
    const nom = String(samu ?? '');
    const toutes = (await etat(nom)).sequences;
    const visee = toutes.find(s => s.reference === String(reference));
    // Une séance de la formation des relais : les feuilles de toutes ses séances
    const sequences = toutes.filter(
        s =>
            !reference ||
            s.reference === visee?.reference ||
            (visee?.population === 'RELAIS' && s.population === 'RELAIS')
    );
    if (!sequences.length) throw notFound('Aucune séquence dans le planning validé de ce SAMU');
    const pages = sequences.map(s => {
        const inscrits = s.inscrits.map(
            i => `<tr><td>${e(i.nom)}</td><td>${e(i.prenom)}</td><td>${e(i.profil)}</td><td></td></tr>`
        );
        const libres = Array.from({ length: LIGNES_LIBRES }, () => '<tr><td></td><td></td><td></td><td></td></tr>');
        const formateurs = s.formateurs.map(f => `<tr><td>${e(f)}</td><td></td></tr>`);
        return `<section><h1>Feuille d’émargement — ${e(nom)}</h1>
<p>${e(s.date.split('-').reverse().join('/'))}, de ${e(s.debut)} à ${e(s.fin)} — ${e(s.salle)} — ${e(POPULATIONS[s.population] ?? s.population)} — réf. ${e(s.reference)}</p>
<table><thead><tr><th>Nom</th><th>Prénom</th><th>Profil</th><th class="s">Signature</th></tr></thead><tbody>${inscrits.join('')}${libres.join('')}</tbody></table>
<table><thead><tr><th>Formateur</th><th class="s">Signature</th></tr></thead><tbody>${formateurs.join('')}</tbody></table></section>`;
    });
    return pdfDepuisHtml(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
@page{size:A4 portrait;margin:12mm}
body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;font-size:10pt}
section{break-after:page}
section:last-child{break-after:auto}
h1{font-size:14pt}
table{width:100%;border-collapse:collapse;margin-top:6mm}
th,td{border:.2mm solid #555;padding:2mm;height:9mm;text-align:left}
tr{break-inside:avoid}
.s{width:40%}
</style></head><body>${pages.join('')}</body></html>`);
}
