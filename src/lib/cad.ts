export type Pt = [number, number];
export type Poly = Pt[];

export type Preset = { id: string; group: string; label: string; w: number; h: number; stair?: boolean };

export const PRESETS: Preset[] = [
  { id: "t1", group: "Formats de tôle", label: "Tôle standard 1000 × 2000", w: 1000, h: 2000 },
  { id: "t2", group: "Formats de tôle", label: "Tôle moyenne 1250 × 2500", w: 1250, h: 2500 },
  { id: "t3", group: "Formats de tôle", label: "Grande tôle 1500 × 3000", w: 1500, h: 3000 },
  { id: "p1", group: "Portes & portails", label: "Porte simple 900 × 2100", w: 900, h: 2100 },
  { id: "p2", group: "Portes & portails", label: "Portail 1 battant 1500 × 2200", w: 1500, h: 2200 },
  { id: "p3", group: "Portes & portails", label: "Portail 2 battants (1 vantail) 1800 × 2200", w: 1800, h: 2200 },
  { id: "f1", group: "Fenêtres & grilles", label: "Fenêtre 1200 × 1200", w: 1200, h: 1200 },
  { id: "f2", group: "Fenêtres & grilles", label: "Imposte / Soupirail 1000 × 500", w: 1000, h: 500 },
  { id: "g1", group: "Garde-corps & balcons", label: "Garde-corps / Escalier 1200 × 1000", w: 1200, h: 1000, stair: true },
];

export const THICKNESSES = [1.5, 2, 3, 4, 5] as const;
export const STEEL_DENSITY = 7.85; // kg/dm³

export function polyArea(pts: Poly): number {
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area += (pts[j]![0] + pts[i]![0]) * (pts[j]![1] - pts[i]![1]);
  }
  return Math.abs(area / 2);
}

export function polyPerimeter(pts: Poly): number {
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i]!, p2 = pts[(i + 1) % pts.length]!;
    len += Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  }
  return len;
}

/** Test point dans polygone (Ray-Casting) pour détecter les îlots flottants. */
function pointInPoly(pt: Pt, poly: Poly): boolean {
  let inside = false;
  const [x, y] = pt;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export type LayoutOpts = {
  w: number; h: number; margin: number; mode: "fit" | "tile"; tileW: number; angleDeg: number;
};

export type Layout = {
  outer: Poly;
  inner: Poly;
  cuts: Poly[];
  floatingIndices: number[];
  scale: number;
  cols: number;
  rows: number;
  totalH: number;
  rise: number;
  motifW: number;
  motifH: number;
  cutLengthMeters: number;
  cutoutAreaM2: number;
};

export function computeLayout(polys: Poly[], srcW: number, srcH: number, o: LayoutOpts): Layout {
  const t = Math.tan((Math.max(0, Math.min(60, o.angleDeg)) * Math.PI) / 180);
  const rise = o.w * t;
  const shear = ([x, y]: Pt): Pt => [x, y + (o.w - x) * t];
  const iw = Math.max(0, o.w - 2 * o.margin);
  const ih = Math.max(0, o.h - 2 * o.margin);
  let scale = 1, cols = 1, rows = 1;
  const cuts: Poly[] = [];

  if (srcW > 0 && srcH > 0 && iw > 0 && ih > 0) {
    if (o.mode === "fit") scale = Math.min(iw / srcW, ih / srcH);
    else {
      scale = Math.min(o.tileW, iw) / srcW;
      cols = Math.max(1, Math.floor(iw / (srcW * scale) + 1e-9));
      rows = Math.max(1, Math.floor(ih / (srcH * scale) + 1e-9));
      if (srcH * scale > ih) {
        scale = ih / srcH;
        cols = Math.max(1, Math.floor(iw / (srcW * scale)));
        rows = 1;
      }
    }
    const tw = srcW * scale, th = srcH * scale;
    const ox = o.margin + (iw - tw * cols) / 2;
    const oy = o.margin + (ih - th * rows) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (const p of polys) {
          cuts.push(p.map(([x, y]) => shear([ox + c * tw + x * scale, oy + r * th + y * scale])));
        }
      }
    }
  }

  const rect = (x0: number, y0: number, x1: number, y1: number): Poly =>
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => shear(p as Pt));

  const outer = rect(0, 0, o.w, o.h);
  const inner = rect(o.margin, o.margin, o.w - o.margin, o.h - o.margin);

  let totalCutMm = polyPerimeter(outer);
  let totalCutAreaMm2 = 0;
  for (const c of cuts) {
    totalCutMm += polyPerimeter(c);
    totalCutAreaMm2 += polyArea(c);
  }

  const floatingIndices: number[] = [];
  if (cuts.length <= 450) {
    const areas = cuts.map(polyArea);
    for (let i = 0; i < cuts.length; i++) {
      const sample = cuts[i]![0];
      if (!sample) continue;
      for (let j = 0; j < cuts.length; j++) {
        if (i !== j && areas[j]! > areas[i]! * 1.15) {
          if (pointInPoly(sample, cuts[j]!)) {
            floatingIndices.push(i);
            break;
          }
        }
      }
    }
  }

  return {
    outer,
    inner,
    cuts,
    floatingIndices,
    scale,
    cols,
    rows,
    totalH: o.h + rise,
    rise,
    motifW: srcW * scale,
    motifH: srcH * scale,
    cutLengthMeters: totalCutMm / 1000,
    cutoutAreaM2: totalCutAreaMm2 / 1e6,
  };
}

