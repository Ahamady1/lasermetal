import type { Poly, Pt } from "./cad";
import { polyArea } from "./cad";

export type StandardSheetSize = {
  id: string;
  label: string;
  w: number;
  h: number;
};

export const STANDARD_SHEETS: StandardSheetSize[] = [
  { id: "s_2000_1000", label: "Petit format (2000 × 1000 mm)", w: 2000, h: 1000 },
  { id: "s_2500_1250", label: "Format moyen (2500 × 1250 mm)", w: 2500, h: 1250 },
  { id: "s_3000_1500", label: "Grand format (3000 × 1500 mm)", w: 3000, h: 1500 },
];

export type PlacedPanel = {
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  label: string;
};

export type NestingResult = {
  sheetW: number;
  sheetH: number;
  panelsPerSheet: number;
  sheetsNeeded: number;
  placedOnFirstSheet: PlacedPanel[];
  utilizationPct: number;
  scrapPct: number;
  rotatedBest: boolean;
};

/**
 * Calcule le calepinage optimal d'un ou plusieurs panneaux sur une feuille tôle standard.
 */
export function computeSheetNesting(
  panelW: number,
  panelH: number,
  quantityNeeded: number,
  sheetW: number,
  sheetH: number,
  kerfGapMm = 8,
  edgeMarginMm = 10,
): NestingResult {
  const usableW = Math.max(10, sheetW - 2 * edgeMarginMm);
  const usableH = Math.max(10, sheetH - 2 * edgeMarginMm);

  const fitOrientation = (pw: number, ph: number) => {
    if (pw > usableW || ph > usableH) return { cols: 0, rows: 0, count: 0 };
    const cols = Math.floor((usableW + kerfGapMm) / (pw + kerfGapMm));
    const rows = Math.floor((usableH + kerfGapMm) / (ph + kerfGapMm));
    return { cols, rows, count: cols * rows };
  };

  const normal = fitOrientation(panelW, panelH);
  const rotated = fitOrientation(panelH, panelW);

  const useRotated = rotated.count > normal.count;
  const best = useRotated ? rotated : normal;
  const effW = useRotated ? panelH : panelW;
  const effH = useRotated ? panelW : panelH;

  const placed: PlacedPanel[] = [];
  if (best.count > 0) {
    let idx = 0;
    for (let r = 0; r < best.rows; r++) {
      for (let c = 0; c < best.cols; c++) {
        if (idx >= Math.max(quantityNeeded, best.count)) break;
        placed.push({
          x: edgeMarginMm + c * (effW + kerfGapMm),
          y: edgeMarginMm + r * (effH + kerfGapMm),
          w: effW,
          h: effH,
          rotated: useRotated,
          label: `P${idx + 1}`,
        });
        idx++;
      }
    }
  }

  const panelsPerSheet = Math.max(0, best.count);
  const sheetsNeeded = panelsPerSheet > 0 ? Math.ceil(Math.max(1, quantityNeeded) / panelsPerSheet) : 0;
  const activeCountOnSheet1 = Math.min(panelsPerSheet, Math.max(1, quantityNeeded));

  const sheetArea = sheetW * sheetH;
  const usedArea = activeCountOnSheet1 * panelW * panelH;
  const utilizationPct = Math.min(100, (usedArea / Math.max(1, sheetArea)) * 100);
  const scrapPct = Math.max(0, 100 - utilizationPct);

  return {
    sheetW,
    sheetH,
    panelsPerSheet,
    sheetsNeeded,
    placedOnFirstSheet: placed.slice(0, activeCountOnSheet1),
    utilizationPct,
    scrapPct,
    rotatedBest: useRotated,
  };
}

/**
 * Génère un fichier DXF complet du plan d'imbrication sur feuille standard.
 */
export function buildNestedSheetDXF(
  nesting: NestingResult,
  outer: Poly,
  cuts: Poly[],
  panelW: number,
  panelH: number,
): string {
  const out: string[] = [
    "0", "SECTION", "2", "HEADER",
    "9", "$INSUNITS", "70", "4",
    "0", "ENDSEC",
    "0", "SECTION", "2", "ENTITIES",
  ];

  const writePoly = (poly: Poly, layer: string, color: number) => {
    if (poly.length < 3) return;
    out.push(
      "0", "LWPOLYLINE",
      "8", layer,
      "62", String(color),
      "90", String(poly.length),
      "70", "1",
    );
    for (const [x, y] of poly) {
      out.push("10", x.toFixed(3), "20", (nesting.sheetH - y).toFixed(3));
    }
  };

  // Contour de la feuille brute du commerce
  writePoly(
    [
      [0, 0],
      [nesting.sheetW, 0],
      [nesting.sheetW, nesting.sheetH],
      [0, nesting.sheetH],
    ],
    "FEUILLE_BRUTE",
    3,
  );

  // Chaque panneau imbriqué
  for (const p of nesting.placedOnFirstSheet) {
    const transformPt = ([x, y]: Pt): Pt => {
      if (!p.rotated) return [p.x + x, p.y + y];
      return [p.x + (panelH - y), p.y + x];
    };
    writePoly(outer.map(transformPt), "CONTOUR_PANNEAU", 7);
    for (const c of cuts) {
      writePoly(c.map(transformPt), "DECOUPE_INTERIEURE", 1);
    }
  }

  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\n");
}

