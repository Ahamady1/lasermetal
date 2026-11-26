export type Pt = [number, number];
export type Poly = Pt[];

export type Preset = { id: string; group: string; label: string; w: number; h: number; stair?: boolean };

export const PRESETS: Preset[] = [
  { id: "t1", group: "Formats de tôle", label: "Tôle 1000 × 2000", w: 1000, h: 2000 },
  { id: "t2", group: "Formats de tôle", label: "Tôle 1250 × 2500", w: 1250, h: 2500 },
  { id: "t3", group: "Formats de tôle", label: "Tôle 1500 × 3000", w: 1500, h: 3000 },
  { id: "p1", group: "Portes & portails", label: "Porte simple 900 × 2100", w: 900, h: 2100 },
  { id: "p2", group: "Portes & portails", label: "Portail 1 battant 1500 × 2200", w: 1500, h: 2200 },
  { id: "f1", group: "Fenêtres", label: "Fenêtre 1200 × 1200", w: 1200, h: 1200 },
  { id: "f2", group: "Fenêtres", label: "Fenêtre haute 1000 × 1400", w: 1000, h: 1400 },
  { id: "g1", group: "Garde-corps", label: "Garde-corps / Balcon 1200 × 1000", w: 1200, h: 1000, stair: true },
];

export const THICKNESSES = [1.5, 2, 3, 4] as const;
export const STEEL_DENSITY = 7.85;

export function sheetStats(w: number, h: number, t: number) {
  const area = (w * h) / 1e6;
  return { area, weight: area * t * STEEL_DENSITY };
}

export type LayoutOpts = {
  w: number; h: number; margin: number; mode: "fit" | "tile"; tileW: number; angleDeg: number;
};

export type Layout = {
  outer: Poly; inner: Poly; cuts: Poly[]; scale: number; cols: number; rows: number;
  totalH: number; rise: number; motifW: number; motifH: number;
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
      if (srcH * scale > ih) { scale = ih / srcH; cols = Math.max(1, Math.floor(iw / (srcW * scale))); rows = 1; }
    }
    const tw = srcW * scale, th = srcH * scale;
    const ox = o.margin + (iw - tw * cols) / 2;
    const oy = o.margin + (ih - th * rows) / 2;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        for (const p of polys)
          cuts.push(p.map(([x, y]) => shear([ox + c * tw + x * scale, oy + r * th + y * scale])));
  }
  const rect = (x0: number, y0: number, x1: number, y1: number): Poly =>
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => shear(p as Pt));
  return {
    outer: rect(0, 0, o.w, o.h),
    inner: rect(o.margin, o.margin, o.w - o.margin, o.h - o.margin),
    cuts, scale, cols, rows, totalH: o.h + rise, rise,
    motifW: srcW * scale, motifH: srcH * scale,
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

function polyArea(pts: Poly): number {
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area += (pts[j]![0] + pts[i]![0]) * (pts[j]![1] - pts[i]![1]);
  }
  return Math.abs(area / 2);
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

/** Décalage parallèle (Offset en mm) d'un polygone fermé, comme "Décalage" dans Illustrator. */
export function offsetPolygon(pts: Poly, deltaMm: number): Poly {
  const n = pts.length;
  if (n < 3 || Math.abs(deltaMm) < 0.01) return pts;
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const p1 = pts[i]!, p2 = pts[(i + 1) % n]!;
    signedArea += p1[0] * p2[1] - p2[0] * p1[1];
  }
  const sign = signedArea >= 0 ? 1 : -1;
  const d = deltaMm * sign;
  const out: Poly = [];

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1];
    const e2x = p2[0] - p1[0], e2y = p2[1] - p1[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    const n1x = (e1y / l1) * d, n1y = (-e1x / l1) * d;
    const n2x = (e2y / l2) * d, n2y = (-e2x / l2) * d;
    let bx = n1x + n2x, by = n1y + n2y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-4) {
      out.push([p1[0] + n1x, p1[1] + n1y]);
    } else {
      bx /= bl; by /= bl;
      const dot = (bx * n1x + by * n1y) / (Math.abs(d) || 1);
      const miter = Math.min(Math.abs(d) / Math.max(0.25, dot), Math.abs(d) * 3);
      out.push([p1[0] + bx * miter, p1[1] + by * miter]);
    }
  }
  return out;
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function toDXF(outer: Poly, cuts: Poly[], totalH: number): string {
  const L: string[] = [
    "0", "SECTION", "2", "HEADER",
    "9", "$ACADVER", "1", "AC1015",
    "9", "$INSUNITS", "70", "4",
    "9", "$MEASUREMENT", "70", "1",
    "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
  ];
  const add = (p: Poly, layer: string, color: number) => {
    L.push("0", "LWPOLYLINE", "8", layer, "62", String(color), "90", String(p.length), "70", "1");
    for (const [x, y] of p) L.push("10", f(x), "20", f(totalH - y));
  };
  add(outer, "CONTOUR", 7);
  for (const c of cuts) add(c, "DECOUPE", 1);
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

const LIVE_SYNC_KEY = "lasermetal_studio_live_v2";

export type StudioSyncPayload = {
  polys: Poly[];
  w: number;
  h: number;
  updatedAt: number;
};

/** Sauvegarde en temps réel l'état de l'atelier pour synchronisation automatique avec la page principale. */
export function syncStudioLive(polys: Poly[], w: number, h: number) {
  if (typeof window === "undefined") return;
  try {
    const payload: StudioSyncPayload = { polys, w, h, updatedAt: Date.now() };
    localStorage.setItem(LIVE_SYNC_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function readStudioLive(): StudioSyncPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LIVE_SYNC_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
  
