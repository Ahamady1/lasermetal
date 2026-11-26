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
export const STEEL_DENSITY = 7.85; // kg/dm³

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

/** Converts imagetracerjs tracedata into closed polygons of the dark layers. */
export function tracedataToPolys(td: any): Poly[] {
  const out: Poly[] = [];
  td.layers.forEach((layer: any[], i: number) => {
    const c = td.palette[i];
    if (!c || 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 128) return;
    for (const path of layer) {
      const pts: Poly = [];
      for (const s of path.segments) {
        if (pts.length === 0) pts.push([s.x1, s.y1]);
        if (s.type === "Q") {
          for (const k of [0.25, 0.5, 0.75, 1]) {
            const a = (1 - k) ** 2, b = 2 * (1 - k) * k, d = k * k;
            pts.push([a * s.x1 + b * s.x2 + d * s.x3, a * s.y1 + b * s.y2 + d * s.y3]);
          }
        } else pts.push([s.x2, s.y2]);
      }
      if (pts.length > 2) out.push(pts);
    }
  });
  return out;
}

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

/** DXF (mm, $INSUNITS=4), closed LWPOLYLINE entities, Y axis flipped to DXF convention. */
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
