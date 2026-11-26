import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reproduceMotif } from "@/lib/ai.functions";
import {
  PRESETS, THICKNESSES, computeLayout, polyToPath, sheetStats, toDXF, toSVG, tracedataToPolys, type Poly,
} from "@/lib/cad";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LaserMetal Pro — CAO découpe laser & plasma" },
      { name: "description", content: "Reproduisez un motif par IA, dimensionnez votre tôle en mm et exportez en DXF/SVG à l'échelle 1:1." },
      { property: "og:title", content: "LaserMetal Pro — CAO découpe laser & plasma" },
      { property: "og:description", content: "Motifs décoratifs en tôle : IA, dimensions exactes, poids acier et export DXF 1:1." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: App,
});

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src;
  });
}

async function fileToJpeg(file: File, max = 1600) {
  const img = await loadImage(URL.createObjectURL(file));
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.92);
}

function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function App() {
  const reproduce = useServerFn(reproduceMotif);
  const [source, setSource] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(128);
  const [symH, setSymH] = useState(true);
  const [symV, setSymV] = useState(false);
  const [trace, setTrace] = useState<{ polys: Poly[]; w: number; h: number } | null>(null);

  const [preset, setPreset] = useState("p1");
  const [w, setW] = useState(900);
  const [h, setH] = useState(2100);
  const [angle, setAngle] = useState(0);
  const [margin, setMargin] = useState(30);
  const [mode, setMode] = useState<"fit" | "tile">("fit");
  const [tileW, setTileW] = useState(300);
  const [thick, setThick] = useState<number>(2);

  const isStair = PRESETS.find((p) => p.id === preset)?.stair ?? false;
  const effAngle = isStair ? angle : 0;

  const layout = useMemo(
    () => computeLayout(trace?.polys ?? [], trace?.w ?? 0, trace?.h ?? 0, { w, h, margin, mode, tileW, angleDeg: effAngle }),
    [trace, w, h, margin, mode, tileW, effAngle],
  );
  const stats = sheetStats(w, h, thick);

  async function onFile(f?: File) {
    if (!f) return;
    setErr(null); setTrace(null); setDrawing(null);
    setSource(await fileToJpeg(f));
  }

  async function runAI() {
    if (!source) return;
    setBusy("Reproduction IA en cours…"); setErr(null);
    try {
      const r = await reproduce({ data: { data: source.split(",")[1]!, mimeType: "image/jpeg" } });
      if ("error" in r && r.error) setErr(r.error);
      else if ("image" in r && r.image) { setDrawing(r.image); setTrace(null); }
    } catch { setErr("Échec de la reproduction IA."); }
    setBusy(null);
  }

  async function vectorize() {
    const src = drawing ?? source;
    if (!src) return;
    setBusy("Vectorisation haute précision…");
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

      // Symétrie horizontale (Gauche -> Droite)
      if (symH) {
        const halfW = Math.floor(c.width / 2);
        ctx.save();
        ctx.translate(c.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(c, 0, 0, halfW, c.height, 0, 0, halfW, c.height);
        ctx.restore();
      }

      // Symétrie verticale (Haut -> Bas)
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
        const v = l < threshold ? 0 : 255;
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
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">CAO · découpe laser & plasma</span>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" disabled={!trace} onClick={() => download(`${name}.svg`, toSVG(layout.outer, layout.cuts, w, layout.totalH), "image/svg+xml")}>Export SVG</button>
          <button className="btn-primary" disabled={!trace} onClick={() => download(`${name}.dxf`, toDXF(layout.outer, layout.cuts, layout.totalH), "application/dxf")}>Export DXF 1:1</button>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[360px_1fr]">
        <aside className="space-y-4 overflow-y-auto border-r border-border bg-sidebar p-4 lg:max-h-[calc(100vh-57px)]">
          <section className="panel">
            <div className="step"><span className="step-n">1</span>Import & reproduction IA</div>
            <label className="btn-ghost w-full cursor-pointer">
              {source ? "Changer de photo / croquis" : "Importer une photo ou un croquis"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            {source && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <figure><img src={source} alt="Original" className="aspect-square w-full rounded border border-border object-contain" /><figcaption className="label mt-1">Original</figcaption></figure>
                <figure>
                  {drawing ? <img src={drawing} alt="Dessin IA" className="aspect-square w-full rounded border border-border bg-foreground object-contain" />
                    : <div className="grid aspect-square place-items-center rounded border border-dashed border-border text-center text-xs text-muted-foreground">Dessin IA</div>}
                  <figcaption className="label mt-1">Dessin N&B</figcaption>
                </figure>
              </div>
            )}
            <button className="btn-primary mt-3 w-full" disabled={!source || !!busy} onClick={runAI}>Redresser & nettoyer (IA Gemini)</button>
            <div className="mt-3">
              <span className="label">Seuil noir / blanc : {threshold}</span>
              <input type="range" min={20} max={235} value={threshold} onChange={(e) => setThreshold(+e.target.value)} className="w-full accent-primary" />
            </div>
            <div className="mt-3 flex flex-col gap-1.5 rounded bg-secondary/60 p-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={symH} onChange={(e) => setSymH(e.target.checked)} className="accent-primary" />
                <span>Symétrie parfaite Gauche / Droite</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={symV} onChange={(e) => setSymV(e.target.checked)} className="accent-primary" />
                <span>Symétrie parfaite Haut / Bas</span>
              </label>
            </div>
            <button className="btn-ghost mt-3 w-full" disabled={!source || !!busy} onClick={vectorize}>Vectoriser {drawing ? "le dessin IA" : "l'image"}</button>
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
          {!trace && <p className="pointer-events-none absolute inset-x-0 bottom-8 text-center text-sm text-muted-foreground">Importez un motif puis vectorisez-le pour le voir sur la tôle.</p>}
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
        <line x1={w} y1={H - layout.rise * 0 + 0} x2={w} y2={H + pad * 0.55} strokeDasharray="4 4" />
        <text x={w / 2} y={H + pad * 0.38} textAnchor="middle" stroke="none">{w} mm</text>
        <line x1={-pad * 0.45} y1={layout.rise} x2={-pad * 0.45} y2={layout.rise + h} markerStart="url(#ar)" markerEnd="url(#ar)" />
        <text x={-pad * 0.55} y={layout.rise + h / 2} textAnchor="middle" stroke="none" transform={`rotate(-90 ${-pad * 0.55} ${layout.rise + h / 2})`}>{h} mm</text>
        {margin > 0 && <text x={w - margin} y={layout.inner[1]![1] - fs * 0.4} textAnchor="end" stroke="none" fontSize={fs * 0.75}>cadre {margin} mm</text>}
      </g>
    </svg>
  );
}

