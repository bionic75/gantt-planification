/* global document, getComputedStyle */
// Photographie chaque écran du guide sur l'instance de démonstration (voir seed-demo.mjs).
// Usage, depuis la racine du dépôt : node docs/documentation-produit/captures.mjs [ID…]
// Le serveur de démonstration a besoin de PUPPETEER_EXECUTABLE_PATH (Chrome du poste) pour les PDF de CRA.
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';
import path from 'path';
import { CHAPITRES } from './contenu.mjs';
import { BASE, COMPTES, MDP } from './seed-demo.mjs';

const puppeteer = createRequire(process.cwd() + '/package.json')('puppeteer-core');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/guide/captures');
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const pause = ms => new Promise(r => setTimeout(r, ms));

// « text:libellé » : premier élément visible dont le texte commence par le libellé (le plus petit élément) ;
// « css >> n » : n-ième élément visible
function chercher(sel) {
    const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const norm = s =>
        s
            .replace(/[’']/g, "'")
            .replace(/[▶▼＋+]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    if (sel.startsWith('text:')) {
        const t = norm(sel.slice(5));
        const c = [...document.querySelectorAll('button,a,summary,label,th,td,h2,h3,h4,span,div,option')].filter(
            e => vis(e) && e.tagName !== 'OPTION' && norm(e.textContent).startsWith(t)
        );
        return c.sort((a, b) => a.textContent.length - b.textContent.length)[0] || null;
    }
    const [css, n] = sel.split(' >> ');
    return [...document.querySelectorAll(css)].filter(vis)[Number(n || 0)] || null;
}
const trouver = async (p, sel) => (await p.evaluateHandle(chercher, sel)).asElement();

mkdirSync(dir, { recursive: true });
const br = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1.5 }
});
const manques = [];
const seulement = process.argv.slice(2);

async function ouvrir(qui) {
    const ctx = await br.createBrowserContext();
    const p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: 'load' });
    await p.waitForSelector('#loginUsername');
    if (qui !== 'aucun') {
        await p.type('#loginUsername', COMPTES[qui]);
        await p.type('#loginPassword', MDP);
        await p.keyboard.press('Enter');
        await pause(3000);
    }
    return { ctx, p };
}

for (const chap of CHAPITRES)
    for (const f of chap.fiches) {
        const c = f.capture;
        if (!c || (seulement.length && !seulement.includes(f.id))) continue;
        const { ctx, p } = await ouvrir(c.par || 'admin');
        for (const [action, arg] of c.go || []) {
            if (action === 'wait') await pause(arg);
            else if (action === 'app') {
                await (await trouver(p, '#appSwitcherBtn')).click();
                await pause(400);
                await p.evaluate(
                    t =>
                        [...document.querySelectorAll('#appSwitcherDropdown > div')]
                            .find(d => d.textContent.includes(t))
                            ?.click(),
                    arg
                );
                await pause(3000);
            } else {
                const el = await trouver(p, arg);
                if (!el) {
                    manques.push(`${f.id} action ${arg}`);
                    continue;
                }
                if (action === 'scroll') await el.evaluate(e => e.scrollIntoView({ block: 'center' }));
                else await el.evaluate(e => e.click());
                await pause(1500);
            }
        }
        await pause(800);
        let n = 0;
        for (const sel of c.reperes) {
            n++;
            const el = await trouver(p, sel);
            if (!el) {
                manques.push(`${f.id} repère ${n} ${sel}`);
                continue;
            }
            await el.evaluate((e, n) => {
                const r = e.getBoundingClientRect();
                const cadre = document.createElement('div');
                cadre.style.cssText = `position:fixed;left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 2}px;height:${r.height + 2}px;border:3px solid #D00B53;border-radius:6px;z-index:2147483646;pointer-events:none`;
                const puce = document.createElement('div');
                puce.textContent = n;
                puce.style.cssText = `position:fixed;left:${Math.max(2, r.left - 16)}px;top:${Math.max(2, r.top - 16)}px;width:30px;height:30px;border-radius:50%;background:#D00B53;color:#fff;font:bold 18px Arial;display:flex;align-items:center;justify-content:center;z-index:2147483647;pointer-events:none;box-shadow:0 1px 4px #0006`;
                document.body.append(cadre, puce);
            }, n);
        }
        await p.screenshot({ path: path.join(dir, `${f.id}.jpg`), type: 'jpeg', quality: 80 });
        console.log(f.id);
        await ctx.close();
    }
await br.close();
console.log(manques.length ? 'Introuvables :\n' + manques.join('\n') : 'Tous les éléments trouvés');
process.exit(0);
