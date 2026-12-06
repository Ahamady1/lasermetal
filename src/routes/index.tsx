import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CUSTOM_AUTO_DESIGNS,
  LIBRARY_MOTIFS,
  PRESETS,
  THICKNESSES,
  bridgeToRectPoly,
  computeLayout,
  generateCustomSizedMotif,
  generateLibraryMotif,
  generateStencilTextPolys,
  polyArea,
  polyToPath,
  sheetStats,
  toDXF,
  toSVG,
  tracedataToPolys,
  type BridgeSegment,
  type CustomAutoDesignId,
  type LibraryMotifId,
  type Poly,
  type Pt,
} from "@/lib/cad";

import {
  STANDARD_SHEETS,
  buildNestedSheetDXF,
  computeSheetNesting,
  recommendedFeedRate,
  toGCode,
} from "@/lib/cam";

import {
  cloudCreateAdminCode,
  cloudDeleteAdminCode,
  cloudListAdminCodes,
  cloudToggleAdminCode,
  verifyExportCode,
  verifyPlatformCode,
  type CloudAdminCode,
} from "@/lib/access.functions";

function escapeHtml(v: string) {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LaserMetal Pro — Studio CAO / FAO Découpe Laser & Plasma" },
      { name: "description", content: "Redressez la perspective, vérifiez la rigidité, dimensionnez en mm et exportez en DXF 1:1 et G-Code." },
      { name: "theme-color", content: "#0d0d0d" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
  }),
  component: App,
});

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src;
  });
}

async function fileToDataUrl(file: File, max = 1800) {
  const img = await loadImage(URL.createObjectURL(file));
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { url: c.toDataURL("image/png"), w: c.width, h: c.height };
}

function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function computeHomography(src: Pt[], dst: Pt[]): number[] {
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [xs, ys] = src[i]!;
    const [xd, yd] = dst[i]!;
    A.push([xs, ys, 1, 0, 0, 0, -xd * xs, -xd * ys]);
    B.push(xd);
    A.push([0, 0, 0, xs, ys, 1, -yd * xs, -yd * ys]);
    B.push(yd);
  }
  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k]![i]!) > Math.abs(A[maxRow]![i]!)) maxRow = k;
    [A[i], A[maxRow]] = [A[maxRow]!, A[i]!];
    [B[i], B[maxRow]] = [B[maxRow]!, B[i]!];
    for (let k = i + 1; k < n; k++) {
      const f = A[k]![i]! / A[i]![i]!;
      for (let j = i; j < n; j++) A[k]![j]! -= f * A[i]![j]!;
      B[k]! -= f * B[i]!;
    }
  }
  const h = new Array<number>(9).fill(1);
  for (let i = n - 1; i >= 0; i--) {
    let sum = B[i]!;
    for (let j = i + 1; j < n; j++) sum -= A[i]![j]! * h[j]!;
    h[i] = sum / A[i]![i]!;
  }
  return h;
}

async function warpPerspective(srcUrl: string, cornersNorm: Pt[]): Promise<string> {
  const img = await loadImage(srcUrl);
  const sw = img.width, sh = img.height;
  const srcPts: Pt[] = cornersNorm.map(([nx, ny]) => [nx * sw, ny * sh]);

  const topW = Math.hypot(srcPts[1]![0] - srcPts[0]![0], srcPts[1]![1] - srcPts[0]![1]);
  const botW = Math.hypot(srcPts[2]![0] - srcPts[3]![0], srcPts[2]![1] - srcPts[3]![1]);
  const leftH = Math.hypot(srcPts[3]![0] - srcPts[0]![0], srcPts[3]![1] - srcPts[0]![1]);
  const rightH = Math.hypot(srcPts[2]![0] - srcPts[1]![0], srcPts[2]![1] - srcPts[1]![1]);

  let dw = Math.round(Math.max(topW, botW));
  let dh = Math.round(Math.max(leftH, rightH));
  const scale = Math.min(1800 / Math.max(dw, dh, 1), 2);
  dw = Math.max(100, Math.round(dw * scale));
  dh = Math.max(100, Math.round(dh * scale));

  const dstPts: Pt[] = [[0, 0], [dw, 0], [dw, dh], [0, dh]];
  const H = computeHomography(dstPts, srcPts);

  const sCanvas = document.createElement("canvas");
  sCanvas.width = sw; sCanvas.height = sh;
  const sCtx = sCanvas.getContext("2d")!;
  sCtx.drawImage(img, 0, 0);
  const sData = sCtx.getImageData(0, 0, sw, sh).data;

  const dCanvas = document.createElement("canvas");
  dCanvas.width = dw; dCanvas.height = dh;
  const dCtx = dCanvas.getContext("2d")!;
  const dImg = dCtx.createImageData(dw, dh);
  const dData = dImg.data;

  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const denom = H[6]! * x + H[7]! * y + 1;
      const sx = (H[0]! * x + H[1]! * y + H[2]!) / denom;
      const sy = (H[3]! * x + H[4]! * y + H[5]!) / denom;
      const di = (y * dw + x) * 4;

      if (sx >= 0 && sx < sw - 1 && sy >= 0 && sy < sh - 1) {
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        const fx = sx - x0, fy = sy - y0;
        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;
        for (let c = 0; c < 3; c++) {
          const v0 = sData[i00 + c]! * (1 - fx) + sData[i10 + c]! * fx;
          const v1 = sData[i01 + c]! * (1 - fx) + sData[i11 + c]! * fx;
          dData[di + c] = Math.round(v0 * (1 - fy) + v1 * fy);
        }
        dData[di + 3] = 255;
      } else {
        dData[di] = dData[di + 1] = dData[di + 2] = dData[di + 3] = 255;
      }
    }
  }
  dCtx.putImageData(dImg, 0, 0);
  return dCanvas.toDataURL("image/png");
}

function buildDecorativeBorderPolys(
  w: number,
  h: number,
  margin: number,
  style: "none" | "slots" | "double_slots" | "diamonds",
  angleDeg: number,
): Poly[] {
  if (style === "none" || margin < 18) return [];
  const t = Math.tan((Math.max(0, Math.min(60, angleDeg)) * Math.PI) / 180);
  const shear = ([x, y]: Pt): Pt => [x, y + (w - x) * t];

  const bandCenter = margin * 0.52;
  const bandThick = Math.max(4, Math.min(10, margin * 0.22));
  const polys: Poly[] = [];

  const addRectSlot = (x0: number, y0: number, x1: number, y1: number) => {
    if (x1 - x0 < 4 || y1 - y0 < 4) return;
    polys.push(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map((pt) => shear(pt as Pt)),
    );
  };

  if (style === "slots" || style === "double_slots") {
    const slotLen = 85;
    const gap = 22;
    const step = slotLen + gap;
    const startX = bandCenter + bandThick;
    const endX = w - bandCenter - bandThick;
    const cols = Math.max(1, Math.floor((endX - startX + gap) / step));
    const actualStepX = (endX - startX + gap) / cols;

    for (let c = 0; c < cols; c++) {
      const x0 = startX + c * actualStepX;
      const x1 = x0 + actualStepX - gap;
      addRectSlot(x0, bandCenter - bandThick / 2, x1, bandCenter + bandThick / 2);
      addRectSlot(x0, h - bandCenter - bandThick / 2, x1, h - bandCenter + bandThick / 2);
      if (style === "double_slots" && margin >= 34) {
        const innerC = bandCenter + bandThick * 1.45;
        addRectSlot(x0 + 8, innerC - bandThick * 0.35, x1 - 8, innerC + bandThick * 0.35);
        addRectSlot(x0 + 8, h - innerC - bandThick * 0.35, x1 - 8, h - innerC + bandThick * 0.35);
      }
    }

    const startY = bandCenter + bandThick;
    const endY = h - bandCenter - bandThick;
    const rows = Math.max(1, Math.floor((endY - startY + gap) / step));
    const actualStepY = (endY - startY + gap) / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = startY + r * actualStepY;
      const y1 = y0 + actualStepY - gap;
      addRectSlot(bandCenter - bandThick / 2, y0, bandCenter + bandThick / 2, y1);
      addRectSlot(w - bandCenter - bandThick / 2, y0, w - bandCenter + bandThick / 2, y1);
    }
  } else if (style === "diamonds") {
    const r = Math.max(5, Math.min(11, margin * 0.24));
    const step = r * 3.4;
    const addDiamond = (cx: number, cy: number) => {
      polys.push(
        [
          [cx, cy - r],
          [cx + r * 1.25, cy],
          [cx, cy + r],
          [cx - r * 1.25, cy],
        ].map((pt) => shear(pt as Pt)),
      );
    };
    const countX = Math.max(2, Math.floor((w - 2 * bandCenter) / step));
    const stepX = (w - 2 * bandCenter) / countX;
    for (let i = 0; i <= countX; i++) {
      const x = bandCenter + i * stepX;
      addDiamond(x, bandCenter);
      addDiamond(x, h - bandCenter);
    }
    const countY = Math.max(2, Math.floor((h - 2 * bandCenter) / step));
    const stepY = (h - 2 * bandCenter) / countY;
    for (let j = 1; j < countY; j++) {
      const y = bandCenter + j * stepY;
      addDiamond(bandCenter, y);
      addDiamond(w - bandCenter, y);
    }
  }

  return polys;
}

function normalizeImportedPolys(rawPolys: Poly[]): { polys: Poly[]; w: number; h: number } {
  const valid = rawPolys.filter((p) => p.length >= 3 && polyArea(p) > 0.1);
  if (valid.length === 0) return { polys: [], w: 0, h: 0 };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of valid) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  const totalW = Math.max(1, maxX - minX);
  const totalH = Math.max(1, maxY - minY);
  const boxArea = totalW * totalH;
  const innerOnly = valid.filter((p) => polyArea(p) < boxArea * 0.96);
  const chosen = innerOnly.length > 0 ? innerOnly : valid;

  minX = Infinity; minY = Infinity; maxX = -Infinity; maxY = -Infinity;
  for (const poly of chosen) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  const w = Math.max(10, maxX - minX);
  const h = Math.max(10, maxY - minY);
  const normalized = chosen.map((p) => p.map(([x, y]) => [x - minX, y - minY] as Pt));
  return { polys: normalized, w, h };
}

function parseExternalDXF(dxfText: string): { polys: Poly[]; w: number; h: number } {
  const lines = dxfText.split(/\r?\n/).map((l) => l.trim());
  const pairs: { code: number; val: string }[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i]!, 10);
    if (!Number.isNaN(code)) pairs.push({ code, val: lines[i + 1]! });
  }

  const polys: Poly[] = [];
  let inEntities = false;
  let entityType = "";
  let pts: Poly = [];
  let cx = 0, cy = 0, radius = 0;
  let lastX = 0, lastY = 0;
  let hasX = false;

  const flushEntity = () => {
    if (entityType === "LWPOLYLINE" || entityType === "POLYLINE") {
      if (pts.length >= 3) {
        polys.push(pts.map(([x, y]) => [x, -y] as Pt));
      }
    } else if (entityType === "CIRCLE" && radius > 0) {
      const circle: Poly = [];
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        circle.push([cx + Math.cos(a) * radius, -(cy + Math.sin(a) * radius)]);
      }
      polys.push(circle);
    }
    pts = [];
    radius = 0;
    hasX = false;
  };

  for (let i = 0; i < pairs.length; i++) {
    const { code, val } = pairs[i]!;
    if (code === 2 && val === "ENTITIES") {
      inEntities = true;
      continue;
    }
    if (!inEntities) continue;
    if (code === 0) {
      flushEntity();
      if (val === "ENDSEC" || val === "EOF") break;
      entityType = val;
      continue;
    }

    if (entityType === "LWPOLYLINE") {
      if (code === 10) {
        lastX = parseFloat(val);
        hasX = true;
      } else if (code === 20 && hasX) {
        lastY = parseFloat(val);
        pts.push([lastX, lastY]);
        hasX = false;
      }
    } else if (entityType === "VERTEX") {
      if (code === 10) lastX = parseFloat(val);
      else if (code === 20) pts.push([lastX, parseFloat(val)]);
    } else if (entityType === "CIRCLE") {
      if (code === 10) cx = parseFloat(val);
      else if (code === 20) cy = parseFloat(val);
      else if (code === 40) radius = parseFloat(val);
    }
  }
  flushEntity();

  return normalizeImportedPolys(polys);
}

function parseExternalSVG(svgText: string): { polys: Poly[]; w: number; h: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, "image/svg+xml");
  const svgEl = doc.querySelector("svg");
  if (!svgEl) return { polys: [], w: 0, h: 0 };

  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-99999px";
  host.style.top = "-99999px";
  host.style.visibility = "hidden";
  const cloned = svgEl.cloneNode(true) as SVGSVGElement;
  host.appendChild(cloned);
  document.body.appendChild(host);

  const polys: Poly[] = [];
  try {
    const geomEls = cloned.querySelectorAll("path, polygon, polyline, rect, circle, ellipse");
    geomEls.forEach((el) => {
      const geom = el as SVGGeometryElement;
      if (typeof geom.getTotalLength !== "function") return;
      const len = geom.getTotalLength();
      if (!len || len < 1) return;

      if (el.tagName.toLowerCase() === "path") {
        const d = el.getAttribute("d") || "";
        const subPaths = d.split(/(?=[Mm])/).map((s) => s.trim()).filter(Boolean);
        if (subPaths.length > 1) {
          for (const sub of subPaths) {
            const tempPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
            tempPath.setAttribute("d", sub);
            cloned.appendChild(tempPath);
            const subLen = tempPath.getTotalLength();
            if (subLen > 1) {
              const steps = Math.min(180, Math.max(12, Math.round(subLen / 3)));
              const poly: Poly = [];
              for (let s = 0; s < steps; s++) {
                const p = tempPath.getPointAtLength((s / steps) * subLen);
                poly.push([p.x, p.y]);
              }
              polys.push(poly);
            }
            cloned.removeChild(tempPath);
          }
          return;
        }
      }

      const steps = Math.min(200, Math.max(12, Math.round(len / 3)));
      const poly: Poly = [];
      for (let s = 0; s < steps; s++) {
        const p = geom.getPointAtLength((s / steps) * len);
        poly.push([p.x, p.y]);
      }
      polys.push(poly);
    });
  } finally {
    document.body.removeChild(host);
  }

  return normalizeImportedPolys(polys);
}

type DrawTool = "select" | "bridge" | "freehand" | "polygon" | "circle" | "rect" | "diamond" | "star";
type TransformMode =
  | { kind: "move"; lastPt: Pt }
  | { kind: "rotate"; center: Pt; startAngle: number; initialPolys: Poly[] }
  | { kind: "resize"; anchor: Pt; initialBounds: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number }; initialPolys: Poly[] };

function buildShapePoly(tool: DrawTool, p0: Pt, p1: Pt): Poly {
  const [x0, y0] = p0;
  const [x1, y1] = p1;
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (maxX - minX) / 2;
  const ry = (maxY - minY) / 2;

  if (tool === "rect") {
    return [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ];
  }
  if (tool === "diamond") {
    return [
      [cx, minY],
      [maxX, cy],
      [cx, maxY],
      [minX, cy],
    ];
  }
  if (tool === "circle") {
    const r = Math.hypot(x1 - x0, y1 - y0);
    const pts: Poly = [];
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([x0 + Math.cos(a) * r, y0 + Math.sin(a) * r]);
    }
    return pts;
  }
  if (tool === "star") {
    const rOut = Math.hypot(x1 - x0, y1 - y0);
    const rIn = rOut * 0.42;
    const pts: Poly = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? rOut : rIn;
      pts.push([x0 + Math.cos(a) * r, y0 + Math.sin(a) * r]);
    }
    return pts;
  }
  return [
    [cx - rx, cy - ry],
    [cx + rx, cy - ry],
    [cx + rx, cy + ry],
    [cx - rx, cy + ry],
  ];
}

