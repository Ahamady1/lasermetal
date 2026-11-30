export type Pt = [number, number];
export type Poly = Pt[];

export type BridgeSegment = {
  id: string;
  p1: Pt;
  p2: Pt;
  widthMm: number;
};

export type Preset = {
  id: string;
  group: string;
  label: string;
  w: number;
  h: number;
  stair?: boolean;
  doubleLeaf?: boolean;
};

export const PRESETS: Preset[] = [
  { id: "t1", group: "Formats de tôle", label: "Tôle standard 1000 × 2000", w: 1000, h: 2000 },
  { id: "t2", group: "Formats de tôle", label: "Tôle moyenne 1250 × 2500", w: 1250, h: 2500 },
  { id: "t3", group: "Formats de tôle", label: "Grande tôle 1500 × 3000", w: 1500, h: 3000 },
  { id: "p1", group: "Portes & portails", label: "Porte simple 900 × 2100", w: 900, h: 2100 },
  { id: "p2", group: "Portes & portails", label: "Portail 1 battant 1500 × 2200", w: 1500, h: 2200 },
  { id: "p3", group: "Portes & portails", label: "Portail 2 battants (1 vantail) 1800 × 2200", w: 1800, h: 2200 },
  { id: "p4", group: "Portes & portails", label: "Grand Portail 2 battants symétriques 3600 × 2200", w: 3600, h: 2200, doubleLeaf: true },
  { id: "f1", group: "Fenêtres & grilles", label: "Fenêtre 1200 × 1200", w: 1200, h: 1200 },
  { id: "f2", group: "Fenêtres & grilles", label: "Imposte / Soupirail 1000 × 500", w: 1000, h: 500 },
  { id: "g1", group: "Garde-corps & balcons", label: "Garde-corps / Escalier 1200 × 1000", w: 1200, h: 1000, stair: true },
  { id: "g2", group: "Garde-corps & balcons", label: "Garde-corps Terrasse 1000 × 450 (1m × 45cm)", w: 1000, h: 450 },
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

/** Convertit un segment de pont en rectangle fermé prêt pour le DXF/SVG. */
export function bridgeToRectPoly(b: BridgeSegment): Poly {
  const dx = b.p2[0] - b.p1[0];
  const dy = b.p2[1] - b.p1[1];
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return [];
  const half = Math.max(1, b.widthMm / 2);
  const nx = (-dy / len) * half;
  const ny = (dx / len) * half;
  return [
    [b.p1[0] + nx, b.p1[1] + ny],
    [b.p2[0] + nx, b.p2[1] + ny],
    [b.p2[0] - nx, b.p2[1] - ny],
    [b.p1[0] - nx, b.p1[1] - ny],
  ];
}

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

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export type LayoutOpts = {
  w: number;
  h: number;
  margin: number;
  mode: "stretch" | "fit" | "tile";
  tileW: number;
  angleDeg: number;
  bridges?: BridgeSegment[];
};

export type Layout = {
  outer: Poly;
  inner: Poly;
  cuts: Poly[];
  bridgePolys: Poly[];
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
  let scaleX = 1, scaleY = 1, cols = 1, rows = 1;
  const cuts: Poly[] = [];

  if (srcW > 0 && srcH > 0 && iw > 0 && ih > 0) {
    if (o.mode === "stretch") {
      scaleX = iw / srcW;
      scaleY = ih / srcH;
    } else if (o.mode === "fit") {
      const s = Math.min(iw / srcW, ih / srcH);
      scaleX = s;
      scaleY = s;
    } else {
      const s = Math.min(o.tileW, iw) / srcW;
      cols = Math.max(1, Math.floor(iw / (srcW * s) + 1e-9));
      rows = Math.max(1, Math.floor(ih / (srcH * s) + 1e-9));
      const finalS = srcH * s > ih ? ih / srcH : s;
      if (srcH * s > ih) {
        cols = Math.max(1, Math.floor(iw / (srcW * finalS)));
        rows = 1;
      }
      scaleX = finalS;
      scaleY = finalS;
    }
    const tw = srcW * scaleX, th = srcH * scaleY;
    const ox = o.margin + (iw - tw * cols) / 2;
    const oy = o.margin + (ih - th * rows) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (const p of polys) {
          cuts.push(p.map(([x, y]) => shear([ox + c * tw + x * scaleX, oy + r * th + y * scaleY])));
        }
      }
    }
  }

  const bridgePolys: Poly[] = (o.bridges ?? [])
    .map((b) => {
      const rect = bridgeToRectPoly({
        ...b,
        p1: [b.p1[0] + o.margin, b.p1[1] + o.margin],
        p2: [b.p2[0] + o.margin, b.p2[1] + o.margin],
      });
      return rect.map(shear);
    })
    .filter((p) => p.length >= 3);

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
    const activeBridges = (o.bridges ?? []).map((b) => ({
      p1: shear([b.p1[0] + o.margin, b.p1[1] + o.margin]),
      p2: shear([b.p2[0] + o.margin, b.p2[1] + o.margin]),
      w: b.widthMm,
    }));

    for (let i = 0; i < cuts.length; i++) {
      const poly = cuts[i]!;
      const sample = poly[0];
      if (!sample) continue;
      for (let j = 0; j < cuts.length; j++) {
        if (i !== j && areas[j]! > areas[i]! * 1.15) {
          if (pointInPoly(sample, cuts[j]!)) {
            const secured = activeBridges.some((br) =>
              poly.some((pt) => distToSegment(pt, br.p1, br.p2) <= br.w + 8),
            );
            if (!secured) floatingIndices.push(i);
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
    bridgePolys,
    floatingIndices,
    scale: scaleX,
    cols,
    rows,
    totalH: o.h + rise,
    rise,
    motifW: srcW * scaleX,
    motifH: srcH * scaleY,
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
  | "medaillon_porte"
  | "sahel_bogolan"
  | "alhambra_imperial"
  | "baobab_sacre"
  | "dune_cinetique"
  | "astrolabe"
  | "mandala_lotus"
  | "kora_harmonie"
  | "zellige_labyrinthe"
  | "bambou_zen"
  | "vortex_fibonacci"
  | "grand_portail_royal"
  | "cordoue_12_pointes"
  | "fresque_savane"
  | "kufi_geometrique"
  | "cathedrale_ogives"
  | "parametrique_3d"
  | "balcon_etoiles_fracturees";

export const LIBRARY_MOTIFS: { id: LibraryMotifId; label: string; category: string; desc: string }[] = [
  { id: "grand_portail_royal", label: "★ Grand Portail Royal — Triple Rosace", category: "Haute Complexité / Prestige", desc: "3 médaillons rayonnants + dentelle géométrique haute densité" },
  { id: "cordoue_12_pointes", label: "★ Moucharabieh Cordoue 12 Pointes", category: "Haute Complexité / Prestige", desc: "Pavage islamique complexe rosaces 12 branches & étoiles" },
  { id: "fresque_savane", label: "★ Grande Fresque Savane & Baobabs", category: "Haute Complexité / Prestige", desc: "Scène panoramique complète pour portail prestige" },
  { id: "kufi_geometrique", label: "★ Labyrinthe Kufi Architectural", category: "Haute Complexité / Prestige", desc: "Entrelacs orthogonaux inspirés de l'art koufique" },
  { id: "cathedrale_ogives", label: "★ Vitrail Rosace & Triple Ogive", category: "Haute Complexité / Prestige", desc: "Architecture gothique lancéolée à 16 rayons" },
  { id: "parametrique_3d", label: "★ Paramétrique 3D — Vague Topographique", category: "Haute Complexité / Prestige", desc: "Effet relief 3D par modulation d'ouvertures" },

  { id: "medaillon_porte", label: "Médaillon Central & Treillis (Porte)", category: "Portes & Portails", desc: "Rosace centrale entourée d'un maillage diamant" },
  { id: "sahel_bogolan", label: "Sahel Royal — Bogolan & Cauris", category: "Portes & Portails", desc: "Design exclusif afro-contemporain chevrons et cauris" },
  { id: "alhambra_imperial", label: "Alhambra Impérial — Double Coupole", category: "Portes & Portails", desc: "Double arche brisée, rosace et colonnes ajourées" },
  { id: "baobab_sacre", label: "Baobab Sacré & Soleil Levant", category: "Portes & Portails", desc: "Tronc puissant, ramures et rayons solaires" },
  { id: "dune_cinetique", label: "Dune & Mirage — Rubans Optiques 3D", category: "Portes & Portails", desc: "Lames ondulantes créant un relief visuel" },
  { id: "arche", label: "Portail Arche Mauresque & Losanges", category: "Portes & Portails", desc: "Coupole ajourée et grille géométrique" },
  { id: "palmier", label: "Palmier Tropical & Rayons", category: "Portes & Portails", desc: "Grand panneau vertical avec palmes rayonnantes" },
  { id: "feuillage", label: "Feuillage Moderne / Claustra", category: "Portes & Portails", desc: "Feuilles stylisées avec nervures ajourées" },
  { id: "art_deco", label: "Art Déco Éventails & Arcs", category: "Portes & Portails", desc: "Éventails géométriques superposés" },

  { id: "astrolabe", label: "Constellation Astrolabe Céleste", category: "Médaillons & Rosaces", desc: "Cadran astronomique multi-anneaux et boussole" },
  { id: "mandala_lotus", label: "Mandala Lotus Sacré 16 Pétales", category: "Médaillons & Rosaces", desc: "Rosace florale complexe à 4 couronnes" },
  { id: "kora_harmonie", label: "Kora & Harmonie — Ondes Musicales", category: "Médaillons & Rosaces", desc: "Cordes rayonnantes et arcs vibratoires" },
  { id: "arbre_vie", label: "Arbre de Vie Circulaire", category: "Médaillons & Rosaces", desc: "Branches et racines reliées au cadre" },
  { id: "rosette", label: "Rosace Solaire 3 Couronnes", category: "Médaillons & Rosaces", desc: "Étoile rayonnante symétrique" },

  { id: "balcon_etoiles_fracturees", label: "★ Balcon Étoiles Fracturées (1000 × 450)", category: "Grilles & Garde-corps", desc: "Frise garde-corps 45cm × 1m à rosaces étoilées et toile géométrique" },
  { id: "zellige_labyrinthe", label: "Labyrinthe Zellige & Croix Berbères", category: "Grilles & Garde-corps", desc: "Pavage géométrique haute densité" },
  { id: "bambou_zen", label: "Bambou Zen & Tiges Entrecroisées", category: "Grilles & Garde-corps", desc: "Cannes segmentées et feuillage léger" },
  { id: "vortex_fibonacci", label: "Vortex Géométrique / Spirale", category: "Grilles & Garde-corps", desc: "Tourbillon de facettes triangulaires" },
  { id: "moucharabieh", label: "Moucharabieh Étoiles 8 Branches", category: "Grilles & Garde-corps", desc: "Grille orientale traditionnelle" },
  { id: "vagues", label: "Ondes & Vagues Dynamiques", category: "Grilles & Garde-corps", desc: "Idéal balcon et garde-corps" },
  { id: "nid_abeille", label: "Alvéoles Nid d'Abeille", category: "Grilles & Garde-corps", desc: "Hexagones dégradés modernes" },
];

export function generateLibraryMotif(type: LibraryMotifId): { polys: Poly[]; w: number; h: number } {
  const polys: Poly[] = [];

  if (type === "balcon_etoiles_fracturees") {
    const w = 1000, h = 450;
    const hubs: Pt[] = [
      [115, 225],
      [307, 225],
      [500, 225],
      [693, 225],
      [885, 225],
    ];
    const halfSpacing = 96;
    const marginY = 24;
    const maxY = h - marginY;

    hubs.forEach(([hx, hy], idx) => {
      const rays = idx % 2 === 1 ? 10 : 8;
      const rot = idx % 2 === 1 ? Math.PI / 10 : Math.PI / 8;
      const rIn = 34;
      const rMid = 96;

      for (let k = 0; k < rays; k++) {
        const a0 = rot + (k / rays) * Math.PI * 2 + 0.055;
        const a1 = rot + ((k + 1) / rays) * Math.PI * 2 - 0.055;
        if (a1 <= a0) continue;

        // 1. Anneau intérieur autour du moyeu plein
        polys.push([
          [hx + Math.cos(a0) * rIn, hy + Math.sin(a0) * rIn],
          [hx + Math.cos(a0) * rMid, hy + Math.sin(a0) * rMid],
          [hx + Math.cos(a1) * rMid, hy + Math.sin(a1) * rMid],
          [hx + Math.cos(a1) * rIn, hy + Math.sin(a1) * rIn],
        ]);

        // 2. Cellule externe prolongée jusqu'au bord de la cellule (toile d'araignée)
        const clampToCell = (ang: number): Pt => {
          const dx = Math.cos(ang);
          const dy = Math.sin(ang);
          const tx = dx > 0 ? halfSpacing / dx : dx < 0 ? -halfSpacing / dx : 9999;
          const ty = dy > 0 ? (maxY - hy) / dy : dy < 0 ? (marginY - hy) / dy : 9999;
          const t = Math.min(tx, ty, 205);
          return [hx + dx * t, hy + dy * t];
        };

        const pOut0 = clampToCell(a0);
        const pOut1 = clampToCell(a1);
        const pIn0: Pt = [hx + Math.cos(a0) * (rMid + 14), hy + Math.sin(a0) * (rMid + 14)];
        const pIn1: Pt = [hx + Math.cos(a1) * (rMid + 14), hy + Math.sin(a1) * (rMid + 14)];

        if (Math.hypot(pOut0[0] - pIn0[0], pOut0[1] - pIn0[1]) > 14) {
          polys.push([pIn0, pOut0, pOut1, pIn1]);
        }
      }
    });

    return { polys, w, h };
  }
      polys.push(core);

      for (let k = 0; k < sides; k++) {
        const a0 = rotOffset + (k / sides) * Math.PI * 2 + 0.08;
        const a1 = rotOffset + ((k + 1) / sides) * Math.PI * 2 - 0.08;
        polys.push([
          [hx + Math.cos(a0) * (rCore + 14), hy + Math.sin(a0) * (rCore + 14)],
          [hx + Math.cos(a0) * rMid, hy + Math.sin(a0) * rMid],
          [hx + Math.cos(a1) * rMid, hy + Math.sin(a1) * rMid],
          [hx + Math.cos(a1) * (rCore + 14), hy + Math.sin(a1) * (rCore + 14)],
        ]);
        const am = (a0 + a1) / 2;
        polys.push([
          [hx + Math.cos(a0) * (rMid + 14), hy + Math.sin(a0) * (rMid + 14)],
          [hx + Math.cos(a0) * rOut, Math.min(h - 28, Math.max(28, hy + Math.sin(a0) * rOut))],
          [hx + Math.cos(am - 0.05) * (rOut * 0.96), Math.min(h - 28, Math.max(28, hy + Math.sin(am - 0.05) * (rOut * 0.96)))],
          [hx + Math.cos(am - 0.05) * (rMid + 14), hy + Math.sin(am - 0.05) * (rMid + 14)],
        ]);
        polys.push([
          [hx + Math.cos(am + 0.05) * (rMid + 14), hy + Math.sin(am + 0.05) * (rMid + 14)],
          [hx + Math.cos(am + 0.05) * (rOut * 0.96), Math.min(h - 28, Math.max(28, hy + Math.sin(am + 0.05) * (rOut * 0.96)))],
          [hx + Math.cos(a1) * rOut, Math.min(h - 28, Math.max(28, hy + Math.sin(a1) * rOut))],
          [hx + Math.cos(a1) * (rMid + 14), hy + Math.sin(a1) * (rMid + 14)],
        ]);
      }
    });
    for (let i = 0; i < hubs.length - 1; i++) {
      const mx = (hubs[i]![0] + hubs[i + 1]![0]) / 2;
      polys.push([[mx - 42, 28], [mx + 42, 28], [mx, 95]]);
      polys.push([[mx - 42, h - 28], [mx + 42, h - 28], [mx, h - 95]]);
    }
    return { polys, w, h };
  }

  if (type === "rosette") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    [140, 260, 385].forEach((r, idx) => {
      const petals = (idx + 1) * 8;
      for (let i = 0; i < petals; i++) {
        const a0 = (i / petals) * Math.PI * 2;
        const a1 = ((i + 0.72) / petals) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const rIn = r - 45, rOut = r + 45;
        polys.push([
          [cx + Math.cos(a0) * rIn, cy + Math.sin(a0) * rIn],
          [cx + Math.cos(am) * rOut, cy + Math.sin(am) * rOut],
          [cx + Math.cos(a1) * rIn, cy + Math.sin(a1) * rIn],
          [cx + Math.cos(am) * (rIn - 20), cy + Math.sin(am) * (rIn - 20)],
        ]);
      }
    });
    return { polys, w, h };
  }

  if (type === "arche") {
    const w = 900, h = 2100, cx = 450;
    for (let col = 0; col < 5; col++) {
      for (let row = 0; row < 10; row++) {
        const x = 110 + col * 170;
        const y = 420 + row * 155;
        polys.push([[x, y - 55], [x + 62, y], [x, y + 55], [x - 62, y]]);
      }
    }
    const rays = 11;
    for (let i = 0; i < rays; i++) {
      const a0 = Math.PI - (i / rays) * Math.PI + 0.03;
      const a1 = Math.PI - ((i + 1) / rays) * Math.PI - 0.03;
      const rIn = 80, rOut = 340, baseY = 330;
      polys.push([
        [cx + Math.cos(a0) * rIn, baseY - Math.sin(a0) * rIn],
        [cx + Math.cos(a0) * rOut, baseY - Math.sin(a0) * rOut],
        [cx + Math.cos(a1) * rOut, baseY - Math.sin(a1) * rOut],
        [cx + Math.cos(a1) * rIn, baseY - Math.sin(a1) * rIn],
      ]);
    }
    return { polys, w, h };
  }

  if (type === "moucharabieh") {
    const w = 1000, h = 1000;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const cx = 120 + c * 190, cy = 120 + r * 190;
        const star: Poly = [];
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          star.push([cx + Math.cos(a) * (k % 2 === 0 ? 74 : 34), cy + Math.sin(a) * (k % 2 === 0 ? 74 : 34)]);
        }
        polys.push(star);
        if (r < 4 && c < 4) {
          const mx = cx + 95, my = cy + 95;
          polys.push([[mx, my - 28], [mx + 28, my], [mx, my + 28], [mx - 28, my]]);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "arbre_vie") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    polys.push([[460, 740], [320, 650], [280, 520], [455, 560]]);
    polys.push([[540, 740], [680, 650], [720, 520], [545, 560]]);
    for (let i = -2; i <= 2; i++) {
      const rx = cx + i * 75;
      polys.push([[rx - 22, 830], [rx, 765], [rx + 22, 830], [rx, 865]]);
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * 1.12 + (i / 25) * Math.PI * 0.76;
      const dist = i % 2 === 0 ? 340 : 255;
      const lx = cx + Math.cos(a) * dist, ly = cy + 40 + Math.sin(a) * dist;
      const tilt = a + Math.PI / 2;
      const cos = Math.cos(tilt), sin = Math.sin(tilt);
      const leafLocal: Pt[] = [[0, -36], [22, 0], [0, 36], [-22, 0]];
      polys.push(leafLocal.map(([px, py]) => [lx + px * cos - py * sin, ly + px * sin + py * cos]));
    }
    return { polys, w, h };
  }

  if (type === "palmier") {
    const w = 900, h = 2100, cx = 450, crownY = 620;
    for (let row = 0; row < 8; row++) {
      const y = 780 + row * 150, trunkHalf = 35 + row * 4;
      polys.push([[90, y], [cx - trunkHalf, y - 20], [cx - trunkHalf, y + 85], [90, y + 105]]);
      polys.push([[cx + trunkHalf, y - 20], [810, y], [810, y + 105], [cx + trunkHalf, y + 85]]);
    }
    for (let i = 0; i < 13; i++) {
      const a = -Math.PI * 0.92 + (i / 12) * Math.PI * 0.84;
      const rIn = 65, rOut = 370, da = 0.08;
      polys.push([
        [cx + Math.cos(a - da * 0.5) * rIn, crownY + Math.sin(a - da * 0.5) * rIn],
        [cx + Math.cos(a - da) * (rOut * 0.7), crownY + Math.sin(a - da) * (rOut * 0.7)],
        [cx + Math.cos(a) * rOut, crownY + Math.sin(a) * rOut],
        [cx + Math.cos(a + da) * (rOut * 0.7), crownY + Math.sin(a + da) * (rOut * 0.7)],
        [cx + Math.cos(a + da * 0.5) * rIn, crownY + Math.sin(a + da * 0.5) * rIn],
      ]);
    }
    return { polys, w, h };
  }

  if (type === "feuillage") {
    const w = 900, h = 2100;
    const leaves = [
      { cx: 250, cy: 340, rx: 140, ry: 220, rot: -0.35 },
      { cx: 650, cy: 480, rx: 150, ry: 240, rot: 0.35 },
      { cx: 260, cy: 880, rx: 155, ry: 240, rot: -0.25 },
      { cx: 640, cy: 1120, rx: 145, ry: 230, rot: 0.4 },
      { cx: 270, cy: 1520, rx: 150, ry: 240, rot: -0.3 },
      { cx: 630, cy: 1740, rx: 145, ry: 220, rot: 0.25 },
    ];
    for (const lf of leaves) {
      const cos = Math.cos(lf.rot), sin = Math.sin(lf.rot);
      for (const side of [-1, 1]) {
        const half: Poly = [];
        for (let i = 0; i <= 14; i++) {
          const t = (i / 14) * Math.PI;
          const lx = side * (12 + Math.sin(t) * (lf.rx - 12));
          const ly = -Math.cos(t) * lf.ry;
          half.push([lf.cx + lx * cos - ly * sin, lf.cy + lx * sin + ly * cos]);
        }
        polys.push(half);
      }
    }
    return { polys, w, h };
  }

  if (type === "art_deco") {
    const w = 900, h = 2100;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 2; c++) {
        const cx = 60 + c * 390 + 195, cy = 100 + (r + 1) * 380;
        for (let aIdx = 0; aIdx < 4; aIdx++) {
          const rIn = 45 + aIdx * 72, rOut = rIn + 46;
          const fan: Poly = [];
          for (let i = 0; i <= 18; i++) {
            const ang = Math.PI - (i / 18) * Math.PI;
            fan.push([cx + Math.cos(ang) * rOut, cy - Math.sin(ang) * rOut]);
          }
          for (let i = 18; i >= 0; i--) {
            const ang = Math.PI - (i / 18) * Math.PI;
            fan.push([cx + Math.cos(ang) * rIn, cy - Math.sin(ang) * rIn]);
          }
          polys.push(fan);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "vagues") {
    const w = 1200, h = 1000;
    for (let b = 0; b < 7; b++) {
      const baseY = 110 + b * 128;
      const topPts: Poly = [], botPts: Poly = [];
      for (let i = 0; i <= 36; i++) {
        const x = 60 + (i / 36) * (w - 120);
        const wave = Math.sin((i / 36) * Math.PI * 3 + b * 0.6) * 38;
        topPts.push([x, baseY + wave - 34]);
        botPts.unshift([x, baseY + wave + 34]);
      }
      polys.push([...topPts, ...botPts]);
    }
    return { polys, w, h };
  }

  if (type === "nid_abeille") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        const hx = cx + col * 115 + (Math.abs(row) % 2 === 1 ? 57.5 : 0);
        const hy = cy + row * 100;
        const dist = Math.hypot(hx - cx, hy - cy);
        if (dist > 430) continue;
        const rad = Math.max(18, 48 - dist * 0.065);
        const hex: Poly = [];
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          hex.push([hx + Math.cos(a) * rad, hy + Math.sin(a) * rad]);
        }
        polys.push(hex);
      }
    }
    return { polys, w, h };
  }

  if (type === "medaillon_porte") {
    const w = 900, h = 2100, cx = 450, cy = 1050;
    [130, 250].forEach((r, idx) => {
      const petals = (idx + 1) * 10;
      for (let i = 0; i < petals; i++) {
        const a0 = (i / petals) * Math.PI * 2;
        const a1 = ((i + 0.72) / petals) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        polys.push([
          [cx + Math.cos(a0) * (r - 40), cy + Math.sin(a0) * (r - 40)],
          [cx + Math.cos(am) * (r + 45), cy + Math.sin(am) * (r + 45)],
          [cx + Math.cos(a1) * (r - 40), cy + Math.sin(a1) * (r - 40)],
        ]);
      }
    });
    for (let col = 0; col < 5; col++) {
      for (let row = 0; row < 12; row++) {
        const dx = 110 + col * 170, dy = 135 + row * 166;
        if (Math.hypot(dx - cx, dy - cy) < 355) continue;
        polys.push([[dx, dy - 56], [dx + 60, dy], [dx, dy + 56], [dx - 60, dy]]);
      }
    }
    return { polys, w, h };
  }

  if (type === "sahel_bogolan") {
    const w = 900, h = 2100, cx = 450;
    for (let row = 0; row < 14; row++) {
      const y = 110 + row * 138;
      polys.push([[70, y], [180, y - 42], [180, y + 10], [70, y + 52]]);
      polys.push([[830, y], [720, y - 42], [720, y + 10], [830, y + 52]]);
      if (row % 2 === 0) {
        polys.push([[cx, y - 48], [cx + 150, y], [cx + 75, y + 24], [cx, y - 12], [cx - 75, y + 24], [cx - 150, y]]);
        polys.push([[cx, y + 14], [cx + 65, y + 48], [cx, y + 82], [cx - 65, y + 48]]);
      } else {
        polys.push([[cx - 140, y + 15], [cx - 80, y - 22], [cx - 22, y + 15], [cx - 80, y + 52]]);
        polys.push([[cx + 22, y + 15], [cx + 80, y - 22], [cx + 140, y + 15], [cx + 80, y + 52]]);
      }
    }
    return { polys, w, h };
  }

  if (type === "alhambra_imperial") {
    const w = 900, h = 2100, cx = 450;
    for (const [rIn, rOut, count] of [[240, 355, 13], [110, 210, 9]] as [number, number, number][]) {
      for (let i = 0; i < count; i++) {
        const a0 = Math.PI - (i / count) * Math.PI + 0.025;
        const a1 = Math.PI - ((i + 1) / count) * Math.PI - 0.025;
        const baseY = 420;
        polys.push([
          [cx + Math.cos(a0) * rIn, baseY - Math.sin(a0) * rIn],
          [cx + Math.cos(a0) * rOut, baseY - Math.sin(a0) * rOut],
          [cx + Math.cos(a1) * rOut, baseY - Math.sin(a1) * rOut],
          [cx + Math.cos(a1) * rIn, baseY - Math.sin(a1) * rIn],
        ]);
      }
    }
    for (let row = 0; row < 9; row++) {
      const y = 540 + row * 165;
      for (const x of [170, 450, 730]) polys.push([[x, y - 62], [x + 85, y], [x, y + 62], [x - 85, y]]);
      for (const x of [310, 590]) polys.push([[x - 38, y - 55], [x + 38, y - 55], [x, y], [x + 38, y + 55], [x - 38, y + 55], [x, y]]);
    }
    return { polys, w, h };
  }

  if (type === "baobab_sacre") {
    const w = 900, h = 2100, cx = 450;
    for (let i = 0; i < 11; i++) {
      const a0 = Math.PI * 1.05 + (i / 11) * Math.PI * 0.9 + 0.02;
      const a1 = Math.PI * 1.05 + ((i + 1) / 11) * Math.PI * 0.9 - 0.02;
      const sy = 560;
      polys.push([
        [cx + Math.cos(a0) * 230, sy + Math.sin(a0) * 230],
        [cx + Math.cos(a0) * 390, sy + Math.sin(a0) * 390],
        [cx + Math.cos(a1) * 390, sy + Math.sin(a1) * 390],
        [cx + Math.cos(a1) * 230, sy + Math.sin(a1) * 230],
      ]);
    }
    for (let row = 0; row < 6; row++) {
      const y = 830 + row * 175, trunkW = 115 + (row === 0 || row === 5 ? 45 : 0);
      polys.push([[80, y], [cx - trunkW, y - 25], [cx - trunkW, y + 115], [80, y + 135]]);
      polys.push([[cx + trunkW, y - 25], [820, y], [820, y + 135], [cx + trunkW, y + 115]]);
    }
    return { polys, w, h };
  }

  if (type === "dune_cinetique") {
    const w = 900, h = 2100, cols = 7, colStep = (w - 140) / cols;
    for (let c = 0; c < cols; c++) {
      const baseX = 70 + c * colStep + colStep / 2;
      const leftPts: Poly = [], rightPts: Poly = [];
      for (let i = 0; i <= 42; i++) {
        const t = i / 42, y = 80 + t * (h - 160);
        const wave = Math.sin(t * Math.PI * 4 + c * 0.75) * 34;
        const halfThick = 14 + Math.sin(t * Math.PI * 2 + c) * 10;
        leftPts.push([baseX + wave - halfThick, y]);
        rightPts.unshift([baseX + wave + halfThick, y]);
      }
      polys.push([...leftPts, ...rightPts]);
    }
    return { polys, w, h };
  }

  if (type === "astrolabe") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    for (const [rIn, rOut, segs] of [[110, 165, 8], [210, 285, 12], [330, 415, 16]] as [number, number, number][]) {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2 + 0.045;
        const a1 = ((i + 1) / segs) * Math.PI * 2 - 0.045;
        polys.push([
          [cx + Math.cos(a0) * rIn, cy + Math.sin(a0) * rIn],
          [cx + Math.cos(a0) * rOut, cy + Math.sin(a0) * rOut],
          [cx + Math.cos(a1) * rOut, cy + Math.sin(a1) * rOut],
          [cx + Math.cos(a1) * rIn, cy + Math.sin(a1) * rIn],
        ]);
      }
    }
    const compass: Poly = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      compass.push([cx + Math.cos(a) * (k % 4 === 0 ? 85 : k % 2 === 0 ? 62 : 24), cy + Math.sin(a) * (k % 4 === 0 ? 85 : k % 2 === 0 ? 62 : 24)]);
    }
    polys.push(compass);
    return { polys, w, h };
  }

  if (type === "mandala_lotus") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    const layers = [
      { r0: 55, r1: 135, n: 8, offset: 0 },
      { r0: 145, r1: 235, n: 16, offset: Math.PI / 16 },
      { r0: 245, r1: 340, n: 16, offset: 0 },
      { r0: 350, r1: 430, n: 24, offset: Math.PI / 24 },
    ];
    for (const ly of layers) {
      for (let i = 0; i < ly.n; i++) {
        const a0 = ly.offset + (i / ly.n) * Math.PI * 2 + 0.025;
        const a1 = ly.offset + ((i + 1) / ly.n) * Math.PI * 2 - 0.025;
        const am = (a0 + a1) / 2;
        polys.push([
          [cx + Math.cos(am) * ly.r0, cy + Math.sin(am) * ly.r0],
          [cx + Math.cos(a0) * ((ly.r0 + ly.r1) * 0.55), cy + Math.sin(a0) * ((ly.r0 + ly.r1) * 0.55)],
          [cx + Math.cos(am) * ly.r1, cy + Math.sin(am) * ly.r1],
          [cx + Math.cos(a1) * ((ly.r0 + ly.r1) * 0.55), cy + Math.sin(a1) * ((ly.r0 + ly.r1) * 0.55)],
        ]);
      }
    }
    return { polys, w, h };
  }

  if (type === "kora_harmonie") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    for (let i = -4; i <= 4; i++) {
      const x = cx + i * 38;
      const halfH = Math.sqrt(Math.max(0, 210 * 210 - (i * 38) ** 2));
      if (halfH > 35) polys.push([[x - 10, cy - halfH], [x + 10, cy - halfH], [x + 10, cy + halfH], [x - 10, cy + halfH]]);
    }
    for (const r of [265, 335, 405]) {
      for (const side of [-1, 1]) {
        const arc: Poly = [];
        const startA = side === 1 ? -Math.PI * 0.38 : Math.PI * 0.62;
        const endA = side === 1 ? Math.PI * 0.38 : Math.PI * 1.38;
        for (let i = 0; i <= 18; i++) {
          const a = startA + (i / 18) * (endA - startA);
          arc.push([cx + Math.cos(a) * (r + 22), cy + Math.sin(a) * (r + 22)]);
        }
        for (let i = 18; i >= 0; i--) {
          const a = startA + (i / 18) * (endA - startA);
          arc.push([cx + Math.cos(a) * (r - 22), cy + Math.sin(a) * (r - 22)]);
        }
        polys.push(arc);
      }
    }
    return { polys, w, h };
  }

  if (type === "zellige_labyrinthe") {
    const w = 1000, h = 1000, step = 180;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const cx = 140 + c * step, cy = 140 + r * step;
        const arm = 66, wArm = 24;
        polys.push([
          [cx - wArm, cy - arm], [cx + wArm, cy - arm], [cx + wArm, cy - wArm], [cx + arm, cy - wArm],
          [cx + arm, cy + wArm], [cx + wArm, cy + wArm], [cx + wArm, cy + arm], [cx - wArm, cy + arm],
          [cx - wArm, cy + wArm], [cx - arm, cy + wArm], [cx - arm, cy - wArm], [cx - wArm, cy - wArm],
        ]);
        if (r < 4 && c < 4) {
          const mx = cx + step / 2, my = cy + step / 2;
          polys.push([
            [mx, my - 42], [mx + 14, my - 14], [mx + 42, my], [mx + 14, my + 14],
            [mx, my + 42], [mx - 14, my + 14], [mx - 42, my], [mx - 14, my - 14],
          ]);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "bambou_zen") {
    const w = 1000, h = 1000;
    [140, 310, 500, 690, 860].forEach((sx, idx) => {
      const tilt = (idx % 2 === 0 ? 1 : -1) * 18;
      for (let s = 0; s < 4; s++) {
        const y0 = 65 + s * 225, y1 = y0 + 195;
        const x0 = sx + (s - 1.5) * tilt, x1 = sx + (s - 0.5) * tilt;
        polys.push([[x0 - 16, y0], [x0 + 16, y0], [x1 + 16, y1], [x1 - 16, y1]]);
        const dir = (s + idx) % 2 === 0 ? 1 : -1;
        polys.push([[x1 + dir * 24, y1], [x1 + dir * 75, y1 - 32], [x1 + dir * 115, y1 - 18], [x1 + dir * 65, y1 + 10]]);
      }
    });
    return { polys, w, h };
  }

  if (type === "vortex_fibonacci") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    for (let rIdx = 0; rIdx < 6; rIdx++) {
      const r0 = 75 + rIdx * 62, r1 = r0 + 44, twist = rIdx * 0.22;
      for (let s = 0; s < 16; s++) {
        const a0 = twist + (s / 16) * Math.PI * 2 + 0.03;
        const a1 = twist + ((s + 1) / 16) * Math.PI * 2 - 0.03;
        const aNext = a1 + 0.18;
        polys.push([
          [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0],
          [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0],
          [cx + Math.cos(aNext) * r1, cy + Math.sin(aNext) * r1],
        ]);
      }
    }
    return { polys, w, h };
  }

  if (type === "grand_portail_royal") {
    const w = 900, h = 2100, cx = 450;
    const centersY = [390, 1050, 1710];
    centersY.forEach((cy, mIdx) => {
      const rings = mIdx === 1 ? [85, 165, 255] : [75, 145, 215];
      rings.forEach((r, rIdx) => {
        const petals = (rIdx + 2) * 8;
        for (let i = 0; i < petals; i++) {
          const a0 = (i / petals) * Math.PI * 2 + 0.025;
          const a1 = ((i + 1) / petals) * Math.PI * 2 - 0.025;
          const am = (a0 + a1) / 2;
          polys.push([
            [cx + Math.cos(a0) * (r - 24), cy + Math.sin(a0) * (r - 24)],
            [cx + Math.cos(am) * (r + 30), cy + Math.sin(am) * (r + 30)],
            [cx + Math.cos(a1) * (r - 24), cy + Math.sin(a1) * (r - 24)],
          ]);
        }
      });
    });
    for (let col = 0; col < 9; col++) {
      for (let row = 0; row < 22; row++) {
        const dx = 85 + col * 91, dy = 85 + row * 92;
        if (centersY.some((cy, idx) => Math.hypot(dx - cx, dy - cy) < (idx === 1 ? 305 : 265))) continue;
        polys.push([[dx, dy - 32], [dx + 32, dy], [dx, dy + 32], [dx - 32, dy]]);
      }
    }
    return { polys, w, h };
  }

  if (type === "cordoue_12_pointes") {
    const w = 1000, h = 1000;
    for (const [cx, cy] of [[280, 280], [720, 280], [500, 500], [280, 720], [720, 720]] as Pt[]) {
      const star12: Poly = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        star12.push([cx + Math.cos(a) * (k % 2 === 0 ? 88 : 42), cy + Math.sin(a) * (k % 2 === 0 ? 88 : 42)]);
      }
      polys.push(star12);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = cx + Math.cos(a) * 138, py = cy + Math.sin(a) * 138;
        const cos = Math.cos(a), sin = Math.sin(a);
        const local: Pt[] = [[-30, 0], [0, -18], [30, 0], [0, 18]];
        polys.push(local.map(([lx, ly]) => [px + lx * cos - ly * sin, py + lx * sin + ly * cos]));
      }
    }
    return { polys, w, h };
  }

  if (type === "fresque_savane") {
    const w = 1500, h = 2200, sunX = 1120, sunY = 440;
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2 + 0.03;
      const a1 = ((i + 1) / 16) * Math.PI * 2 - 0.03;
      polys.push([
        [sunX + Math.cos(a0) * 95, sunY + Math.sin(a0) * 95],
        [sunX + Math.cos(a0) * 260, sunY + Math.sin(a0) * 260],
        [sunX + Math.cos(a1) * 260, sunY + Math.sin(a1) * 260],
        [sunX + Math.cos(a1) * 95, sunY + Math.sin(a1) * 95],
      ]);
    }
    for (let row = 0; row < 7; row++) {
      const y = 780 + row * 165;
      polys.push([[90, y], [290, y - 20], [290, y + 105], [90, y + 125]]);
      polys.push([[510, y - 20], [990, y - 20], [990, y + 105], [510, y + 105]]);
      polys.push([[1210, y - 20], [1410, y], [1410, y + 125], [1210, y + 105]]);
    }
    return { polys, w, h };
  }

  if (type === "kufi_geometrique") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    [110, 200, 290, 380].forEach((r, idx) => {
      const thick = 34, gap = 36;
      const quads: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      quads.forEach(([sx, sy], qIdx) => {
        if ((idx + qIdx) % 2 === 0) {
          const x0 = cx + sx * gap, x1 = cx + sx * r;
          const y0 = cy + sy * (r - thick), y1 = cy + sy * r;
          polys.push([[Math.min(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.max(y0, y1)], [Math.min(x0, x1), Math.max(y0, y1)]]);
        } else {
          const x0 = cx + sx * (r - thick), x1 = cx + sx * r;
          const y0 = cy + sy * gap, y1 = cy + sy * r;
          polys.push([[Math.min(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.max(y0, y1)], [Math.min(x0, x1), Math.max(y0, y1)]]);
        }
      });
    });
    polys.push([[cx - 42, cy - 42], [cx + 42, cy - 42], [cx + 42, cy + 42], [cx - 42, cy + 42]]);
    return { polys, w, h };
  }

  if (type === "cathedrale_ogives") {
    const w = 900, h = 2100, cx = 450, roseY = 440;
    for (const [rIn, rOut] of [[65, 175], [200, 325]] as [number, number][]) {
      for (let i = 0; i < 16; i++) {
        const a0 = (i / 16) * Math.PI * 2 + 0.03;
        const a1 = ((i + 1) / 16) * Math.PI * 2 - 0.03;
        polys.push([
          [cx + Math.cos(a0) * rIn, roseY + Math.sin(a0) * rIn],
          [cx + Math.cos(a0) * rOut, roseY + Math.sin(a0) * rOut],
          [cx + Math.cos(a1) * rOut, roseY + Math.sin(a1) * rOut],
          [cx + Math.cos(a1) * rIn, roseY + Math.sin(a1) * rIn],
        ]);
      }
    }
    for (const lx of [210, 450, 690]) {
      polys.push([[lx - 72, 1060], [lx, 870], [lx + 72, 1060]]);
      polys.push([[lx - 72, 1110], [lx + 72, 1110], [lx + 72, 1520], [lx - 72, 1520]]);
      polys.push([[lx - 72, 1570], [lx + 72, 1570], [lx + 72, 1980], [lx - 72, 1980]]);
    }
    return { polys, w, h };
  }

  const w = 900, h = 2100, cols = 10, rows = 24;
  const stepX = (w - 120) / cols, stepY = (h - 140) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = 60 + c * stepX + stepX / 2, cy = 70 + r * stepY + stepY / 2;
      const wave = Math.sin(c * 0.55 + r * 0.28) * Math.cos(r * 0.18 - c * 0.25);
      const rad = Math.max(10, 26 + wave * 15);
      const hex: Poly = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        hex.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
      }
      polys.push(hex);
    }
  }
  return { polys, w, h };
}

