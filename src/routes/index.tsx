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

import { verifyExportCode, verifyPlatformCode } from "@/lib/access.functions";

function escapeHtml(v: string) {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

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
  // --- ÉTATS DE SÉCURITÉ / CODES D'ACCÈS ---
  const [isUnlocked, setIsUnlocked] = useState(false);
  useEffect(() => {
    const saved = sessionStorage.getItem("lasermetal_code");
    if (!saved) return;
    verifyPlatformCode({ data: { code: saved } })
      .then((r) => { if (r.ok) setIsUnlocked(true); else sessionStorage.removeItem("lasermetal_code"); })
      .catch(() => {});
  }, []);
  const [loginCode, setLoginCode] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);

  const [pendingExport, setPendingExport] = useState<"dxf" | "svg" | "pdf" | null>(null);
  const [exportCodeInput, setExportCodeInput] = useState("");
  const [exportCodeError, setExportCodeError] = useState<string | null>(null);
  const [rememberExportSession, setRememberExportSession] = useState(true);
  const [verifiedExportCode, setVerifiedExportCode] = useState<string | null>(null);

  const [sourceTab, setSourceTab] = useState<"image" | "text" | "library" | "custom">("image");
  const [activeCustomId, setActiveCustomId] = useState<CustomAutoDesignId | null>(null);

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

  const [preset, setPreset] = useState("p1");
  const [w, setW] = useState(900);
  const [h, setH] = useState(2100);
  const [angle, setAngle] = useState(0);
  const [margin, setMargin] = useState(30);
  const [mode, setMode] = useState<"stretch" | "fit" | "tile">("stretch");
  const [tileW, setTileW] = useState(300);
  const [thick, setThick] = useState<number>(2);
  const [machineType, setMachineType] = useState<"laser" | "plasma">("laser");

  useEffect(() => {
    if (!activeCustomId) return;
    const iw = Math.max(200, w - 2 * margin);
    const ih = Math.max(200, h - 2 * margin);
    setTrace(generateCustomSizedMotif(activeCustomId, iw, ih));
  }, [activeCustomId, w, h, margin]);

  // Aperçu en temps réel du binarisation Noir & Blanc (avant vectorisation)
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
        // Noir = ajour (découpé), Gris métal = tôle conservée
        id.data[i] = isDark ? 15 : 203;
        id.data[i + 1] = isDark ? 23 : 213;
        id.data[i + 2] = isDark ? 42 : 225;
        id.data[i + 3] = 255;
      }
      ctx.putImageData(id, 0, 0);
      setBwPreview(c.toDataURL("image/png"));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [source, rectified, threshold, invert, symH, symV, sourceTab]);

  const [steelPricePerKg, setSteelPricePerKg] = useState(850);
  const [cutPricePerMeter, setCutPricePerMeter] = useState(1200);
  const [workshopName, setWorkshopName] = useState("AHT DESIGN — Atelier Tôlerie & CNC");
  const [clientName, setClientName] = useState("");

  const [previewZoom, setPreviewZoom] = useState(1);
  const [panOffset, setPanOffset] = useState<Pt>([0, 0]);
  const [highlightFragile, setHighlightFragile] = useState(true);
  const [metalFinish, setMetalFinish] = useState<"steel" | "corten" | "black" | "gold" | "inox">("steel");
  const [lightBackdrop, setLightBackdrop] = useState(false);

  const isStair = PRESETS.find((p) => p.id === preset)?.stair ?? false;
  const effAngle = isStair ? angle : 0;

  const layout = useMemo(
    () => computeLayout(trace?.polys ?? [], trace?.w ?? 0, trace?.h ?? 0, { w, h, margin, mode, tileW, angleDeg: effAngle }),
    [trace, w, h, margin, mode, tileW, effAngle],
  );
  const stats = sheetStats(w, h, thick, layout.cutoutAreaM2);

  const estimatedSteelCost = Math.round(stats.grossWeight * steelPricePerKg);
  const estimatedCutCost = Math.round(layout.cutLengthMeters * cutPricePerMeter);
  const estimatedTotalCost = estimatedSteelCost + estimatedCutCost;

  async function handlePlatformLogin(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = loginCode.trim().toUpperCase();
    const r = await verifyPlatformCode({ data: { code: cleaned } }).catch(() => ({ ok: false }));
    if (r.ok) {
      sessionStorage.setItem("lasermetal_code", cleaned);
      setIsUnlocked(true);
      setLoginError(null);
      setLoginCode("");
    } else {
      setLoginError("Code d'accès invalide. Contactez l'administrateur AHT Design.");
    }
  }

  function handlePlatformLogout() {
    sessionStorage.removeItem("lasermetal_code");
    setVerifiedExportCode(null);
    setIsUnlocked(false);
    setLoginCode("");
  }

  function executeExport(target: "dxf" | "svg" | "pdf") {
    if (target === "dxf") {
      download(`${name}.dxf`, toDXF(layout.outer, layout.cuts, layout.totalH, layout.floatingIndices), "application/dxf");
    } else if (target === "svg") {
      download(`${name}.svg`, toSVG(layout.outer, layout.cuts, w, layout.totalH), "image/svg+xml");
    } else if (target === "pdf") {
      openQuotePDF();
    }
  }

  function requestProtectedExport(type: "dxf" | "svg" | "pdf") {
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
    const r = await verifyExportCode({ data: { code: cleaned } }).catch(() => ({ ok: false }));
    if (!r.ok) {
      setExportCodeError("Code de téléchargement incorrect.");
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
    } catch { setErr("Échec de la vectorisation."); }
    setBusy(null);
  }

  function applyStencilText() {
    setActiveCustomId(null);
    setErr(null);
    const res = generateStencilTextPolys(stencilText, stencilBridge);
    if (res.polys.length === 0) {
      setErr("Impossible de générer le texte.");
      return;
    }
    setTrace(res);
  }

  function applyLibraryMotif(type: LibraryMotifId) {
    setActiveCustomId(null);
    setErr(null);
    setTrace(generateLibraryMotif(type));
  }

  function applyCustomSizedMotif(id: CustomAutoDesignId) {
    setErr(null);
    setActiveCustomId(id);
    setMode("fit");
    const iw = Math.max(200, w - 2 * margin);
    const ih = Math.max(200, h - 2 * margin);
    setTrace(generateCustomSizedMotif(id, iw, ih));
  }

  function pickPreset(id: string) {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) { setW(p.w); setH(p.h); }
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
    const svgPlan = toSVG(layout.outer, layout.cuts, w, layout.totalH)
      .replace(/width="[^"]*"/, 'width="100%"')
      .replace(/height="[^"]*"/, 'height="340"');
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
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #f97316; padding-bottom: 14px; margin-bottom: 18px; }
  .brand { font-size: 20px; font-weight: 900; color: #0f172a; }
  .sub { font-size: 12px; color: #475569; margin-top: 3px; }
  .meta { text-align: right; font-size: 12px; line-height: 1.5; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
  .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; font-size: 12px; }
  .box h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #f97316; letter-spacing: 0.05em; }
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
    <div>
      <div class="brand">${escapeHtml(workshopName)}</div>
      <div class="sub">Découpe Laser Fibre & Plasma CNC · Ferronnerie d'Art & Tôlerie Sur Mesure</div>
    </div>
    <div class="meta">
      <strong>FICHE TECHNIQUE & DEVIS</strong><br/>
      Réf : ${ref}<br/>
      Date : ${today}
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h3>Client / Chantier</h3>
      <strong>${escapeHtml(clientName.trim() || "Client Particulier / Professionnel")}</strong><br/>
      Ouvrage : ${PRESETS.find((p) => p.id === preset)?.label || "Sur mesure"}
    </div>
    <div class="box">
      <h3>Spécifications Tôlerie</h3>
      Dimensions : <strong>${w} × ${h} mm</strong> (Cadre soudure : ${margin} mm)<br/>
      Épaisseur : <strong>${thick} mm</strong> · Procédé : <strong>${machineType === "laser" ? "Laser Fibre" : "Plasma CNC"}</strong> · Finition : <strong>${finishLabels[metalFinish]}</strong>
    </div>
  </div>

  <div class="plan">
    ${svgPlan}
    <div style="font-size:11px;color:#475569;margin-top:6px;">
      Plan coté 1:1 · Contours intérieurs : ${layout.cuts.length} · Surface ajourée : ${((layout.cutoutAreaM2 / Math.max(0.0001, stats.grossArea)) * 100).toFixed(0)} %
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Désignation</th>
        <th class="right">Quantité / Mesure</th>
        <th class="right">Tarif Unitaire</th>
        <th class="right">Montant (FCFA)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Tôle acier épaisseur ${thick} mm (Poids net découpé : ${stats.netWeight.toFixed(1)} kg)</td>
        <td class="right">${stats.grossWeight.toFixed(1)} kg (brut)</td>
        <td class="right">${steelPricePerKg.toLocaleString("fr-FR")} FCFA/kg</td>
        <td class="right">${estimatedSteelCost.toLocaleString("fr-FR")} FCFA</td>
      </tr>
      <tr>
        <td>Découpe ${machineType === "laser" ? "laser fibre" : "plasma CNC"} haute précision (${layout.cuts.length} contours)</td>
        <td class="right">${layout.cutLengthMeters.toFixed(2)} m</td>
        <td class="right">${cutPricePerMeter.toLocaleString("fr-FR")} FCFA/m</td>
        <td class="right">${estimatedCutCost.toLocaleString("fr-FR")} FCFA</td>
      </tr>
      <tr class="total">
        <td colspan="3">TOTAL ESTIMÉ HORS POSE</td>
        <td class="right">${estimatedTotalCost.toLocaleString("fr-FR")} FCFA</td>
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

  const name = `lasermetal_${w}x${h}`;
  const groups = [...new Set(PRESETS.map((p) => p.group))];

  // --- ÉCRAN DE CONNEXION PAR CODE D'ACCÈS ---
  if (!isUnlocked) {
    return (
      <div className="blueprint flex min-h-screen items-center justify-center p-4 font-sans text-foreground">
        <div className="panel w-full max-w-md space-y-5 p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/40 bg-primary/15">
              <div className="h-4 w-4 rotate-45 bg-primary shadow-[0_0_14px_#f97316]" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight">LaserMetal <span className="text-primary">Pro</span></h1>
              <p className="font-mono text-xs text-muted-foreground">Accès réservé · Studio CAO / FAO CNC</p>
            </div>
          </div>

          <form onSubmit={handlePlatformLogin} className="space-y-4">
            <div>
              <span className="label">Code d'accès plateforme</span>
              <input
                type="password"
                className="field text-center font-mono text-base tracking-widest uppercase"
                placeholder="••••••••"
                value={loginCode}
                onChange={(e) => setLoginCode(e.target.value)}
                autoFocus
              />
            </div>
            {loginError && (
              <p className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {loginError}
              </p>
            )}
            <button type="submit" className="btn-primary w-full py-2.5 text-sm font-bold">
              Déverrouiller l'atelier
            </button>
          </form>

          <p className="border-t border-border pt-3 text-center font-mono text-[11px] text-muted-foreground">
            AHT Design · Découpe Laser Fibre & Plasma 1:1
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      {/* --- FENÊTRE MODALE DE CODE POUR TÉLÉCHARGEMENT --- */}
      {pendingExport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel w-full max-w-sm space-y-4 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <span className="font-mono text-xs font-bold uppercase text-primary">
                Validation Export {pendingExport.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setPendingExport(null)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Fermer ✕
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              Saisissez votre <strong className="text-foreground">code d'autorisation de téléchargement</strong> pour générer le fichier {pendingExport.toUpperCase()} 1:1 :
            </p>

            <form onSubmit={confirmProtectedExport} className="space-y-3">
              <input
                type="password"
                className="field text-center font-mono text-base tracking-widest uppercase"
                placeholder="CODE EXPORT"
                value={exportCodeInput}
                onChange={(e) => setExportCodeInput(e.target.value)}
                autoFocus
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={rememberExportSession}
                  onChange={(e) => setRememberExportSession(e.target.checked)}
                  className="accent-primary"
                />
                <span>Mémoriser le déverrouillage pour cette session</span>
              </label>
              {exportCodeError && (
                <p className="rounded border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                  {exportCodeError}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn-ghost w-full" onClick={() => setPendingExport(null)}>
                  Annuler
                </button>
                <button type="submit" className="btn-primary w-full">
                  Télécharger
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/95 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/40 bg-primary/15">
            <div className="h-3.5 w-3.5 rotate-45 bg-primary shadow-[0_0_10px_#f97316]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-black tracking-tight">LaserMetal <span className="text-primary">Pro</span></h1>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                CNC 1:1 READY
              </span>
              {verifiedExportCode && (
                <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                  EXPORT DÉVERROUILLÉ
                </span>
              )}
            </div>
            <p className="hidden font-mono text-[11px] text-muted-foreground sm:block">Studio CAO / FAO · Découpe Laser Fibre & Plasma</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost" disabled={!trace} onClick={() => requestProtectedExport("pdf")}>
            Devis PDF
          </button>
          <button className="btn-ghost" disabled={!trace} onClick={() => requestProtectedExport("svg")}>
            Export SVG
          </button>
          <button className="btn-primary" disabled={!trace} onClick={() => requestProtectedExport("dxf")}>
            Export DXF 1:1 (mm)
          </button>
          <button
            className="btn-ghost px-2.5 text-xs text-muted-foreground"
            onClick={handlePlatformLogout}
            title="Verrouiller la plateforme"
          >
            Verrouiller
          </button>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[410px_1fr]">
        <aside className="space-y-4 overflow-y-auto border-r border-border bg-sidebar p-4 lg:max-h-[calc(100vh-61px)]">
          <section className="panel">
            <div className="step"><span className="step-n">1</span>Source & Préparation du Motif</div>

            <div className="mb-3 grid grid-cols-2 gap-1 rounded-md bg-secondary p-1 sm:grid-cols-4">
              <button className={`seg ${sourceTab === "image" ? "seg-on" : ""}`} onClick={() => setSourceTab("image")}>Photo / Croquis</button>
              <button className={`seg ${sourceTab === "text" ? "seg-on" : ""}`} onClick={() => setSourceTab("text")}>Texte Pochoir</button>
              <button className={`seg ${sourceTab === "library" ? "seg-on" : ""}`} onClick={() => setSourceTab("library")}>Modèles CNC</button>
              <button className={`seg ${sourceTab === "custom" ? "seg-on" : ""}`} onClick={() => setSourceTab("custom")}>Sur Mesure</button>
            </div>

            {sourceTab === "image" && (
              <>
                <label className="btn-ghost w-full cursor-pointer">
                  {source ? "Changer de photo / croquis" : "Importer une photo ou un croquis"}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                </label>

                {source && (
                  <>
                    <p className="mt-2 text-[11px] text-muted-foreground">Placez les 4 points orange sur les 4 coins du motif pour corriger la perspective :</p>
                    <div
                      ref={boxRef}
                      onPointerMove={(e) => updateCorner(e.clientX, e.clientY)}
                      onPointerUp={() => setDragIdx(null)}
                      onPointerLeave={() => setDragIdx(null)}
                      className="relative mt-2 select-none overflow-hidden rounded border border-border bg-black touch-none"
                    >
                      <img src={source} alt="Original" className="block w-full pointer-events-none" />
                      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                        <polygon
                          points={corners.map(([x, y]) => `${x * 100},${y * 100}`).join(" ")}
                          fill="rgba(249,115,22,0.12)"
                          stroke="#f97316"
                          strokeWidth="0.6"
                        />
                      </svg>
                      {corners.map(([nx, ny], idx) => (
                        <button
                          key={idx}
                          type="button"
                          onPointerDown={(e) => { e.preventDefault(); setDragIdx(idx); }}
                          style={{ left: `${nx * 100}%`, top: `${ny * 100}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 flex h-6 w-6 cursor-grab items-center justify-center rounded-full border-2 border-white bg-primary text-[10px] font-bold text-primary-foreground shadow"
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button className="btn-primary w-full text-xs" disabled={!!busy} onClick={applyRectify}>Redresser 4 coins</button>
                      <button className="btn-ghost w-full text-xs" disabled={!rectified} onClick={() => { setRectified(null); setTrace(null); }}>Réinitialiser</button>
                    </div>

                    {bwPreview && (
                      <div className="mt-2.5 rounded border border-border bg-secondary/40 p-2">
                        <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1">
                          <span>Aperçu découpe en direct (sombre = ajour)</span>
                          {rectified && <span className="text-emerald-400">Redressé ✓</span>}
                        </div>
                        <img src={bwPreview} alt="Aperçu seuil N&B" className="max-h-36 w-full rounded object-contain bg-slate-900" />
                      </div>
                    )}
                  </>
                )}

                <div className="mt-3 space-y-2">
                  <div>
                    <span className="label">Seuil noir / blanc : {threshold}</span>
                    <input type="range" min={20} max={235} value={threshold} onChange={(e) => setThreshold(+e.target.value)} className="w-full accent-primary" />
                  </div>
                  <div>
                    <span className="label">Lissage des courbes : {smoothLevel} px</span>
                    <input type="range" min={0} max={5} step={0.5} value={smoothLevel} onChange={(e) => setSmoothLevel(+e.target.value)} className="w-full accent-primary" />
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-1.5 rounded bg-secondary/60 p-2 text-xs">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} className="accent-primary" />
                    <span>Inverser noir / blanc (ajours)</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={symH} onChange={(e) => setSymH(e.target.checked)} className="accent-primary" />
                    <span>Symétrie parfaite Gauche / Droite</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={symV} onChange={(e) => setSymV(e.target.checked)} className="accent-primary" />
                    <span>Symétrie parfaite Haut / Bas</span>
                  </label>
                </div>

                <button className="btn-primary mt-3 w-full" disabled={!source || !!busy} onClick={vectorize}>Vectoriser le motif</button>
              </>
            )}

            {sourceTab === "text" && (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="label">Texte / Enseigne à découper</span>
                  <input className="field" value={stencilText} onChange={(e) => setStencilText(e.target.value)} placeholder="Ex: AHT DESIGN" />
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded bg-secondary/60 p-2">
                  <input type="checkbox" checked={stencilBridge} onChange={(e) => setStencilBridge(e.target.checked)} className="accent-primary" />
                  <span>Ajouter des ponts pochoir (retient l'intérieur des lettres O, A, D, B...)</span>
                </label>
                <button className="btn-primary w-full" onClick={applyStencilText}>Générer le tracé texte</button>
              </div>
            )}

            {sourceTab === "library" && (
              <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1 text-xs">
                <p className="text-muted-foreground">26 modèles complets garantis sans pièces flottantes (prêts pour DXF) :</p>
                {["Haute Complexité / Prestige", "Portes & Portails", "Médaillons & Rosaces", "Grilles & Garde-corps"].map((cat) => (
                  <div key={cat} className="space-y-1.5">
                    <div className="font-semibold text-primary">{cat}</div>
                    {LIBRARY_MOTIFS.filter((m) => m.category === cat).map((m) => (
                      <button
                        key={m.id}
                        onClick={() => applyLibraryMotif(m.id)}
                        className="w-full rounded border border-border bg-secondary/60 px-3 py-2 text-left transition hover:border-primary hover:bg-secondary"
                      >
                        <div className="font-semibold text-foreground">{m.label}</div>
                        <div className="text-[11px] text-muted-foreground">{m.desc}</div>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {sourceTab === "custom" && (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1 text-xs">
                <p className="text-muted-foreground">
                  Ces 10 modèles se recalculent <strong className="text-foreground">automatiquement aux dimensions exactes ({w} × {h} mm)</strong> sans jamais déformer les cercles ni les losanges :
                </p>
                <div className="space-y-1.5">
                  {CUSTOM_AUTO_DESIGNS.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => applyCustomSizedMotif(item.id)}
                      className={`w-full rounded border px-3 py-2 text-left transition ${
                        activeCustomId === item.id
                          ? "border-primary bg-primary/15"
                          : "border-border bg-secondary/60 hover:border-primary hover:bg-secondary"
                      }`}
                    >
                      <div className="font-semibold text-foreground">{item.label}</div>
                      <div className="text-[11px] text-muted-foreground">{item.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {busy && <p className="mt-2 animate-pulse font-mono text-xs text-primary">{busy}</p>}
            {err && <p className="mt-2 text-xs text-destructive">{err}</p>}
          </section>

          <section className="panel">
            <div className="step"><span className="step-n">2</span>Dimensions Ouvrage (mm)</div>
            <span className="label">Préréglage tôlerie</span>
            <select className="field" value={preset} onChange={(e) => pickPreset(e.target.value)}>
              {groups.map((g) => <optgroup key={g} label={g}>{PRESETS.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>)}
              <option value="custom">Sur mesure</option>
            </select>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div><span className="label">Largeur (mm)</span><input className="field" type="number" min={50} value={w} onChange={(e) => { setW(Math.max(1, +e.target.value)); setPreset((p) => (PRESETS.find((x) => x.id === p)?.stair ? p : "custom")); }} /></div>
              <div><span className="label">Hauteur (mm)</span><input className="field" type="number" min={50} value={h} onChange={(e) => { setH(Math.max(1, +e.target.value)); setPreset((p) => (PRESETS.find((x) => x.id === p)?.stair ? p : "custom")); }} /></div>
            </div>
            {isStair && (
              <div className="mt-3"><span className="label">Inclinaison escalier : {angle}°</span>
                <input type="range" min={0} max={45} value={angle} onChange={(e) => setAngle(+e.target.value)} className="w-full accent-primary" /></div>
            )}
          </section>

          <section className="panel">
            <div className="step"><span className="step-n">3</span>Tôlerie, Contrôle & Chiffrage</div>
            <span className="label">Cadre plein / marge de soudure (mm)</span>
            <input className="field" type="number" min={0} value={margin} onChange={(e) => setMargin(Math.max(0, +e.target.value))} />

            <span className="label mt-3">Ajustement du motif</span>
            <div className="flex gap-1 rounded-md bg-secondary p-1">
              <button className={`seg ${mode === "stretch" ? "seg-on" : ""}`} onClick={() => setMode("stretch")}>Remplir l'ouvrage</button>
              <button className={`seg ${mode === "fit" ? "seg-on" : ""}`} onClick={() => setMode("fit")}>Proportionnel</button>
              <button className={`seg ${mode === "tile" ? "seg-on" : ""}`} onClick={() => setMode("tile")}>Mosaïque</button>
            </div>
            {mode === "tile" && <div className="mt-2"><span className="label">Largeur d'un motif (mm)</span><input className="field" type="number" min={10} value={tileW} onChange={(e) => setTileW(Math.max(10, +e.target.value))} /></div>}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <span className="label">Machine CNC</span>
                <div className="flex gap-1 rounded-md bg-secondary p-1">
                  <button className={`seg ${machineType === "laser" ? "seg-on" : ""}`} onClick={() => setMachineType("laser")}>Laser</button>
                  <button className={`seg ${machineType === "plasma" ? "seg-on" : ""}`} onClick={() => setMachineType("plasma")}>Plasma</button>
                </div>
              </div>
              <div>
                <span className="label">Épaisseur acier</span>
                <select className="field py-1.5" value={thick} onChange={(e) => setThick(+e.target.value)}>
                  {THICKNESSES.map((t) => <option key={t} value={t}>{t} mm</option>)}
                </select>
              </div>
            </div>

            {machineType === "plasma" && layout.cuts.length > 180 && (
              <p className="mt-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                ⚡ Mode Plasma ({layout.cuts.length} contours) : prévoyez une buse fine (45A) et vérifiez que les ponts entre ajours font au moins {(thick * 1.5).toFixed(1)} mm.
              </p>
            )}

            {trace && (
              <div className={`mt-3 rounded border p-2.5 text-xs ${layout.floatingIndices.length > 0 ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"}`}>
                {layout.floatingIndices.length > 0 ? (
                  <div className="space-y-1">
                    <div className="font-bold">⚠ {layout.floatingIndices.length} pièce(s) flottante(s) détectée(s)</div>
                    <p className="text-[11px] opacity-90">Ces morceaux internes ne sont pas reliés à la tôle et tomberont à la découpe (exportés sur le calque ZONES_FRAGILES_ILOTS).</p>
                    <label className="flex cursor-pointer items-center gap-1.5 pt-1">
                      <input type="checkbox" checked={highlightFragile} onChange={(e) => setHighlightFragile(e.target.checked)} />
                      <span>Surligner en rouge sur le plan</span>
                    </label>
                  </div>
                ) : (
                  <div className="font-semibold">✓ Rigidité validée : aucune pièce flottante détectée.</div>
                )}
              </div>
            )}

            <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
              <Stat k="Poids tôle brute" v={`${stats.grossWeight.toFixed(1)} kg`} />
              <Stat k="Poids net découpé" v={`${stats.netWeight.toFixed(1)} kg`} hi />
              <Stat k="Longueur de coupe" v={`${layout.cutLengthMeters.toFixed(2)} m`} />
              <Stat k="Surface ajourée" v={`${((layout.cutoutAreaM2 / Math.max(0.0001, stats.grossArea)) * 100).toFixed(0)} %`} />
            </dl>

            <div className="mt-3 rounded bg-secondary/70 p-2.5 text-xs space-y-2">
              <div className="font-semibold text-foreground">Estimation Atelier & Devis (FCFA)</div>
              <div className="grid grid-cols-1 gap-2">
                <div>
                  <span className="label">Atelier / En-tête devis</span>
                  <input className="field py-1" value={workshopName} onChange={(e) => setWorkshopName(e.target.value)} />
                </div>
                <div>
                  <span className="label">Nom du client (optionnel)</span>
                  <input className="field py-1" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Ex: M. Diallo — Villa Almadies" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="label">Acier (FCFA/kg)</span>
                  <input type="number" className="field py-1" value={steelPricePerKg} onChange={(e) => setSteelPricePerKg(Math.max(0, +e.target.value))} />
                </div>
                <div>
                  <span className="label">Coupe (FCFA/m)</span>
                  <input type="number" className="field py-1" value={cutPricePerMeter} onChange={(e) => setCutPricePerMeter(Math.max(0, +e.target.value))} />
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-1.5 font-mono">
                <span className="text-muted-foreground">Total estimé :</span>
                <span className="text-sm font-bold text-primary">{estimatedTotalCost.toLocaleString("fr-FR")} FCFA</span>
              </div>
              <button className="btn-ghost w-full text-xs" disabled={!trace} onClick={() => requestProtectedExport("pdf")}>
                Imprimer / Exporter Devis PDF
              </button>
            </div>
          </section>
        </aside>

        <main className="blueprint relative flex flex-col min-h-[60vh] p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/85 px-3 py-2 font-mono text-xs text-muted-foreground backdrop-blur">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-foreground">1:1 · mm</span>
              <span>Contours : <strong className="text-foreground">{layout.cuts.length}</strong></span>
              {trace && <span>Motif : <strong className="text-foreground">{layout.motifW.toFixed(0)} × {layout.motifH.toFixed(0)}</strong> mm{mode === "tile" && ` · ${layout.cols}×${layout.rows}`}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px]">Finition :</span>
              {[
                { id: "steel", label: "Acier", dot: "#64748b" },
                { id: "black", label: "Noir RAL", dot: "#18181b" },
                { id: "corten", label: "Corten", dot: "#9a3412" },
                { id: "gold", label: "Laiton", dot: "#ca8a04" },
                { id: "inox", label: "Inox", dot: "#cbd5e1" },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMetalFinish(m.id as "steel" | "corten" | "black" | "gold" | "inox")}
                  className={`flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] transition ${
                    metalFinish === m.id ? "bg-primary text-primary-foreground font-semibold" : "bg-secondary hover:bg-secondary/80"
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full border border-white/40" style={{ backgroundColor: m.dot }} />
                  {m.label}
                </button>
              ))}
              <button
                onClick={() => setLightBackdrop((v) => !v)}
                className="btn-ghost ml-1 px-2 py-0.5 text-[11px]"
                title="Basculer fond jour / nuit"
              >
                {lightBackdrop ? "Fond Nuit" : "Fond Jour"}
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setPreviewZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>-</button>
              <span>{Math.round(previewZoom * 100)}%</span>
              <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setPreviewZoom((z) => Math.min(5, +(z + 0.25).toFixed(2)))}>+</button>
              {(previewZoom !== 1 || panOffset[0] !== 0 || panOffset[1] !== 0) && (
                <button className="btn-ghost px-2 py-0.5 text-xs" onClick={resetView}>Centrer</button>
              )}
            </div>
          </div>

          <div className={`relative flex-1 overflow-hidden rounded-xl border border-border transition-colors ${lightBackdrop ? "bg-slate-100" : ""}`}>
            <Preview
              layout={layout}
              w={w}
              h={h}
              margin={margin}
              zoom={previewZoom}
              onZoomChange={setPreviewZoom}
              pan={panOffset}
              onPanChange={setPanOffset}
              highlightFragile={highlightFragile}
              metalFinish={metalFinish}
              lightBackdrop={lightBackdrop}
            />
            <span className="pointer-events-none absolute right-3 bottom-2 font-mono text-[10px] text-muted-foreground/75">
              Molette : zoomer · Glisser : déplacer le plan
            </span>
          </div>
          {!trace && <p className="pointer-events-none absolute inset-x-0 bottom-8 text-center text-sm text-muted-foreground">Importez un motif, générez un texte pochoir ou choisissez un modèle CNC / Sur Mesure pour le voir sur la tôle.</p>}
        </main>
      </div>
    </div>
  );
}

function Stat({ k, v, hi }: { k: string; v: string; hi?: boolean }) {
  return <div className="rounded bg-secondary p-2"><dt className="text-[10px] uppercase text-muted-foreground">{k}</dt><dd className={hi ? "font-semibold text-primary" : ""}>{v}</dd></div>;
}

function Preview({
  layout,
  w,
  h,
  margin,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  highlightFragile,
  metalFinish,
  lightBackdrop,
}: {
  layout: ReturnType<typeof computeLayout>;
  w: number;
  h: number;
  margin: number;
  zoom: number;
  onZoomChange: (z: number) => void;
  pan: Pt;
  onPanChange: (p: Pt) => void;
  highlightFragile: boolean;
  metalFinish: "steel" | "corten" | "black" | "gold" | "inox";
  lightBackdrop: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const lastPtRef = useRef<Pt | null>(null);

  const s = Math.max(w, layout.totalH);
  const pad = s * 0.12, fs = s * 0.022, sw = s * 0.0015;
  const H = layout.totalH;
  const vw = (w + pad * 2) / zoom;
  const vh = (H + pad * 2) / zoom;
  const vx = -pad + (w + pad * 2 - vw) / 2 + pan[0];
  const vy = -pad + (H + pad * 2 - vh) / 2 + pan[1];
  const fragileSet = new Set(layout.floatingIndices);

  const finishMap: Record<typeof metalFinish, { c1: string; c2: string; edge: string }> = {
    steel: { c1: "#475569", c2: "#1e293b", edge: "#f97316" },
    black: { c1: "#27272a", c2: "#09090b", edge: "#f97316" },
    corten: { c1: "#9a3412", c2: "#431407", edge: "#fb923c" },
    gold: { c1: "#ca8a04", c2: "#713f12", edge: "#fef08a" },
    inox: { c1: "#cbd5e1", c2: "#64748b", edge: "#0284c7" },
  };
  const pal = finishMap[metalFinish];
  const dimColor = lightBackdrop ? "#334155" : "#94a3b8";

  function handleWheel(e: React.WheelEvent<SVGSVGElement>) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextZoom = Math.max(0.5, Math.min(5, +(zoom * factor).toFixed(2)));
    onZoomChange(nextZoom);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    setDragging(true);
    lastPtRef.current = [e.clientX, e.clientY];
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragging || !lastPtRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dxPx = e.clientX - lastPtRef.current[0];
    const dyPx = e.clientY - lastPtRef.current[1];
    lastPtRef.current = [e.clientX, e.clientY];
    const unitsPerPx = Math.max(vw / Math.max(1, rect.width), vh / Math.max(1, rect.height));
    onPanChange([pan[0] - dxPx * unitsPerPx, pan[1] - dyPx * unitsPerPx]);
  }

  function handlePointerUp() {
    setDragging(false);
    lastPtRef.current = null;
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className={`mx-auto h-[calc(100vh-145px)] min-h-[420px] w-full select-none touch-none ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
    >
      <defs>
        <linearGradient id="metalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.c1} />
          <stop offset="50%" stopColor={pal.c2} />
          <stop offset="100%" stopColor={pal.c1} />
        </linearGradient>
        <filter id="plateShadow" x="-10%" y="-10%" width="125%" height="125%">
          <feDropShadow dx={s * 0.008} dy={s * 0.012} stdDeviation={s * 0.01} floodColor="#000000" floodOpacity="0.45" />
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
      {margin > 0 && (
        <path
          d={polyToPath(layout.inner)}
          fill="none"
          stroke={dimColor}
          strokeOpacity="0.55"
          strokeWidth={sw}
          strokeDasharray={`${s * 0.01} ${s * 0.006}`}
        />
      )}
      <g fill={dimColor} stroke={dimColor} className="font-mono" fontSize={fs} strokeWidth={sw}>
        <line x1={0} y1={H + pad * 0.45} x2={w} y2={H + pad * 0.45} markerStart="url(#ar)" markerEnd="url(#ar)" />
        <line x1={0} y1={H} x2={0} y2={H + pad * 0.55} strokeDasharray="4 4" />
        <line x1={w} y1={H} x2={w} y2={H + pad * 0.55} strokeDasharray="4 4" />
        <text x={w / 2} y={H + pad * 0.38} textAnchor="middle" stroke="none">{w} mm</text>
        <line x1={-pad * 0.45} y1={layout.rise} x2={-pad * 0.45} y2={layout.rise + h} markerStart="url(#ar)" markerEnd="url(#ar)" />
        <text x={-pad * 0.55} y={layout.rise + h / 2} textAnchor="middle" stroke="none" transform={`rotate(-90 ${-pad * 0.55} ${layout.rise + h / 2})`}>{h} mm</text>
        {margin > 0 && <text x={w - margin} y={layout.inner[1]![1] - fs * 0.4} textAnchor="end" stroke="none" fontSize={fs * 0.75}>cadre {margin} mm</text>}
      </g>
    </svg>
  );
}