function polyBounds(poly: Poly) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of poly) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function multiPolyBounds(polys: Poly[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polys) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function rotatePoint(pt: Pt, center: Pt, rad: number): Pt {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt[0] - center[0];
  const dy = pt[1] - center[1];
  return [center[0] + dx * cos - dy * sin, center[1] + dx * sin + dy * cos];
}

function pointInPolyHit(pt: Pt, poly: Poly): boolean {
  let inside = false;
  const [x, y] = pt;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function mirrorPolys(basePolys: Poly[], areaW: number, areaH: number, mirrorX: boolean, mirrorY: boolean): Poly[] {
  let out: Poly[] = basePolys.map((p) => p.map(([x, y]) => [x, y] as Pt));
  if (mirrorX) {
    const mirrored = out.map((p) => [...p].reverse().map(([x, y]) => [areaW - x, y] as Pt));
    out = [...out, ...mirrored];
  }
  if (mirrorY) {
    const mirrored = out.map((p) => [...p].reverse().map(([x, y]) => [x, areaH - y] as Pt));
    out = [...out, ...mirrored];
  }
  return out;
}

function mirrorPolysHorizontal(polys: Poly[], leafW: number): Poly[] {
  return polys.map((p) => [...p].reverse().map(([x, y]) => [leafW - x, y] as Pt));
}

const ADMIN_MASTER_SECRET = "AHT-PRO-2026";

type CurrencyCode = "FCFA" | "EUR" | "USD" | "MAD";

const CURRENCY_CONFIG: Record<
  CurrencyCode,
  { symbol: string; label: string; defaultSteel: number; defaultCut: number; decimals: number }
> = {
  FCFA: { symbol: "FCFA", label: "Franc CFA (XOF)", defaultSteel: 850, defaultCut: 1200, decimals: 0 },
  EUR: { symbol: "€", label: "Euro (EUR)", defaultSteel: 1.4, defaultCut: 2.0, decimals: 2 },
  USD: { symbol: "$", label: "Dollar US (USD)", defaultSteel: 1.5, defaultCut: 2.2, decimals: 2 },
  MAD: { symbol: "DH", label: "Dirham Marocain (MAD)", defaultSteel: 14, defaultCut: 20, decimals: 0 },
};

function formatMoney(amount: number, currency: CurrencyCode): string {
  const cfg = CURRENCY_CONFIG[currency];
  if (cfg.decimals === 0) {
    return `${Math.round(amount).toLocaleString("fr-FR")} ${cfg.symbol}`;
  }
  return `${amount.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cfg.symbol}`;
}

type SourceTabId = "image" | "text" | "library" | "custom" | "draw" | "vector_import";

type ProjectSnapshot = {
  sourceTab: SourceTabId;
  activeCustomId: CustomAutoDesignId | null;
  activeLibraryId: LibraryMotifId | null;
  importedVectorName?: string | null;
  drawnBasePolys: Poly[];
  bridges?: BridgeSegment[];
  drawMirrorX: boolean;
  drawMirrorY: boolean;
  drawSnapMm: number;
  stencilText: string;
  stencilBridge: boolean;
  trace: { polys: Poly[]; w: number; h: number } | null;
  preset: string;
  w: number;
  h: number;
  isDoubleLeaf?: boolean;
  centerGapMm?: number;
  angle: number;
  margin: number;
  kickplateMm: number;
  borderStyle: "none" | "slots" | "double_slots" | "diamonds";
  mode: "stretch" | "fit" | "tile";
  tileW: number;
  thick: number;
  machineType: "laser" | "plasma";
  currency?: CurrencyCode;
  steelPricePerKg: number;
  cutPricePerMeter: number;
  workshopName: string;
  workshopTagline?: string;
  workshopContact?: string;
  clientName: string;
  metalFinish: "steel" | "corten" | "black" | "gold" | "inox";
  lightBackdrop?: boolean;
};

type SavedProjectEntry = {
  id: string;
  name: string;
  updatedAt: string;
  snapshot: ProjectSnapshot;
};

const AUTOSAVE_KEY = "lasermetal_autosave_v1";
const PROJECTS_LIST_KEY = "lasermetal_saved_projects_v1";
const ACTIVE_PROJECT_ID_KEY = "lasermetal_active_project_id_v1";

function App() {
  const navigate = useNavigate();

  // --- SÉCURITÉ & CODES D'ACCÈS CLOUD SUPABASE ---
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [authChecking, setAuthChecking] = useState(false);
  useEffect(() => {
    const saved = sessionStorage.getItem("lasermetal_code");
    if (!saved) return;
    if (saved.trim().toUpperCase() === ADMIN_MASTER_SECRET) {
      setIsUnlocked(true);
      return;
    }
    verifyPlatformCode({ data: { code: saved } })
      .then((r) => {
        if (r.ok) setIsUnlocked(true);
        else sessionStorage.removeItem("lasermetal_code");
      })
      .catch(() => {});
  }, []);
  const [loginCode, setLoginCode] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  const [pendingExport, setPendingExport] = useState<"dxf" | "svg" | "pdf" | "gcode" | "nested_dxf" | null>(null);
  const [exportCodeInput, setExportCodeInput] = useState("");
  const [exportCodeError, setExportCodeError] = useState<string | null>(null);
  const [rememberExportSession, setRememberExportSession] = useState(true);
  const [verifiedExportCode, setVerifiedExportCode] = useState<string | null>(null);

  // --- PANNEAU ADMIN CODES CLOUD (SUPABASE) ---
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminAuthed, setAdminAuthed] = useState(false);
  const [adminMasterKey, setAdminMasterKey] = useState("");
  const [adminMasterInput, setAdminMasterInput] = useState("");
  const [adminMasterError, setAdminMasterError] = useState<string | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminCodes, setAdminCodes] = useState<CloudAdminCode[]>([]);
  const [newCodeScope, setNewCodeScope] = useState<"platform" | "export">("export");
  const [newCodeLabel, setNewCodeLabel] = useState("");
  const [newCodeCustomValue, setNewCodeCustomValue] = useState("");
  const [newCodeMaxUses, setNewCodeMaxUses] = useState<number>(3);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  async function refreshCloudCodes(master: string) {
    setAdminLoading(true);
    setAdminMasterError(null);
    try {
      const list = await cloudListAdminCodes(master);
      setAdminCodes(list);
    } catch {
      setAdminMasterError("Impossible de charger les codes depuis Supabase.");
    }
    setAdminLoading(false);
  }

  useEffect(() => {
    if (adminModalOpen && adminAuthed && adminMasterKey) {
      refreshCloudCodes(adminMasterKey);
    }
  }, [adminModalOpen, adminAuthed, adminMasterKey]);

  // --- NAVIGATION DU STUDIO & TIROIR MOBILE ---
  const [studioStep, setStudioStep] = useState<"motif" | "sheet" | "quote">("motif");
  const [sourceTab, setSourceTab] = useState<SourceTabId>("custom");
  const [activeCustomId, setActiveCustomId] = useState<CustomAutoDesignId | null>(null);
  const [activeLibraryId, setActiveLibraryId] = useState<LibraryMotifId | null>(null);
  const [importedVectorName, setImportedVectorName] = useState<string | null>(null);
  const [clientShowcaseMode, setClientShowcaseMode] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileActiveNav, setMobileActiveNav] = useState<"studio" | "sheet" | "create" | "quote" | "projects">("studio");

  // --- LARGEUR REDIMENSIONNABLE DU PANNEAU GAUCHE ---
  const [sidebarWidth, setSidebarWidth] = useState(460);
  const [resizingSidebar, setResizingSidebar] = useState(false);

  useEffect(() => {
    if (!resizingSidebar) return;
    function onMove(e: PointerEvent) {
      setSidebarWidth(Math.max(340, Math.min(720, e.clientX)));
    }
    function onUp() {
      setResizingSidebar(false);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [resizingSidebar]);

  // --- ÉTATS SAUVEGARDE AUTOMATIQUE & BIBLIOTHÈQUE PROJETS ---
  const [savedProjects, setSavedProjects] = useState<SavedProjectEntry[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [projectNameInput, setProjectNameInput] = useState("");
  const [lastAutoSaveTime, setLastAutoSaveTime] = useState<string | null>(null);
  const [hasHydratedSave, setHasHydratedSave] = useState(false);

  // --- ÉTATS DESSIN, PONTS DE MAINTIEN, TRANSFORMATION & ARRAY ---
  const [drawTool, setDrawTool] = useState<DrawTool>("circle");
  const [drawnBasePolys, setDrawnBasePolys] = useState<Poly[]>([]);
  const [bridges, setBridges] = useState<BridgeSegment[]>([]);
  const [bridgeWidthMm, setBridgeWidthMm] = useState<number>(4);
  const [bridgeStartPt, setBridgeStartPt] = useState<Pt | null>(null);

  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [transformMode, setTransformMode] = useState<TransformMode | null>(null);
  const [activeAngleHud, setActiveAngleHud] = useState<number | null>(null);
  const [cursorMm, setCursorMm] = useState<Pt | null>(null);
  const [showDrawGuides, setShowDrawGuides] = useState(true);

  const [arrayType, setArrayType] = useState<"grid" | "circle">("grid");
  const [arrayCols, setArrayCols] = useState(3);
  const [arrayRows, setArrayRows] = useState(2);
  const [arrayGapX, setArrayGapX] = useState(140);
  const [arrayGapY, setArrayGapY] = useState(140);
  const [arrayCircleCount, setArrayCircleCount] = useState(8);
  const [arrayCircleRadius, setArrayCircleRadius] = useState(180);
  const [arrayCircleCenterSheet, setArrayCircleCenterSheet] = useState(true);
  const [arrayRotateItems, setArrayRotateItems] = useState(true);

  const [draftPoly, setDraftPoly] = useState<Poly>([]);
  const [dragStartPt, setDragStartPt] = useState<Pt | null>(null);
  const [dragCurrentPt, setDragCurrentPt] = useState<Pt | null>(null);
  const [drawMirrorX, setDrawMirrorX] = useState(true);
  const [drawMirrorY, setDrawMirrorY] = useState(false);
  const [drawSnapMm, setDrawSnapMm] = useState<number>(10);

  // --- ÉTATS IMAGE / VECTORISATION ---
  const [source, setSource] = useState<string | null>(null);
  const [rectified, setRectified] = useState<string | null>(null);
  const [bwPreview, setBwPreview] = useState<string | null>(null);
  const [corners, setCorners] = useState<Pt[]>([[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(128);
  const [smoothLevel, setSmoothLevel] = useState(2.5);
  const [invert, setInvert] = useState(false);
  const [symH, setSymH] = useState(true);
  const [symV, setSymV] = useState(false);

  const [stencilText, setStencilText] = useState("AHT DESIGN");
  const [stencilBridge, setStencilBridge] = useState(true);

  const [trace, setTrace] = useState<{ polys: Poly[]; w: number; h: number } | null>(null);

  // --- ÉTATS TÔLERIE, PORTAIL 2 BATTANTS, NESTING & CNC ---
  const [preset, setPreset] = useState("p1");
  const [w, setW] = useState(900);
  const [h, setH] = useState(2100);
  const [isDoubleLeaf, setIsDoubleLeaf] = useState(false);
  const [centerGapMm, setCenterGapMm] = useState(12);
  const [angle, setAngle] = useState(0);
  const [margin, setMargin] = useState(35);
  const [kickplateMm, setKickplateMm] = useState(650);
  const [borderStyle, setBorderStyle] = useState<"none" | "slots" | "double_slots" | "diamonds">("none");
  const [mode, setMode] = useState<"stretch" | "fit" | "tile">("fit");
  const [tileW, setTileW] = useState(300);
  const [thick, setThick] = useState<number>(2);
  const [machineType, setMachineType] = useState<"laser" | "plasma">("laser");

  // --- ÉTATS IMBRICATION (NESTING SUR FEUILLES STANDARDS) ---
  const [stdSheetId, setStdSheetId] = useState<string>("s_2500_1250");
  const [nestQuantity, setNestQuantity] = useState<number>(2);
  const [nestKerfMm, setNestKerfMm] = useState<number>(8);

  // --- DEVIS, DEVISES INTERNATIONALES & IDENTITÉ ATELIER ---
  const [currency, setCurrency] = useState<CurrencyCode>("FCFA");
  const [steelPricePerKg, setSteelPricePerKg] = useState(850);
  const [cutPricePerMeter, setCutPricePerMeter] = useState(1200);
  const [workshopName, setWorkshopName] = useState("AHT DESIGN");
  const [workshopTagline, setWorkshopTagline] = useState("Atelier Tôlerie Fine, Découpe Laser & Plasma CNC");
  const [workshopContact, setWorkshopContact] = useState("Rufisque / Dakar, Sénégal · Tél / WhatsApp : +221 77 000 00 00");
  const [clientName, setClientName] = useState("");

  const [previewZoom, setPreviewZoom] = useState(1);
  const [panOffset, setPanOffset] = useState<Pt>([0, 0]);
  const [highlightFragile, setHighlightFragile] = useState(true);
  const [metalFinish, setMetalFinish] = useState<"steel" | "corten" | "black" | "gold" | "inox">("corten");
  const [lightBackdrop, setLightBackdrop] = useState(false);

  const leafW = isDoubleLeaf ? Math.max(250, Math.round((w - centerGapMm) / 2)) : w;
  const leafH = h;
  const innerDrawW = Math.max(200, leafW - 2 * margin);
  const innerDrawH = Math.max(200, leafH - 2 * margin);

  const activeProject = useMemo(
    () => savedProjects.find((p) => p.id === activeProjectId) ?? null,
    [savedProjects, activeProjectId],
  );

  function handleCurrencyChange(nextCur: CurrencyCode) {
    setCurrency(nextCur);
    const cfg = CURRENCY_CONFIG[nextCur];
    setSteelPricePerKg(cfg.defaultSteel);
    setCutPricePerMeter(cfg.defaultCut);
  }

  function buildCurrentSnapshot(): ProjectSnapshot {
    const nextInnerW = Math.max(200, leafW - 2 * margin);
    const nextInnerH = Math.max(200, leafH - 2 * margin);

    let effectiveTrace = trace;
    if (sourceTab === "draw") {
      if (drawnBasePolys.length > 0) {
        effectiveTrace = {
          polys: mirrorPolys(drawnBasePolys, nextInnerW, nextInnerH, drawMirrorX, drawMirrorY),
          w: nextInnerW,
          h: nextInnerH,
        };
      } else {
        effectiveTrace = null;
      }
    }

    return {
      sourceTab,
      activeCustomId,
      activeLibraryId,
      importedVectorName,
      drawnBasePolys,
      bridges,
      drawMirrorX,
      drawMirrorY,
      drawSnapMm,
      stencilText,
      stencilBridge,
      trace: effectiveTrace,
      preset,
      w,
      h,
      isDoubleLeaf,
      centerGapMm,
      angle,
      margin,
      kickplateMm,
      borderStyle,
      mode,
      tileW,
      thick,
      machineType,
      currency,
      steelPricePerKg,
      cutPricePerMeter,
      workshopName,
      workshopTagline,
      workshopContact,
      clientName,
      metalFinish,
      lightBackdrop,
    };
  }

  function applySnapshot(s: ProjectSnapshot) {
    const nextW = s.w ?? 900;
    const nextH = s.h ?? 2100;
    const nextDouble = !!s.isDoubleLeaf;
    const nextGap = s.centerGapMm ?? 12;
    const nextMargin = s.margin ?? 35;
    const nextLeafW = nextDouble ? Math.max(250, Math.round((nextW - nextGap) / 2)) : nextW;
    const nextInnerW = Math.max(200, nextLeafW - 2 * nextMargin);
    const nextInnerH = Math.max(200, nextH - 2 * nextMargin);
    const nextSourceTab = s.sourceTab ?? "custom";
    const nextDrawn = s.drawnBasePolys ?? [];
    const nextMirrorX = s.drawMirrorX ?? true;
    const nextMirrorY = s.drawMirrorY ?? false;

    setSourceTab(nextSourceTab);
    setActiveCustomId(s.activeCustomId ?? null);
    setActiveLibraryId(s.activeLibraryId ?? null);
    setImportedVectorName(s.importedVectorName ?? null);
    setDrawnBasePolys(nextDrawn);
    setBridges(s.bridges ?? []);
    setBridgeStartPt(null);
    setSelectedIndices([]);
    setDraftPoly([]);
    setDrawMirrorX(nextMirrorX);
    setDrawMirrorY(nextMirrorY);
    setDrawSnapMm(s.drawSnapMm ?? 10);
    setStencilText(s.stencilText ?? "AHT DESIGN");
    setStencilBridge(s.stencilBridge ?? true);

    if (nextSourceTab === "draw" && nextDrawn.length > 0) {
      setTrace({
        polys: mirrorPolys(nextDrawn, nextInnerW, nextInnerH, nextMirrorX, nextMirrorY),
        w: nextInnerW,
        h: nextInnerH,
      });
    } else if (s.activeCustomId) {
      setTrace(generateCustomSizedMotif(s.activeCustomId, nextInnerW, nextInnerH, { kickplateMm: s.kickplateMm ?? 650 }));
    } else {
      setTrace(s.trace ?? null);
    }

    setPreset(s.preset ?? "p1");
    setW(nextW);
    setH(nextH);
    setIsDoubleLeaf(nextDouble);
    setCenterGapMm(nextGap);
    setAngle(s.angle ?? 0);
    setMargin(nextMargin);
    setKickplateMm(s.kickplateMm ?? 650);
    setBorderStyle(s.borderStyle ?? "none");
    setMode(s.mode ?? "fit");
    setTileW(s.tileW ?? 300);
    setThick(s.thick ?? 2);
    setMachineType(s.machineType ?? "laser");
    setCurrency(s.currency ?? "FCFA");
    setSteelPricePerKg(s.steelPricePerKg ?? 850);
    setCutPricePerMeter(s.cutPricePerMeter ?? 1200);
    setWorkshopName(s.workshopName ?? "AHT DESIGN");
    setWorkshopTagline(s.workshopTagline ?? "Atelier Tôlerie Fine, Découpe Laser & Plasma CNC");
    setWorkshopContact(s.workshopContact ?? "Rufisque / Dakar, Sénégal · Tél / WhatsApp : +221 77 000 00 00");
    setClientName(s.clientName ?? "");
    setMetalFinish(s.metalFinish ?? "corten");
    if (typeof s.lightBackdrop === "boolean") setLightBackdrop(s.lightBackdrop);
    setSource(null);
    setRectified(null);
  }

  useEffect(() => {
    try {
      const rawList = localStorage.getItem(PROJECTS_LIST_KEY);
      if (rawList) {
        const parsed = JSON.parse(rawList) as SavedProjectEntry[];
        if (Array.isArray(parsed)) setSavedProjects(parsed);
      }
      const savedActiveId = localStorage.getItem(ACTIVE_PROJECT_ID_KEY);
      if (savedActiveId) setActiveProjectId(savedActiveId);

      const rawAuto = localStorage.getItem(AUTOSAVE_KEY);
      if (rawAuto) {
        const snap = JSON.parse(rawAuto) as ProjectSnapshot;
        if (snap && typeof snap.w === "number") {
          applySnapshot(snap);
          setLastAutoSaveTime(new Date().toLocaleTimeString("fr-FR"));
        }
      }
    } catch {
      // Ignore
    }
    setHasHydratedSave(true);
  }, []);

  useEffect(() => {
    if (!hasHydratedSave) return;
    const timer = setTimeout(() => {
      const snap = buildCurrentSnapshot();
      const nowStr = new Date().toLocaleTimeString("fr-FR");
      const fullDateStr = new Date().toLocaleString("fr-FR");

      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snap));
        setLastAutoSaveTime(nowStr);
      } catch {
        try {
          const lightSnap: ProjectSnapshot = {
            ...snap,
            trace:
              activeCustomId || activeLibraryId || sourceTab === "draw" || sourceTab === "text" || sourceTab === "vector_import"
                ? snap.trace
                : null,
          };
          localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(lightSnap));
          setLastAutoSaveTime(nowStr);
        } catch {
          // Ignore
        }
      }

      if (activeProjectId) {
        setSavedProjects((prev) => {
          const exists = prev.some((p) => p.id === activeProjectId);
          if (!exists) return prev;
          const updated = prev.map((p) =>
            p.id === activeProjectId ? { ...p, updatedAt: fullDateStr, snapshot: snap } : p,
          );
          try {
            localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(updated));
          } catch {
            // Ignore
          }
          return updated;
        });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [
    hasHydratedSave,
    activeProjectId,
    sourceTab,
    activeCustomId,
    activeLibraryId,
    importedVectorName,
    drawnBasePolys,
    bridges,
    drawMirrorX,
    drawMirrorY,
    drawSnapMm,
    stencilText,
    stencilBridge,
    trace,
    preset,
    w,
    h,
    isDoubleLeaf,
    centerGapMm,
    angle,
    margin,
    kickplateMm,
    borderStyle,
    mode,
    tileW,
    thick,
    machineType,
    currency,
    steelPricePerKg,
    cutPricePerMeter,
    workshopName,
    workshopTagline,
    workshopContact,
    clientName,
    metalFinish,
    lightBackdrop,
  ]);

  function updateExistingActiveProject() {
    if (!activeProjectId) return;
    const snap = buildCurrentSnapshot();
    const fullDateStr = new Date().toLocaleString("fr-FR");
    const customName = projectNameInput.trim();
    const updated = savedProjects.map((p) =>
      p.id === activeProjectId
        ? {
            ...p,
            name: customName || p.name,
            updatedAt: fullDateStr,
            snapshot: snap,
          }
        : p,
    );
    setSavedProjects(updated);
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(updated));
    setProjectNameInput("");
    setLastAutoSaveTime(new Date().toLocaleTimeString("fr-FR"));
    setProjectsModalOpen(false);
  }

  function saveAsNewProject(e: React.FormEvent) {
    e.preventDefault();
    const label =
      projectNameInput.trim() ||
      clientName.trim() ||
      `Ouvrage ${w}×${h}mm (${new Date().toLocaleDateString("fr-FR")})`;

    const snap = buildCurrentSnapshot();
    const newId = `prj_${Date.now()}`;
    const entry: SavedProjectEntry = {
      id: newId,
      name: label,
      updatedAt: new Date().toLocaleString("fr-FR"),
      snapshot: snap,
    };

    const next = [entry, ...savedProjects];
    setSavedProjects(next);
    setActiveProjectId(newId);
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(next));
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, newId);
    setProjectNameInput("");
    setLastAutoSaveTime(new Date().toLocaleTimeString("fr-FR"));
  }

  function loadNamedProject(entry: SavedProjectEntry) {
    setActiveProjectId(entry.id);
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, entry.id);
    applySnapshot(entry.snapshot);
    setProjectsModalOpen(false);
    resetView();
  }

  function deleteNamedProject(id: string) {
    const next = savedProjects.filter((p) => p.id !== id);
    setSavedProjects(next);
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(next));
    if (activeProjectId === id) {
      setActiveProjectId(null);
      localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
    }
  }

  function exportProjectJSON() {
    const snap = buildCurrentSnapshot();
    const fileLabel = (activeProject?.name || clientName.trim() || `lasermetal_${w}x${h}`).replace(/[^a-zA-Z0-9_-]/g, "_");
    download(`${fileLabel}.lasermetal.json`, JSON.stringify(snap, null, 2), "application/json");
  }

  function importProjectJSON(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as ProjectSnapshot;
        if (parsed && typeof parsed.w === "number") {
          setActiveProjectId(null);
          localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
          applySnapshot(parsed);
          setProjectsModalOpen(false);
          resetView();
        }
      } catch {
        setErr("Fichier projet JSON invalide.");
      }
    };
    reader.readAsText(file);
  }

  function resetNewProject() {
    setActiveProjectId(null);
    localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
    localStorage.removeItem(AUTOSAVE_KEY);
    setActiveCustomId(null);
    setActiveLibraryId(null);
    setImportedVectorName(null);
    setDrawnBasePolys([]);
    setBridges([]);
    setBridgeStartPt(null);
    setSelectedIndices([]);
    setDraftPoly([]);
    setTrace(null);
    setSource(null);
    setRectified(null);
    setClientName("");
    setProjectsModalOpen(false);
  }

  useEffect(() => {
    if (!activeCustomId) return;
    setTrace(generateCustomSizedMotif(activeCustomId, innerDrawW, innerDrawH, { kickplateMm }));
  }, [activeCustomId, innerDrawW, innerDrawH, kickplateMm]);

  useEffect(() => {
    if (sourceTab !== "draw") return;
    if (drawTool === "bridge" && drawnBasePolys.length === 0 && trace) return;
    if (drawnBasePolys.length === 0) {
      setTrace(null);
      return;
    }
    const finalPolys = mirrorPolys(drawnBasePolys, innerDrawW, innerDrawH, drawMirrorX, drawMirrorY);
    setTrace({ polys: finalPolys, w: innerDrawW, h: innerDrawH });
  }, [sourceTab, drawTool, drawnBasePolys, drawMirrorX, drawMirrorY, innerDrawW, innerDrawH]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (sourceTab !== "draw" || selectedIndices.length === 0) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelectedShapes();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    const src = rectified ?? source;
    if (!src || sourceTab !== "image") {
      setBwPreview(null);
      return;
    }
    let cancelled = false;
    loadImage(src).then((img) => {
      if (cancelled) return;
      const k = Math.min(1, 360 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(20, Math.round(img.width * k));
      c.height = Math.max(20, Math.round(img.height * k));
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);

      if (symH) {
        const halfW = Math.floor(c.width / 2);
        ctx.save();
        ctx.translate(c.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(c, 0, 0, halfW, c.height, 0, 0, halfW, c.height);
        ctx.restore();
      }
      if (symV) {
        const halfH = Math.floor(c.height / 2);
        ctx.save();
        ctx.translate(0, c.height);
        ctx.scale(1, -1);
        ctx.drawImage(c, 0, 0, c.width, halfH, 0, 0, c.width, halfH);
        ctx.restore();
      }

      const id = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < id.data.length; i += 4) {
        const l = 0.299 * id.data[i]! + 0.587 * id.data[i + 1]! + 0.114 * id.data[i + 2]!;
        let isDark = l < threshold;
        if (invert) isDark = !isDark;
        const v = isDark ? 0 : 255;
        id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
      }
      ctx.putImageData(id, 0, 0);
      setBwPreview(c.toDataURL("image/png"));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [source, rectified, threshold, invert, symH, symV, sourceTab]);

  const isStair = PRESETS.find((p) => p.id === preset)?.stair ?? false;
  const effAngle = isStair && !isDoubleLeaf ? angle : 0;

  const effectiveBridges = useMemo(() => {
    let list = [...bridges];
    if (sourceTab === "draw" && drawMirrorX) {
      list = [
        ...list,
        ...list.map((b) => ({
          ...b,
          id: `${b.id}_mx`,
          p1: [innerDrawW - b.p1[0], b.p1[1]] as Pt,
          p2: [innerDrawW - b.p2[0], b.p2[1]] as Pt,
        })),
      ];
    }
    if (sourceTab === "draw" && drawMirrorY) {
      list = [
        ...list,
        ...list.map((b) => ({
          ...b,
          id: `${b.id}_my`,
          p1: [b.p1[0], innerDrawH - b.p1[1]] as Pt,
          p2: [b.p2[0], innerDrawH - b.p2[1]] as Pt,
        })),
      ];
    }
    return list;
  }, [bridges, sourceTab, drawMirrorX, drawMirrorY, innerDrawW, innerDrawH]);

  const baseLayout = useMemo(
    () =>
      computeLayout(trace?.polys ?? [], trace?.w ?? 0, trace?.h ?? 0, {
        w: leafW,
        h: leafH,
        margin,
        mode,
        tileW,
        angleDeg: effAngle,
        bridges: effectiveBridges,
      }),
    [trace, leafW, leafH, margin, mode, tileW, effAngle, effectiveBridges],
  );

  const borderPolys = useMemo(
    () => (trace ? buildDecorativeBorderPolys(leafW, leafH, margin, borderStyle, effAngle) : []),
    [trace, leafW, leafH, margin, borderStyle, effAngle],
  );

  const leftLeafLayout = useMemo(() => {
    if (borderPolys.length === 0) return baseLayout;
    return {
      ...baseLayout,
      cuts: [...baseLayout.cuts, ...borderPolys],
    };
  }, [baseLayout, borderPolys]);

  const rightLeafCuts = useMemo(
    () => (isDoubleLeaf ? mirrorPolysHorizontal(leftLeafLayout.cuts, leafW) : []),
    [isDoubleLeaf, leftLeafLayout.cuts, leafW],
  );

  const rightLeafBridgePolys = useMemo(
    () => (isDoubleLeaf ? mirrorPolysHorizontal(leftLeafLayout.bridgePolys, leafW) : []),
    [isDoubleLeaf, leftLeafLayout.bridgePolys, leafW],
  );

  // --- CALCUL D'IMBRICATION SUR FEUILLE STANDARD ---
  const selectedStdSheet = useMemo(
    () => STANDARD_SHEETS.find((s) => s.id === stdSheetId) ?? STANDARD_SHEETS[1]!,
    [stdSheetId],
  );

  const effectiveNestQty = isDoubleLeaf ? Math.max(2, nestQuantity) : Math.max(1, nestQuantity);

  const nestingResult = useMemo(
    () =>
      computeSheetNesting(
        leafW,
        leftLeafLayout.totalH,
        effectiveNestQty,
        selectedStdSheet.w,
        selectedStdSheet.h,
        nestKerfMm,
        10,
      ),
    [leafW, leftLeafLayout.totalH, effectiveNestQty, selectedStdSheet, nestKerfMm],
  );

  const feedRateRecommended = useMemo(
    () => recommendedFeedRate(machineType, thick),
    [machineType, thick],
  );

  const leafMultiplier = isDoubleLeaf ? 2 : 1;
  const singleStats = sheetStats(leafW, leafH, thick, leftLeafLayout.cutoutAreaM2);
  const stats = {
    grossArea: singleStats.grossArea * leafMultiplier,
    netArea: singleStats.netArea * leafMultiplier,
    grossWeight: singleStats.grossWeight * leafMultiplier,
    netWeight: singleStats.netWeight * leafMultiplier,
  };
  const totalCutLengthMeters = leftLeafLayout.cutLengthMeters * leafMultiplier;
  const totalContourCount = leftLeafLayout.cuts.length * leafMultiplier;

  const estimatedSteelCost = stats.grossWeight * steelPricePerKg;
  const estimatedCutCost = totalCutLengthMeters * cutPricePerMeter;
  const estimatedTotalCost = estimatedSteelCost + estimatedCutCost;

  async function handleVectorFileImport(file?: File) {
    if (!file) return;
    setBusy("Lecture du fichier vectoriel DXF / SVG…");
    setErr(null);
    setActiveCustomId(null);
    setActiveLibraryId(null);
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const parsed = lower.endsWith(".dxf") ? parseExternalDXF(text) : parseExternalSVG(text);
      if (parsed.polys.length === 0) {
        setErr("Aucun contour fermé exploitable trouvé dans ce fichier DXF / SVG.");
        setBusy(null);
        return;
      }
      setImportedVectorName(file.name);
      setMode("fit");
      setTrace(parsed);
      setMobileDrawerOpen(false);
    } catch {
      setErr("Erreur lors de la lecture du fichier DXF / SVG.");
    }
    setBusy(null);
  }

  function snapInnerPt(rawInner: Pt): Pt {
    let [x, y] = rawInner;
    if (drawSnapMm > 0 && drawTool !== "bridge") {
      x = Math.round(x / drawSnapMm) * drawSnapMm;
      y = Math.round(y / drawSnapMm) * drawSnapMm;
    }
    return [Math.max(4, Math.min(innerDrawW - 4, x)), Math.max(4, Math.min(innerDrawH - 4, y))];
  }

  function findHitShapeIndex(rawInnerPt: Pt): number {
    for (let i = drawnBasePolys.length - 1; i >= 0; i--) {
      const poly = drawnBasePolys[i]!;
      if (pointInPolyHit(rawInnerPt, poly)) return i;
      const b = polyBounds(poly);
      const padHit = Math.max(14, innerDrawW * 0.02);
      if (
        rawInnerPt[0] >= b.minX - padHit &&
        rawInnerPt[0] <= b.maxX + padHit &&
        rawInnerPt[1] >= b.minY - padHit &&
        rawInnerPt[1] <= b.maxY + padHit
      ) {
        return i;
      }
    }
    return -1;
  }

  function startSelectionHandleTransform(handle: "nw" | "ne" | "se" | "sw" | "rotate", sheetPt: Pt) {
    if (selectedIndices.length === 0) return;
    const rawInner: Pt = [sheetPt[0] - margin, sheetPt[1] - margin];
    const selPolys = selectedIndices.map((idx) => drawnBasePolys[idx]).filter((p): p is Poly => !!p);
    if (selPolys.length === 0) return;
    const b = multiPolyBounds(selPolys);

    if (handle === "rotate") {
      const center: Pt = [b.cx, b.cy];
      const startAngle = Math.atan2(rawInner[1] - center[1], rawInner[0] - center[0]);
      setTransformMode({
        kind: "rotate",
        center,
        startAngle,
        initialPolys: drawnBasePolys.map((p) => p.map(([x, y]) => [x, y] as Pt)),
      });
      setActiveAngleHud(0);
      return;
    }

    const anchorMap: Record<"nw" | "ne" | "se" | "sw", Pt> = {
      nw: [b.maxX, b.maxY],
      ne: [b.minX, b.maxY],
      se: [b.minX, b.minY],
      sw: [b.maxX, b.minY],
    };
    setTransformMode({
      kind: "resize",
      anchor: anchorMap[handle],
      initialBounds: b,
      initialPolys: drawnBasePolys.map((p) => p.map(([x, y]) => [x, y] as Pt)),
    });
  }

  function onCanvasDrawDown(sheetPt: Pt, shiftKey: boolean) {
    const rawInner: Pt = [sheetPt[0] - margin, sheetPt[1] - margin];
    const pt = snapInnerPt(rawInner);

    if (drawTool === "bridge") {
      if (!bridgeStartPt) {
        setBridgeStartPt(pt);
        setDragCurrentPt(pt);
      } else {
        if (Math.hypot(pt[0] - bridgeStartPt[0], pt[1] - bridgeStartPt[1]) >= 4) {
          setBridges((prev) => [
            ...prev,
            {
              id: `br_${Date.now()}`,
              p1: bridgeStartPt,
              p2: pt,
              widthMm: bridgeWidthMm,
            },
          ]);
        }
        setBridgeStartPt(null);
        setDragCurrentPt(null);
      }
      return;
    }

    setActiveCustomId(null);
    setActiveLibraryId(null);
    setImportedVectorName(null);
    setMode("fit");

    if (drawTool === "select") {
      const hitIdx = findHitShapeIndex(rawInner);
      if (hitIdx === -1) {
        if (!shiftKey) setSelectedIndices([]);
        return;
      }
      if (shiftKey) {
        setSelectedIndices((prev) =>
          prev.includes(hitIdx) ? prev.filter((id) => id !== hitIdx) : [...prev, hitIdx],
        );
      } else if (!selectedIndices.includes(hitIdx)) {
        setSelectedIndices([hitIdx]);
      }
      setTransformMode({ kind: "move", lastPt: pt });
      return;
    }

    if (drawTool === "polygon") {
      if (draftPoly.length >= 3) {
        const first = draftPoly[0]!;
        if (Math.hypot(pt[0] - first[0], pt[1] - first[1]) < Math.max(20, innerDrawW * 0.03)) {
          closeDraftPolygon();
          return;
        }
      }
      setDraftPoly((prev) => [...prev, pt]);
      setDragCurrentPt(pt);
      return;
    }

    if (drawTool === "freehand") {
      setDraftPoly([pt]);
      setDragStartPt(pt);
      return;
    }

    setDragStartPt(pt);
    setDragCurrentPt(pt);
  }

  function onCanvasDrawMove(sheetPt: Pt, shiftKey: boolean) {
    const rawInner: Pt = [sheetPt[0] - margin, sheetPt[1] - margin];
    const pt = snapInnerPt(rawInner);
    setCursorMm([Math.round(pt[0]), Math.round(pt[1])]);

    if (drawTool === "bridge") {
      if (bridgeStartPt) setDragCurrentPt(pt);
      return;
    }

    if (drawTool === "select" && transformMode) {
      const selSet = new Set(selectedIndices);
      if (selSet.size === 0) return;

      if (transformMode.kind === "move") {
        const dx = pt[0] - transformMode.lastPt[0];
        const dy = pt[1] - transformMode.lastPt[1];
        if (dx === 0 && dy === 0) return;
        setTransformMode({ kind: "move", lastPt: pt });

        setDrawnBasePolys((prev) =>
          prev.map((poly, idx) => {
            if (!selSet.has(idx)) return poly;
            const b = polyBounds(poly);
            const clampedDx = Math.max(-b.minX + 2, Math.min(innerDrawW - b.maxX - 2, dx));
            const clampedDy = Math.max(-b.minY + 2, Math.min(innerDrawH - b.maxY - 2, dy));
            return poly.map(([px, py]) => [px + clampedDx, py + clampedDy] as Pt);
          }),
        );
        return;
      }

      if (transformMode.kind === "rotate") {
        const curAngle = Math.atan2(rawInner[1] - transformMode.center[1], rawInner[0] - transformMode.center[0]);
        let delta = curAngle - transformMode.startAngle;
        if (shiftKey) {
          const stepRad = (15 * Math.PI) / 180;
          delta = Math.round(delta / stepRad) * stepRad;
        }
        const deg = Math.round(((delta * 180) / Math.PI + 360) % 360);
        setActiveAngleHud(deg);

        setDrawnBasePolys(
          transformMode.initialPolys.map((poly, idx) => {
            if (!selSet.has(idx)) return poly;
            return poly.map((p) => rotatePoint(p, transformMode.center, delta));
          }),
        );
        return;
      }

      if (transformMode.kind === "resize") {
        const [ax, ay] = transformMode.anchor;
        const initW = Math.max(10, transformMode.initialBounds.w);
        const initH = Math.max(10, transformMode.initialBounds.h);
        const targetPt = drawSnapMm > 0 ? pt : rawInner;

        let sx = (targetPt[0] - ax) / (ax === transformMode.initialBounds.minX ? initW : -initW);
        let sy = (targetPt[1] - ay) / (ay === transformMode.initialBounds.minY ? initH : -initH);
        sx = Math.max(0.1, Math.min(10, sx));
        sy = Math.max(0.1, Math.min(10, sy));

        if (shiftKey) {
          const uni = Math.max(sx, sy);
          sx = uni;
          sy = uni;
        }

        setDrawnBasePolys(
          transformMode.initialPolys.map((poly, idx) => {
            if (!selSet.has(idx)) return poly;
            return poly.map(([px, py]) => [
              Math.max(4, Math.min(innerDrawW - 4, ax + (px - ax) * sx)),
              Math.max(4, Math.min(innerDrawH - 4, ay + (py - ay) * sy)),
            ] as Pt);
          }),
        );
        return;
      }
    }

    if (drawTool === "polygon") {
      if (draftPoly.length > 0) setDragCurrentPt(pt);
      return;
    }

    if (drawTool === "freehand") {
      if (!dragStartPt) return;
      setDraftPoly((prev) => {
        const last = prev[prev.length - 1];
        if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) >= 8) {
          return [...prev, pt];
        }
        return prev;
      });
      return;
    }

    if (dragStartPt) {
      setDragCurrentPt(pt);
    }
  }

  function onCanvasDrawUp() {
    if (drawTool === "bridge") return;

    if (drawTool === "select") {
      setTransformMode(null);
      setActiveAngleHud(null);
      return;
    }
    if (drawTool === "polygon") return;

    if (drawTool === "freehand") {
      if (draftPoly.length >= 4 && polyArea(draftPoly) > 40) {
        setDrawnBasePolys((prev) => {
          const next = [...prev, draftPoly];
          setSelectedIndices([next.length - 1]);
          return next;
        });
      }
      setDraftPoly([]);
      setDragStartPt(null);
      return;
    }

    if (dragStartPt && dragCurrentPt) {
      const shape = buildShapePoly(drawTool, dragStartPt, dragCurrentPt);
      if (polyArea(shape) > 40) {
        setDrawnBasePolys((prev) => {
          const next = [...prev, shape];
          setSelectedIndices([next.length - 1]);
          return next;
        });
      }
    }
    setDragStartPt(null);
    setDragCurrentPt(null);
  }

  function closeDraftPolygon() {
    if (draftPoly.length >= 3 && polyArea(draftPoly) > 40) {
      setDrawnBasePolys((prev) => {
        const next = [...prev, draftPoly];
        setSelectedIndices([next.length - 1]);
        return next;
      });
    }
    setDraftPoly([]);
    setDragCurrentPt(null);
  }

  function deleteSelectedShapes() {
    if (selectedIndices.length === 0) return;
    const selSet = new Set(selectedIndices);
    setDrawnBasePolys((prev) => prev.filter((_, idx) => !selSet.has(idx)));
    setSelectedIndices([]);
  }

  function centerSelectedShapesX() {
    if (selectedIndices.length === 0) return;
    const selSet = new Set(selectedIndices);
    setDrawnBasePolys((prev) =>
      prev.map((poly, idx) => {
        if (!selSet.has(idx)) return poly;
        const b = polyBounds(poly);
        const shiftX = innerDrawW / 2 - b.cx;
        return poly.map(([px, py]) => [px + shiftX, py] as Pt);
      }),
    );
  }

  function duplicateSelectedShapes() {
    if (selectedIndices.length === 0) return;
    const copies = selectedIndices
      .map((idx) => drawnBasePolys[idx])
      .filter((p): p is Poly => !!p)
      .map((p) => p.map(([px, py]) => [Math.min(innerDrawW - 4, px + 30), Math.min(innerDrawH - 4, py + 30)] as Pt));
    setDrawnBasePolys((prev) => {
      const start = prev.length;
      const next = [...prev, ...copies];
      setSelectedIndices(copies.map((_, i) => start + i));
      return next;
    });
  }

  function applyArrayDuplication() {
    if (selectedIndices.length === 0) return;
    const sourcePolys = selectedIndices
      .map((idx) => drawnBasePolys[idx])
      .filter((p): p is Poly => !!p);
    if (sourcePolys.length === 0) return;

    const generated: Poly[] = [];

    if (arrayType === "grid") {
      const cols = Math.max(1, Math.min(20, arrayCols));
      const rows = Math.max(1, Math.min(30, arrayRows));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (r === 0 && c === 0) continue;
          const dx = c * arrayGapX;
          const dy = r * arrayGapY;
          for (const poly of sourcePolys) {
            const shifted = poly.map(([px, py]) => [px + dx, py + dy] as Pt);
            const b = polyBounds(shifted);
            if (b.minX >= 2 && b.maxX <= innerDrawW - 2 && b.minY >= 2 && b.maxY <= innerDrawH - 2) {
              generated.push(shifted);
            }
          }
        }
      }
    } else {
      const count = Math.max(2, Math.min(36, arrayCircleCount));
      const b = multiPolyBounds(sourcePolys);
      const center: Pt = arrayCircleCenterSheet
        ? [innerDrawW / 2, innerDrawH / 2]
        : [b.cx, b.cy + arrayCircleRadius];

      for (let i = 0; i < count; i++) {
        const angleRad = (i / count) * Math.PI * 2;
        if (arrayCircleCenterSheet) {
          const targetCx = center[0] + Math.cos(angleRad - Math.PI / 2) * arrayCircleRadius;
          const targetCy = center[1] + Math.sin(angleRad - Math.PI / 2) * arrayCircleRadius;
          const dx = targetCx - b.cx;
          const dy = targetCy - b.cy;
          for (const poly of sourcePolys) {
            const moved = poly.map(([px, py]) => [px + dx, py + dy] as Pt);
            const finalPoly = arrayRotateItems
              ? moved.map((p) => rotatePoint(p, [targetCx, targetCy], angleRad))
              : moved;
            const fb = polyBounds(finalPoly);
            if (fb.minX >= 2 && fb.maxX <= innerDrawW - 2 && fb.minY >= 2 && fb.maxY <= innerDrawH - 2) {
              generated.push(finalPoly);
            }
          }
        } else {
          if (i === 0) continue;
          for (const poly of sourcePolys) {
            const rotated = poly.map((p) => rotatePoint(p, center, angleRad));
            const fb = polyBounds(rotated);
            if (fb.minX >= 2 && fb.maxX <= innerDrawW - 2 && fb.minY >= 2 && fb.maxY <= innerDrawH - 2) {
              generated.push(rotated);
            }
          }
        }
      }
    }

    if (generated.length === 0) return;

    setDrawnBasePolys((prev) => {
      if (arrayType === "circle" && arrayCircleCenterSheet) {
        const selSet = new Set(selectedIndices);
        const remaining = prev.filter((_, idx) => !selSet.has(idx));
        const start = remaining.length;
        const next = [...remaining, ...generated];
        setSelectedIndices(generated.map((_, i) => start + i));
        return next;
      }
      const start = prev.length;
      const next = [...prev, ...generated];
      setSelectedIndices([...selectedIndices, ...generated.map((_, i) => start + i)]);
      return next;
    });
  }

  function undoLastDrawnShape() {
    if (bridgeStartPt) {
      setBridgeStartPt(null);
      setDragCurrentPt(null);
      return;
    }
    if (drawTool === "bridge" && bridges.length > 0) {
      setBridges((prev) => prev.slice(0, -1));
      return;
    }
    if (draftPoly.length > 0) {
      setDraftPoly([]);
      setDragCurrentPt(null);
      return;
    }
    setDrawnBasePolys((prev) => prev.slice(0, -1));
    setSelectedIndices([]);
  }

  function clearAllDrawnShapes() {
    setDraftPoly([]);
    setDragStartPt(null);
    setDragCurrentPt(null);
    setBridgeStartPt(null);
    setBridges([]);
    setDrawnBasePolys([]);
    setSelectedIndices([]);
    setTrace(null);
  }

  async function handleAdminUnlock(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = adminMasterInput.trim().toUpperCase();
    if (cleaned === ADMIN_MASTER_SECRET) {
      setAdminAuthed(true);
      setAdminMasterKey(cleaned);
      setAdminMasterError(null);
      setAdminMasterInput("");
      await refreshCloudCodes(cleaned);
    } else {
      setAdminMasterError("Code maître administrateur incorrect.");
    }
  }

  async function createNewAdminCode(e: React.FormEvent) {
    e.preventDefault();
    if (!adminMasterKey) return;
    const randomPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    const prefix = newCodeScope === "platform" ? "AHT-ACC" : "AHT-DXF";
    const finalCode = (newCodeCustomValue.trim() || `${prefix}-${randomPart}`).toUpperCase();

    setAdminLoading(true);
    setAdminMasterError(null);
    try {
      await cloudCreateAdminCode(adminMasterKey, {
        code: finalCode,
        scope: newCodeScope,
        label: newCodeLabel.trim() || (newCodeScope === "platform" ? "Accès Atelier / Client" : "Pack Téléchargement DXF / CNC"),
        maxUses: newCodeMaxUses > 0 ? newCodeMaxUses : null,
      });
      setNewCodeLabel("");
      setNewCodeCustomValue("");
      await refreshCloudCodes(adminMasterKey);
    } catch {
      setAdminMasterError("Erreur lors de la création du code dans Supabase (vérifiez qu'il n'existe pas déjà).");
    }
    setAdminLoading(false);
  }

  async function toggleAdminCodeActive(id: string) {
    if (!adminMasterKey) return;
    setAdminLoading(true);
    try {
      await cloudToggleAdminCode(adminMasterKey, id);
      await refreshCloudCodes(adminMasterKey);
    } catch {
      setAdminMasterError("Erreur de mise à jour du statut.");
    }
    setAdminLoading(false);
  }

  async function deleteAdminCode(id: string) {
    if (!adminMasterKey) return;
    setAdminLoading(true);
    try {
      await cloudDeleteAdminCode(adminMasterKey, id);
      await refreshCloudCodes(adminMasterKey);
    } catch {
      setAdminMasterError("Erreur de suppression du code.");
    }
    setAdminLoading(false);
  }

  function copyCodeText(entry: CloudAdminCode) {
    navigator.clipboard?.writeText(entry.code);
    setCopiedCodeId(entry.id);
    setTimeout(() => setCopiedCodeId(null), 1500);
  }

  async function handlePlatformLogin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = loginCode.trim().toUpperCase();
    setAuthChecking(true);
    setLoginError(null);
    const r = await verifyPlatformCode({ data: { code: cleaned } }).catch(() => ({ ok: false }));
    setAuthChecking(false);
    if (r.ok) {
      sessionStorage.setItem("lasermetal_code", cleaned);
      setIsUnlocked(true);
      setLoginError(null);
      setLoginCode("");
    } else {
      setLoginError("Code d'accès invalide, suspendu ou quota épuisé. Contactez AHT Design.");
    }
  }

  function handlePlatformLogout() {
    sessionStorage.removeItem("lasermetal_code");
    setVerifiedExportCode(null);
    setIsUnlocked(false);
    setLoginCode("");
  }

  function executeExport(target: "dxf" | "svg" | "pdf" | "gcode" | "nested_dxf") {
    if (target === "dxf") {
      if (isDoubleLeaf) {
        download(
          `${name}_Vantail_Gauche.dxf`,
          toDXF(
            leftLeafLayout.outer,
            leftLeafLayout.cuts,
            leftLeafLayout.totalH,
            leftLeafLayout.floatingIndices,
            leftLeafLayout.bridgePolys,
          ),
          "application/dxf",
        );
        setTimeout(() => {
          download(
            `${name}_Vantail_Droit.dxf`,
            toDXF(
              leftLeafLayout.outer,
              rightLeafCuts,
              leftLeafLayout.totalH,
              leftLeafLayout.floatingIndices,
              rightLeafBridgePolys,
            ),
            "application/dxf",
          );
        }, 300);
      } else {
        download(
          `${name}.dxf`,
          toDXF(
            leftLeafLayout.outer,
            leftLeafLayout.cuts,
            leftLeafLayout.totalH,
            leftLeafLayout.floatingIndices,
            leftLeafLayout.bridgePolys,
          ),
          "application/dxf",
        );
      }
    } else if (target === "gcode") {
      if (isDoubleLeaf) {
        download(
          `${name}_Vantail_Gauche.nc`,
          toGCode(leftLeafLayout.outer, leftLeafLayout.cuts, {
            machineType,
            thicknessMm: thick,
            totalH: leftLeafLayout.totalH,
          }),
          "text/plain",
        );
        setTimeout(() => {
          download(
            `${name}_Vantail_Droit.nc`,
            toGCode(leftLeafLayout.outer, rightLeafCuts, {
              machineType,
              thicknessMm: thick,
              totalH: leftLeafLayout.totalH,
            }),
            "text/plain",
          );
        }, 300);
      } else {
        download(
          `${name}.nc`,
          toGCode(leftLeafLayout.outer, leftLeafLayout.cuts, {
            machineType,
            thicknessMm: thick,
            totalH: leftLeafLayout.totalH,
          }),
          "text/plain",
        );
      }
    } else if (target === "nested_dxf") {
      const dxfNested = buildNestedSheetDXF(
        nestingResult,
        leftLeafLayout.outer,
        leftLeafLayout.cuts,
        leafW,
        leftLeafLayout.totalH,
      );
      download(
        `Calepinage_${selectedStdSheet.w}x${selectedStdSheet.h}_${name}.dxf`,
        dxfNested,
        "application/dxf",
      );
    } else if (target === "svg") {
      if (isDoubleLeaf) {
        download(
          `${name}_Vantail_Gauche.svg`,
          toSVG(leftLeafLayout.outer, leftLeafLayout.cuts, leafW, leftLeafLayout.totalH, leftLeafLayout.bridgePolys),
          "image/svg+xml",
        );
        setTimeout(() => {
          download(
            `${name}_Vantail_Droit.svg`,
            toSVG(leftLeafLayout.outer, rightLeafCuts, leafW, leftLeafLayout.totalH, rightLeafBridgePolys),
            "image/svg+xml",
          );
        }, 300);
      } else {
        download(
          `${name}.svg`,
          toSVG(leftLeafLayout.outer, leftLeafLayout.cuts, leafW, leftLeafLayout.totalH, leftLeafLayout.bridgePolys),
          "image/svg+xml",
        );
      }
    } else if (target === "pdf") {
      openQuotePDF();
    }
  }

  function requestProtectedExport(type: "dxf" | "svg" | "pdf" | "gcode" | "nested_dxf") {
    if (!trace) return;
    if (verifiedExportCode) {
      executeExport(type);
      return;
    }
    setExportCodeInput("");
    setExportCodeError(null);
    setPendingExport(type);
  }

  async function confirmProtectedExport(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = exportCodeInput.trim().toUpperCase();
    setAuthChecking(true);
    const r = await verifyExportCode({ data: { code: cleaned } }).catch(() => ({ ok: false }));
    setAuthChecking(false);

    if (!r.ok) {
      setExportCodeError("Code de téléchargement incorrect, suspendu ou quota épuisé.");
      return;
    }
    if (rememberExportSession) {
      setVerifiedExportCode(cleaned);
    }
    const target = pendingExport;
    setPendingExport(null);
    setExportCodeInput("");
    setExportCodeError(null);

    if (target) executeExport(target);
  }

  async function onFile(f?: File) {
    if (!f) return;
    setActiveCustomId(null);
    setActiveLibraryId(null);
    setImportedVectorName(null);
    setErr(null); setTrace(null); setRectified(null);
    setCorners([[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]);
    const res = await fileToDataUrl(f);
    setSource(res.url);
  }

  function updateCorner(clientX: number, clientY: number) {
    if (dragIdx === null || !boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
    setCorners((prev) => prev.map((pt, i) => (i === dragIdx ? [nx, ny] : pt)));
  }

  async function applyRectify() {
    if (!source) return;
    setBusy("Redressement géométrique…"); setErr(null);
    try {
      const out = await warpPerspective(source, corners);
      setRectified(out);
      setTrace(null);
    } catch { setErr("Échec du redressement."); }
    setBusy(null);
  }

  async function vectorize() {
    const src = rectified ?? source;
    if (!src) return;
    setActiveCustomId(null);
    setActiveLibraryId(null);
    setImportedVectorName(null);
    setBusy("Vectorisation haute précision…"); setErr(null);
    try {
      const img = await loadImage(src);
      const targetMax = 2200;
      const k = targetMax / Math.max(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      if (smoothLevel > 0) ctx.filter = `blur(${smoothLevel}px)`;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      ctx.filter = "none";

      if (symH) {
        const halfW = Math.floor(c.width / 2);
        ctx.save();
        ctx.translate(c.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(c, 0, 0, halfW, c.height, 0, 0, halfW, c.height);
        ctx.restore();
      }

      if (symV) {
        const halfH = Math.floor(c.height / 2);
        ctx.save();
        ctx.translate(0, c.height);
        ctx.scale(1, -1);
        ctx.drawImage(c, 0, 0, c.width, halfH, 0, 0, c.width, halfH);
        ctx.restore();
      }

      const id = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < id.data.length; i += 4) {
        const l = 0.299 * id.data[i]! + 0.587 * id.data[i + 1]! + 0.114 * id.data[i + 2]!;
        let isDark = l < threshold;
        if (invert) isDark = !isDark;
        const v = isDark ? 0 : 255;
        id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
      }
      const ImageTracer = (await import("imagetracerjs")).default;
      const td = ImageTracer.imagedataToTracedata(id, {
        numberofcolors: 2,
        colorsampling: 0,
        pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
        ltres: 0.7,
        qtres: 0.7,
        pathomit: 16,
        rightangleenhance: false,
        blurradius: 0,
      });
      setTrace({ polys: tracedataToPolys(td), w: c.width, h: c.height });
      setMobileDrawerOpen(false);
    } catch { setErr("Échec de la vectorisation."); }
    setBusy(null);
  }

  function applyStencilText() {
    setActiveCustomId(null);
    setActiveLibraryId(null);
    setImportedVectorName(null);
    setErr(null);
    const res = generateStencilTextPolys(stencilText, stencilBridge);
    if (res.polys.length === 0) {
      setErr("Impossible de générer le texte.");
      return;
    }
    setTrace(res);
    setMobileDrawerOpen(false);
  }

  function applyLibraryMotif(type: LibraryMotifId) {
    setActiveCustomId(null);
    setActiveLibraryId(type);
    setImportedVectorName(null);
    setErr(null);
    setTrace(generateLibraryMotif(type));
    setMobileDrawerOpen(false);
  }

  function applyCustomSizedMotif(id: CustomAutoDesignId) {
    setErr(null);
    setActiveLibraryId(null);
    setImportedVectorName(null);
    setActiveCustomId(id);
    setMode("fit");
    setTrace(generateCustomSizedMotif(id, innerDrawW, innerDrawH, { kickplateMm }));
    setMobileDrawerOpen(false);
  }

  function pickPreset(id: string) {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) {
      setW(p.w);
      setH(p.h);
      setIsDoubleLeaf(!!p.doubleLeaf);
    }
  }

  function resetView() {
    setPreviewZoom(1);
    setPanOffset([0, 0]);
  }

  function openQuotePDF() {
    if (!trace) return;
    const finishLabels: Record<typeof metalFinish, string> = {
      steel: "Acier brut laminé",
      black: "Noir thermolaqué RAL 9005",
      corten: "Acier Corten patiné",
      gold: "Finition Dorée / Laiton",
      inox: "Acier Inoxydable brossé",
    };

    const curCfg = CURRENCY_CONFIG[currency];
    const totalPlanW = isDoubleLeaf ? leafW * 2 + centerGapMm : leafW;
    const rightOffset = leafW + centerGapMm;
    const svgPlan = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="340" viewBox="0 0 ${totalPlanW} ${leftLeafLayout.totalH}">
  <g fill="none" stroke-width="1.2">
    <path stroke="#0f172a" d="${polyToPath(leftLeafLayout.outer)}"/>
    <path stroke="#ea580c" d="${leftLeafLayout.cuts.map(polyToPath).join("")}"/>
    <path stroke="#16a34a" d="${leftLeafLayout.bridgePolys.map(polyToPath).join("")}"/>
    ${
      isDoubleLeaf
        ? `<g transform="translate(${rightOffset}, 0)">
            <path stroke="#0f172a" d="${polyToPath(leftLeafLayout.outer)}"/>
            <path stroke="#ea580c" d="${rightLeafCuts.map(polyToPath).join("")}"/>
            <path stroke="#16a34a" d="${rightLeafBridgePolys.map(polyToPath).join("")}"/>
          </g>`
        : ""
    }
  </g>
</svg>`;

    const monogramLogoSvg = `<svg width="46" height="46" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#0f172a" stroke="#ea580c" stroke-width="3"/>
      <polygon points="32,12 52,32 32,52 12,32" fill="none" stroke="#ea580c" stroke-width="3"/>
      <text x="32" y="37" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-weight="900" font-size="16" letter-spacing="1">AHT</text>
    </svg>`;

    const today = new Date().toLocaleDateString("fr-FR");
    const ref = `DEV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<title>Devis ${ref} — ${escapeHtml(workshopName)}</title>
<style>
  * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
  body { margin: 0; padding: 28px; color: #0f172a; background: #fff; }
  .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #ea580c; padding-bottom: 14px; margin-bottom: 18px; }
  .brandWrap { display: flex; align-items: center; gap: 12px; }
  .brand { font-size: 20px; font-weight: 900; color: #0f172a; letter-spacing: 0.02em; }
  .sub { font-size: 11px; color: #475569; margin-top: 2px; }
  .contact { font-size: 10px; color: #64748b; margin-top: 2px; }
  .meta { text-align: right; font-size: 12px; line-height: 1.5; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
  .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; font-size: 12px; }
  .box h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #ea580c; letter-spacing: 0.05em; }
  .plan { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; text-align: center; background: #f8fafc; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 18px; }
  th { background: #0f172a; color: #fff; text-align: left; padding: 8px 10px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; }
  .right { text-align: right; }
  .total { background: #fff7ed; font-weight: 900; font-size: 14px; color: #ea580c; }
  .foot { display: flex; justify-content: space-between; margin-top: 28px; font-size: 11px; color: #64748b; }
  .sign { border-top: 1px solid #94a3b8; width: 200px; padding-top: 6px; text-align: center; }
  @media print { body { padding: 12px; } }
</style>
</head>
<body>
  <div class="top">
    <div class="brandWrap">
      ${monogramLogoSvg}
      <div>
        <div class="brand">${escapeHtml(workshopName)}</div>
        <div class="sub">${escapeHtml(workshopTagline)}</div>
        <div class="contact">${escapeHtml(workshopContact)}</div>
      </div>
    </div>
    <div class="meta">
      <strong>FICHE TECHNIQUE & DEVIS</strong><br/>
      Réf : ${ref}<br/>
      Date : ${today}<br/>
      Devise : <strong>${curCfg.label}</strong>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h3>Client / Chantier</h3>
      <strong>${escapeHtml(clientName.trim() || "Client Particulier / Professionnel")}</strong><br/>
      Configuration : ${isDoubleLeaf ? `Portail 2 Battants Symétriques (2 × ${leafW}×${leafH} mm, jeu ${centerGapMm} mm)` : `Vantail simple (${leafW}×${leafH} mm)`}
    </div>
    <div class="box">
      <h3>Spécifications Tôlerie</h3>
      Dimensions totales : <strong>${w} × ${h} mm</strong> (Cadre soudure : ${margin} mm)<br/>
      Épaisseur : <strong>${thick} mm</strong> · Procédé : <strong>${machineType === "laser" ? "Laser Fibre" : "Plasma CNC"}</strong> · Finition : <strong>${finishLabels[metalFinish]}</strong>
    </div>
  </div>

  <div class="plan">
    ${svgPlan}
    <div style="font-size:11px;color:#475569;margin-top:6px;">
      Plan coté 1:1 · Contours intérieurs totaux : ${totalContourCount} · Surface ajourée : ${(((stats.grossArea - stats.netArea) / Math.max(0.0001, stats.grossArea)) * 100).toFixed(0)} %
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Désignation</th>
        <th class="right">Quantité / Mesure</th>
        <th class="right">Tarif Unitaire</th>
        <th class="right">Montant (${curCfg.symbol})</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Tôle acier épaisseur ${thick} mm (${isDoubleLeaf ? "2 vantaux" : "1 tôle"}, poids net : ${stats.netWeight.toFixed(1)} kg)</td>
        <td class="right">${stats.grossWeight.toFixed(1)} kg (brut)</td>
        <td class="right">${formatMoney(steelPricePerKg, currency)}/kg</td>
        <td class="right">${formatMoney(estimatedSteelCost, currency)}</td>
      </tr>
      <tr>
        <td>Découpe ${machineType === "laser" ? "laser fibre" : "plasma CNC"} haute précision (${totalContourCount} contours)</td>
        <td class="right">${totalCutLengthMeters.toFixed(2)} m</td>
        <td class="right">${formatMoney(cutPricePerMeter, currency)}/m</td>
        <td class="right">${formatMoney(estimatedCutCost, currency)}</td>
      </tr>
      <tr class="total">
        <td colspan="3">TOTAL ESTIMÉ HORS POSE</td>
        <td class="right">${formatMoney(estimatedTotalCost, currency)}</td>
      </tr>
    </tbody>
  </table>

  <div class="foot">
    <div>Document généré via LaserMetal Pro CAO/FAO · Validité du devis : 15 jours.</div>
    <div class="sign">Signature & Cachet Atelier</div>
  </div>
  <script>window.onload = () => setTimeout(() => window.print(), 250);</script>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (win) {
      win.document.write(html);
      win.document.close();
    }
  }

  function handleMobileNavSelect(tab: "studio" | "sheet" | "create" | "quote" | "projects") {
    setMobileActiveNav(tab);
    if (tab === "studio") {
      setStudioStep("motif");
      setMobileDrawerOpen(true);
    } else if (tab === "sheet") {
      setStudioStep("sheet");
      setMobileDrawerOpen(true);
    } else if (tab === "create") {
      setStudioStep("motif");
      setSourceTab("draw");
      setMobileDrawerOpen(false);
    } else if (tab === "quote") {
      setStudioStep("quote");
      setMobileDrawerOpen(true);
    } else if (tab === "projects") {
      setMobileDrawerOpen(false);
      setProjectsModalOpen(true);
    }
  }

  const name = `lasermetal_${w}x${h}`;
  const groups = [...new Set(PRESETS.map((p) => p.group))];

  const previewDragPoly = useMemo(() => {
    if (!dragStartPt || !dragCurrentPt || drawTool === "polygon" || drawTool === "freehand" || drawTool === "select" || drawTool === "bridge") return null;
    return buildShapePoly(drawTool, dragStartPt, dragCurrentPt);
  }, [drawTool, dragStartPt, dragCurrentPt]);

  const previewBridgePoly = useMemo(() => {
    if (drawTool !== "bridge" || !bridgeStartPt || !dragCurrentPt) return null;
    return bridgeToRectPoly({
      id: "draft_bridge",
      p1: bridgeStartPt,
      p2: dragCurrentPt,
      widthMm: bridgeWidthMm,
    });
  }, [drawTool, bridgeStartPt, dragCurrentPt, bridgeWidthMm]);

  const isDirectDrawActive = studioStep === "motif" && sourceTab === "draw" && !clientShowcaseMode;

  if (!isUnlocked) {
    return (
      <div
        className={`relative flex min-h-screen items-center justify-center overflow-hidden p-4 font-sans transition-colors ${
          lightBackdrop ? "bg-slate-100 text-slate-900" : "bg-[#0d0d0d] text-white"
        }`}
      >
        <div className="pointer-events-none absolute -top-28 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-orange-500/20 blur-3xl" />
        <div
          className={`relative w-full max-w-md rounded-3xl border p-8 shadow-2xl ${
            lightBackdrop ? "border-slate-200 bg-white" : "border-white/10 bg-zinc-900/95"
          }`}
        >
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/10 shadow-sm">
                <div className="h-4 w-4 rotate-45 rounded-[2px] bg-orange-500 shadow-[0_0_16px_rgba(249,115,22,0.7)]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-black tracking-tight">
                    LaserMetal <span className="text-orange-500">Pro</span>
                  </h1>
                  <span className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-orange-500">
                    CAO/FAO
                  </span>
                </div>
                <p className={`mt-0.5 font-mono text-xs ${lightBackdrop ? "text-slate-500" : "text-zinc-400"}`}>
                  Studio Découpe Laser Fibre & Plasma
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLightBackdrop((v) => !v)}
              className={`rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition ${
                lightBackdrop
                  ? "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200"
                  : "border-white/15 bg-white/10 text-zinc-200 hover:bg-white/20"
              }`}
            >
              {lightBackdrop ? "☾ Sombre" : "☀ Clair"}
            </button>
          </div>

          <form onSubmit={handlePlatformLogin} className="space-y-4">
            <div>
              <label
                className={`mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider ${
                  lightBackdrop ? "text-slate-600" : "text-zinc-400"
                }`}
              >
                Code d'accès atelier (Cloud)
              </label>
              <input
                type="password"
                className={`w-full rounded-2xl border px-4 py-3.5 text-center font-mono text-base tracking-[0.25em] uppercase outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/25 ${
                  lightBackdrop
                    ? "border-slate-300 bg-slate-50 text-slate-900 focus:bg-white"
                    : "border-white/15 bg-black/60 text-white"
                }`}
                placeholder="••••••••••••"
                value={loginCode}
                onChange={(e) => setLoginCode(e.target.value)}
                autoFocus
              />
            </div>
            {loginError && (
              <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-500">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              disabled={authChecking}
              className="w-full rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 py-3.5 text-sm font-black text-white shadow-lg shadow-orange-600/25 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
            >
              {authChecking ? "Vérification Cloud…" : "Ouvrir le studio CNC"}
            </button>
          </form>

          <div
            className={`mt-6 flex items-center justify-between border-t pt-4 font-mono text-[11px] ${
              lightBackdrop ? "border-slate-200 text-slate-400" : "border-white/10 text-zinc-500"
            }`}
          >
            <span>AHT DESIGN</span>
            <span>DXF 1:1 · NESTING · G-CODE</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex h-screen flex-col overflow-hidden font-sans transition-colors ${lightBackdrop ? "bg-slate-100 text-slate-900" : "bg-[#0d0d0d] text-white"}`}>
      {/* --- FENÊTRE MODALE : PANNEAU ADMIN CODES CLOUD (SUPABASE) --- */}
      {adminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
                    Administration Cloud des Codes (Supabase)
                  </h2>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                    Synchronisé
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-500">
                  Vos codes sont actifs immédiatement sur tous les smartphones Android et PC Windows
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            {!adminAuthed ? (
              <form onSubmit={handleAdminUnlock} className="space-y-3.5 py-2">
                <label className="block font-mono text-xs font-bold text-slate-700">
                  Saisissez votre code maître administrateur :
                </label>
                <input
                  type="password"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-center font-mono text-base tracking-widest text-slate-900 uppercase outline-none focus:border-orange-500 focus:bg-white"
                  placeholder="CODE MAÎTRE"
                  value={adminMasterInput}
                  onChange={(e) => setAdminMasterInput(e.target.value)}
                  autoFocus
                />
                {adminMasterError && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {adminMasterError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-orange-600"
                >
                  Déverrouiller le panneau Cloud
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <form onSubmit={createNewAdminCode} className="grid grid-cols-1 gap-2.5 rounded-xl border border-orange-200 bg-orange-50/60 p-3.5 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Type de code</label>
                    <select
                      value={newCodeScope}
                      onChange={(e) => setNewCodeScope(e.target.value as "platform" | "export")}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-slate-900"
                    >
                      <option value="export">Export DXF / G-Code</option>
                      <option value="platform">Accès Plateforme</option>
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Client / Note</label>
                    <input
                      value={newCodeLabel}
                      onChange={(e) => setNewCodeLabel(e.target.value)}
                      placeholder="Ex: Atelier Thiès"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Code (auto si vide)</label>
                    <input
                      value={newCodeCustomValue}
                      onChange={(e) => setNewCodeCustomValue(e.target.value)}
                      placeholder="AUTO"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-600">Quota</label>
                    <select
                      value={newCodeMaxUses}
                      onChange={(e) => setNewCodeMaxUses(+e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs font-bold text-slate-900"
                    >
                      <option value={1}>1 fois</option>
                      <option value={3}>3 fois</option>
                      <option value={10}>10 fois</option>
                      <option value={0}>Illimité</option>
                    </select>
                  </div>
                  <div className="sm:col-span-12">
                    <button
                      type="submit"
                      disabled={adminLoading}
                      className="w-full rounded-xl bg-orange-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-orange-500 disabled:opacity-50"
                    >
                      {adminLoading ? "Synchronisation Supabase…" : "+ Générer et publier le code dans le Cloud"}
                    </button>
                  </div>
                </form>

                {adminMasterError && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {adminMasterError}
                  </p>
                )}

                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {adminCodes.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
                      Aucun code Cloud enregistré pour le moment.
                    </p>
                  ) : (
                    adminCodes.map((item) => {
                      const exhausted = item.max_uses !== null && item.used_count >= item.max_uses;
                      return (
                        <div
                          key={item.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
                            !item.active || exhausted
                              ? "border-slate-200 bg-slate-100 opacity-70"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-black tracking-wider text-slate-900">{item.code}</span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  item.scope === "platform"
                                    ? "bg-blue-100 text-blue-800"
                                    : "bg-orange-100 text-orange-800"
                                }`}
                              >
                                {item.scope === "platform" ? "Accès Studio" : "Export DXF / G-Code"}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                              {item.label} · Utilisations :{" "}
                              <strong>
                                {item.used_count} / {item.max_uses === null ? "∞" : item.max_uses}
                              </strong>{" "}
                              · {new Date(item.created_at).toLocaleDateString("fr-FR")}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyCodeText(item)}
                              className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              {copiedCodeId === item.id ? "Copié ✓" : "Copier"}
                            </button>
                            <button
                              type="button"
                              disabled={adminLoading}
                              onClick={() => toggleAdminCodeActive(item.id)}
                              className={`rounded-lg px-2.5 py-1 font-bold ${
                                item.active
                                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border border-amber-200 bg-amber-50 text-amber-700"
                              }`}
                            >
                              {item.active ? "Actif" : "Suspendu"}
                            </button>
                            <button
                              type="button"
                              disabled={adminLoading}
                              onClick={() => deleteAdminCode(item.id)}
                              className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-red-600 hover:bg-red-100"
                              title="Supprimer ce code"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- FENÊTRE MODALE : MES PROJETS & SAUVEGARDE --- */}
      {projectsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">Mes Projets & Sauvegardes</h2>
                <p className="font-mono text-[11px] text-slate-500">
                  {activeProject
                    ? `Projet ouvert : ${activeProject.name} (synchronisé automatiquement)`
                    : `Brouillon auto-sauvegardé ${lastAutoSaveTime ? `(${lastAutoSaveTime})` : ""}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProjectsModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            {activeProject && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-emerald-900">Projet actif : {activeProject.name}</div>
                  <div className="text-[11px] text-emerald-700">Tes nouvelles formes sont enregistrées automatiquement.</div>
                </div>
                <button
                  type="button"
                  onClick={updateExistingActiveProject}
                  className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white shadow-xs hover:bg-emerald-500"
                >
                  Enregistrer
                </button>
              </div>
            )}

            <form onSubmit={saveAsNewProject} className="mb-4 flex gap-2">
              <input
                className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-orange-500 focus:bg-white"
                placeholder={
                  activeProject
                    ? "Enregistrer sous un autre nom..."
                    : `Nom du chantier (ex: ${clientName || `Ouvrage ${w}×${h}mm`})`
                }
                value={projectNameInput}
                onChange={(e) => setProjectNameInput(e.target.value)}
              />
              <button
                type="submit"
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-orange-500"
              >
                {activeProject ? "Copie" : "Sauvegarder"}
              </button>
            </form>

            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportProjectJSON}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Exporter (.json)
                </button>
                <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100">
                  Ouvrir (.json)
                  <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => importProjectJSON(e.target.files?.[0])} />
                </label>
              </div>
              <button
                type="button"
                onClick={resetNewProject}
                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-100"
              >
                + Nouveau vierge
              </button>
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {savedProjects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                  Aucun projet nommé enregistré pour le moment.<br />
                  Votre travail en cours est déjà sauvegardé automatiquement à chaque action.
                </p>
              ) : (
                savedProjects.map((prj) => {
                  const isCurrent = prj.id === activeProjectId;
                  return (
                    <div
                      key={prj.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
                        isCurrent
                          ? "border-emerald-400 bg-emerald-50/60"
                          : "border-slate-200 bg-slate-50/70 hover:border-orange-300"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-bold text-slate-900">{prj.name}</span>
                          {isCurrent && (
                            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              Ouvert
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {prj.snapshot.w} × {prj.snapshot.h} mm · Ep. {prj.snapshot.thick} mm · {prj.updatedAt}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => loadNamedProject(prj)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-600"
                        >
                          Ouvrir
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteNamedProject(prj.id)}
                          className="rounded-lg border border-red-200 bg-white px-2 py-1.5 text-xs text-red-600 hover:bg-red-50"
                          title="Supprimer ce projet"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- FENÊTRE MODALE DE CODE POUR TÉLÉCHARGEMENT --- */}
      {pendingExport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-orange-600">
                Validation Export {pendingExport === "gcode" ? "G-CODE (.NC)" : pendingExport === "nested_dxf" ? "DXF IMBRIQUÉ" : pendingExport.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setPendingExport(null)}
                className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <p className="mb-4 text-xs leading-relaxed text-slate-600">
              Saisissez votre <strong className="text-slate-900">code de téléchargement Cloud</strong> pour générer le fichier prêt pour machine CNC :
            </p>

            <form onSubmit={confirmProtectedExport} className="space-y-3.5">
              <input
                type="password"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-center font-mono text-base tracking-widest text-slate-900 uppercase outline-none focus:border-orange-500 focus:bg-white"
                placeholder="CODE EXPORT"
                value={exportCodeInput}
                onChange={(e) => setExportCodeInput(e.target.value)}
                autoFocus
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={rememberExportSession}
                  onChange={(e) => setRememberExportSession(e.target.checked)}
                  className="accent-orange-600"
                />
                <span>Mémoriser le code pour cette session</span>
              </label>
              {exportCodeError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {exportCodeError}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  className="rounded-xl border border-slate-200 bg-slate-100 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  onClick={() => setPendingExport(null)}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={authChecking}
                  className="rounded-xl bg-orange-600 py-2 text-xs font-bold text-white hover:bg-orange-500 disabled:opacity-50"
                >
                  {authChecking ? "Validation…" : "Télécharger"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- BARRE SUPÉRIEURE ADAPTATIVE (CLAIR / SOMBRE) --- */}
      <header
        className={`flex h-14 shrink-0 items-center justify-between gap-2 border-b px-3 transition-colors sm:px-4 ${
          lightBackdrop
            ? "border-slate-200 bg-white text-slate-900 shadow-xs"
            : "border-white/10 bg-[#0d0d0d] text-white"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
              lightBackdrop ? "border-orange-200 bg-orange-50" : "border-orange-500/40 bg-orange-500/15"
            }`}
          >
            <div className="h-3.5 w-3.5 rotate-45 bg-orange-500" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-black tracking-tight sm:text-base">
              LaserMetal <span className="text-orange-500">Pro</span>
            </h1>
            <span
              className={`hidden rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold md:inline-block ${
                lightBackdrop
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              }`}
            >
              {activeProject
                ? `● ${activeProject.name}`
                : lastAutoSaveTime
                  ? `● Sauvé ${lastAutoSaveTime}`
                  : "Auto-save"}
            </span>
          </div>
        </div>

        <div
          className={`hidden items-center gap-3.5 rounded-full border px-4 py-1 font-mono text-xs xl:flex ${
            lightBackdrop
              ? "border-slate-200 bg-slate-50 text-slate-600"
              : "border-white/10 bg-white/5 text-zinc-300"
          }`}
        >
          <span>
            {isDoubleLeaf ? "Portail 2V :" : "Ouvrage :"}{" "}
            <strong className={lightBackdrop ? "text-slate-900" : "text-white"}>{w} × {h} mm</strong>
          </span>
          <span className="opacity-40">|</span>
          <span>
            Ép. : <strong className={lightBackdrop ? "text-slate-900" : "text-white"}>{thick} mm</strong>
          </span>
          <span className="opacity-40">|</span>
          <span>
            Avance : <strong className={lightBackdrop ? "text-orange-600" : "text-amber-400"}>F{feedRateRecommended}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            className={`rounded-xl border px-2 py-1.5 text-[11px] font-black transition sm:px-3 sm:text-xs ${
              lightBackdrop
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                : "border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
            }`}
            onClick={() => navigate({ to: "/collections" })}
          >
            Galerie 24 ★
          </button>
          <button
            className={`hidden rounded-xl border px-2.5 py-1.5 text-xs font-bold transition sm:inline-block ${
              lightBackdrop
                ? "border-slate-300 bg-slate-900 text-white hover:bg-slate-800"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
            onClick={() => setAdminModalOpen(true)}
          >
            Admin
          </button>
          <button
            className={`hidden rounded-xl border px-3 py-1.5 text-xs font-bold transition md:inline-block ${
              lightBackdrop
                ? "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
            onClick={() => setProjectsModalOpen(true)}
          >
            Projets ({savedProjects.length})
          </button>
          <button
            className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-40 sm:text-xs ${
              lightBackdrop
                ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
            disabled={!trace}
            onClick={() => requestProtectedExport("pdf")}
          >
            PDF
          </button>
          <button
            className={`rounded-xl border px-2 py-1.5 font-mono text-[11px] font-bold transition disabled:opacity-40 sm:text-xs ${
              lightBackdrop
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
            }`}
            disabled={!trace}
            onClick={() => requestProtectedExport("gcode")}
          >
            G-Code
          </button>
          <button
            className="rounded-xl bg-gradient-to-r from-orange-600 to-amber-500 px-2.5 py-1.5 text-[11px] font-black text-white shadow-sm transition hover:brightness-110 disabled:opacity-40 sm:px-3.5 sm:text-xs"
            disabled={!trace}
            onClick={() => requestProtectedExport("dxf")}
          >
            {isDoubleLeaf ? "2 DXF" : "DXF"}
          </button>
          <button
            className={`hidden rounded-xl border px-2.5 py-1.5 text-xs font-medium transition sm:inline-block ${
              lightBackdrop
                ? "border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                : "border-white/15 text-zinc-400 hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
            }`}
            onClick={handlePlatformLogout}
          >
            Verrouiller
          </button>
        </div>
      </header>

      {/* --- ESPACE PRINCIPAL : PANNEAU GAUCHE (DESKTOP) / TIROIR (MOBILE) + GRAND PLAN CAO --- */}
      <div
        style={
          !clientShowcaseMode
            ? ({ "--sb-w": `${sidebarWidth}px` } as React.CSSProperties)
            : undefined
        }
        className={`relative grid min-h-0 flex-1 ${
          clientShowcaseMode ? "grid-cols-1" : "lg:grid-cols-[var(--sb-w)_6px_1fr]"
        }`}
      >
        {!clientShowcaseMode && (
          <aside
            className={`${
              mobileDrawerOpen
                ? "fixed inset-x-0 top-14 bottom-20 z-40 flex flex-col bg-white shadow-2xl lg:static lg:inset-auto lg:z-auto lg:shadow-none"
                : "hidden lg:flex lg:min-h-0 lg:flex-col"
            } border-r border-slate-200 bg-white text-slate-900`}
          >
            <div
              className={`flex items-center justify-between border-b px-3 py-2 lg:hidden ${
                lightBackdrop
                  ? "border-slate-200 bg-slate-100 text-slate-900"
                  : "border-slate-800 bg-slate-900 text-white"
              }`}
            >
              <span className={`font-mono text-xs font-bold uppercase tracking-wider ${lightBackdrop ? "text-orange-600" : "text-amber-400"}`}>
                {studioStep === "motif"
                  ? "1. Choisir / Créer un Motif"
                  : studioStep === "sheet"
                    ? "2. Tôle, Imbrication & G-Code"
                    : "3. Chiffrage & Devis PDF"}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setAdminModalOpen(true);
                  }}
                  className="rounded-lg bg-orange-600 px-2 py-1 text-[11px] font-bold text-white"
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                    lightBackdrop ? "bg-slate-900 text-white" : "bg-white/15 text-white"
                  }`}
                >
                  Plan ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 border-b border-slate-200 bg-slate-100/80 p-1.5">
              <button
                onClick={() => setStudioStep("motif")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  studioStep === "motif"
                    ? "bg-orange-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-black ${studioStep === "motif" ? "bg-white text-orange-600" : "bg-slate-200 text-slate-700"}`}>1</span>
                Motif
              </button>
              <button
                onClick={() => setStudioStep("sheet")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  studioStep === "sheet"
                    ? "bg-orange-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-black ${studioStep === "sheet" ? "bg-white text-orange-600" : "bg-slate-200 text-slate-700"}`}>2</span>
                Tôle & CNC
              </button>
              <button
                onClick={() => setStudioStep("quote")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  studioStep === "quote"
                    ? "bg-orange-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-black ${studioStep === "quote" ? "bg-white text-orange-600" : "bg-slate-200 text-slate-700"}`}>3</span>
                Chiffrage
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {studioStep === "motif" && (
                <>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                    {[
                      { id: "custom", label: "Sur Mesure ★" },
                      { id: "draw", label: "Dessiner ✎" },
                      { id: "library", label: "Catalogue" },
                      { id: "vector_import", label: "DXF / SVG" },
                      { id: "image", label: "Photo" },
                      { id: "text", label: "Texte" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setSourceTab(tab.id as SourceTabId)}
                        className={`rounded-lg py-1.5 text-[11px] font-bold transition ${
                          sourceTab === tab.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {sourceTab === "vector_import" && (
                    <div className="space-y-3 text-xs">
                      <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-700">
                        Importez un tracé vectoriel issu d'<strong>Adobe Illustrator, AutoCAD, Inkscape ou CorelDRAW</strong> (<code>.dxf</code> ou <code>.svg</code>) pour le calibrer en millimètres.
                      </div>

                      <label className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center transition hover:border-orange-500 hover:bg-orange-50/40">
                        <span className="text-xs font-bold text-slate-900">
                          {importedVectorName ? `Fichier : ${importedVectorName}` : "+ Importer un fichier .DXF ou .SVG"}
                        </span>
                        <span className="mt-1 text-[11px] text-slate-500">
                          Supporte LWPOLYLINE, CIRCLE, ARC, LINE et chemins SVG
                        </span>
                        <input
                          type="file"
                          accept=".dxf,.svg,image/svg+xml"
                          className="hidden"
                          onChange={(e) => handleVectorFileImport(e.target.files?.[0])}
                        />
                      </label>

                      {importedVectorName && trace && (
                        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                          <div className="font-bold">✓ Tracé vectoriel actif</div>
                          <div className="font-mono text-[11px] text-emerald-800">
                            • Contours extraits : <strong>{trace.polys.length}</strong><br />
                            • Dimensions natives : <strong>{Math.round(trace.w)} × {Math.round(trace.h)}</strong><br />
                            • Adapté sur tôle : <strong>{leafW} × {leafH} mm</strong>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const scale = Math.min(innerDrawW / Math.max(1, trace.w), innerDrawH / Math.max(1, trace.h));
                              const ox = (innerDrawW - trace.w * scale) / 2;
                              const oy = (innerDrawH - trace.h * scale) / 2;
                              const converted = trace.polys.map((p) =>
                                p.map(([x, y]) => [ox + x * scale, oy + y * scale] as Pt),
                              );
                              setDrawnBasePolys(converted);
                              setDrawMirrorX(false);
                              setDrawMirrorY(false);
                              setDrawTool("select");
                              setSourceTab("draw");
                              setMobileDrawerOpen(false);
                            }}
                            className="mt-1 w-full rounded-lg bg-slate-900 py-2 text-[11px] font-bold text-white hover:bg-orange-600"
                          >
                            Retoucher les formes dans « Dessiner ✎ »
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {sourceTab === "draw" && (
                    <div className="space-y-3 text-xs">
                      <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-[11px] leading-relaxed text-slate-700">
                        <strong className="text-orange-700">Dessin & Transformation sur la tôle →</strong><br />
                        Zone utile : <strong>{innerDrawW} × {innerDrawH} mm</strong>.
                      </div>

                      <div className="space-y-1">
                        <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Outil actif
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1.5">
                          {[
                            { id: "select", label: "↖ Sélection / Taille" },
                            { id: "bridge", label: "⊣ Pont de maintien" },
                            { id: "circle", label: "◯ Cercle" },
                            { id: "rect", label: "▭ Rectangle" },
                            { id: "diamond", label: "◇ Losange" },
                            { id: "star", label: "✦ Étoile 8 branches" },
                            { id: "polygon", label: "⬠ Polygone libre" },
                            { id: "freehand", label: "✎ Tracé main levée" },
                          ].map((t) => (
                            <button
                              key={t.id}
                              onClick={() => {
                                setDrawTool(t.id as DrawTool);
                                setDraftPoly([]);
                                setDragStartPt(null);
                                setBridgeStartPt(null);
                                setMobileDrawerOpen(false);
                              }}
                              className={`rounded-lg px-2.5 py-2 text-left text-[11px] font-bold transition ${
                                drawTool === t.id
                                  ? t.id === "select"
                                    ? "bg-blue-600 text-white shadow-xs"
                                    : t.id === "bridge"
                                      ? "bg-emerald-600 text-white shadow-xs"
                                      : "bg-orange-600 text-white shadow-xs"
                                  : "bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {drawTool === "bridge" && (
                        <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                              Ponts de maintien ({bridges.length})
                            </span>
                            {bridgeStartPt && (
                              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                Cliquez le 2ᵉ point
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] leading-relaxed text-emerald-800">
                            Cliquez un point sur la tôle puis un point sur l'îlot flottant (rouge) pour créer un pont de matière.
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="font-semibold text-emerald-900">Largeur du pont :</span>
                            <div className="flex gap-1">
                              {[3, 4, 5, 8].map((bw) => (
                                <button
                                  key={bw}
                                  type="button"
                                  onClick={() => setBridgeWidthMm(bw)}
                                  className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                                    bridgeWidthMm === bw
                                      ? "bg-emerald-700 text-white"
                                      : "border border-emerald-300 bg-white text-emerald-800"
                                  }`}
                                >
                                  {bw}mm
                                </button>
                              ))}
                            </div>
                          </div>
                          {bridges.length > 0 && (
                            <div className="flex justify-end pt-1">
                              <button
                                type="button"
                                onClick={() => setBridges([])}
                                className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                              >
                                Supprimer tous les ponts ({bridges.length})
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {drawTool === "polygon" && draftPoly.length >= 3 && (
                        <button
                          type="button"
                          onClick={closeDraftPolygon}
                          className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-500"
                        >
                          ✓ Fermer le polygone ({draftPoly.length} sommets)
                        </button>
                      )}

                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Sélection ({selectedIndices.length})
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">Angles = taille · Vert = pivoter</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={selectedIndices.length === 0}
                            onClick={centerSelectedShapesX}
                            className="rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            Centrer X
                          </button>
                          <button
                            type="button"
                            disabled={selectedIndices.length === 0}
                            onClick={duplicateSelectedShapes}
                            className="rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            Dupliquer
                          </button>
                          <button
                            type="button"
                            disabled={selectedIndices.length === 0}
                            onClick={deleteSelectedShapes}
                            className="rounded-lg bg-red-600 py-1.5 text-[11px] font-bold text-white hover:bg-red-500 disabled:opacity-40"
                          >
                            Supprimer
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-indigo-800">
                            Répétition (Array)
                          </span>
                          <div className="flex rounded-lg border border-indigo-200 bg-white p-0.5 text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => setArrayType("grid")}
                              className={`rounded-md px-2 py-0.5 ${arrayType === "grid" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
                            >
                              Grille
                            </button>
                            <button
                              type="button"
                              onClick={() => setArrayType("circle")}
                              className={`rounded-md px-2 py-0.5 ${arrayType === "circle" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
                            >
                              Cercle / Rosace
                            </button>
                          </div>
                        </div>

                        {arrayType === "grid" ? (
                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <label className="block text-[10px] text-slate-600">Colonnes</label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={arrayCols}
                                onChange={(e) => setArrayCols(Math.max(1, +e.target.value))}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono font-bold text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-600">Lignes</label>
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={arrayRows}
                                onChange={(e) => setArrayRows(Math.max(1, +e.target.value))}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono font-bold text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-600">Pas X (mm)</label>
                              <input
                                type="number"
                                step={10}
                                value={arrayGapX}
                                onChange={(e) => setArrayGapX(+e.target.value)}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono font-bold text-slate-900"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-600">Pas Y (mm)</label>
                              <input
                                type="number"
                                step={10}
                                value={arrayGapY}
                                onChange={(e) => setArrayGapY(+e.target.value)}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono font-bold text-slate-900"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2 text-[11px]">
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] text-slate-600">Nombre d'éléments</label>
                                <input
                                  type="number"
                                  min={2}
                                  max={36}
                                  value={arrayCircleCount}
                                  onChange={(e) => setArrayCircleCount(Math.max(2, +e.target.value))}
                                  className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono font-bold text-slate-900"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-slate-600">Rayon couronne (mm)</label>
                                <input
                                  type="number"
                                  min={20}
                                  step={10}
                                  value={arrayCircleRadius}
                                  onChange={(e) => setArrayCircleRadius(Math.max(20, +e.target.value))}
                                  className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 font-mono font-bold text-slate-900"
                                />
                              </div>
                            </div>
                            <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                              <input
                                type="checkbox"
                                checked={arrayCircleCenterSheet}
                                onChange={(e) => setArrayCircleCenterSheet(e.target.checked)}
                                className="accent-indigo-600"
                              />
                              <span>Centrer la couronne au milieu de la tôle</span>
                            </label>
                            <label className="flex cursor-pointer items-center gap-1.5 text-slate-700">
                              <input
                                type="checkbox"
                                checked={arrayRotateItems}
                                onChange={(e) => setArrayRotateItems(e.target.checked)}
                                className="accent-indigo-600"
                              />
                              <span>Orienter chaque élément vers le centre</span>
                            </label>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={selectedIndices.length === 0}
                          onClick={applyArrayDuplication}
                          className="w-full rounded-lg bg-indigo-600 py-2 text-[11px] font-bold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-40"
                        >
                          {selectedIndices.length === 0
                            ? "Sélectionnez d'abord une forme"
                            : arrayType === "grid"
                              ? `Générer la grille (${arrayCols} × ${arrayRows})`
                              : `Générer la rosace (${arrayCircleCount} éléments)`}
                        </button>
                      </div>

                      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Symétrie & Repères mm
                        </span>
                        <div className="space-y-1.5">
                          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                            <input type="checkbox" checked={drawMirrorX} onChange={(e) => setDrawMirrorX(e.target.checked)} className="accent-orange-600" />
                            <span>Miroir automatique Gauche / Droite</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                            <input type="checkbox" checked={drawMirrorY} onChange={(e) => setDrawMirrorY(e.target.checked)} className="accent-orange-600" />
                            <span>Miroir automatique Haut / Bas</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                            <input type="checkbox" checked={showDrawGuides} onChange={(e) => setShowDrawGuides(e.target.checked)} className="accent-orange-600" />
                            <span>Afficher repères 100 mm & axes</span>
                          </label>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
                          <span className="font-medium text-slate-600">Aimantation :</span>
                          <div className="flex gap-1">
                            {[0, 10, 20, 50].map((step) => (
                              <button
                                key={step}
                                type="button"
                                onClick={() => setDrawSnapMm(step)}
                                className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                                  drawSnapMm === step ? "bg-slate-800 text-white" : "bg-white border border-slate-200 text-slate-600"
                                }`}
                              >
                                {step === 0 ? "Libre" : `${step}mm`}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2">
                          <button
                            type="button"
                            disabled={drawnBasePolys.length === 0 && draftPoly.length === 0 && bridges.length === 0}
                            onClick={undoLastDrawnShape}
                            className="rounded-lg border border-slate-300 bg-white py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            ↶ Annuler
                          </button>
                          <button
                            type="button"
                            disabled={drawnBasePolys.length === 0 && draftPoly.length === 0 && bridges.length === 0}
                            onClick={clearAllDrawnShapes}
                            className="rounded-lg border border-red-200 bg-red-50 py-1.5 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
                          >
                            Tout effacer
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {sourceTab === "custom" && (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-700">
                        Modèles paramétriques recalculés sur <strong className="text-orange-700">{leafW} × {leafH} mm</strong> {isDoubleLeaf ? "(par vantail)" : ""} sans déformation.
                      </div>
                      <div className="space-y-2">
                        {CUSTOM_AUTO_DESIGNS.map((item) => {
                          const active = activeCustomId === item.id;
                          return (
                            <button
                              key={item.id}
                              onClick={() => applyCustomSizedMotif(item.id)}
                              className={`w-full rounded-xl border p-3 text-left transition ${
                                active
                                  ? "border-orange-500 bg-orange-50/80 shadow-xs"
                                  : "border-slate-200 bg-white hover:border-orange-300 hover:bg-slate-50"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">{item.label}</span>
                                {active && <span className="rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-bold text-white">Actif</span>}
                              </div>
                              <p className="mt-1 text-[11px] text-slate-500">{item.desc}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {sourceTab === "library" && (
                    <div className="space-y-4">
                      {["Haute Complexité / Prestige", "Portes & Portails", "Médaillons & Rosaces", "Grilles & Garde-corps"].map((cat) => (
                        <div key={cat} className="space-y-1.5">
                          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-orange-600">{cat}</div>
                          {LIBRARY_MOTIFS.filter((m) => m.category === cat).map((m) => {
                            const active = activeLibraryId === m.id;
                            return (
                              <button
                                key={m.id}
                                onClick={() => applyLibraryMotif(m.id)}
                                className={`w-full rounded-xl border p-2.5 text-left transition ${
                                  active
                                    ? "border-orange-500 bg-orange-50/80"
                                    : "border-slate-200 bg-white hover:border-orange-300 hover:bg-slate-50"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-slate-900">{m.label}</span>
                                  {active && <span className="rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-bold text-white">Actif</span>}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500">{m.desc}</div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}

                  {sourceTab === "image" && (
                    <div className="space-y-3">
                      <label className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center transition hover:border-orange-500 hover:bg-orange-50/40">
                        <span className="text-xs font-bold text-slate-900">
                          {source ? "Changer l'image importée" : "+ Importer une photo ou un croquis"}
                        </span>
                        <span className="mt-1 text-[11px] text-slate-500">JPG, PNG, photo de portail ou dessin noir & blanc</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                      </label>

                      {source && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[11px] font-medium text-slate-700">1. Ajustez les 4 coins orange sur le motif :</p>
                          <div
                            ref={boxRef}
                            onPointerMove={(e) => updateCorner(e.clientX, e.clientY)}
                            onPointerUp={() => setDragIdx(null)}
                            onPointerLeave={() => setDragIdx(null)}
                            className="relative select-none overflow-hidden rounded-lg border border-slate-300 bg-slate-900 touch-none"
                          >
                            <img src={source} alt="Original" className="block w-full pointer-events-none" />
                            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                              <polygon
                                points={corners.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")}
                                fill="rgba(234,88,12,0.16)"
                                stroke="#ea580c"
                                strokeWidth="0.7"
                              />
                            </svg>
                            {corners.map(([nx, ny], idx) => (
                              <button
                                key={idx}
                                type="button"
                                onPointerDown={(e) => { e.preventDefault(); setDragIdx(idx); }}
                                style={{ left: `${nx * 100}%`, top: `${ny * 100}%` }}
                                className="absolute -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 cursor-grab items-center justify-center rounded-full border-2 border-white bg-orange-600 text-[10px] font-bold text-white shadow"
                              >
                                {idx + 1}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button className="rounded-lg bg-slate-800 py-1.5 text-xs font-semibold text-white hover:bg-slate-700" disabled={!!busy} onClick={applyRectify}>
                              Redresser 4 coins
                            </button>
                            <button className="rounded-lg border border-slate-300 bg-white py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100" disabled={!rectified} onClick={() => { setRectified(null); setTrace(null); }}>
                              Réinitialiser
                            </button>
                          </div>

                          {bwPreview && (
                            <div className="pt-1">
                              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
                                <span>Aperçu découpe (sombre = ajour)</span>
                                {rectified && <span className="font-semibold text-emerald-600">Redressé ✓</span>}
                              </div>
                              <img src={bwPreview} alt="Aperçu N&B" className="max-h-32 w-full rounded-lg border border-slate-200 bg-white object-contain" />
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                        <div>
                          <div className="mb-1 flex justify-between text-[11px]">
                            <span className="font-medium text-slate-600">Seuil noir / blanc</span>
                            <span className="font-mono font-bold text-slate-900">{threshold}</span>
                          </div>
                          <input type="range" min={20} max={235} value={threshold} onChange={(e) => setThreshold(+e.target.value)} className="w-full accent-orange-600" />
                        </div>
                        <div>
                          <div className="mb-1 flex justify-between text-[11px]">
                            <span className="font-medium text-slate-600">Lissage des courbes</span>
                            <span className="font-mono font-bold text-slate-900">{smoothLevel} px</span>
                          </div>
                          <input type="range" min={0} max={5} step={0.5} value={smoothLevel} onChange={(e) => setSmoothLevel(+e.target.value)} className="w-full accent-orange-600" />
                        </div>
                        <div className="space-y-1.5 border-t border-slate-200 pt-2">
                          <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                            <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="accent-orange-600" />
                            <span>Inverser noir / blanc (ajours)</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                            <input type="checkbox" checked={symH} onChange={(e) => setSymH(e.target.checked)} className="accent-orange-600" />
                            <span>Symétrie Gauche / Droite</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-2 text-slate-700">
                            <input type="checkbox" checked={symV} onChange={(e) => setSymV(e.target.checked)} className="accent-orange-600" />
                            <span>Symétrie Haut / Bas</span>
                          </label>
                        </div>
                        <button
                          className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-orange-500 disabled:opacity-40"
                          disabled={!source || !!busy}
                          onClick={vectorize}
                        >
                          Vectoriser le motif
                        </button>
                      </div>
                    </div>
                  )}

                  {sourceTab === "text" && (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">Texte / Enseigne à découper</label>
                        <input
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 outline-none focus:border-orange-500"
                          value={stencilText}
                          onChange={(e) => setStencilText(e.target.value)}
                          placeholder="Ex: AHT DESIGN"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700">
                        <input type="checkbox" checked={stencilBridge} onChange={(e) => setStencilBridge(e.target.checked)} className="accent-orange-600" />
                        <span>Ponts pochoir automatiques (retient l'intérieur des lettres O, A, D, B…)</span>
                      </label>
                      <button
                        className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-orange-500"
                        onClick={applyStencilText}
                      >
                        Générer le tracé texte
                      </button>
                    </div>
                  )}
                </>
              )}

              {studioStep === "sheet" && (
                <div className="space-y-4 text-xs">
                  {/* --- MODULE IMBRICATION SUR FEUILLE STANDARD (NESTING) --- */}
                  <div className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-blue-800">
                        Imbrication Tôle Standard (Nesting)
                      </span>
                      <span className="rounded-full bg-blue-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        FAO
                      </span>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">Format feuille brute du commerce</label>
                      <select
                        value={stdSheetId}
                        onChange={(e) => setStdSheetId(e.target.value)}
                        className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 font-bold text-slate-900"
                      >
                        {STANDARD_SHEETS.map((s) => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-600">Nb panneaux à produire</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={effectiveNestQty}
                          onChange={(e) => setNestQuantity(Math.max(1, +e.target.value))}
                          className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1 font-mono font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-medium text-slate-600">Jeu coupe / kerf (mm)</label>
                        <input
                          type="number"
                          min={2}
                          max={30}
                          value={nestKerfMm}
                          onChange={(e) => setNestKerfMm(Math.max(2, +e.target.value))}
                          className="w-full rounded-lg border border-blue-200 bg-white px-2.5 py-1 font-mono font-bold text-slate-900"
                        />
                      </div>
                    </div>

                    {nestingResult.panelsPerSheet === 0 ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] font-medium text-red-700">
                        Ce vantail ({leafW}×{leftLeafLayout.totalH} mm) dépasse la feuille {selectedStdSheet.w}×{selectedStdSheet.h} mm. Choisissez un format plus grand.
                      </div>
                    ) : (
                      <div className="space-y-2 rounded-lg border border-blue-200 bg-white p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[11px]">
                          <span>Capacité : <strong className="text-blue-700">{nestingResult.panelsPerSheet} / feuille</strong></span>
                          <span>Feuilles : <strong>{nestingResult.sheetsNeeded}</strong></span>
                          <span>Chute : <strong className="text-orange-600">{nestingResult.scrapPct.toFixed(0)}%</strong></span>
                        </div>

                        {/* Mini-aperçu visuel du calepinage */}
                        <svg
                          viewBox={`0 0 ${nestingResult.sheetW} ${nestingResult.sheetH}`}
                          className="h-24 w-full rounded border border-slate-300 bg-slate-900"
                        >
                          <rect x={0} y={0} width={nestingResult.sheetW} height={nestingResult.sheetH} fill="#1e293b" />
                          {nestingResult.placedOnFirstSheet.map((p, idx) => (
                            <g key={idx}>
                              <rect
                                x={p.x}
                                y={p.y}
                                width={p.w}
                                height={p.h}
                                fill="rgba(234,88,12,0.35)"
                                stroke="#f97316"
                                strokeWidth={12}
                              />
                              <text
                                x={p.x + p.w / 2}
                                y={p.y + p.h / 2}
                                textAnchor="middle"
                                dominantBaseline="middle"
                                fill="#ffffff"
                                fontSize={Math.min(p.w, p.h) * 0.28}
                                fontFamily="monospace"
                                fontWeight="bold"
                              >
                                {p.label}{p.rotated ? " ↻" : ""}
                              </text>
                            </g>
                          ))}
                        </svg>

                        <button
                          type="button"
                          disabled={!trace}
                          onClick={() => requestProtectedExport("nested_dxf")}
                          className="w-full rounded-lg bg-blue-600 py-1.5 text-[11px] font-bold text-white hover:bg-blue-500 disabled:opacity-40"
                        >
                          Télécharger le DXF Imbriqué ({nestingResult.placedOnFirstSheet.length} panneau{nestingResult.placedOnFirstSheet.length > 1 ? "x" : ""})
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-orange-200 bg-orange-50/70 p-3.5">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-orange-700">
                      Configuration des vantaux
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-orange-200 bg-white p-1">
                      <button
                        type="button"
                        onClick={() => setIsDoubleLeaf(false)}
                        className={`rounded-md py-1.5 text-[11px] font-bold transition ${
                          !isDoubleLeaf ? "bg-orange-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        1 Vantail / Panneau
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsDoubleLeaf(true);
                          if (w < 2000) setW(3600);
                        }}
                        className={`rounded-md py-1.5 text-[11px] font-bold transition ${
                          isDoubleLeaf ? "bg-orange-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        2 Battants Symétriques
                      </button>
                    </div>

                    {isDoubleLeaf && (
                      <div className="space-y-2 pt-1 text-[11px] text-slate-700">
                        <div className="flex items-center justify-between gap-2">
                          <span>Jeu central serrure / battue (mm) :</span>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            value={centerGapMm}
                            onChange={(e) => setCenterGapMm(Math.max(0, +e.target.value))}
                            className="w-20 rounded-lg border border-orange-300 bg-white px-2 py-1 text-right font-mono font-bold text-slate-900"
                          />
                        </div>
                        <div className="rounded-lg border border-orange-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-600">
                          Chaque vantail : <strong className="text-orange-700">{leafW} × {leafH} mm</strong> · Export automatique en 2 DXF miroir.
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-orange-600">Dimensions de l'ouvrage</div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Format standard</label>
                      <select
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-medium text-slate-900 outline-none focus:border-orange-500"
                        value={preset}
                        onChange={(e) => pickPreset(e.target.value)}
                      >
                        {groups.map((g) => (
                          <optgroup key={g} label={g}>
                            {PRESETS.filter((p) => p.group === g).map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                          </optgroup>
                        ))}
                        <option value="custom">Format personnalisé</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          {isDoubleLeaf ? "Largeur totale (mm)" : "Largeur (mm)"}
                        </label>
                        <input
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono font-bold text-slate-900 outline-none focus:border-orange-500"
                          type="number"
                          min={50}
                          value={w}
                          onChange={(e) => { setW(Math.max(1, +e.target.value)); setPreset((p) => (PRESETS.find((x) => x.id === p)?.stair ? p : "custom")); }}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">Hauteur (mm)</label>
                        <input
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono font-bold text-slate-900 outline-none focus:border-orange-500"
                          type="number"
                          min={50}
                          value={h}
                          onChange={(e) => { setH(Math.max(1, +e.target.value)); setPreset((p) => (PRESETS.find((x) => x.id === p)?.stair ? p : "custom")); }}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Cadre plein / marge de soudure (mm)</label>
                      <input
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono font-bold text-slate-900 outline-none focus:border-orange-500"
                        type="number"
                        min={0}
                        value={margin}
                        onChange={(e) => setMargin(Math.max(0, +e.target.value))}
                      />
                    </div>

                    {activeCustomId === "auto_soubassement_grille" && (
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-orange-600">
                          Hauteur du soubassement plein (mm)
                        </label>
                        <input
                          className="w-full rounded-lg border border-orange-300 bg-orange-50/50 px-3 py-1.5 font-mono font-bold text-slate-900 outline-none focus:border-orange-500"
                          type="number"
                          min={120}
                          max={Math.max(200, h - 200)}
                          value={kickplateMm}
                          onChange={(e) => setKickplateMm(Math.max(120, +e.target.value))}
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Bordure décorative périmétrique</label>
                      <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
                        {[
                          { id: "none", label: "Aucune" },
                          { id: "slots", label: "Liseré simple" },
                          { id: "double_slots", label: "Double filet" },
                          { id: "diamonds", label: "Losanges" },
                        ].map((b) => (
                          <button
                            key={b.id}
                            onClick={() => setBorderStyle(b.id as typeof borderStyle)}
                            className={`rounded-md py-1.5 text-[11px] font-bold transition ${
                              borderStyle === b.id ? "bg-orange-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {isStair && !isDoubleLeaf && (
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="font-medium text-slate-600">Inclinaison escalier</span>
                          <span className="font-mono font-bold text-orange-600">{angle}°</span>
                        </div>
                        <input type="range" min={0} max={45} value={angle} onChange={(e) => setAngle(+e.target.value)} className="w-full accent-orange-600" />
                      </div>
                    )}
                  </div>

                  {/* --- PARAMÈTRES CNC & EXPORT G-CODE DIRECT --- */}
                  <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                        Usinage CNC & G-Code (.nc)
                      </span>
                      <span className="font-mono text-[10px] font-bold text-emerald-700">
                        Avance F{feedRateRecommended} mm/min
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">Procédé CNC</label>
                        <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-white p-1">
                          <button className={`rounded-md py-1.5 text-[11px] font-bold ${machineType === "laser" ? "bg-orange-600 text-white shadow-xs" : "text-slate-600"}`} onClick={() => setMachineType("laser")}>Laser</button>
                          <button className={`rounded-md py-1.5 text-[11px] font-bold ${machineType === "plasma" ? "bg-orange-600 text-white shadow-xs" : "text-slate-600"}`} onClick={() => setMachineType("plasma")}>Plasma</button>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">Épaisseur acier</label>
                        <select
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono font-bold text-slate-900"
                          value={thick}
                          onChange={(e) => setThick(+e.target.value)}
                        >
                          {THICKNESSES.map((t) => <option key={t} value={t}>{t} mm</option>)}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Ajustement sur la tôle</label>
                      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-white p-1">
                        <button className={`rounded-md py-1.5 text-[11px] font-bold ${mode === "fit" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600"}`} onClick={() => setMode("fit")}>Proportionnel</button>
                        <button className={`rounded-md py-1.5 text-[11px] font-bold ${mode === "stretch" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600"}`} onClick={() => setMode("stretch")}>Remplir</button>
                        <button className={`rounded-md py-1.5 text-[11px] font-bold ${mode === "tile" ? "bg-slate-900 text-white shadow-xs" : "text-slate-600"}`} onClick={() => setMode("tile")}>Mosaïque</button>
                      </div>
                    </div>

                    {mode === "tile" && (
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">Largeur d'un carreau (mm)</label>
                        <input
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono font-bold text-slate-900"
                          type="number"
                          min={10}
                          value={tileW}
                          onChange={(e) => setTileW(Math.max(10, +e.target.value))}
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!trace}
                      onClick={() => requestProtectedExport("gcode")}
                      className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-40"
                    >
                      Exporter le programme G-Code (.nc)
                    </button>
                  </div>
                </div>
              )}

              {studioStep === "quote" && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-2 font-mono">
                    <Stat k="Poids brut" v={`${stats.grossWeight.toFixed(1)} kg`} />
                    <Stat k="Poids net" v={`${stats.netWeight.toFixed(1)} kg`} hi />
                    <Stat k="Longueur coupe" v={`${totalCutLengthMeters.toFixed(2)} m`} />
                    <Stat k="Feuilles req." v={`${nestingResult.sheetsNeeded} (${selectedStdSheet.w}×${selectedStdSheet.h})`} />
                  </div>

                  {/* --- SÉLECTEUR DE DEVISE INTERNATIONALE --- */}
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-orange-600">
                        Devise & Tarifs ({currency})
                      </span>
                      <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-0.5 font-mono text-[11px] font-bold">
                        {(["FCFA", "EUR", "USD", "MAD"] as CurrencyCode[]).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => handleCurrencyChange(code)}
                            className={`rounded-md px-2 py-0.5 transition ${
                              currency === code ? "bg-orange-600 text-white" : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {code}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Acier ({CURRENCY_CONFIG[currency].symbol}/kg)
                        </label>
                        <input
                          type="number"
                          step="any"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono font-bold text-slate-900"
                          value={steelPricePerKg}
                          onChange={(e) => setSteelPricePerKg(Math.max(0, +e.target.value))}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Coupe ({CURRENCY_CONFIG[currency].symbol}/m)
                        </label>
                        <input
                          type="number"
                          step="any"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono font-bold text-slate-900"
                          value={cutPricePerMeter}
                          onChange={(e) => setCutPricePerMeter(Math.max(0, +e.target.value))}
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 font-mono">
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>Matière ({stats.grossWeight.toFixed(1)} kg) :</span>
                        <span className="font-semibold text-slate-900">{formatMoney(estimatedSteelCost, currency)}</span>
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-slate-600">
                        <span>Découpe ({totalCutLengthMeters.toFixed(2)} m) :</span>
                        <span className="font-semibold text-slate-900">{formatMoney(estimatedCutCost, currency)}</span>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-orange-200 pt-2 text-sm font-black text-orange-600">
                        <span>TOTAL ESTIMÉ</span>
                        <span>{formatMoney(estimatedTotalCost, currency)}</span>
                      </div>
                    </div>
                  </div>

                  {/* --- EN-TÊTE ATELIER & CLIENT POUR DEVIS PDF --- */}
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      Identité Devis PDF (Logo AHT intégré)
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Nom de l'atelier / marque</label>
                      <input
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-900"
                        value={workshopName}
                        onChange={(e) => setWorkshopName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Spécialité (sous-titre)</label>
                      <input
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-800"
                        value={workshopTagline}
                        onChange={(e) => setWorkshopTagline(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Adresse & Contact (WhatsApp / Email)</label>
                      <input
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-800"
                        value={workshopContact}
                        onChange={(e) => setWorkshopContact(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">Client / Chantier</label>
                      <input
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-slate-900"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        placeholder="Ex: M. Diallo — Villa Almadies"
                      />
                    </div>

                    <button
                      className="mt-1 w-full rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-orange-500 disabled:opacity-40"
                      disabled={!trace}
                      onClick={() => requestProtectedExport("pdf")}
                    >
                      Générer la fiche devis PDF ({currency})
                    </button>
                  </div>
                </div>
              )}

              {busy && <p className="animate-pulse font-mono text-xs font-semibold text-orange-600">{busy}</p>}
              {err && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700">{err}</p>}
            </div>
          </aside>
        )}

        {/* --- POIGNÉE DE REDIMENSIONNEMENT DU PANNEAU GAUCHE (DESKTOP) --- */}
        {!clientShowcaseMode && (
          <div
            onPointerDown={(e) => {
              e.preventDefault();
              setResizingSidebar(true);
            }}
            onDoubleClick={() => setSidebarWidth((w) => (w > 480 ? 460 : 580))}
            className={`hidden lg:flex cursor-col-resize items-center justify-center transition-colors select-none ${
              resizingSidebar ? "bg-orange-500" : "bg-slate-200 hover:bg-orange-400"
            }`}
          >
            <div className="h-10 w-1 rounded-full bg-white/80" />
          </div>
        )}

        {/* ==================== ZONE CENTRALE UNIFIÉE : DESSIN DIRECT & CAO 1:1 ==================== */}
        <main className={`relative flex min-h-0 flex-col p-2.5 pb-24 sm:p-4 lg:pb-4 ${lightBackdrop ? "bg-slate-100" : "bg-[#0d0d0d]"}`}>
          <div
            className={`mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2 font-mono text-xs shadow-xs ${
              lightBackdrop ? "border-slate-200 bg-white text-slate-600" : "border-white/10 bg-zinc-900/90 text-zinc-300"
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 hidden text-[11px] font-semibold opacity-70 sm:inline">Métal :</span>
              {[
                { id: "steel", label: "Acier", dot: "#64748b" },
                { id: "black", label: "Noir", dot: "#18181b" },
                { id: "corten", label: "Corten", dot: "#9a3412" },
                { id: "gold", label: "Laiton", dot: "#ca8a04" },
                { id: "inox", label: "Inox", dot: "#cbd5e1" },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMetalFinish(m.id as typeof metalFinish)}
                  className={`flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] transition ${
                    metalFinish === m.id
                      ? "bg-orange-600 font-bold text-white shadow-xs"
                      : lightBackdrop
                        ? "bg-slate-100 font-medium text-slate-700 hover:bg-slate-200"
                        : "bg-white/10 font-medium text-zinc-200 hover:bg-white/20"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full border border-black/20" style={{ backgroundColor: m.dot }} />
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {isDirectDrawActive && cursorMm && (
                <span className="hidden rounded-lg border border-orange-500/30 bg-orange-500/15 px-2.5 py-1 text-[11px] font-bold text-orange-500 sm:inline">
                  X: {cursorMm[0]} · Y: {cursorMm[1]}
                </span>
              )}
              <button
                onClick={() => setLightBackdrop((v) => !v)}
                className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold transition ${
                  lightBackdrop
                    ? "border-slate-300 bg-slate-900 text-white hover:bg-slate-800"
                    : "border-white/15 bg-white text-slate-900 hover:bg-slate-100"
                }`}
              >
                {lightBackdrop ? "☾ Mode Sombre" : "☀ Mode Clair"}
              </button>
              <div
                className={`flex items-center rounded-xl border px-1 py-0.5 ${
                  lightBackdrop ? "border-slate-200 bg-slate-50" : "border-white/15 bg-white/10"
                }`}
              >
                <button className="px-2 py-0.5 font-bold" onClick={() => setPreviewZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>-</button>
                <span className="px-1 text-[11px] font-bold">{Math.round(previewZoom * 100)}%</span>
                <button className="px-2 py-0.5 font-bold" onClick={() => setPreviewZoom((z) => Math.min(5, +(z + 0.25).toFixed(2)))}>+</button>
              </div>
              {(previewZoom !== 1 || panOffset[0] !== 0 || panOffset[1] !== 0) && (
                <button className="rounded-xl bg-orange-600 px-2 py-1 text-[11px] font-bold text-white" onClick={resetView}>
                  100%
                </button>
              )}
            </div>
          </div>

          <div
            style={
              lightBackdrop
                ? {
                    backgroundColor: "#f8fafc",
                    backgroundImage:
                      "linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)",
                    backgroundSize: "24px 24px",
                  }
                : undefined
            }
            className={`relative flex-1 overflow-hidden rounded-3xl border shadow-inner transition-colors ${
              lightBackdrop ? "border-slate-200" : "blueprint border-white/10 bg-zinc-950"
            }`}
          >
            <Preview
              layout={leftLeafLayout}
              w={leafW}
              h={leafH}
              totalPortalW={w}
              isDoubleLeaf={isDoubleLeaf}
              centerGapMm={centerGapMm}
              rightLeafCuts={rightLeafCuts}
              rightLeafBridgePolys={rightLeafBridgePolys}
              margin={margin}
              zoom={previewZoom}
              onZoomChange={setPreviewZoom}
              pan={panOffset}
              onPanChange={setPanOffset}
              highlightFragile={highlightFragile}
              metalFinish={metalFinish}
              lightBackdrop={lightBackdrop}
              directDraw={
                isDirectDrawActive
                  ? {
                      tool: drawTool,
                      basePolys: drawnBasePolys,
                      selectedIndices,
                      draftPoly,
                      dragCurrentPt,
                      previewDragPoly,
                      previewBridgePoly,
                      bridgeStartPt,
                      mirrorX: drawMirrorX,
                      mirrorY: drawMirrorY,
                      showGuides: showDrawGuides,
                      isTransforming: transformMode !== null,
                      onStartHandleTransform: startSelectionHandleTransform,
                      onPointerDown: onCanvasDrawDown,
                      onPointerMove: onCanvasDrawMove,
                      onPointerUp: onCanvasDrawUp,
                    }
                  : undefined
              }
            />

            {!trace && !isDirectDrawActive && (
              <div className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 text-center">
                <div
                  className={`mx-auto max-w-md rounded-3xl border p-5 shadow-2xl backdrop-blur ${
                    lightBackdrop
                      ? "border-slate-200 bg-white/95 text-slate-900"
                      : "border-white/15 bg-zinc-900/95 text-white"
                  }`}
                >
                  <p className="text-sm font-black">Prêt pour la découpe CNC</p>
                  <p className={`mt-1 text-xs ${lightBackdrop ? "text-slate-600" : "text-zinc-400"}`}>
                    Appuyez sur <strong className="text-orange-500">Motifs</strong> en bas à gauche ou sur le bouton central <strong className="text-orange-500">+</strong> pour dessiner directement sur la tôle.
                  </p>
                </div>
              </div>
            )}

            <div
              className={`pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 font-mono text-[11px] shadow-lg backdrop-blur ${
                lightBackdrop
                  ? "border-slate-200 bg-white/95 text-slate-600"
                  : "border-white/10 bg-zinc-900/90 text-zinc-300"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span>
                  <strong className={lightBackdrop ? "text-slate-900" : "text-white"}>{w}×{h}</strong> mm
                </span>
                <span className="opacity-40">•</span>
                <span>
                  Coupe : <strong className={lightBackdrop ? "text-slate-900" : "text-white"}>{totalCutLengthMeters.toFixed(2)} m</strong>
                </span>
                <span className="opacity-40">•</span>
                <span>
                  Devis : <strong className={lightBackdrop ? "text-orange-600" : "text-amber-400"}>{formatMoney(estimatedTotalCost, currency)}</strong>
                </span>
              </div>
              <span className="hidden opacity-60 sm:inline">1:1 · F{feedRateRecommended}</span>
            </div>
          </div>
        </main>
      </div>

      {/* ==================== BARRE DE NAVIGATION FLOTTANTE MOBILE (CLAIR / SOMBRE) ==================== */}
      <nav
        aria-label="Navigation mobile"
        className={`fixed inset-x-3 bottom-3 z-50 flex items-center justify-around rounded-full border px-2 py-2 shadow-2xl backdrop-blur-md transition-colors lg:hidden ${
          lightBackdrop
            ? "border-slate-200 bg-white/95 text-slate-700"
            : "border-white/15 bg-[#18181b]/95 text-zinc-300"
        }`}
      >
        <button
          type="button"
          onClick={() => handleMobileNavSelect("studio")}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-bold transition ${
            mobileActiveNav === "studio" && mobileDrawerOpen
              ? lightBackdrop
                ? "text-orange-600"
                : "text-amber-400"
              : lightBackdrop
                ? "text-slate-500 hover:text-slate-900"
                : "text-zinc-400 hover:text-white"
          }`}
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
          </svg>
          <span>Motifs</span>
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavSelect("sheet")}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-bold transition ${
            mobileActiveNav === "sheet" && mobileDrawerOpen
              ? lightBackdrop
                ? "text-orange-600"
                : "text-amber-400"
              : lightBackdrop
                ? "text-slate-500 hover:text-slate-900"
                : "text-zinc-400 hover:text-white"
          }`}
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
          </svg>
          <span>Tôle</span>
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavSelect("create")}
          aria-label="Dessiner directement sur la tôle"
          className="flex h-12 w-12 -translate-y-1 items-center justify-center rounded-full bg-gradient-to-tr from-orange-600 to-amber-400 text-2xl font-black text-white shadow-lg shadow-orange-500/35 transition active:scale-95"
        >
          +
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavSelect("quote")}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-bold transition ${
            mobileActiveNav === "quote" && mobileDrawerOpen
              ? lightBackdrop
                ? "text-orange-600"
                : "text-amber-400"
              : lightBackdrop
                ? "text-slate-500 hover:text-slate-900"
                : "text-zinc-400 hover:text-white"
          }`}
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
          <span>Devis</span>
        </button>

        <button
          type="button"
          onClick={() => handleMobileNavSelect("projects")}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-bold transition ${
            projectsModalOpen
              ? lightBackdrop
                ? "text-orange-600"
                : "text-amber-400"
              : lightBackdrop
                ? "text-slate-500 hover:text-slate-900"
                : "text-zinc-400 hover:text-white"
          }`}
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 19a2 2 0 01-2-2V7a2 2 0 012-2h4l2 2h4a2 2 0 012 2v1M5 19h14a2 2 0 002-2v-5a2 2 0 00-2-2H9a2 2 0 00-2 2v5a2 2 0 01-2 2z" />
          </svg>
          <span>Projets</span>
        </button>
      </nav>
    </div>
  );
}

function Stat({ k, v, hi }: { k: string; v: string; hi?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
      <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{k}</dt>
      <dd className={`mt-0.5 text-sm font-black ${hi ? "text-orange-600" : "text-slate-900"}`}>{v}</dd>
    </div>
  );
}

type DirectDrawProps = {
  tool: DrawTool;
  basePolys: Poly[];
  selectedIndices: number[];
  draftPoly: Poly;
  dragCurrentPt: Pt | null;
  previewDragPoly: Poly | null;
  previewBridgePoly: Poly | null;
  bridgeStartPt: Pt | null;
  mirrorX: boolean;
  mirrorY: boolean;
  showGuides: boolean;
  isTransforming: boolean;
  onStartHandleTransform: (handle: "nw" | "ne" | "se" | "sw" | "rotate", sheetPt: Pt) => void;
  onPointerDown: (sheetPt: Pt, shiftKey: boolean) => void;
  onPointerMove: (sheetPt: Pt, shiftKey: boolean) => void;
  onPointerUp: () => void;
};

function Preview({
  layout,
  w,
  h,
  totalPortalW,
  isDoubleLeaf,
  centerGapMm,
  rightLeafCuts,
  rightLeafBridgePolys,
  margin,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  highlightFragile,
  metalFinish,
  lightBackdrop,
  directDraw,
}: {
  layout: ReturnType<typeof computeLayout>;
  w: number;
  h: number;
  totalPortalW: number;
  isDoubleLeaf: boolean;
  centerGapMm: number;
  rightLeafCuts: Poly[];
  rightLeafBridgePolys: Poly[];
  margin: number;
  zoom: number;
  onZoomChange: (z: number) => void;
  pan: Pt;
  onPanChange: (p: Pt) => void;
  highlightFragile: boolean;
  metalFinish: "steel" | "corten" | "black" | "gold" | "inox";
  lightBackdrop: boolean;
  directDraw?: DirectDrawProps;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [panning, setPanning] = useState(false);
  const lastPtRef = useRef<Pt | null>(null);

  const displayW = isDoubleLeaf ? w * 2 + centerGapMm : w;
  const rightOffset = w + centerGapMm;

  const s = Math.max(displayW, layout.totalH);
  const pad = s * 0.12, fs = s * 0.021, sw = s * 0.0014;
  const H = layout.totalH;
  const vw = (displayW + pad * 2) / zoom;
  const vh = (H + pad * 2) / zoom;
  const vx = -pad + (displayW + pad * 2 - vw) / 2 + pan[0];
  const vy = -pad + (H + pad * 2 - vh) / 2 + pan[1];
  const fragileSet = new Set(layout.floatingIndices);

  const finishMap: Record<typeof metalFinish, { c1: string; c2: string; edge: string }> = {
    steel: { c1: "#64748b", c2: "#334155", edge: "#ea580c" },
    black: { c1: "#27272a", c2: "#09090b", edge: "#ea580c" },
    corten: { c1: "#9a3412", c2: "#431407", edge: "#f97316" },
    gold: { c1: "#ca8a04", c2: "#854d0e", edge: "#fde047" },
    inox: { c1: "#cbd5e1", c2: "#94a3b8", edge: "#0284c7" },
  };
  const pal = finishMap[metalFinish];
  const dimColor = lightBackdrop ? "#334155" : "#94a3b8";

  const innerW = Math.max(200, w - 2 * margin);
  const innerH = Math.max(200, h - 2 * margin);

  function clientToSheetCoords(clientX: number, clientY: number): Pt | null {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const mapped = pt.matrixTransform(ctm.inverse());
    return [mapped.x, mapped.y];
  }

  function handleWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.max(0.5, Math.min(5, +(zoom * factor).toFixed(2)));
    onZoomChange(nextZoom);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (directDraw && e.button === 0) {
      const sheetPt = clientToSheetCoords(e.clientX, e.clientY);
      if (sheetPt) directDraw.onPointerDown(sheetPt, e.shiftKey);
      return;
    }
    setPanning(true);
    lastPtRef.current = [e.clientX, e.clientY];
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (panning && lastPtRef.current && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const dxPx = e.clientX - lastPtRef.current[0];
      const dyPx = e.clientY - lastPtRef.current[1];
      lastPtRef.current = [e.clientX, e.clientY];
      const unitsPerPx = Math.max(vw / Math.max(1, rect.width), vh / Math.max(1, rect.height));
      onPanChange([pan[0] - dxPx * unitsPerPx, pan[1] - dyPx * unitsPerPx]);
      return;
    }
    if (directDraw) {
      const sheetPt = clientToSheetCoords(e.clientX, e.clientY);
      if (sheetPt) directDraw.onPointerMove(sheetPt, e.shiftKey);
    }
  }

  function handlePointerUp() {
    if (panning) {
      setPanning(false);
      lastPtRef.current = null;
      return;
    }
    if (directDraw) {
      directDraw.onPointerUp();
    }
  }

  const cursorClass = panning
    ? "cursor-grabbing"
    : directDraw
      ? directDraw.tool === "select"
        ? directDraw.isTransforming
          ? "cursor-grabbing"
          : "cursor-pointer"
        : "cursor-crosshair"
      : "cursor-grab";

  const majorX: number[] = [];
  for (let x = 100; x < innerW; x += 100) majorX.push(x);
  const majorY: number[] = [];
  for (let y = 100; y < innerH; y += 100) majorY.push(y);

  const selectedGroupBounds = useMemo(() => {
    if (!directDraw || directDraw.selectedIndices.length === 0) return null;
    const selPolys = directDraw.selectedIndices
      .map((idx) => directDraw.basePolys[idx])
      .filter((p): p is Poly => !!p);
    if (selPolys.length === 0) return null;
    return multiPolyBounds(selPolys);
  }, [directDraw]);

  const handleR = Math.max(8, sw * 5.2) / zoom;
  const guideStroke = lightBackdrop ? "#334155" : "#ffffff";

  return (
    <svg
      ref={svgRef}
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      onContextMenu={(e) => { if (directDraw) e.preventDefault(); }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className={`h-full w-full select-none touch-none ${cursorClass}`}
    >
      <defs>
        <linearGradient id="metalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.c1} />
          <stop offset="50%" stopColor={pal.c2} />
          <stop offset="100%" stopColor={pal.c1} />
        </linearGradient>
        <filter id="plateShadow" x="-10%" y="-10%" width="125%" height="125%">
          <feDropShadow dx={s * 0.008} dy={s * 0.012} stdDeviation={s * 0.01} floodColor="#0f172a" floodOpacity={lightBackdrop ? "0.22" : "0.45"} />
        </filter>
        <marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill={dimColor} />
        </marker>
      </defs>

      <path
        d={polyToPath(layout.outer) + layout.cuts.map(polyToPath).join("")}
        fillRule="evenodd"
        fill="url(#metalGrad)"
        filter="url(#plateShadow)"
      />
      <path d={polyToPath(layout.outer)} fill="none" stroke={pal.edge} strokeWidth={sw * 1.4} />
      {layout.cuts.map((c, idx) => {
        const isFragile = highlightFragile && fragileSet.has(idx);
        return (
          <path
            key={idx}
            d={polyToPath(c)}
            fill={isFragile ? "rgba(239,68,68,0.28)" : "none"}
            stroke={isFragile ? "#ef4444" : pal.edge}
            strokeOpacity={isFragile ? 1 : 0.85}
            strokeWidth={isFragile ? sw * 1.8 : sw * 1.1}
          />
        );
      })}
      {layout.bridgePolys.map((bp, idx) => (
        <path
          key={`br-l-${idx}`}
          d={polyToPath(bp)}
          fill="url(#metalGrad)"
          stroke="#22c55e"
          strokeWidth={sw * 1.2}
        />
      ))}
      {margin > 0 && (
        <path
          d={polyToPath(layout.inner)}
          fill="none"
          stroke={dimColor}
          strokeOpacity="0.65"
          strokeWidth={sw}
          strokeDasharray={`${s * 0.01} ${s * 0.006}`}
        />
      )}

      {isDoubleLeaf && (
        <g transform={`translate(${rightOffset}, 0)`}>
          <path
            d={polyToPath(layout.outer) + rightLeafCuts.map(polyToPath).join("")}
            fillRule="evenodd"
            fill="url(#metalGrad)"
            filter="url(#plateShadow)"
          />
          <path d={polyToPath(layout.outer)} fill="none" stroke={pal.edge} strokeWidth={sw * 1.4} />
          {rightLeafCuts.map((c, idx) => {
            const isFragile = highlightFragile && fragileSet.has(idx);
            return (
              <path
                key={`r-${idx}`}
                d={polyToPath(c)}
                fill={isFragile ? "rgba(239,68,68,0.28)" : "none"}
                stroke={isFragile ? "#ef4444" : pal.edge}
                strokeOpacity={isFragile ? 1 : 0.85}
                strokeWidth={isFragile ? sw * 1.8 : sw * 1.1}
              />
            );
          })}
          {rightLeafBridgePolys.map((bp, idx) => (
            <path
              key={`br-r-${idx}`}
              d={polyToPath(bp)}
              fill="url(#metalGrad)"
              stroke="#22c55e"
              strokeWidth={sw * 1.2}
            />
          ))}
          {margin > 0 && (
            <path
              d={polyToPath(layout.inner)}
              fill="none"
              stroke={dimColor}
              strokeOpacity="0.65"
              strokeWidth={sw}
              strokeDasharray={`${s * 0.01} ${s * 0.006}`}
            />
          )}
        </g>
      )}

      {directDraw && (
        <g transform={`translate(${margin}, ${margin})`}>
          <g className="pointer-events-none">
            {directDraw.showGuides && (
              <g>
                {majorX.map((gx) => (
                  <g key={`gx-${gx}`}>
                    <line x1={gx} y1={0} x2={gx} y2={innerH} stroke={guideStroke} strokeOpacity={0.18} strokeWidth={sw * 0.8} />
                    <text x={gx + 3} y={fs * 0.85} fill={guideStroke} fillOpacity={0.6} fontSize={fs * 0.55} fontFamily="monospace">
                      {gx}
                    </text>
                  </g>
                ))}
                {majorY.map((gy) => (
                  <g key={`gy-${gy}`}>
                    <line x1={0} y1={gy} x2={innerW} y2={gy} stroke={guideStroke} strokeOpacity={0.18} strokeWidth={sw * 0.8} />
                    <text x={4} y={gy - 3} fill={guideStroke} fillOpacity={0.6} fontSize={fs * 0.55} fontFamily="monospace">
                      {gy}
                    </text>
                  </g>
                ))}
                <line
                  x1={innerW / 2}
                  y1={0}
                  x2={innerW / 2}
                  y2={innerH}
                  stroke={directDraw.mirrorX ? "#f97316" : guideStroke}
                  strokeOpacity={directDraw.mirrorX ? 0.85 : 0.25}
                  strokeWidth={sw * 1.2}
                  strokeDasharray={`${s * 0.01} ${s * 0.006}`}
                />
                <line
                  x1={0}
                  y1={innerH / 2}
                  x2={innerW}
                  y2={innerH / 2}
                  stroke={directDraw.mirrorY ? "#f97316" : guideStroke}
                  strokeOpacity={directDraw.mirrorY ? 0.85 : 0.25}
                  strokeWidth={sw * 1.2}
                  strokeDasharray={`${s * 0.01} ${s * 0.006}`}
                />
              </g>
            )}

            {directDraw.previewBridgePoly && (
              <path
                d={polyToPath(directDraw.previewBridgePoly)}
                fill="rgba(34,197,94,0.45)"
                stroke="#22c55e"
                strokeWidth={sw * 1.6}
              />
            )}
            {directDraw.bridgeStartPt && (
              <circle
                cx={directDraw.bridgeStartPt[0]}
                cy={directDraw.bridgeStartPt[1]}
                r={sw * 4}
                fill="#22c55e"
                stroke="#ffffff"
                strokeWidth={sw * 1.2}
              />
            )}

            {directDraw.basePolys.map((p, idx) => {
              if (!directDraw.selectedIndices.includes(idx)) return null;
              return (
                <path
                  key={`sel-${idx}`}
                  d={polyToPath(p)}
                  fill="rgba(59,130,246,0.22)"
                  stroke="#3b82f6"
                  strokeWidth={sw * 1.8}
                />
              );
            })}

            {directDraw.previewDragPoly && (
              <path
                d={polyToPath(directDraw.previewDragPoly)}
                fill="rgba(249,115,22,0.25)"
                stroke="#fb923c"
                strokeWidth={sw * 1.6}
                strokeDasharray={`${s * 0.008} ${s * 0.005}`}
              />
            )}

            {directDraw.draftPoly.length > 0 && (
              <>
                <polyline
                  points={[
                    ...directDraw.draftPoly,
                    ...(directDraw.dragCurrentPt && directDraw.tool === "polygon" ? [directDraw.dragCurrentPt] : []),
                  ]
                    .map(([x, y]) => `${x},${y}`)
                    .join(" ")}
                  fill="none"
                  stroke="#fb923c"
                  strokeWidth={sw * 1.6}
                />
                {directDraw.draftPoly.map(([px, py], idx) => (
                  <circle
                    key={idx}
                    cx={px}
                    cy={py}
                    r={sw * 3.5}
                    fill={idx === 0 ? "#22c55e" : "#ffffff"}
                    stroke="#0f172a"
                    strokeWidth={sw}
                  />
                ))}
              </>
            )}
          </g>

          {directDraw.tool === "select" && selectedGroupBounds && (
            <g>
              <rect
                x={selectedGroupBounds.minX}
                y={selectedGroupBounds.minY}
                width={selectedGroupBounds.w}
                height={selectedGroupBounds.h}
                fill="none"
                stroke="#3b82f6"
                strokeWidth={sw * 1.3}
                strokeDasharray={`${s * 0.007} ${s * 0.004}`}
                className="pointer-events-none"
              />
              <line
                x1={selectedGroupBounds.cx}
                y1={selectedGroupBounds.minY}
                x2={selectedGroupBounds.cx}
                y2={selectedGroupBounds.minY - handleR * 3.2}
                stroke="#22c55e"
                strokeWidth={sw * 1.3}
                className="pointer-events-none"
              />
              <text
                x={selectedGroupBounds.cx}
                y={selectedGroupBounds.maxY + fs * 1.05}
                textAnchor="middle"
                fill={lightBackdrop ? "#1d4ed8" : "#93c5fd"}
                fontWeight="bold"
                fontSize={fs * 0.72}
                fontFamily="monospace"
                className="pointer-events-none"
              >
                {Math.round(selectedGroupBounds.w)} × {Math.round(selectedGroupBounds.h)} mm
              </text>

              <circle
                cx={selectedGroupBounds.cx}
                cy={selectedGroupBounds.minY - handleR * 3.2}
                r={handleR * 1.15}
                fill="#22c55e"
                stroke="#ffffff"
                strokeWidth={sw * 1.2}
                style={{ cursor: "grab" }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const sheetPt = clientToSheetCoords(e.clientX, e.clientY);
                  if (sheetPt) directDraw.onStartHandleTransform("rotate", sheetPt);
                }}
              />

              {(
                [
                  { id: "nw", x: selectedGroupBounds.minX, y: selectedGroupBounds.minY, cursor: "nwse-resize" },
                  { id: "ne", x: selectedGroupBounds.maxX, y: selectedGroupBounds.minY, cursor: "nesw-resize" },
                  { id: "se", x: selectedGroupBounds.maxX, y: selectedGroupBounds.maxY, cursor: "nwse-resize" },
                  { id: "sw", x: selectedGroupBounds.minX, y: selectedGroupBounds.maxY, cursor: "nesw-resize" },
                ] as const
              ).map((corner) => (
                <rect
                  key={corner.id}
                  x={corner.x - handleR}
                  y={corner.y - handleR}
                  width={handleR * 2}
                  height={handleR * 2}
                  fill="#ffffff"
                  stroke="#2563eb"
                  strokeWidth={sw * 1.4}
                  style={{ cursor: corner.cursor }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const sheetPt = clientToSheetCoords(e.clientX, e.clientY);
                    if (sheetPt) directDraw.onStartHandleTransform(corner.id, sheetPt);
                  }}
                />
              ))}
            </g>
          )}
        </g>
      )}

      <g fill={dimColor} stroke={dimColor} className="font-mono" fontSize={fs} strokeWidth={sw}>
        {isDoubleLeaf ? (
          <>
            <line x1={0} y1={-fs * 0.7} x2={w} y2={-fs * 0.7} markerStart="url(#ar)" markerEnd="url(#ar)" />
            <text x={w / 2} y={-fs * 1.1} textAnchor="middle" stroke="none" fontSize={fs * 0.8}>Vantail G ({w} mm)</text>
            <line x1={rightOffset} y1={-fs * 0.7} x2={displayW} y2={-fs * 0.7} markerStart="url(#ar)" markerEnd="url(#ar)" />
            <text x={rightOffset + w / 2} y={-fs * 1.1} textAnchor="middle" stroke="none" fontSize={fs * 0.8}>Vantail D ({w} mm)</text>
            <line x1={0} y1={H + pad * 0.45} x2={displayW} y2={H + pad * 0.45} markerStart="url(#ar)" markerEnd="url(#ar)" />
            <line x1={0} y1={H} x2={0} y2={H + pad * 0.55} strokeDasharray="4 4" />
            <line x1={displayW} y1={H} x2={displayW} y2={H + pad * 0.55} strokeDasharray="4 4" />
            <text x={displayW / 2} y={H + pad * 0.38} textAnchor="middle" stroke="none">
              Total : {totalPortalW} mm (jeu {centerGapMm} mm)
            </text>
          </>
        ) : (
          <>
            <line x1={0} y1={H + pad * 0.45} x2={w} y2={H + pad * 0.45} markerStart="url(#ar)" markerEnd="url(#ar)" />
            <line x1={0} y1={H} x2={0} y2={H + pad * 0.55} strokeDasharray="4 4" />
            <line x1={w} y1={H} x2={w} y2={H + pad * 0.55} strokeDasharray="4 4" />
            <text x={w / 2} y={H + pad * 0.38} textAnchor="middle" stroke="none">{w} mm</text>
          </>
        )}
        <line x1={-pad * 0.45} y1={layout.rise} x2={-pad * 0.45} y2={layout.rise + h} markerStart="url(#ar)" markerEnd="url(#ar)" />
        <text x={-pad * 0.55} y={layout.rise + h / 2} textAnchor="middle" stroke="none" transform={`rotate(-90 ${-pad * 0.55} ${layout.rise + h / 2})`}>{h} mm</text>
      </g>
    </svg>
  );
}
