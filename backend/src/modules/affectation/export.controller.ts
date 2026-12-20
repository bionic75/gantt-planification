// Export du planning des déploiements (PDF, PowerPoint), modèle PowerPoint et modèle de nom des fichiers
import { logUserAction } from '../../services/action-log.ts';
import { deleteSettings, getSetting, setSetting } from '../../services/settings.ts';
import {
    AFF_NAME_DEFAULT,
    AFF_NAME_KEY,
    AFF_TPL_KEY,
    affExportParams,
    affExportWithTemplate,
    affPptxToPdf,
    affRenderPages,
    affTplLoad,
    affTplMeta,
    affTplPreview,
    affTplRecord
} from './export.service.ts';

import type { Request, Response } from 'express';

// ---------- Modèle PowerPoint ----------

export async function getTemplate(req: Request, res: Response) {
    res.json(affTplMeta(await affTplLoad()));
}

export async function templatePreview(req: Request, res: Response) {
    const t = await affTplLoad();
    if (!t) return res.json({ exists: false });
    if (!t.preview) t.preview = await affTplPreview(t);
    res.json({ exists: true, ...t.preview });
}

/** Import du modèle (.pptx en base64) : analysé (diapositive de base, zone libre) puis enregistré */
export async function saveTemplate(req: Request, res: Response) {
    const rec = await affTplRecord(req.body, req.session?.username ?? null);
    await setSetting(AFF_TPL_KEY, JSON.stringify(rec));
    logUserAction(req, "Import du modèle PowerPoint d'export du planning", { name: rec.name, size: rec.size });
    res.json(affTplMeta(rec));
}

export async function deleteTemplate(req: Request, res: Response) {
    await deleteSettings([AFF_TPL_KEY]);
    logUserAction(req, "Suppression du modèle PowerPoint d'export du planning", {});
    res.json({ exists: false });
}

// ---------- Modèle de nom des fichiers exportés ----------

export async function getNameConfig(req: Request, res: Response) {
    res.json({ pattern: (await getSetting(AFF_NAME_KEY)) || AFF_NAME_DEFAULT, defaultPattern: AFF_NAME_DEFAULT });
}

export async function saveNameConfig(req: Request, res: Response) {
    const pattern = String((req.body || {}).pattern || '')
        .trim()
        .slice(0, 150);
    if (pattern) await setSetting(AFF_NAME_KEY, pattern);
    else await deleteSettings([AFF_NAME_KEY]);
    logUserAction(req, 'Modèle de nom des fichiers exportés du planning', { pattern: pattern || '(défaut)' });
    res.json({ pattern: pattern || AFF_NAME_DEFAULT, defaultPattern: AFF_NAME_DEFAULT });
}

// ---------- Exports ----------

const useTemplate = (req: Request) => !!(req.body && req.body.tpl && req.body.tpl.use);

/** PDF : rendu des pages, ou modèle PowerPoint converti par LibreOffice */
export async function exportPdf(req: Request, res: Response) {
    const x = affExportParams(req);
    const pdf = useTemplate(req)
        ? await affPptxToPdf((await affExportWithTemplate(req, x)).buf)
        : await affRenderPages(x.html, x.wPx, x.hPx, 'pdf', x.wMm, x.hMm);
    logUserAction(req, 'Export PDF du planning des déploiements', { modele: useTemplate(req) });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${x.name}.pdf"`);
    res.send(Buffer.from(pdf as any));
}

/** PowerPoint d'après les pages rendues en images (une diapositive par page), sans modèle */
async function pptxDepuisImages(x: ReturnType<typeof affExportParams>) {
    const shots = (await affRenderPages(x.html, x.wPx, x.hPx, 'pptx', x.wMm, x.hMm)) as string[];
    // Export par défaut : la classe (types du paquet lus comme un module CommonJS)
    const { default: PptxGenJS } = (await import('pptxgenjs')) as any;
    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: 'PAGE', width: x.wMm / 25.4, height: x.hMm / 25.4 });
    pptx.layout = 'PAGE';
    pptx.title = 'Planning des déploiements';
    for (const b64 of shots) {
        pptx.addSlide().addImage({ data: 'image/png;base64,' + b64, x: 0, y: 0, w: x.wMm / 25.4, h: x.hMm / 25.4 });
    }
    return { buf: (await pptx.write({ outputType: 'nodebuffer' })) as Buffer, pages: shots.length };
}

/** PowerPoint : pages insérées dans le modèle, ou une diapositive (image) par page */
export async function exportPptx(req: Request, res: Response) {
    const x = affExportParams(req);
    const { buf, pages } = useTemplate(req) ? await affExportWithTemplate(req, x) : await pptxDepuisImages(x);
    logUserAction(req, 'Export PowerPoint du planning des déploiements', { pages, modele: useTemplate(req) });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    res.setHeader('Content-Disposition', `attachment; filename="${x.name}.pptx"`);
    res.send(Buffer.from(buf as any));
}

/** Les deux fichiers d'une même mise en page (sauvegarde de la Roadmap) : le PDF du modèle vient du PowerPoint produit */
export async function produireExports(req: Request) {
    const x = affExportParams(req);
    if (useTemplate(req)) {
        const { buf, pages } = await affExportWithTemplate(req, x);
        return { pdf: Buffer.from((await affPptxToPdf(buf)) as any), pptx: Buffer.from(buf as any), pages };
    }
    const pdf = (await affRenderPages(x.html, x.wPx, x.hPx, 'pdf', x.wMm, x.hMm)) as any;
    const { buf, pages } = await pptxDepuisImages(x);
    return { pdf: Buffer.from(pdf), pptx: Buffer.from(buf as any), pages };
}