export function sheetStats(w: number, h: number, t: number, cutoutAreaM2 = 0) {
  const grossArea = (w * h) / 1e6;
  const netArea = Math.max(0, grossArea - cutoutAreaM2);
  return {
    grossArea,
    netArea,
    grossWeight: grossArea * t * STEEL_DENSITY,
    netWeight: netArea * t * STEEL_DENSITY,
  };
}

function smoothClosedPoly(pts: Poly): Poly {
  const n = pts.length;
  if (n < 6) return pts;
  const out: Poly = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
    const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const cosA = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (cosA > -0.25) out.push(p1);
    else out.push([0.2 * p0[0] + 0.6 * p1[0] + 0.2 * p2[0], 0.2 * p0[1] + 0.6 * p1[1] + 0.2 * p2[1]]);
  }
  return out;
}

export function tracedataToPolys(td: any): Poly[] {
  const out: Poly[] = [];
  const targetBright = td.palette.some((c: any) => c && 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 128);

  td.layers.forEach((layer: any[], i: number) => {
    const c = td.palette[i];
    if (!c) return;
    const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    if (targetBright ? lum <= 128 : lum > 128) return;

    for (const path of layer) {
      const pts: Poly = [];
      for (const s of path.segments) {
        if (pts.length === 0) pts.push([s.x1, s.y1]);
        if (s.type === "Q") {
          const steps = 16;
          for (let step = 1; step <= steps; step++) {
            const k = step / steps;
            const a = (1 - k) ** 2, b = 2 * (1 - k) * k, d = k * k;
            pts.push([a * s.x1 + b * s.x2 + d * s.x3, a * s.y1 + b * s.y2 + d * s.y3]);
          }
        } else pts.push([s.x2, s.y2]);
      }
      if (pts.length > 2 && Math.hypot(pts[0]![0] - pts[pts.length - 1]![0], pts[0]![1] - pts[pts.length - 1]![1]) < 0.01) {
        pts.pop();
      }
      if (pts.length > 3 && polyArea(pts) > 4) {
        let smoothed = pts;
        for (let pass = 0; pass < 5; pass++) smoothed = smoothClosedPoly(smoothed);
        out.push(smoothed);
      }
    }
  });
  return out;
}

