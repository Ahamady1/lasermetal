import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  PRESETS, THICKNESSES, computeLayout, polyToPath, readStudioLive, sheetStats, toDXF, toSVG, tracedataToPolys, type Poly, type Pt,
} from "@/lib/cad";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LaserMetal Pro — CAO découpe laser & plasma" },
      { name: "description", content: "Redressez la perspective, dimensionnez votre tôle en mm et exportez en DXF/SVG à l'échelle 1:1." },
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
  const [source, setSource] = useState<string | null>(null);
  const [rectified, setRectified] = useState<string | null>(null);
  const [corners, setCorners] = useState<Pt[]>([[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(128);
  const [invert, setInvert] = useState(false);
  const [symH, setSymH] = useState(true);
  const [symV, setSymV] = useState(false);
  const [trace, setTrace] = useState<{ polys: Poly[]; w: number; h: number } | null>(null);
  const [studioSynced, setStudioSynced] = useState(false);

  const [preset, setPreset] = useState("p1");
  const [w, setW] = useState(900);
  const [h, setH] = useState(2100);
  const [angle, setAngle] = useState(0);
  const [margin, setMargin] = useState(30);
  const [mode, setMode] = useState<"fit" | "tile">("fit");
  const [tileW, setTileW] = useState(300);
  const [thick, setThick] = useState<number>(2);

  // SYNCHRONISATION AUTOMATIQUE DEPUIS L'ATELIER STUDIO AI (/studio)
  useEffect(() => {
    const syncFromStudio = () => {
      const live = readStudioLive();
      if (live && live.polys.length > 0) {
        setTrace({ polys: live.polys, w: live.w, h: live.h });
        setW(live.w);
        setH(live.h);
        setPreset("custom");
        setStudioSynced(true);
      }
    };
    syncFromStudio();
    window.addEventListener("focus", syncFromStudio);
    window.addEventListener("storage", syncFromStudio);
    return () => {
      window.removeEventListener("focus", syncFromStudio);
      window.removeEventListener("storage", syncFromStudio);
    };
  }, []);

  const isStair = PRESETS.find((p) => p.id === preset)?.stair ?? false;
  const effAngle = isStair ? angle : 0;

  const layout = useMemo(
    () => computeLayout(trace?.polys ?? [], trace?.w ?? 0, trace?.h ?? 0, { w, h, margin, mode, tileW, angleDeg: effAngle }),
    [trace, w, h, margin, mode, tileW, effAngle],
  );
  const stats = sheetStats(w, h, thick);

  async function onFile(f?: File) {
    if (!f) return;
    setErr(null); setTrace(null); setRectified(null); setStudioSynced(false);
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
    setBusy("Vectorisation haute précision…"); setErr(null); setStudioSynced(false);
    try {
      const img = await loadImage(src);
      const targetMax = 2200;
      const k = targetMax / Math.max(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.filter = "blur(2.5px)";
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

  function pickPreset(id: string) {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) { setW(p.w); setH(p.h); }
  }

  const name = `lasermetal_${w}x${h}`;
  const groups = [...new Set(PRESETS.map((p) => p.group))];

  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <header className="flex items-center justify-between border-b border-border px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="h-3 w-3 rotate-45 bg-primary" />
          <h1 className="text-lg font-extrabold tracking-tight">LaserMetal <span className="text-primary">Pro</span></h1>
          <Link to="/studio" className="rounded bg-[#ff9a00] px-3 py-1 text-xs font-bold text-[#1e1e1e] hover:bg-[#ffb03a]">
            Ouvrir Studio Illustrator (Ai) →
          </Link>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" disabled={!trace} onClick={() => download(`${name}.svg`, toSVG(layout.outer, layout.cuts, w, layout.totalH), "image/svg+xml")}>Export SVG</button>
          <button className="btn-primary" disabled={!trace} onClick={() => download(`${name}.dxf`, toDXF(layout.outer, layout.cuts, layout.totalH), "application/dxf")}>Export DXF 1:1</button>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[380px_1fr]">
        <aside className="space-y-4 overflow-y-auto border-r border-border bg-sidebar p-4 lg:max-h-[calc(100vh-57px)]">
          {studioSynced && (
            <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
              ✓ Dessin synchronisé automatiquement depuis le <strong>Studio Illustrator</strong>.
            </div>
          )}

          <section className="panel">
            <div className="step"><span className="step-n">1</span>Import & redressement 4 coins</div>
            <label className="btn-ghost w-full cursor-pointer">
              {source ? "Changer de photo / croquis" : "Importer une photo ou un croquis"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>

            {source && (
              <>
                <p className="mt-2 text-[11px] text-muted-foreground">Déplacez les 4 points orange sur les 4 coins du panneau pour corriger la perspective :</p>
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
                    <img src={rectified} alt="Redressé" className="mt-1 max-h-40 w-full rounded border border-border object-contain bg-white" />
                  </div>
                )}
              </>
            )}

            <div className="mt-3">
              <span className="label">Seuil noir / blanc : {threshold}</span>
              <input type="range" min={20} max={235} value={threshold} onChange={(e) => setThreshold(+e.target.value)} className="w-full accent-primary" />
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
            {busy && <p className="mt-2 animate-pulse font-mono text-xs text-primary">{busy}</p>}
            {err && <p className="mt-2 text-xs text-destructive">{err}</p>}
          </section>

          <section className="panel">
            <div className="step"><span className="step-n">2</span>Dimensions (mm)</div>
            <span className="label">Préréglage ouvrage</span>
            <select className="field" value={preset} onChange={(e) => pickPreset(e.target.value)}>
              {groups.map((g) => <optgroup key={g} label={g}>{PRESETS.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>)}
              <option value="custom">Sur mesure</option>
            </select>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div><span className="label">Largeur</span><input className="field" type="number" min={50} value={w} onChange={(e) => { setW(Math.max(1, +e.target.value)); setPreset((p) => (PRESETS.find((x) => x.id === p)?.stair ? p : "custom")); }} /></div>
              <div><span className="label">Hauteur</span><input className="field" type="number" min={50} value={h} onChange={(e) => { setH(Math.max(1, +e.target.value)); setPreset((p) => (PRESETS.find((x) => x.id === p)?.stair ? p : "custom")); }} /></div>
            </div>
            {isStair && (
              <div className="mt-3"><span className="label">Inclinaison escalier : {angle}°</span>
                <input type="range" min={0} max={45} value={angle} onChange={(e) => setAngle(+e.target.value)} className="w-full accent-primary" /></div>
            )}
          </section>

          <section className="panel">
            <div className="step"><span className="step-n">3</span>Paramètres de tôlerie</div>
            <span className="label">Cadre plein / marge de soudure (mm)</span>
            <input className="field" type="number" min={0} value={margin} onChange={(e) => setMargin(Math.max(0, +e.target.value))} />
            <span className="label mt-3">Ajustement du motif</span>
            <div className="flex gap-1 rounded-md bg-secondary p-1">
              <button className={`seg ${mode === "fit" ? "seg-on" : ""}`} onClick={() => setMode("fit")}>Adapter à la taille</button>
              <button className={`seg ${mode === "tile" ? "seg-on" : ""}`} onClick={() => setMode("tile")}>Mosaïque</button>
            </div>
            {mode === "tile" && <div className="mt-2"><span className="label">Largeur d'un motif (mm)</span><input className="field" type="number" min={10} value={tileW} onChange={(e) => setTileW(Math.max(10, +e.target.value))} /></div>}
            <span className="label mt-3">Épaisseur acier</span>
            <div className="flex gap-1 rounded-md bg-secondary p-1">
              {THICKNESSES.map((t) => <button key={t} className={`seg ${thick === t ? "seg-on" : ""}`} onClick={() => setThick(t)}>{t} mm</button>)}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">
              <Stat k="Dimensions" v={`${w} × ${h} mm`} />
              <Stat k="Épaisseur" v={`${thick} mm`} />
              <Stat k="Surface" v={`${stats.area.toFixed(3)} m²`} />
              <Stat k="Poids brut" v={`${stats.weight.toFixed(1)} kg`} hi />
            </dl>
            <p className="mt-2 text-[11px] text-muted-foreground">Acier 7,85 kg/dm³, tôle pleine avant découpe.</p>
          </section>
        </aside>

        <main className="blueprint relative min-h-[60vh] p-4">
          <div className="mb-2 flex flex-wrap gap-4 font-mono text-xs text-muted-foreground">
            <span>Échelle 1:1 · mm</span>
            <span>Contours : {layout.cuts.length}</span>
            {trace && <span>Motif : {layout.motifW.toFixed(0)} × {layout.motifH.toFixed(0)} mm{mode === "tile" && ` · ${layout.cols}×${layout.rows}`}</span>}
          </div>
          <Preview layout={layout} w={w} h={h} margin={margin} />
          {!trace && <p className="pointer-events-none absolute inset-x-0 bottom-8 text-center text-sm text-muted-foreground">Importez un motif ou dessinez dans le Studio Illustrator (Ai) pour le voir sur la tôle.</p>}
        </main>
      </div>
    </div>
  );
}

function Stat({ k, v, hi }: { k: string; v: string; hi?: boolean }) {
  return <div className="rounded bg-secondary p-2"><dt className="text-[10px] uppercase text-muted-foreground">{k}</dt><dd className={hi ? "font-semibold text-primary" : ""}>{v}</dd></div>;
}

function Preview({ layout, w, h, margin }: { layout: ReturnType<typeof computeLayout>; w: number; h: number; margin: number }) {
  const s = Math.max(w, layout.totalH);
  const pad = s * 0.12, fs = s * 0.022, sw = s * 0.0015;
  const H = layout.totalH;
  return (
    <svg viewBox={`${-pad} ${-pad} ${w + pad * 2} ${H + pad * 2}`} className="mx-auto h-[calc(100vh-130px)] min-h-[400px] w-full">
      <defs>
        <marker id="ar" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="fill-dim" />
        </marker>
      </defs>
      <path d={polyToPath(layout.outer) + layout.cuts.map(polyToPath).join("")} fillRule="evenodd" className="fill-sheet" />
      <path d={polyToPath(layout.outer)} fill="none" className="stroke-foreground" strokeWidth={sw * 1.5} />
      <path d={layout.cuts.map(polyToPath).join("")} fill="none" className="stroke-primary" strokeWidth={sw} />
      {margin > 0 && <path d={polyToPath(layout.inner)} fill="none" className="stroke-dim" strokeWidth={sw} strokeDasharray={`${s * 0.01} ${s * 0.006}`} />}
      <g className="fill-dim stroke-dim font-mono" fontSize={fs} strokeWidth={sw}>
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
