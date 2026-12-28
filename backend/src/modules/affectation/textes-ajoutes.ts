// Textes ajoutés par l'utilisateur sur les pages du planning (Roadmap) : contrôle des valeurs reçues et zones de texte
// PowerPoint, modifiables ensuite dans le fichier. Positions et largeur en fraction de la diapositive.

export interface TexteAjoute {
    /** Rang de la page (0 : première diapositive), null : toutes */
    page: number | null;
    x: number;
    y: number;
    w: number;
    texte: string;
    police: string;
    /** En points */
    taille: number;
    couleur: string;
    fond: string | null;
    gras: boolean;
    italique: boolean;
    alignement: 'left' | 'center' | 'right';
}

/** Polices présentes sur le serveur (équivalents Liberation) */
const POLICES = ['Arial', 'Times New Roman', 'Courier New', 'DejaVu Sans'];
const ALIGNEMENTS = { left: 'l', center: 'ctr', right: 'r' } as const;
const EMU_PAR_POINT = 12700;

const borne = (v: unknown, min: number, max: number, defaut: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut;
};
const couleur = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
const xml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Textes reçus, valeurs ramenées dans leurs limites ; les textes vides sont écartés */
export function lireTextes(recu: unknown): TexteAjoute[] {
    if (!Array.isArray(recu)) return [];
    return recu
        .slice(0, 50)
        .map((t: any) => ({
            page: Number.isInteger(t?.page) && t.page >= 0 ? (t.page as number) : null,
            x: borne(t?.x, 0, 1, 0),
            y: borne(t?.y, 0, 1, 0),
            w: borne(t?.w, 0.02, 1, 0.3),
            // Caractères de contrôle interdits en XML (retours à la ligne et tabulations gardés)
            texte: String(t?.texte ?? '')
                .replace(/\p{Cc}/gu, c => (c === '\n' || c === '\t' ? c : ''))
                .slice(0, 1000),
            police: POLICES.includes(t?.police) ? (t.police as string) : 'Arial',
            taille: Math.round(borne(t?.taille, 6, 96, 14)),
            couleur: couleur(t?.couleur) ?? '#000000',
            fond: couleur(t?.fond),
            gras: !!t?.gras,
            italique: !!t?.italique,
            alignement: (t?.alignement in ALIGNEMENTS ? t.alignement : 'left') as TexteAjoute['alignement']
        }))
        .filter(t => t.texte.trim());
}

/** Formes PowerPoint des textes d'une diapositive (rang à partir de 0), en unités EMU */
export function formesTextes(textes: TexteAjoute[], rang: number, largeur: number, hauteur: number): string {
    const plein = (c: string) => `<a:solidFill><a:srgbClr val="${c.slice(1).toUpperCase()}"/></a:solidFill>`;
    return textes
        .filter(t => t.page === null || t.page === rang)
        .map((t, i) => {
            const lignes = t.texte.split('\n');
            const h = Math.round((lignes.length * t.taille * 1.2 + 6) * EMU_PAR_POINT);
            const rPr = `lang="fr-FR" sz="${t.taille * 100}" b="${t.gras ? 1 : 0}" i="${t.italique ? 1 : 0}" dirty="0"`;
            const police = `<a:latin typeface="${t.police}"/><a:cs typeface="${t.police}"/>`;
            const paragraphes = lignes
                .map(
                    ligne =>
                        `<a:p><a:pPr algn="${ALIGNEMENTS[t.alignement]}"/><a:r><a:rPr ${rPr}>${plein(t.couleur)}${police}</a:rPr><a:t>${xml(ligne)}</a:t></a:r></a:p>`
                )
                .join('');
            return (
                `<p:sp><p:nvSpPr><p:cNvPr id="${1000 + i}" name="Texte ${i + 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
                `<p:spPr><a:xfrm><a:off x="${Math.round(t.x * largeur)}" y="${Math.round(t.y * hauteur)}"/>` +
                `<a:ext cx="${Math.round(t.w * largeur)}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
                `${t.fond ? plein(t.fond) : '<a:noFill/>'}</p:spPr>` +
                `<p:txBody><a:bodyPr wrap="square" lIns="76200" rIns="76200" tIns="38100" bIns="38100"><a:spAutoFit/></a:bodyPr>` +
                `<a:lstStyle/>${paragraphes}</p:txBody></p:sp>`
            );
        })
        .join('');
}
