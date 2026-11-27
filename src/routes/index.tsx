import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import {
  LIBRARY_MOTIFS,
  PRESETS,
  THICKNESSES,
  computeLayout,
  generateLibraryMotif,
  generateStencilTextPolys,
  polyToPath,
  sheetStats,
  toDXF,
  toSVG,
  tracedataToPolys,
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
  const [sourceTab, setSourceTab] = useState<"image" | "text" | "library">("image");

  const [source, setSource] = useState<string | null>(null);
  const [rectified, setRectified] = useState<string | null>(null);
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

  const [steelPricePerKg, setSteelPricePerKg] = useState(850);
  const [cutPricePerMeter, setCutPricePerMeter] = useState(1200);

  const [previewZoom, setPreviewZoom] = useState(1);
  const [highlightFragile, setHighlightFragile] = useState(true);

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

  async function onFile(f?: File) {
    if (!f) return;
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
    setErr(null);
    const res = generateStencilTextPolys(stencilText, stencilBridge);
    if (res.polys.length === 0) {
      setErr("Impossible de générer le texte.");
      return;
    }
    setTrace(res);
  }

  function applyLibraryMotif(type: LibraryMotifId) {
    setErr(null);
    setTrace(generateLibraryMotif(type));
  }

  function pickPreset(id: string) {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) { setW(p.w); setH(p.h); }
  }

  const name = `lasermetal_${w}x${h}`;
  const groups = [...new Set(PRESETS.map((p) => p.group))];

  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="h-3 w-3 rotate-45 bg-primary" />
          <h1 className="text-lg font-extrabold tracking-tight">LaserMetal <span className="text-primary">Pro</span></h1>
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">CAO / FAO · Découpe Laser & Plasma CNC</span>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" disabled={!trace} onClick={() => download(`${name}.svg`, toSVG(layout.outer, layout.cuts, w, layout.totalH), "image/svg+xml")}>Export SVG</button>
          <button className="btn-primary" disabled={!trace} onClick={() => download(`${name}.dxf`, toDXF(layout.outer, layout.cuts, layout.totalH, layout.floatingIndices), "application/dxf")}>
            Export DXF 1:1 (mm)
          </button>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[400px_1fr]">
        <aside className="space-y-4 overflow-y-auto border-r border-border bg-sidebar p-4 lg:max-h-[calc(100vh-57px)]">
          <section className="panel">
            <div className="step"><span className="step-n">1</span>Source & Préparation du Motif</div>

            <div className="mb-3 flex gap-1 rounded-md bg-secondary p-1">
              <button className={`seg ${sourceTab === "image" ? "seg-on" : ""}`} onClick={() => setSourceTab("image")}>Photo / Croquis</button>
              <button className={`seg ${sourceTab === "text" ? "seg-on" : ""}`} onClick={() => setSourceTab("text")}>Texte Pochoir</button>
              <button className={`seg ${sourceTab === "library" ? "seg-on" : ""}`} onClick={() => setSourceTab("library")}>Modèles CNC</button>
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

                    {rectified && (
                      <div className="mt-2">
                        <span className="label">Aperçu redressé :</span>
                        <img src={rectified} alt="Redressé" className="mt-1 max-h-36 w-full rounded border border-border object-contain bg-white" />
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

            {busy && <p className="mt-2 animate-pulse font-mono text-xs text-primary">{busy}</p>}
            {err && <p className="mt-2 text-xs text-destructive">{err}</p>}
          </section>

          <section className="panel">
            <div className="step"><span className="step-n">2</span>Dimensions Ouvrage (mm)</div>
            <span className="label">Préréglage tôlerie</span>
            <select className="field" value={preset} onChange={(e) => pickPreset(e.target.value)}>
              {groups.map((g) => <optgroup key={g} label={g}>{PRESETS