export type CustomAutoDesignId =
  | "auto_balcon_fracture"
  | "auto_soubassement_grille"
  | "auto_royal_medaillons"
  | "auto_arche_treillis"
  | "auto_moucharabieh"
  | "auto_savane_baobabs"
  | "auto_parametrique_3d"
  | "auto_art_deco"
  | "auto_zellige_royal"
  | "auto_claustra_organique";

export const CUSTOM_AUTO_DESIGNS: { id: CustomAutoDesignId; label: string; desc: string }[] = [
  { id: "auto_balcon_fracture", label: "★ Balcon Étoiles Fracturées (Toile Géométrique)", desc: "Frise étoilée entrelacée recalibrée sur toute longueur (ex: 1000 × 450 mm)" },
  { id: "auto_soubassement_grille", label: "★ Portail Soubassement Plein & Grille Haute", desc: "Tôle pleine en partie basse (hauteur réglable) + rosace et barreaux ajourés en haut" },
  { id: "auto_royal_medaillons", label: "★ Médaillons Royaux & Dentelle Double", desc: "Rosaces multi-couronnes + liseré périmétrique et treillis diamant" },
  { id: "auto_zellige_royal", label: "★ Zellige Impérial & Étoiles Imbriquées", desc: "Pavage marocain haute précision recalibré sur W × H sans déformation" },
  { id: "auto_arche_treillis", label: "★ Coupole Mauresque & Colonnes", desc: "Double arc rayonnant, chapiteaux et grille géométrique proportionnelle" },
  { id: "auto_savane_baobabs", label: "★ Fresque Savane, Baobabs & Soleil", desc: "Paysage panoramique complet ajusté à la largeur et hauteur" },
  { id: "auto_claustra_organique", label: "★ Claustra Végétal & Nervures", desc: "Feuillage stylisé et tiges élancées adaptées à tout format" },
  { id: "auto_moucharabieh", label: "Moucharabieh Étoiles 8 Branches", desc: "Grille orientale traditionnelle calculée selon W × H" },
  { id: "auto_parametrique_3d", label: "Grille Paramétrique 3D Topographique", desc: "Alvéoles hexagonales modulées créant un effet de relief 3D" },
  { id: "auto_art_deco", label: "Éventails Art Déco & Arcs", desc: "Arcs concentriques multi-colonnes recalibrés selon la taille" },
];

