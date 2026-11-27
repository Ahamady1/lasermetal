import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CUSTOM_AUTO_DESIGNS,
  LIBRARY_MOTIFS,
  PRESETS,
  THICKNESSES,
  computeLayout,
  generateCustomSizedMotif,
  generateLibraryMotif,
  generateStencilTextPolys,
  polyToPath,
  sheetStats,
  toDXF,
  toSVG,
  tracedataToPolys,
  type CustomAutoDesignId,
  type LibraryMotifId,
  type Poly,
  type Pt,
} from "@/lib/cad";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LaserMetal Pro — CAO découpe laser & plasma" },
      { name: "description", content: "Redressez la perspective, vérifiez la rigidité, dimensionnez en mm et exportez en DXF 1:1." },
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

function App() {
  const [sourceTab, setSourceTab] = useState<"image" | "text" | "library" | "custom">("image");
  const [activeCustomId, setActiveCustomId] = useState<CustomAutoDesignId | null>(null);

  const [source, setSource] = useState<string | null>(null);
  const [rectified, setRectified] = useState<string | null>(null);
  const [corners, setCorners] = useState<Pt[]>([[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
