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
  | "parametrique_3d";

export const LIBRARY_MOTIFS: { id: LibraryMotifId; label: string; category: string; desc: string }[] = [
  // Haute Complexité / Prestige (Nouveaux)
  { id: "grand_portail_royal", label: "★ Grand Portail Royal — Triple Rosace", category: "Haute Complexité / Prestige", desc: "3 médaillons rayonnants + dentelle géométrique haute densité" },
  { id: "cordoue_12_pointes", label: "★ Moucharabieh Cordoue 12 Pointes", category: "Haute Complexité / Prestige", desc: "Pavage islamique complexe rosaces 12 branches & étoiles" },
  { id: "fresque_savane", label: "★ Grande Fresque Savane & Baobabs", category: "Haute Complexité / Prestige", desc: "Scène panoramique complète pour portail prestige" },
  { id: "kufi_geometrique", label: "★ Labyrinthe Kufi Architectural", category: "Haute Complexité / Prestige", desc: "Entrelacs orthogonaux inspirés de l'art koufique" },
  { id: "cathedrale_ogives", label: "★ Vitrail Rosace & Triple Ogive", category: "Haute Complexité / Prestige", desc: "Architecture gothique lancéolée à 16 rayons" },
  { id: "parametrique_3d", label: "★ Paramétrique 3D — Vague Topographique", category: "Haute Complexité / Prestige", desc: "Effet relief 3D par modulation d'ouvertures" },

  // Portes & Portails
  { id: "medaillon_porte", label: "Médaillon Central & Treillis (Porte)", category: "Portes & Portails", desc: "Rosace centrale entourée d'un maillage diamant" },
  { id: "sahel_bogolan", label: "Sahel Royal — Bogolan & Cauris", category: "Portes & Portails", desc: "Design exclusif afro-contemporain chevrons et cauris" },
  { id: "alhambra_imperial", label: "Alhambra Impérial — Double Coupole", category: "Portes & Portails", desc: "Double arche brisée, rosace et colonnes ajourées" },
  { id: "baobab_sacre", label: "Baobab Sacré & Soleil Levant", category: "Portes & Portails", desc: "Tronc puissant, ramures et rayons solaires" },
  { id: "dune_cinetique", label: "Dune & Mirage — Rubans Optiques 3D", category: "Portes & Portails", desc: "Lames ondulantes créant un relief visuel" },
  { id: "arche", label: "Portail Arche Mauresque & Losanges", category: "Portes & Portails", desc: "Coupole ajourée et grille géométrique" },
  { id: "palmier", label: "Palmier Tropical & Rayons", category: "Portes & Portails", desc: "Grand panneau vertical avec palmes rayonnantes" },
  { id: "feuillage", label: "Feuillage Moderne / Claustra", category: "Portes & Portails", desc: "Feuilles stylisées avec nervures ajourées" },
  { id: "art_deco", label: "Art Déco Éventails & Arcs", category: "Portes & Portails", desc: "Éventails géométriques superposés" },

  // Médaillons & Rosaces
  { id: "astrolabe", label: "Constellation Astrolabe Céleste", category: "Médaillons & Rosaces", desc: "Cadran astronomique multi-anneaux et boussole" },
  { id: "mandala_lotus", label: "Mandala Lotus Sacré 16 Pétales", category: "Médaillons & Rosaces", desc: "Rosace florale complexe à 4 couronnes" },
  { id: "kora_harmonie", label: "Kora & Harmonie — Ondes Musicales", category: "Médaillons & Rosaces", desc: "Cordes rayonnantes et arcs vibratoires" },
  { id: "arbre_vie", label: "Arbre de Vie Circulaire", category: "Médaillons & Rosaces", desc: "Branches et racines reliées au cadre" },
  { id: "rosette", label: "Rosace Solaire 3 Couronnes", category: "Médaillons & Rosaces", desc: "Étoile rayonnante symétrique" },

  // Grilles & Garde-corps
  { id: "zellige_labyrinthe", label: "Labyrinthe Zellige & Croix Berbères", category: "Grilles & Garde-corps", desc: "Pavage géométrique haute densité" },
  { id: "bambou_zen", label: "Bambou Zen & Tiges Entrecroisées", category: "Grilles & Garde-corps", desc: "Cannes segmentées et feuillage léger" },
  { id: "vortex_fibonacci", label: "Vortex Géométrique / Spirale", category: "Grilles & Garde-corps", desc: "Tourbillon de facettes triangulaires" },
  { id: "moucharabieh", label: "Moucharabieh Étoiles 8 Branches", category: "Grilles & Garde-corps", desc: "Grille orientale traditionnelle" },
  { id: "vagues", label: "Ondes & Vagues Dynamiques", category: "Grilles & Garde-corps", desc: "Idéal balcon et garde-corps" },
  { id: "nid_abeille", label: "Alvéoles Nid d'Abeille", category: "Grilles & Garde-corps", desc: "Hexagones dégradés modernes" },
];