export function generateCustomSizedMotif(
  type: CustomAutoDesignId,
  targetW: number,
  targetH: number,
  opts?: { kickplateMm?: number },
): { polys: Poly[]; w: number; h: number } {
  const polys: Poly[] = [];
  const w = Math.max(200, targetW);
  const h = Math.max(200, targetH);
  const cx = w / 2;
  const cy = h / 2;
  const minDim = Math.min(w, h);
  const isHorizontal = w > h * 1.15;
  const isSquare = !isHorizontal && h <= w * 1.25;

if (type === "auto_balcon_fracture") {
    const count = Math.max(2, Math.round(w / 192));
    const cellW = (w - 32) / count;
    const halfSpacing = cellW * 0.48;
    const marginY = 18;
    const maxY = h - marginY;
    const rMax = Math.min(halfSpacing, h * 0.45);
    const rIn = rMax * 0.22;
    const rMid = rMax * 0.54;

    for (let idx = 0; idx < count; idx++) {
      const hx = 16 + cellW * (idx + 0.5);
      const hy = cy;
      const rays = idx % 2 === 1 ? 10 : 8;
      const rot = idx % 2 === 1 ? Math.PI / 10 : Math.PI / 8;

      for (let k = 0; k < rays; k++) {
        const a0 = rot + (k / rays) * Math.PI * 2 + 0.055;
        const a1 = rot + ((k + 1) / rays) * Math.PI * 2 - 0.055;
        if (a1 <= a0) continue;

        polys.push([
          [hx + Math.cos(a0) * rIn, hy + Math.sin(a0) * rIn],
          [hx + Math.cos(a0) * rMid, hy + Math.sin(a0) * rMid],
          [hx + Math.cos(a1) * rMid, hy + Math.sin(a1) * rMid],
          [hx + Math.cos(a1) * rIn, hy + Math.sin(a1) * rIn],
        ]);

        const clampToCell = (ang: number): Pt => {
          const dx = Math.cos(ang);
          const dy = Math.sin(ang);
          const tx = dx > 0 ? halfSpacing / dx : dx < 0 ? -halfSpacing / dx : 9999;
          const ty = dy > 0 ? (maxY - hy) / dy : dy < 0 ? (marginY - hy) / dy : 9999;
          const t = Math.min(tx, ty, rMax * 1.15);
          return [hx + dx * t, hy + dy * t];
        };

        const pOut0 = clampToCell(a0);
        const pOut1 = clampToCell(a1);
        const pIn0: Pt = [hx + Math.cos(a0) * (rMid + 12), hy + Math.sin(a0) * (rMid + 12)];
        const pIn1: Pt = [hx + Math.cos(a1) * (rMid + 12), hy + Math.sin(a1) * (rMid + 12)];

        if (Math.hypot(pOut0[0] - pIn0[0], pOut0[1] - pIn0[1]) > 12) {
          polys.push([pIn0, pOut0, pOut1, pIn1]);
        }
      }
    }
    return { polys, w, h };
  }
      polys.push(core);

      for (let k = 0; k < sides; k++) {
        const a0 = rotOffset + (k / sides) * Math.PI * 2 + 0.08;
        const a1 = rotOffset + ((k + 1) / sides) * Math.PI * 2 - 0.08;
        const am = (a0 + a1) / 2;
        polys.push([
          [hx + Math.cos(a0) * (rCore + 10), hy + Math.sin(a0) * (rCore + 10)],
          [hx + Math.cos(a0) * rMid, hy + Math.sin(a0) * rMid],
          [hx + Math.cos(a1) * rMid, hy + Math.sin(a1) * rMid],
          [hx + Math.cos(a1) * (rCore + 10), hy + Math.sin(a1) * (rCore + 10)],
        ]);
        polys.push([
          [hx + Math.cos(a0) * (rMid + 10), hy + Math.sin(a0) * (rMid + 10)],
          [hx + Math.cos(a0) * rOut, Math.min(h - 18, Math.max(18, hy + Math.sin(a0) * rOut))],
          [hx + Math.cos(am - 0.05) * (rOut * 0.96), Math.min(h - 18, Math.max(18, hy + Math.sin(am - 0.05) * (rOut * 0.96)))],
          [hx + Math.cos(am - 0.05) * (rMid + 10), hy + Math.sin(am - 0.05) * (rMid + 10)],
        ]);
        polys.push([
          [hx + Math.cos(am + 0.05) * (rMid + 10), hy + Math.sin(am + 0.05) * (rMid + 10)],
          [hx + Math.cos(am + 0.05) * (rOut * 0.96), Math.min(h - 18, Math.max(18, hy + Math.sin(am + 0.05) * (rOut * 0.96)))],
          [hx + Math.cos(a1) * rOut, Math.min(h - 18, Math.max(18, hy + Math.sin(a1) * rOut))],
          [hx + Math.cos(a1) * (rMid + 10), hy + Math.sin(a1) * (rMid + 10)],
        ]);
      }
      if (idx < count - 1) {
        const mx = hx + stepX / 2;
        const triW = stepX * 0.22;
        const triH = Math.min(55, h * 0.16);
        polys.push([[mx - triW, 18], [mx + triW, 18], [mx, 18 + triH]]);
        polys.push([[mx - triW, h - 18], [mx + triW, h - 18], [mx, h - 18 - triH]]);
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_soubassement_grille") {
    const kickH = Math.min(h * 0.72, Math.max(120, opts?.kickplateMm ?? 650));
    const upperH = Math.max(180, h - kickH);
    const roseY = upperH * 0.5;
    const rMax = Math.min(w * 0.36, upperH * 0.42);

    [rMax * 0.42, rMax * 0.88].forEach((r, idx) => {
      const petals = (idx + 2) * 8;
      const dr = rMax * 0.14;
      for (let i = 0; i < petals; i++) {
        const a0 = (i / petals) * Math.PI * 2 + 0.025;
        const a1 = ((i + 1) / petals) * Math.PI * 2 - 0.025;
        const am = (a0 + a1) / 2;
        polys.push([
          [cx + Math.cos(a0) * (r - dr), roseY + Math.sin(a0) * (r - dr)],
          [cx + Math.cos(am) * (r + dr), roseY + Math.sin(am) * (r + dr)],
          [cx + Math.cos(a1) * (r - dr), roseY + Math.sin(a1) * (r - dr)],
        ]);
      }
    });

    const cols = Math.max(4, Math.round((w - 80) / 95));
    const rows = Math.max(3, Math.round((upperH - 60) / 95));
    const stepX = (w - 80) / cols;
    const stepY = (upperH - 60) / rows;
    const dSize = Math.min(stepX, stepY) * 0.34;
    for (let col = 0; col < cols; col++) {
      for (let row = 0; row < rows; row++) {
        const dx = 40 + stepX * (col + 0.5);
        const dy = 30 + stepY * (row + 0.5);
        if (Math.hypot(dx - cx, dy - roseY) < rMax * 1.18) continue;
        polys.push([[dx, dy - dSize], [dx + dSize, dy], [dx, dy + dSize], [dx - dSize, dy]]);
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_royal_medaillons") {
    const centers: Pt[] = isHorizontal
      ? [[w * 0.2, cy], [w * 0.5, cy], [w * 0.8, cy]]
      : isSquare
        ? [[cx, cy]]
        : [[cx, h * 0.2], [cx, h * 0.5], [cx, h * 0.8]];

    const maxR = isHorizontal
      ? Math.min(w * 0.135, h * 0.39)
      : isSquare
        ? minDim * 0.35
        : Math.min(w * 0.33, h * 0.135);

    centers.forEach(([mx, my], mIdx) => {
      const scale = !isHorizontal && !isSquare && mIdx === 1 ? 1.16 : 1;
      const rings = [maxR * 0.28 * scale, maxR * 0.56 * scale, maxR * 0.84 * scale, maxR * 1.04 * scale];
      rings.forEach((r, rIdx) => {
        const petals = (rIdx + 2) * 8;
        const dr = maxR * 0.095 * scale;
        for (let i = 0; i < petals; i++) {
          const a0 = (i / petals) * Math.PI * 2 + 0.025;
          const a1 = ((i + 1) / petals) * Math.PI * 2 - 0.025;
          const am = (a0 + a1) / 2;
          polys.push([
            [mx + Math.cos(a0) * (r - dr), my + Math.sin(a0) * (r - dr)],
            [mx + Math.cos(am) * (r + dr), my + Math.sin(am) * (r + dr)],
            [mx + Math.cos(a1) * (r - dr), my + Math.sin(a1) * (r - dr)],
          ]);
        }
      });
    });

    const cols = Math.max(5, Math.round((w - 70) / 82));
    const rows = Math.max(4, Math.round((h - 70) / 82));
    const stepX = (w - 70) / cols;
    const stepY = (h - 70) / rows;
    const dSize = Math.min(stepX, stepY) * 0.35;
    for (let col = 0; col < cols; col++) {
      for (let row = 0; row < rows; row++) {
        const dx = 35 + stepX * (col + 0.5);
        const dy = 35 + stepY * (row + 0.5);
        const nearMedallion = centers.some(([mx, my], idx) => {
          const clearR = maxR * (!isHorizontal && !isSquare && idx === 1 ? 1.36 : 1.22);
          return Math.hypot(dx - mx, dy - my) < clearR;
        });
        if (nearMedallion) continue;
        polys.push([[dx, dy - dSize], [dx + dSize, dy], [dx, dy + dSize], [dx - dSize, dy]]);
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_zellige_royal") {
    const cols = Math.max(2, Math.round((w - 80) / 170));
    const rows = Math.max(2, Math.round((h - 80) / 170));
    const stepX = (w - 80) / cols;
    const stepY = (h - 80) / rows;
    const arm = Math.min(stepX, stepY) * 0.38;
    const wArm = arm * 0.34;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 40 + stepX * (c + 0.5), y = 40 + stepY * (r + 0.5);
        polys.push([
          [x - wArm, y - arm], [x + wArm, y - arm], [x + wArm, y - wArm], [x + arm, y - wArm],
          [x + arm, y + wArm], [x + wArm, y + wArm], [x + wArm, y + arm], [x - wArm, y + arm],
          [x - wArm, y + wArm], [x - arm, y + wArm], [x - arm, y - wArm], [x - wArm, y - wArm],
        ]);
        if (r < rows - 1 && c < cols - 1) {
          const mx = x + stepX / 2, my = y + stepY / 2;
          const s1 = arm * 0.64, s2 = arm * 0.22;
          polys.push([
            [mx, my - s1], [mx + s2, my - s2], [mx + s1, my], [mx + s2, my + s2],
            [mx, my + s1], [mx - s2, my + s2], [mx - s1, my], [mx - s2, my - s2],
          ]);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_arche_treillis") {
    const archH = Math.min(h * 0.36, w * 0.45);
    const baseY = archH + 30;
    const rOut = Math.min(w * 0.44, archH * 0.92);
    const rMid = rOut * 0.56;
    const rIn = rOut * 0.22;
    const rays = Math.max(9, Math.round(w / 75));
    for (const [ri, ro] of [[rIn, rMid * 0.92], [rMid, rOut]] as [number, number][]) {
      for (let i = 0; i < rays; i++) {
        const a0 = Math.PI - (i / rays) * Math.PI + 0.025;
        const a1 = Math.PI - ((i + 1) / rays) * Math.PI - 0.025;
        polys.push([
          [cx + Math.cos(a0) * ri, baseY - Math.sin(a0) * ri],
          [cx + Math.cos(a0) * ro, baseY - Math.sin(a0) * ro],
          [cx + Math.cos(a1) * ro, baseY - Math.sin(a1) * ro],
          [cx + Math.cos(a1) * ri, baseY - Math.sin(a1) * ri],
        ]);
      }
    }
    const startY = baseY + 55;
    const availH = h - startY - 35;
    if (availH > 65) {
      const cols = Math.max(4, Math.round((w - 70) / 140));
      const rows = Math.max(1, Math.round(availH / 130));
      const stepX = (w - 70) / cols;
      const stepY = availH / rows;
      const rx = stepX * 0.36, ry = stepY * 0.36;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const x = 35 + stepX * (c + 0.5);
          const y = startY + stepY * (r + 0.5);
          polys.push([[x, y - ry], [x + rx, y], [x, y + ry], [x - rx, y]]);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_claustra_organique") {
    const cols = Math.max(2, Math.round((w - 80) / 280));
    const rows = Math.max(2, Math.round((h - 80) / 360));
    const cellW = (w - 80) / cols;
    const cellH = (h - 80) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lx0 = 40 + cellW * (c + 0.5);
        const ly0 = 40 + cellH * (r + 0.5);
        const rx = cellW * 0.38;
        const ry = cellH * 0.41;
        const rot = ((r + c) % 2 === 0 ? -1 : 1) * 0.32;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        for (const side of [-1, 1]) {
          const half: Poly = [];
          for (let i = 0; i <= 14; i++) {
            const t = (i / 14) * Math.PI;
            const px = side * (10 + Math.sin(t) * (rx - 10));
            const py = -Math.cos(t) * ry;
            half.push([lx0 + px * cos - py * sin, ly0 + px * sin + py * cos]);
          }
          polys.push(half);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_moucharabieh") {
    const cols = Math.max(2, Math.round((w - 80) / 180));
    const rows = Math.max(2, Math.round((h - 80) / 180));
    const stepX = (w - 80) / cols;
    const stepY = (h - 80) / rows;
    const radOut = Math.min(stepX, stepY) * 0.39;
    const radIn = radOut * 0.46;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 40 + stepX * (c + 0.5);
        const y = 40 + stepY * (r + 0.5);
        const star: Poly = [];
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          star.push([x + Math.cos(a) * (k % 2 === 0 ? radOut : radIn), y + Math.sin(a) * (k % 2 === 0 ? radOut : radIn)]);
        }
        polys.push(star);
        if (r < rows - 1 && c < cols - 1) {
          const mx = x + stepX / 2, my = y + stepY / 2;
          const d = Math.min(stepX, stepY) * 0.15;
          polys.push([[mx, my - d], [mx + d, my], [mx, my + d], [mx - d, my]]);
        }
      }
    }
    return { polys, w, h };
  }

  if (type === "auto_savane_baobabs") {
    const sunX = w * 0.76, sunY = h * 0.22;
    const sunR = Math.min(w, h) * 0.16;
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2 + 0.03;
      const a1 = ((i + 1) / 16) * Math.PI * 2 - 0.03;
      polys.push([
        [sunX + Math.cos(a0) * (sunR * 0.36), sunY + Math.sin(a0) * (sunR * 0.36)],
        [sunX + Math.cos(a0) * sunR, sunY + Math.sin(a0) * sunR],
        [sunX + Math.cos(a1) * sunR, sunY + Math.sin(a1) * sunR],
        [sunX + Math.cos(a1) * (sunR * 0.36), sunY + Math.sin(a1) * (sunR * 0.36)],
      ]);
    }
    const trunkStart = h * 0.38;
    const rows = Math.max(2, Math.round((h - trunkStart - 100) / 160));
    const rowH = (h - trunkStart - 100) / rows;
    for (let row = 0; row < rows; row++) {
      const y = trunkStart + row * rowH;
      polys.push([[45, y], [w * 0.2, y - 12], [w * 0.2, y + rowH * 0.65], [45, y + rowH * 0.75]]);
      polys.push([[w * 0.34, y - 12], [w * 0.66, y - 12], [w * 0.66, y + rowH * 0.65], [w * 0.34, y + rowH * 0.65]]);
      polys.push([[w * 0.8, y - 12], [w - 45, y], [w - 45, y + rowH * 0.75], [w * 0.8, y + rowH * 0.65]]);
    }
    return { polys, w, h };
  }

  if (type === "auto_art_deco") {
    const cols = Math.max(2, Math.round((w - 60) / 360));
    const rows = Math.max(1, Math.round((h - 60) / 340));
    const cellW = (w - 60) / cols;
    const cellH = (h - 60) / rows;
    const maxR = Math.min(cellW * 0.46, cellH * 0.88);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = 30 + cellW * (c + 0.5);
        const y = 30 + cellH * (r + 0.94);
        for (let aIdx = 0; aIdx < 4; aIdx++) {
          const rIn = maxR * (0.14 + aIdx * 0.22);
          const rOut = rIn + maxR * 0.14;
          const fan: Poly = [];
          for (let i = 0; i <= 18; i++) {
            const ang = Math.PI - (i / 18) * Math.PI;
            fan.push([x + Math.cos(ang) * rOut, y - Math.sin(ang) * rOut]);
          }
          for (let i = 18; i >= 0; i--) {
            const ang = Math.PI - (i / 18) * Math.PI;
            fan.push([x + Math.cos(ang) * rIn, y - Math.sin(ang) * rIn]);
          }
          polys.push(fan);
        }
      }
    }
    return { polys, w, h };
  }

  const cols = Math.max(4, Math.round((w - 80) / 80));
  const rows = Math.max(3, Math.round((h - 80) / 80));
  const stepX = (w - 80) / cols;
  const stepY = (h - 80) / rows;
  const baseR = Math.min(stepX, stepY) * 0.32;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hx = 40 + c * stepX + stepX / 2;
      const hy = 40 + r * stepY + stepY / 2;
      const wave = Math.sin(c * 0.55 + r * 0.28) * Math.cos(r * 0.18 - c * 0.25);
      const rad = Math.max(baseR * 0.38, baseR + wave * (baseR * 0.56));
      const hex: Poly = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        hex.push([hx + Math.cos(a) * rad, hy + Math.sin(a) * rad]);
      }
      polys.push(hex);
    }
  }
  return { polys, w, h };
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function toDXF(
  outer: Poly,
  cuts: Poly[],
  totalH: number,
  floatingIndices: number[] = [],
  bridgePolys: Poly[] = [],
): string {
  const L: string[] = [
    "0", "SECTION", "2", "HEADER",
    "9", "$ACADVER", "1", "AC1015",
    "9", "$INSUNITS", "70", "4",
    "9", "$MEASUREMENT", "70", "1",
    "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
  ];
  const floatSet = new Set(floatingIndices);
  const add = (p: Poly, layer: string, color: number) => {
    if (p.length < 3) return;
    L.push("0", "LWPOLYLINE", "8", layer, "62", String(color), "90", String(p.length), "70", "1");
    for (const [x, y] of p) L.push("10", f(x), "20", f(totalH - y));
  };
  add(outer, "CONTOUR_EXTERIEUR", 7);
  cuts.forEach((c, idx) => {
    if (floatSet.has(idx)) add(c, "ZONES_FRAGILES_ILOTS", 2);
    else add(c, "DECOUPE_INTERIEURE", 1);
  });
  bridgePolys.forEach((bp) => add(bp, "PONTS_MAINTIEN", 3));
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\n") + "\n";
}

export const polyToPath = (p: Poly) =>
  "M" + p.map(([x, y]) => `${f(x)} ${f(y)}`).join("L") + "Z";

export function toSVG(
  outer: Poly,
  cuts: Poly[],
  w: number,
  totalH: number,
  bridgePolys: Poly[] = [],
): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(totalH)}mm" viewBox="0 0 ${f(w)} ${f(totalH)}">
<g fill="none" stroke-width="0.2">
<path id="contour" stroke="#000" d="${polyToPath(outer)}"/>
<path id="decoupe" stroke="#f00" d="${cuts.map(polyToPath).join("")}"/>
${bridgePolys.length > 0 ? `<path id="ponts" stroke="#16a34a" d="${bridgePolys.map(polyToPath).join("")}"/>` : ""}
</g>
</svg>`;
}