/** Générateur de texte pochoir avec ponts automatiques pour enseignes / portails. */
export function generateStencilTextPolys(text: string, stencilBridge = true): { polys: Poly[]; w: number; h: number } {
  const clean = text.trim() || "AHT DESIGN";
  const c = document.createElement("canvas");
  const fontSize = 160;
  const ctx = c.getContext("2d")!;
  ctx.font = `900 ${fontSize}px sans-serif`;
  const m = ctx.measureText(clean);
  const w = Math.ceil(m.width + fontSize * 0.8);
  const h = Math.ceil(fontSize * 1.5);
  c.width = w; c.height = h;

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#000";
  ctx.font = `900 ${fontSize}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(clean, w / 2, h / 2);

  if (stencilBridge) {
    ctx.fillStyle = "#fff";
    const bridgeW = Math.round(fontSize * 0.055);
    const step = Math.round(fontSize * 0.54);
    for (let x = step; x < w; x += step) {
      ctx.fillRect(x - bridgeW / 2, 0, bridgeW, h);
    }
  }

  const img = ctx.getImageData(0, 0, w, h).data;
  const isBlack = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && img[(y * w + x) * 4]! < 128;
  const visited = new Uint8Array(w * h);
  const polys: Poly[] = [];
  const dirs: Pt[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (isBlack(x, y) && !isBlack(x - 1, y) && !visited[y * w + x]) {
        const contour: Poly = [];
        let cx0 = x, cy0 = y, dir = 0, guard = 0;
        do {
          visited[cy0 * w + cx0] = 1;
          contour.push([cx0, cy0]);
          let found = false;
          for (let i = 0; i < 8; i++) {
            const nd = (dir + 6 + i) % 8;
            const nx = cx0 + dirs[nd]![0]!, ny = cy0 + dirs[nd]![1]!;
            if (isBlack(nx, ny)) { cx0 = nx; cy0 = ny; dir = nd; found = true; break; }
          }
          if (!found) break;
          guard++;
        } while ((cx0 !== x || cy0 !== y) && guard < 20000);

        if (contour.length > 12) {
          const reduced: Poly = [];
          const stride = Math.max(1, Math.floor(contour.length / 220));
          for (let k = 0; k < contour.length; k += stride) reduced.push(contour[k]!);
          if (reduced.length > 3 && polyArea(reduced) > 12) polys.push(reduced);
        }
      }
    }
  }
  return { polys, w, h };
}

export type LibraryMotifId =
  | "rosette"
  | "moucharabieh"
  | "arche"
  | "arbre_vie"
  | "palmier"
  | "feuillage"
  | "art_deco"
  | "vagues"
  | "nid_abeille"
  | "medaillon_porte";

export const LIBRARY_MOTIFS: { id: LibraryMotifId; label: string; category: string; desc: string }[] = [
  { id: "medaillon_porte", label: "Médaillon Central & Treillis (Porte)", category: "Portes & Portails", desc: "Rosace centrale entourée d'un maillage diamant" },
  { id: "arche", label: "Portail Arche Mauresque & Losanges", category: "Portes & Portails", desc: "Coupole ajourée et grille géométrique" },
  { id: "palmier", label: "Palmier Tropical & Rayons", category: "Portes & Portails", desc: "Grand panneau vertical avec palmes rayonnantes" },
  { id: "feuillage", label: "Feuillage Moderne / Claustra", category: "Portes & Portails", desc: "Feuilles stylisées avec nervures ajourées" },
  { id: "art_deco", label: "Art Déco Éventails & Arcs", category: "Portes & Portails", desc: "Éventails géométriques superposés" },
  { id: "arbre_vie", label: "Arbre de Vie Circulaire", category: "Médaillons & Rosaces", desc: "Branches et racines reliées au cadre" },
  { id: "rosette", label: "Rosace Solaire 3 Couronnes", category: "Médaillons & Rosaces", desc: "Étoile rayonnante symétrique" },
  { id: "moucharabieh", label: "Moucharabieh Étoiles 8 Branches", category: "Grilles & Garde-corps", desc: "Grille orientale traditionnelle" },
  { id: "vagues", label: "Ondes & Vagues Dynamiques", category: "Grilles & Garde-corps", desc: "Idéal balcon et garde-corps" },
  { id: "nid_abeille", label: "Alvéoles Nid d'Abeille", category: "Grilles & Garde-corps", desc: "Hexagones dégradés modernes" },
];

/** Bibliothèque de 10 modèles complets et rigides prêts pour la découpe laser/plasma. */
export function generateLibraryMotif(type: LibraryMotifId): {
