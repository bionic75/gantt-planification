/* global document */
// Assemble le guide (HTML puis PDF) à partir de contenu.mjs et des captures, dans frontend/guide : servi par
// l'application à l'adresse /guide/ (utilisateurs connectés).
// Usage, depuis la racine du dépôt : node docs/documentation-produit/construire-pdf.mjs
// Une page = un bloc .page de hauteur fixe avec sa barre de navigation : les liens sont donc présents sur chaque page.
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { cpSync, existsSync, writeFileSync } from 'fs';
import path from 'path';
import { CHAPITRES, GLOSSAIRE, PARCOURS, PROFILS, VERSION } from './contenu.mjs';

const puppeteer = createRequire(process.cwd() + '/package.json')('puppeteer-core');
const sources = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(sources, '../../frontend/guide');
cpSync(path.join(sources, 'assets'), path.join(dir, 'assets'), { recursive: true });
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const FICHES = CHAPITRES.flatMap(c => c.fiches.map(f => ({ ...f, chap: c })));
const TITRES = Object.fromEntries(FICHES.map(f => [f.id, f.titre]));
for (const p of PARCOURS) TITRES[p.id] = `Commencer ici : ${PROFILS[p.profil][0]}`;
TITRES['ANX-01'] = 'Matrice des profils et des fiches';
TITRES['ANX-02'] = 'Glossaire';

const pastilles = l => l.map(k => `<span class="pastille ${PROFILS[k][1]}">${PROFILS[k][0]}</span>`).join('');
const lien = id => {
    if (!TITRES[id]) throw new Error(`Renvoi vers une fiche inconnue : ${id}`);
    return `<a href="#${id}"><b>${id}</b> ${TITRES[id]}</a>`;
};

function page({ id = '', chap, prec, suiv, corps, titreNav }) {
    const fil = [
        '<a href="#sommaire">⌂ Sommaire</a>',
        '<a href="#index">Index</a>',
        chap ? `<a href="#chap-${chap.id}">Chapitre : ${chap.titre}</a>` : ''
    ]
        .filter(Boolean)
        .join('<i>·</i>');
    const pas = [prec ? `<a href="#${prec}">◀ ${prec}</a>` : '', suiv ? `<a href="#${suiv}">${suiv} ▶</a>` : ''].join(
        ' '
    );
    return `<section class="page"${id ? ` id="${id}"` : ''}>
<nav class="haut"><span>${fil}</span><span class="pas">${pas}</span></nav>
<div class="corps">${corps}</div>
<nav class="bas"><span>Guide d’utilisation · SI-SAMU · v${VERSION}</span><span><a href="#sommaire">Sommaire</a> <i>·</i> <a href="#index">Index</a>${titreNav ? ` <i>·</i> ${titreNav}` : ''} <i>·</i> page @PAGE@</span></nav>
</section>`;
}