export type GCodeOptions = {
  machineType: "laser" | "plasma";
  thicknessMm: number;
  totalH: number;
  leadInMm?: number;
  pierceDelaySec?: number;
};

/**
 * Recommande la vitesse d'avance (mm/min) selon le procédé et l'épaisseur acier.
 */
export function recommendedFeedRate(machineType: "laser" | "plasma", thicknessMm: number): number {
  if (machineType === "laser") {
    if (thicknessMm <= 1.5) return 6500;
    if (thicknessMm <= 2) return 4800;
    if (thicknessMm <= 3) return 3200;
    if (thicknessMm <= 4) return 2200;
    return 1400;
  }
  if (thicknessMm <= 2) return 3400;
  if (thicknessMm <= 3) return 2600;
  if (thicknessMm <= 4) return 1900;
  return 1200;
}

/**
 * Génère le programme G-Code CNC (.nc / .tap) prêt pour Mach3, SheetCam, Starfire ou CypCut.
 * Coupe les contours intérieurs du plus petit au plus grand, puis le contour extérieur en dernier.
 */
export function toGCode(outer: Poly, cuts: Poly[], opts: GCodeOptions): string {
  const feedRate = recommendedFeedRate(opts.machineType, opts.thicknessMm);
  const leadIn = opts.leadInMm ?? (opts.machineType === "plasma" ? 4 : 2.5);
  const pierceDelay = opts.pierceDelaySec ?? (opts.machineType === "plasma" ? 0.6 : 0.15);

  // Trier les ajours du plus petit au plus grand pour éviter que la tôle ne bouge
  const sortedCuts = [...cuts]
    .filter((p) => p.length >= 3)
    .sort((a, b) => polyArea(a) - polyArea(b));

  const lines: string[] = [
    `(LaserMetal Pro - Programme CNC ${opts.machineType.toUpperCase()})`,
    `(Epaisseur acier: ${opts.thicknessMm} mm | Avance: F${feedRate} mm/min)`,
    "G21 (Unites en millimetres)",
    "G90 (Coordonnees absolues)",
    "G00 Z15.000 (Hauteur de securite)",
    "",
  ];

  const emitLoop = (poly: Poly, isOuter: boolean, label: string) => {
    if (poly.length < 3) return;
    const pts: Pt[] = poly.map(([x, y]) => [x, opts.totalH - y]);
    const [x0, y0] = pts[0]!;
    const [x1, y1] = pts[1]!;

    // Calcul du vecteur normal pour placer l'amorçage (lead-in) côté chute
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const dir = isOuter ? 1 : -1;
    const startX = x0 + nx * leadIn * dir;
    const startY = y0 + ny * leadIn * dir;

    lines.push(`(${label})`);
    lines.push(`G00 X${startX.toFixed(3)} Y${startY.toFixed(3)}`);
    lines.push("G00 Z3.000 (Hauteur d'amorcage)");
    lines.push("M03 (Allumage torche / faisceau laser)");
    if (pierceDelay > 0) {
      lines.push(`G04 P${pierceDelay.toFixed(2)} (Temporisation percage)`);
    }
    lines.push(`G01 Z1.500 F${Math.round(feedRate * 0.5)}`);
    lines.push(`G01 X${x0.toFixed(3)} Y${y0.toFixed(3)} F${feedRate} (Entree sur contour)`);

    for (let i = 1; i < pts.length; i++) {
      const [px, py] = pts[i]!;
      lines.push(`G01 X${px.toFixed(3)} Y${py.toFixed(3)}`);
    }
    lines.push(`G01 X${x0.toFixed(3)} Y${y0.toFixed(3)} (Fermeture contour)`);
    lines.push("M05 (Extinction torche / faisceau)");
    lines.push("G00 Z15.000");
    lines.push("");
  };

  sortedCuts.forEach((c, idx) => emitLoop(c, false, `Contour interieur ${idx + 1}/${sortedCuts.length}`));
  emitLoop(outer, true, "Contour exterieur final");

  lines.push("G00 X0.000 Y0.000 (Retour origine machine)");
  lines.push("M30 (Fin du programme)");

  return lines.join("\n");
                                              }
      