/** Bibliothèque de 26 modèles complets et rigides prêts pour la découpe laser/plasma. */
export function generateLibraryMotif(type: LibraryMotifId): { polys: Poly[]; w: number; h: number } {
  const polys: Poly[] = [];

  if (type === "rosette") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    const rings = [140, 260, 385];
    rings.forEach((r, idx) => {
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
        const cx = 120 + c * 190;
        const cy = 120 + r * 190;
        const star: Poly = [];
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const rad = k % 2 === 0 ? 74 : 34;
          star.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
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
    const leaves = 26;
    for (let i = 0; i < leaves; i++) {
      const a = Math.PI * 1.12 + (i / (leaves - 1)) * Math.PI * 0.76;
      const dist = i % 2 === 0 ? 340 : 255;
      const lx = cx + Math.cos(a) * dist;
      const ly = cy + 40 + Math.sin(a) * dist;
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
      const y = 780 + row * 150;
      const trunkHalf = 35 + row * 4;
      polys.push([[90, y], [cx - trunkHalf, y - 20], [cx - trunkHalf, y + 85], [90, y + 105]]);
      polys.push([[cx + trunkHalf, y - 20], [810, y], [810, y + 105], [cx + trunkHalf, y + 85]]);
    }
    const fronds = 13;
    for (let i = 0; i < fronds; i++) {
      const a = -Math.PI * 0.92 + (i / (fronds - 1)) * Math.PI * 0.84;
      const rIn = 65, rOut = 370;
      const da = 0.08;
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
    const rows = 5, cols = 2;
    const cellW = 390, cellH = 380;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = 60 + c * cellW + cellW / 2;
        const cy = 100 + (r + 1) * cellH;
        const arcs = 4;
        for (let aIdx = 0; aIdx < arcs; aIdx++) {
          const rIn = 45 + aIdx * 72;
          const rOut = rIn + 46;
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
    const bands = 7;
    for (let b = 0; b < bands; b++) {
      const baseY = 110 + b * 128;
      const topPts: Poly = [];
      const botPts: Poly = [];
      const steps = 36;
      for (let i = 0; i <= steps; i++) {
        const x = 60 + (i / steps) * (w - 120);
        const wave = Math.sin((i / steps) * Math.PI * 3 + b * 0.6) * 38;
        topPts.push([x, baseY + wave - 34]);
        botPts.unshift([x, baseY + wave + 34]);
      }
      polys.push([...topPts, ...botPts]);
    }
    return { polys, w, h };
  }

  if (type === "nid_abeille") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    const stepX = 115, stepY = 100;
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        const hx = cx + col * stepX + (Math.abs(row) % 2 === 1 ? stepX / 2 : 0);
        const hy = cy + row * stepY;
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
        const dx = 110 + col * 170;
        const dy = 135 + row * 166;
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
      for (const x of [170, 450, 730]) {
        polys.push([[x, y - 62], [x + 85, y], [x, y + 62], [x - 85, y]]);
      }
      for (const x of [310, 590]) {
        polys.push([[x - 38, y - 55], [x + 38, y - 55], [x, y], [x + 38, y + 55], [x - 38, y + 55], [x, y]]);
      }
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
    for (let i = -3; i <= 3; i++) {
      const lx = cx + i * 105, ly = 560 + Math.abs(i) * 24;
      polys.push([[lx - 38, ly], [lx, ly - 52], [lx + 38, ly], [lx, ly + 42]]);
    }
    for (let i = -2; i <= 2; i++) {
      const lx = cx + i * 115, ly = 685 + Math.abs(i) * 18;
      polys.push([[lx - 34, ly], [lx, ly - 44], [lx + 34, ly], [lx, ly + 36]]);
    }
    for (let row = 0; row < 6; row++) {
      const y = 830 + row * 175;
      const trunkW = 115 + (row === 0 || row === 5 ? 45 : 0);
      polys.push([[80, y], [cx - trunkW, y - 25], [cx - trunkW, y + 115], [80, y + 135]]);
      polys.push([[cx + trunkW, y - 25], [820, y], [820, y + 135], [cx + trunkW, y + 115]]);
    }
    for (let i = -2; i <= 2; i++) {
      const rx = cx + i * 120;
      polys.push([[rx - 36, 1960], [rx, 1885], [rx + 36, 1960]]);
    }
    return { polys, w, h };
  }

  if (type === "dune_cinetique") {
    const w = 900, h = 2100;
    const cols = 7, colStep = (w - 140) / cols;
    for (let c = 0; c < cols; c++) {
      const baseX = 70 + c * colStep + colStep / 2;
      const leftPts: Poly = [], rightPts: Poly = [];
      const steps = 42;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, y = 80 + t * (h - 160);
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
      const r = k % 4 === 0 ? 85 : k % 2 === 0 ? 62 : 24;
      compass.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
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
      const halfH = Math.sqrt(Math.max(0, 210 * 210 - (i * 38) * (i * 38)));
      if (halfH > 35) {
        polys.push([[x - 10, cy - halfH], [x + 10, cy - halfH], [x + 10, cy + halfH], [x - 10, cy + halfH]]);
      }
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
    const stalks = [140, 310, 500, 690, 860];
    stalks.forEach((sx, idx) => {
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
    const rings = 6, sectors = 16;
    for (let rIdx = 0; rIdx < rings; rIdx++) {
      const r0 = 75 + rIdx * 62, r1 = r0 + 44, twist = rIdx * 0.22;
      for (let s = 0; s < sectors; s++) {
        const a0 = twist + (s / sectors) * Math.PI * 2 + 0.03;
        const a1 = twist + ((s + 1) / sectors) * Math.PI * 2 - 0.03;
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

  // --- 6 NOUVEAUX MODÈLES HAUTE COMPLEXITÉ / PRESTIGE ---

  if (type === "grand_portail_royal") {
    const w = 900, h = 2100, cx = 450;
    const centersY = [390, 1050, 1710];
    // 3 grands médaillons rayonnants superposés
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
    // Dentelle géométrique haute densité remplissant tout l'espace autour des 3 rosaces
    for (let col = 0; col < 9; col++) {
      for (let row = 0; row < 22; row++) {
        const dx = 85 + col * 91;
        const dy = 85 + row * 92;
        const nearMedallion = centersY.some((cy, idx) => Math.hypot(dx - cx, dy - cy) < (idx === 1 ? 305 : 265));
        if (nearMedallion) continue;
        polys.push([
          [dx, dy - 32],
          [dx + 32, dy],
          [dx, dy + 32],
          [dx - 32, dy],
        ]);
      }
    }
    return { polys, w, h };
  }

  if (type === "cordoue_12_pointes") {
    const w = 1000, h = 1000;
    const centers: Pt[] = [
      [280, 280], [720, 280], [500, 500], [280, 720], [720, 720],
    ];
    for (const [cx, cy] of centers) {
      // Étoile à 12 pointes + couronne de 12 pétales losanges
      const star12: Poly = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const r = k % 2 === 0 ? 88 : 42;
        star12.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      polys.push(star12);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = cx + Math.cos(a) * 138;
        const py = cy + Math.sin(a) * 138;
        const cos = Math.cos(a), sin = Math.sin(a);
        const local: Pt[] = [[-30, 0], [0, -18], [30, 0], [0, 18]];
        polys.push(local.map(([lx, ly]) => [px + lx * cos - ly * sin, py + lx * sin + ly * cos]));
      }
    }
    // Croix d'angle et de bordure pour verrouiller toute la grille
    const joints: Pt[] = [[500, 140], [140, 500], [860, 500], [500, 860]];
    for (const [jx, jy] of joints) {
      polys.push([
        [jx - 16, jy - 54], [jx + 16, jy - 54], [jx + 16, jy - 16], [jx + 54, jy - 16],
        [jx + 54, jy + 16], [jx + 16, jy + 16], [jx + 16, jy + 54], [jx - 16, jy + 54],
        [jx - 16, jy + 16], [jx - 54, jy + 16], [jx - 54, jy - 16], [jx - 16, jy - 16],
      ]);
    }
    return { polys, w, h };
  }

  if (type === "fresque_savane") {
    const w = 1500, h = 2200;
    // Grand soleil rayonnant en haut à droite
    const sunX = 1120, sunY = 440;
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
    // Nuages & oiseaux géométriques en haut à gauche
    for (let i = 0; i < 5; i++) {
      const bx = 220 + i * 135, by = 280 + (i % 2) * 75;
      polys.push([[bx - 45, by], [bx, by - 26], [bx + 45, by], [bx, by - 8]]);
    }
    // Ajours architecturaux encadrant 2 grands acacias/baobabs (gauche & droite)
    for (let row = 0; row < 7; row++) {
      const y = 780 + row * 165;
      // Fenêtres verticales à gauche, au centre et à droite des troncs
      polys.push([[90, y], [290, y - 20], [290, y + 105], [90, y + 125]]);
      polys.push([[510, y - 20], [990, y - 20], [990, y + 105], [510, y + 105]]);
      polys.push([[1210, y - 20], [1410, y], [1410, y + 125], [1210, y + 105]]);
    }
    // Herbes hautes de savane ajourées sur toute la base inférieure
    for (let i = 0; i < 22; i++) {
      const gx = 95 + i * 62;
      const gh = 110 + (i % 3) * 45;
      polys.push([[gx - 14, 2110], [gx + (i % 2 === 0 ? 12 : -12), 2110 - gh], [gx + 14, 2110]]);
    }
    return { polys, w, h };
  }

  if (type === "kufi_geometrique") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    // 4 cadres concentriques segmentés par des ponts orthogonaux en croix
    const rings = [110, 200, 290, 380];
    rings.forEach((r, idx) => {
      const thick = 34;
      const gap = 36;
      // 4 segments en L (Haut-Gauche, Haut-Droit, Bas-Droit, Bas-Gauche)
      const quads: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      quads.forEach(([sx, sy], qIdx) => {
        if ((idx + qIdx) % 2 === 0) {
          // Barre horizontale du quadrant
          const x0 = cx + sx * gap;
          const x1 = cx + sx * r;
          const y0 = cy + sy * (r - thick);
          const y1 = cy + sy * r;
          polys.push([
            [Math.min(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.max(y0, y1)],
            [Math.min(x0, x1), Math.max(y0, y1)],
          ]);
        } else {
          // Barre verticale du quadrant
          const x0 = cx + sx * (r - thick);
          const x1 = cx + sx * r;
          const y0 = cy + sy * gap;
          const y1 = cy + sy * r;
          polys.push([
            [Math.min(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.max(y0, y1)],
            [Math.min(x0, x1), Math.max(y0, y1)],
          ]);
        }
      });
    });
    // Cœur géométrique central
    polys.push([[cx - 42, cy - 42], [cx + 42, cy - 42], [cx + 42, cy + 42], [cx - 42, cy + 42]]);
    return { polys, w, h };
  }

  if (type === "cathedrale_ogives") {
    const w = 900, h = 2100, cx = 450;
    // Grande rosace gothique supérieure (16 rayons)
    const roseY = 440;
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
    // 3 lancettes ogivales verticales en partie basse (segmentées en 3 étages pour rigidité maximale)
    const lancetX = [210, 450, 690];
    for (const lx of lancetX) {
      // Pointe ogivale supérieure
      polys.push([[lx - 72, 1060], [lx, 870], [lx + 72, 1060]]);
      // 2 registres verticaux inférieurs
      polys.push([[lx - 72, 1110], [lx + 72, 1110], [lx + 72, 1520], [lx - 72, 1520]]);
      polys.push([[lx - 72, 1570], [lx + 72, 1570], [lx + 72, 1980], [lx - 72, 1980]]);
    }
    return { polys, w, h };
  }

  // "parametrique_3d" : Grille paramétrique modulée créant une vague topographique 3D
  const w = 900, h = 2100;
  const cols = 10, rows = 24;
  const stepX = (w - 120) / cols;
  const stepY = (h - 140) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = 60 + c * stepX + stepX / 2;
      const cy = 70 + r * stepY + stepY / 2;
      // Onde diagonale qui fait varier la taille de chaque cellule hexagonale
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
const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function toDXF(outer: Poly, cuts: Poly[], totalH: number, floatingIndices: number[] = []): string {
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
    L.push("0", "LWPOLYLINE", "8", layer, "62", String(color), "90", String(p.length), "70", "1");
    for (const [x, y] of p) L.push("10", f(x), "20", f(totalH - y));
  };
  add(outer, "CONTOUR_EXTERIEUR", 7);
  cuts.forEach((c, idx) => {
    if (floatSet.has(idx)) add(c, "ZONES_FRAGILES_ILOTS", 2);
    else add(c, "DECOUPE_INTERIEURE", 1);
  });
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\n") + "\n";
}

export const polyToPath = (p: Poly) =>
  "M" + p.map(([x, y]) => `${f(x)} ${f(y)}`).join("L") + "Z";

export function toSVG(outer: Poly, cuts: Poly[], w: number, totalH: number): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(totalH)}mm" viewBox="0 0 ${f(w)} ${f(totalH)}">
<g fill="none" stroke-width="0.2">
<path id="contour" stroke="#000" d="${polyToPath(outer)}"/>
<path id="decoupe" stroke="#f00" d="${cuts.map(polyToPath).join("")}"/>
</g>
</svg>`;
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
  | "parametrique_3d";

export const LIBRARY_MOTIFS: { id: LibraryMotifId; label: string; category: string; desc: string }[] = [
  // Haute Complexité / Prestige (Nouveaux)
  { id: "grand_portail_royal", label: "★ Grand Portail Royal — Triple Rosace", category: "Haute Complexité / Prestige", desc: "3 médaillons rayonnants + dentelle géométrique haute densité" },
  { id: "cordoue_12_pointes", label: "★ Moucharabieh Cordoue 12 Pointes", category: "Haute Complexité / Prestige", desc: "Pavage islamique complexe rosaces 12 branches & étoiles" },
  { id: "fresque_savane", label: "★ Grande Fresque Savane & Baobabs", category: "Haute Complexité / Prestige", desc: "Scène panoramique complète pour portail prestige" },
  { id: "kufi_geometrique", label: "★ Labyrinthe Kufi Architectural", category: "Haute Complexité / Prestige", desc: "Entrelacs orthogonaux inspirés de l'art koufique" },
  { id: "cathedrale_ogives", label: "★ Vitrail Rosace & Triple Ogive", category: "Haute Complexité / Prestige", desc: "Architecture gothique lancéolée à 16 rayons" },
  { id: "parametrique_3d", label: "★ Paramétrique 3D — Vague Topographique", category: "Haute Complexité / Prestige", desc: "Effet relief 3D par modulation d'ouvertures" },

  // Portes & Portails
  { id: "medaillon_porte", label: "Médaillon Central & Treillis (Porte)", category: "Portes & Portails", desc: "Rosace centrale entourée d'un maillage diamant" },
  { id: "sahel_bogolan", label: "Sahel Royal — Bogolan & Cauris", category: "Portes & Portails", desc: "Design exclusif afro-contemporain chevrons et cauris" },
  { id: "alhambra_imperial", label: "Alhambra Impérial — Double Coupole", category: "Portes & Portails", desc: "Double arche brisée, rosace et colonnes ajourées" },
  { id: "baobab_sacre", label: "Baobab Sacré & Soleil Levant", category: "Portes & Portails", desc: "Tronc puissant, ramures et rayons solaires" },
  { id: "dune_cinetique", label: "Dune & Mirage — Rubans Optiques 3D", category: "Portes & Portails", desc: "Lames ondulantes créant un relief visuel" },
  { id: "arche", label: "Portail Arche Mauresque & Losanges", category: "Portes & Portails", desc: "Coupole ajourée et grille géométrique" },
  { id: "palmier", label: "Palmier Tropical & Rayons", category: "Portes & Portails", desc: "Grand panneau vertical avec palmes rayonnantes" },
  { id: "feuillage", label: "Feuillage Moderne / Claustra", category: "Portes & Portails", desc: "Feuilles stylisées avec nervures ajourées" },
  { id: "art_deco", label: "Art Déco Éventails & Arcs", category: "Portes & Portails", desc: "Éventails géométriques superposés" },

  // Médaillons & Rosaces
  { id: "astrolabe", label: "Constellation Astrolabe Céleste", category: "Médaillons & Rosaces", desc: "Cadran astronomique multi-anneaux et boussole" },
  { id: "mandala_lotus", label: "Mandala Lotus Sacré 16 Pétales", category: "Médaillons & Rosaces", desc: "Rosace florale complexe à 4 couronnes" },
  { id: "kora_harmonie", label: "Kora & Harmonie — Ondes Musicales", category: "Médaillons & Rosaces", desc: "Cordes rayonnantes et arcs vibratoires" },
  { id: "arbre_vie", label: "Arbre de Vie Circulaire", category: "Médaillons & Rosaces", desc: "Branches et racines reliées au cadre" },
  { id: "rosette", label: "Rosace Solaire 3 Couronnes", category: "Médaillons & Rosaces", desc: "Étoile rayonnante symétrique" },

  // Grilles & Garde-corps
  { id: "zellige_labyrinthe", label: "Labyrinthe Zellige & Croix Berbères", category: "Grilles & Garde-corps", desc: "Pavage géométrique haute densité" },
  { id: "bambou_zen", label: "Bambou Zen & Tiges Entrecroisées", category: "Grilles & Garde-corps", desc: "Cannes segmentées et feuillage léger" },
  { id: "vortex_fibonacci", label: "Vortex Géométrique / Spirale", category: "Grilles & Garde-corps", desc: "Tourbillon de facettes triangulaires" },
  { id: "moucharabieh", label: "Moucharabieh Étoiles 8 Branches", category: "Grilles & Garde-corps", desc: "Grille orientale traditionnelle" },
  { id: "vagues", label: "Ondes & Vagues Dynamiques", category: "Grilles & Garde-corps", desc: "Idéal balcon et garde-corps" },
  { id: "nid_abeille", label: "Alvéoles Nid d'Abeille", category: "Grilles & Garde-corps", desc: "Hexagones dégradés modernes" },
];

/** Bibliothèque de 26 modèles complets et rigides prêts pour la découpe laser/plasma. */
export function generateLibraryMotif(type: LibraryMotifId): { polys: Poly[]; w: number; h: number } {
  const polys: Poly[] = [];

  if (type === "rosette") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    const rings = [140, 260, 385];
    rings.forEach((r, idx) => {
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
        const cx = 120 + c * 190;
        const cy = 120 + r * 190;
        const star: Poly = [];
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const rad = k % 2 === 0 ? 74 : 34;
          star.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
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
    const leaves = 26;
    for (let i = 0; i < leaves; i++) {
      const a = Math.PI * 1.12 + (i / (leaves - 1)) * Math.PI * 0.76;
      const dist = i % 2 === 0 ? 340 : 255;
      const lx = cx + Math.cos(a) * dist;
      const ly = cy + 40 + Math.sin(a) * dist;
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
      const y = 780 + row * 150;
      const trunkHalf = 35 + row * 4;
      polys.push([[90, y], [cx - trunkHalf, y - 20], [cx - trunkHalf, y + 85], [90, y + 105]]);
      polys.push([[cx + trunkHalf, y - 20], [810, y], [810, y + 105], [cx + trunkHalf, y + 85]]);
    }
    const fronds = 13;
    for (let i = 0; i < fronds; i++) {
      const a = -Math.PI * 0.92 + (i / (fronds - 1)) * Math.PI * 0.84;
      const rIn = 65, rOut = 370;
      const da = 0.08;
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
    const rows = 5, cols = 2;
    const cellW = 390, cellH = 380;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = 60 + c * cellW + cellW / 2;
        const cy = 100 + (r + 1) * cellH;
        const arcs = 4;
        for (let aIdx = 0; aIdx < arcs; aIdx++) {
          const rIn = 45 + aIdx * 72;
          const rOut = rIn + 46;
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
    const bands = 7;
    for (let b = 0; b < bands; b++) {
      const baseY = 110 + b * 128;
      const topPts: Poly = [];
      const botPts: Poly = [];
      const steps = 36;
      for (let i = 0; i <= steps; i++) {
        const x = 60 + (i / steps) * (w - 120);
        const wave = Math.sin((i / steps) * Math.PI * 3 + b * 0.6) * 38;
        topPts.push([x, baseY + wave - 34]);
        botPts.unshift([x, baseY + wave + 34]);
      }
      polys.push([...topPts, ...botPts]);
    }
    return { polys, w, h };
  }

  if (type === "nid_abeille") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    const stepX = 115, stepY = 100;
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        const hx = cx + col * stepX + (Math.abs(row) % 2 === 1 ? stepX / 2 : 0);
        const hy = cy + row * stepY;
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
        const dx = 110 + col * 170;
        const dy = 135 + row * 166;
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
      for (const x of [170, 450, 730]) {
        polys.push([[x, y - 62], [x + 85, y], [x, y + 62], [x - 85, y]]);
      }
      for (const x of [310, 590]) {
        polys.push([[x - 38, y - 55], [x + 38, y - 55], [x, y], [x + 38, y + 55], [x - 38, y + 55], [x, y]]);
      }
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
    for (let i = -3; i <= 3; i++) {
      const lx = cx + i * 105, ly = 560 + Math.abs(i) * 24;
      polys.push([[lx - 38, ly], [lx, ly - 52], [lx + 38, ly], [lx, ly + 42]]);
    }
    for (let i = -2; i <= 2; i++) {
      const lx = cx + i * 115, ly = 685 + Math.abs(i) * 18;
      polys.push([[lx - 34, ly], [lx, ly - 44], [lx + 34, ly], [lx, ly + 36]]);
    }
    for (let row = 0; row < 6; row++) {
      const y = 830 + row * 175;
      const trunkW = 115 + (row === 0 || row === 5 ? 45 : 0);
      polys.push([[80, y], [cx - trunkW, y - 25], [cx - trunkW, y + 115], [80, y + 135]]);
      polys.push([[cx + trunkW, y - 25], [820, y], [820, y + 135], [cx + trunkW, y + 115]]);
    }
    for (let i = -2; i <= 2; i++) {
      const rx = cx + i * 120;
      polys.push([[rx - 36, 1960], [rx, 1885], [rx + 36, 1960]]);
    }
    return { polys, w, h };
  }

  if (type === "dune_cinetique") {
    const w = 900, h = 2100;
    const cols = 7, colStep = (w - 140) / cols;
    for (let c = 0; c < cols; c++) {
      const baseX = 70 + c * colStep + colStep / 2;
      const leftPts: Poly = [], rightPts: Poly = [];
      const steps = 42;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, y = 80 + t * (h - 160);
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
      const r = k % 4 === 0 ? 85 : k % 2 === 0 ? 62 : 24;
      compass.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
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
      const halfH = Math.sqrt(Math.max(0, 210 * 210 - (i * 38) * (i * 38)));
      if (halfH > 35) {
        polys.push([[x - 10, cy - halfH], [x + 10, cy - halfH], [x + 10, cy + halfH], [x - 10, cy + halfH]]);
      }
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
    const stalks = [140, 310, 500, 690, 860];
    stalks.forEach((sx, idx) => {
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
    const rings = 6, sectors = 16;
    for (let rIdx = 0; rIdx < rings; rIdx++) {
      const r0 = 75 + rIdx * 62, r1 = r0 + 44, twist = rIdx * 0.22;
      for (let s = 0; s < sectors; s++) {
        const a0 = twist + (s / sectors) * Math.PI * 2 + 0.03;
        const a1 = twist + ((s + 1) / sectors) * Math.PI * 2 - 0.03;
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

  // --- 6 NOUVEAUX MODÈLES HAUTE COMPLEXITÉ / PRESTIGE ---

  if (type === "grand_portail_royal") {
    const w = 900, h = 2100, cx = 450;
    const centersY = [390, 1050, 1710];
    // 3 grands médaillons rayonnants superposés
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
    // Dentelle géométrique haute densité remplissant tout l'espace autour des 3 rosaces
    for (let col = 0; col < 9; col++) {
      for (let row = 0; row < 22; row++) {
        const dx = 85 + col * 91;
        const dy = 85 + row * 92;
        const nearMedallion = centersY.some((cy, idx) => Math.hypot(dx - cx, dy - cy) < (idx === 1 ? 305 : 265));
        if (nearMedallion) continue;
        polys.push([
          [dx, dy - 32],
          [dx + 32, dy],
          [dx, dy + 32],
          [dx - 32, dy],
        ]);
      }
    }
    return { polys, w, h };
  }

  if (type === "cordoue_12_pointes") {
    const w = 1000, h = 1000;
    const centers: Pt[] = [
      [280, 280], [720, 280], [500, 500], [280, 720], [720, 720],
    ];
    for (const [cx, cy] of centers) {
      // Étoile à 12 pointes + couronne de 12 pétales losanges
      const star12: Poly = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const r = k % 2 === 0 ? 88 : 42;
        star12.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      polys.push(star12);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = cx + Math.cos(a) * 138;
        const py = cy + Math.sin(a) * 138;
        const cos = Math.cos(a), sin = Math.sin(a);
        const local: Pt[] = [[-30, 0], [0, -18], [30, 0], [0, 18]];
        polys.push(local.map(([lx, ly]) => [px + lx * cos - ly * sin, py + lx * sin + ly * cos]));
      }
    }
    // Croix d'angle et de bordure pour verrouiller toute la grille
    const joints: Pt[] = [[500, 140], [140, 500], [860, 500], [500, 860]];
    for (const [jx, jy] of joints) {
      polys.push([
        [jx - 16, jy - 54], [jx + 16, jy - 54], [jx + 16, jy - 16], [jx + 54, jy - 16],
        [jx + 54, jy + 16], [jx + 16, jy + 16], [jx + 16, jy + 54], [jx - 16, jy + 54],
        [jx - 16, jy + 16], [jx - 54, jy + 16], [jx - 54, jy - 16], [jx - 16, jy - 16],
      ]);
    }
    return { polys, w, h };
  }

  if (type === "fresque_savane") {
    const w = 1500, h = 2200;
    // Grand soleil rayonnant en haut à droite
    const sunX = 1120, sunY = 440;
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
    // Nuages & oiseaux géométriques en haut à gauche
    for (let i = 0; i < 5; i++) {
      const bx = 220 + i * 135, by = 280 + (i % 2) * 75;
      polys.push([[bx - 45, by], [bx, by - 26], [bx + 45, by], [bx, by - 8]]);
    }
    // Ajours architecturaux encadrant 2 grands acacias/baobabs (gauche & droite)
    for (let row = 0; row < 7; row++) {
      const y = 780 + row * 165;
      // Fenêtres verticales à gauche, au centre et à droite des troncs
      polys.push([[90, y], [290, y - 20], [290, y + 105], [90, y + 125]]);
      polys.push([[510, y - 20], [990, y - 20], [990, y + 105], [510, y + 105]]);
      polys.push([[1210, y - 20], [1410, y], [1410, y + 125], [1210, y + 105]]);
    }
    // Herbes hautes de savane ajourées sur toute la base inférieure
    for (let i = 0; i < 22; i++) {
      const gx = 95 + i * 62;
      const gh = 110 + (i % 3) * 45;
      polys.push([[gx - 14, 2110], [gx + (i % 2 === 0 ? 12 : -12), 2110 - gh], [gx + 14, 2110]]);
    }
    return { polys, w, h };
  }

  if (type === "kufi_geometrique") {
    const w = 1000, h = 1000, cx = 500, cy = 500;
    // 4 cadres concentriques segmentés par des ponts orthogonaux en croix
    const rings = [110, 200, 290, 380];
    rings.forEach((r, idx) => {
      const thick = 34;
      const gap = 36;
      // 4 segments en L (Haut-Gauche, Haut-Droit, Bas-Droit, Bas-Gauche)
      const quads: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      quads.forEach(([sx, sy], qIdx) => {
        if ((idx + qIdx) % 2 === 0) {
          // Barre horizontale du quadrant
          const x0 = cx + sx * gap;
          const x1 = cx + sx * r;
          const y0 = cy + sy * (r - thick);
          const y1 = cy + sy * r;
          polys.push([
            [Math.min(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.max(y0, y1)],
            [Math.min(x0, x1), Math.max(y0, y1)],
          ]);
        } else {
          // Barre verticale du quadrant
          const x0 = cx + sx * (r - thick);
          const x1 = cx + sx * r;
          const y0 = cy + sy * gap;
          const y1 = cy + sy * r;
          polys.push([
            [Math.min(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.min(y0, y1)],
            [Math.max(x0, x1), Math.max(y0, y1)],
            [Math.min(x0, x1), Math.max(y0, y1)],
          ]);
        }
      });
    });
    // Cœur géométrique central
    polys.push([[cx - 42, cy - 42], [cx + 42, cy - 42], [cx + 42, cy + 42], [cx - 42, cy + 42]]);
    return { polys, w, h };
  }

  if (type === "cathedrale_ogives") {
    const w = 900, h = 2100, cx = 450;
    // Grande rosace gothique supérieure (16 rayons)
    const roseY = 440;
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
    // 3 lancettes ogivales verticales en partie basse (segmentées en 3 étages pour rigidité maximale)
    const lancetX = [210, 450, 690];
    for (const lx of lancetX) {
      // Pointe ogivale supérieure
      polys.push([[lx - 72, 1060], [lx, 870], [lx + 72, 1060]]);
      // 2 registres verticaux inférieurs
      polys.push([[lx - 72, 1110], [lx + 72, 1110], [lx + 72, 1520], [lx - 72, 1520]]);
      polys.push([[lx - 72, 1570], [lx + 72, 1570], [lx + 72, 1980], [lx - 72, 1980]]);
    }
    return { polys, w, h };
  }

  // "parametrique_3d" : Grille paramétrique modulée créant une vague topographique 3D
  const w = 900, h = 2100;
  const cols = 10, rows = 24;
  const stepX = (w - 120) / cols;
  const stepY = (h - 140) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = 60 + c * stepX + stepX / 2;
      const cy = 70 + r * stepY + stepY / 2;
      // Onde diagonale qui fait varier la taille de chaque cellule hexagonale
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
const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function toDXF(outer: Poly, cuts: Poly[], totalH: number, floatingIndices: number[] = []): string {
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
    L.push("0", "LWPOLYLINE", "8", layer, "62", String(color), "90", String(p.length), "70", "1");
    for (const [x, y] of p) L.push("10", f(x), "20", f(totalH - y));
  };
  add(outer, "CONTOUR_EXTERIEUR", 7);
  cuts.forEach((c, idx) => {
    if (floatSet.has(idx)) add(c, "ZONES_FRAGILES_ILOTS", 2);
    else add(c, "DECOUPE_INTERIEURE", 1);
  });
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\n") + "\n";
}

export const polyToPath = (p: Poly) =>
  "M" + p.map(([x, y]) => `${f(x)} ${f(y)}`).join("L") + "Z";

export function toSVG(outer: Poly, cuts: Poly[], w: number, totalH: number): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(totalH)}mm" viewBox="0 0 ${f(w)} ${f(totalH)}">
<g fill="none" stroke-width="0.2">
<path id="contour" stroke="#000" d="${polyToPath(outer)}"/>
<path id="decoupe" stroke="#f00" d="${cuts.map(polyToPath).join("")}"/>
</g>
</svg>`;
}