function fiche(f, i) {
    const img = `captures/${f.id}.jpg`;
    if (f.capture && !existsSync(path.join(dir, img))) throw new Error(`Capture absente : ${img}`);
    const corps = `
<div class="ident">${f.id}</div><h1>${f.titre}</h1>
<p class="meta">${pastilles(f.profils)}</p><p class="meta"><b>Où :</b> ${f.chemin}</p>
${f.avant ? `<div class="carte"><b>Avant de commencer.</b> ${f.avant}</div>` : ''}
<ol class="etapes">${f.etapes.map(e => `<li>${e}</li>`).join('')}</ol>
${f.tableau ? `<table>${f.tableau.map((l, n) => `<tr>${l.map(c => (n ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('')}</table>` : ''}
${f.capture ? `<figure><img src="${img}">${f.capture.reperes.length ? '<figcaption>Les repères rouges reprennent les numéros des étapes.</figcaption>' : ''}</figure>` : ''}
${f.resultat ? `<div class="carte ok"><b>Résultat attendu.</b> ${f.resultat}</div>` : ''}
${f.savoir ? `<div class="carte att"><b>À savoir</b><ul>${f.savoir.map(s => `<li>${s}</li>`).join('')}</ul></div>` : ''}
<p class="voir"><b>Voir aussi :</b> ${f.voir.map(lien).join(' <i>·</i> ')}</p>`;
    return page({ id: f.id, chap: f.chap, prec: FICHES[i - 1]?.id, suiv: FICHES[i + 1]?.id, corps });
}

const couverture = `<section class="couv">
<div class="logos"><img src="assets/logo-ans.png" alt="ANS"><img class="si" src="assets/logo-si-samu.png" alt="SI-SAMU"></div>
<div class="centre"><img src="assets/visuel-couverture.jpg" alt=""><div><h1>Guide d’utilisation<br>de l’outil de planification</h1><div class="sous">Par profil et par besoin</div></div></div>
<div class="meta">Version de l’outil : ${VERSION}<br>Captures réalisées sur une instance de démonstration (données fictives)<br><a href="#sommaire">Aller au sommaire →</a></div>
<div class="bandeau"></div></section>`;

const ligne = (ancre, gauche, droite = '') =>
    `<a class="ligne" href="#${ancre}"><span>${gauche}</span><span>${droite}</span></a>`;
const sommaire = page({
    id: 'sommaire',
    corps: `<h1>Sommaire</h1>
<h3>Comment utiliser ce guide</h3><p>Chaque fiche répond à un besoin et porte un identifiant (ex. <b>PLA-03</b>). En haut et en bas de chaque page : retour au sommaire, à l’index, au chapitre et fiches précédente / suivante.</p>
<h3>A. Démarrer</h3>${ligne('chap-dem', 'Se connecter, profils, repères', `${CHAPITRES[0].fiches.length} fiches`)}
<h3>B. Commencer ici, selon mon profil</h3>${PARCOURS.map(p => ligne(p.id, TITRES[p.id], p.id)).join('')}
<h3>C. Par fonctionnalité</h3>${CHAPITRES.filter(c => c.partie === 'C')
        .map(c => ligne(`chap-${c.id}`, c.titre, `${c.fiches.length} fiche${c.fiches.length > 1 ? 's' : ''}`))
        .join('')}
<h3>D. Annexes</h3>${ligne('index', 'Index des fiches', '')}${ligne('ANX-01', TITRES['ANX-01'], 'ANX-01')}${ligne('ANX-02', TITRES['ANX-02'], 'ANX-02')}`
});

const chapitre = c =>
    page({
        id: `chap-${c.id}`,
        corps: `<div class="chap"><div class="k">Chapitre ${c.code}</div><h1>${c.titre}</h1><p>${c.intro}</p>
${c.fiches.map(f => ligne(f.id, `<b>${f.id}</b> &nbsp;${f.titre}`, f.profils.join(' '))).join('')}
<p class="leg">SA super administrateur · A administrateur · E expert métier · U utilisateur · R RH</p></div>`
    });

const parcours = (p, i) =>
    page({
        id: p.id,
        prec: PARCOURS[i - 1]?.id,
        suiv: PARCOURS[i + 1]?.id,
        corps: `<div class="ident">${p.id}</div><h1>${TITRES[p.id]}</h1><p class="meta">${pastilles([p.profil])}</p>
<p><b>Ce que vous voyez :</b> ${p.voit}.</p><h3>Vos fiches clés</h3>${p.cles.map(id => ligne(id, `<b>${id}</b> &nbsp;${TITRES[id]}`, '→')).join('')}
<h3>Pour débuter</h3>${['DEM-01', 'DEM-02', 'DEM-03'].map(id => ligne(id, `<b>${id}</b> &nbsp;${TITRES[id]}`, '→')).join('')}`
    });

const matrice = page({
    id: 'ANX-01',
    suiv: 'ANX-02',
    corps: `<div class="ident">ANX-01</div><h1>${TITRES['ANX-01']}</h1><table class="matrice"><tr><th>Fiche</th>${Object.keys(
        PROFILS
    )
        .map(k => `<th>${k}</th>`)
        .join('')}</tr>
${FICHES.map(
    f =>
        `<tr><td>${lien(f.id)}</td>${Object.keys(PROFILS)
            .map(k => `<td>${f.profils.includes(k) ? '●' : ''}</td>`)
            .join('')}</tr>`
).join('')}</table>
<p class="leg">SA super administrateur · A administrateur · E expert métier · U utilisateur · R RH</p>`
});
const glossaire = page({
    id: 'ANX-02',
    prec: 'ANX-01',
    corps: `<div class="ident">ANX-02</div><h1>Glossaire</h1><table>${GLOSSAIRE.map(([t, d]) => `<tr><td><b>${t}</b></td><td>${d}</td></tr>`).join('')}</table>`
});
const tries = [...FICHES].sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
const index = page({
    id: 'index',
    corps: `<h1>Index alphabétique des fiches</h1><div class="index">${tries.map(f => ligne(f.id, f.titre, f.id)).join('')}</div>`
});

const corps = [couverture, sommaire];
const dem = CHAPITRES[0];
corps.push(
    chapitre(dem),
    ...FICHES.filter(f => f.chap === dem).map(f =>
        fiche(
            f,
            FICHES.findIndex(x => x.id === f.id)
        )
    )
);
corps.push(...PARCOURS.map(parcours));
for (const c of CHAPITRES.slice(1))
    corps.push(
        chapitre(c),
        ...FICHES.filter(f => f.chap === c).map(f =>
            fiche(
                f,
                FICHES.findIndex(x => x.id === f.id)
            )
        )
    );
corps.push(index, matrice, glossaire);

const css = `@page{size:A4;margin:0}
:root{--mag:#D00B53;--bleu:#3D599F;--bleu2:#4171B1;--gris:#6F7072;--clair:#EEF2F9}
*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#222;font-size:10pt;line-height:1.4;margin:0}
a{color:var(--bleu2);text-decoration:none}i{font-style:normal;color:#aaa;margin:0 1mm}
h1{color:var(--bleu);font-size:18pt;margin:0 0 3mm;border-bottom:3px solid var(--mag);padding-bottom:2mm}
h3{color:var(--mag);font-size:11pt;margin:5mm 0 1.5mm}
.page,.couv{width:210mm;height:297mm;position:relative;overflow:hidden;page-break-after:always}
.page{padding:0 16mm}
nav{position:absolute;left:16mm;right:16mm;display:flex;justify-content:space-between;font-size:8.5pt;color:var(--gris)}
nav.haut{top:8mm;border-bottom:1px solid #c8d0e0;padding-bottom:2mm}nav.bas{bottom:7mm;border-top:1px solid #c8d0e0;padding-top:2mm}
nav .pas a{margin-left:4mm;font-weight:bold}
.corps{position:absolute;top:19mm;left:16mm;right:16mm}
.ident{color:var(--mag);font-weight:bold;font-size:11pt}
.meta{margin:1.5mm 0}
.pastille{display:inline-block;border-radius:10px;padding:.4mm 3mm;font-size:8.5pt;font-weight:bold;color:#fff;background:var(--gris);margin-right:2mm}
.adm{background:var(--bleu)}.sadm{background:var(--mag)}.exp{background:#1F8A70}.usr{background:#B26B00}.rh{background:#7A4EAB}
.carte{background:var(--clair);border-left:4px solid var(--bleu2);padding:2mm 4mm;margin:2.5mm 0;border-radius:0 4px 4px 0}
.carte.att{border-color:var(--mag);background:#FDEFF4}.carte.ok{border-color:#1F8A70;background:#EAF6F2}
ul{margin:1mm 0 0;padding-left:5mm}
ol.etapes{list-style:none;counter-reset:e;padding:0;margin:3mm 0}
ol.etapes li{counter-increment:e;position:relative;padding-left:9mm;margin:2mm 0;min-height:6mm}
ol.etapes li::before{content:counter(e);position:absolute;left:0;top:-.3mm;width:6mm;height:6mm;border-radius:50%;background:var(--mag);color:#fff;font-weight:bold;font-size:9pt;display:flex;align-items:center;justify-content:center}
figure{margin:2mm 0}figure img{display:block;width:100%;border:1px solid #c8d0e0;border-radius:4px}
figcaption{font-size:8pt;color:var(--gris);margin-top:1mm}
.voir{border-top:1px dotted #bbb;padding-top:2mm;font-size:9pt}
table{border-collapse:collapse;width:100%;margin:2mm 0}td,th{border:1px solid #c8d0e0;padding:1.5mm 2.5mm;text-align:left;vertical-align:top}th{background:var(--bleu);color:#fff}
.matrice{font-size:8pt}.matrice td,.matrice th{padding:.35mm 2mm}.matrice td+td{text-align:center;width:9mm;color:var(--mag)}
.ligne{display:flex;justify-content:space-between;gap:4mm;color:#222;padding:1.2mm 0;border-bottom:1px dotted #bbb}.ligne span:last-child{color:var(--gris);white-space:nowrap}
.index{columns:2;column-gap:8mm;font-size:8.5pt}.index .ligne{break-inside:avoid}
.chap{border-left:6px solid var(--mag);padding-left:8mm;margin-top:25mm}.chap .k{color:var(--mag);font-weight:bold;font-size:13pt}.chap h1{border:0;font-size:26pt}.chap p{margin-bottom:8mm}
.leg{font-size:8pt;color:var(--gris)}
.couv{padding:14mm 16mm}.couv .logos{display:flex;justify-content:space-between;align-items:center}.couv .logos img{height:20mm}.couv .logos .si{height:16mm}
.couv .centre{display:flex;align-items:center;gap:14mm;margin-top:38mm}.couv .centre img{width:70mm}
.couv h1{border:0;font-size:28pt;line-height:1.15;margin:0}.couv .sous{color:var(--mag);font-size:16pt;font-weight:bold;margin-top:6mm}
.couv .meta{position:absolute;left:16mm;bottom:24mm;color:var(--gris)}
.bandeau{position:absolute;left:0;right:0;bottom:14mm;height:6mm;background:linear-gradient(90deg,var(--bleu2) 0 50%,var(--mag) 50% 100%)}
.telecharger{display:none}
@media screen{body{background:#e9edf4;zoom:1}.page,.couv{margin:6mm auto;background:#fff;box-shadow:0 1px 8px #0003}
.telecharger{display:block;position:fixed;right:16px;bottom:16px;z-index:10;background:var(--mag);color:#fff;font-weight:bold;padding:10px 18px;border-radius:22px;box-shadow:0 2px 8px #0005}}`;

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Guide d’utilisation — outil de planification ${VERSION}</title><style>${css}</style></head><body>${corps.map((bloc, i) => bloc.replace('@PAGE@', i + 1)).join('\n')}</body></html>`;
// Version consultée à l'écran : téléchargement du PDF toujours à portée (masqué à l'impression)
const telecharger = '<a class="telecharger" href="guide-utilisation.pdf" download>⬇ Télécharger le PDF</a>';
writeFileSync(path.join(dir, 'index.html'), html.replace('<body>', `<body>${telecharger}`));

const br = await puppeteer.launch({ executablePath: chrome, headless: true });
const p = await br.newPage();
await p.setViewport({ width: 794, height: 1123 });
await p.goto(pathToFileURL(path.join(dir, 'index.html')).href, { waitUntil: 'networkidle0' });
// Contrôles : aucun contenu ne déborde de sa page, tous les liens ont une cible
const defauts = await p.evaluate(() => {
    const d = [];
    for (const s of document.querySelectorAll('.page')) {
        const bas = s.querySelector('.corps').getBoundingClientRect().bottom,
            limite = s.querySelector('nav.bas').getBoundingClientRect().top;
        if (bas > limite) d.push(`déborde : ${s.id} de ${Math.round(bas - limite)} px`);
    }
    for (const a of document.querySelectorAll('a[href^="#"]'))
        if (!document.getElementById(a.getAttribute('href').slice(1))) d.push(`lien mort : ${a.getAttribute('href')}`);
    return d;
});
await p.pdf({
    path: path.join(dir, 'guide-utilisation.pdf'),
    printBackground: true,
    preferCSSPageSize: true,
    outline: true,
    tagged: true
});
await br.close();
console.log(`${corps.length} pages, ${FICHES.length} fiches`);
console.log(defauts.length ? [...new Set(defauts)].join('\n') : 'Aucun débordement, aucun lien mort');
process.exit(0);
