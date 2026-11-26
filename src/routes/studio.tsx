import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { polyToPath, toDXF, toSVG, type Poly, type Pt } from "@/lib/cad";

export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: [
      { title: "Atelier DAO & Dessin — LaserMetal Pro" },
      { name: "description", content: "Modélisez, décalquez une photo et dessinez vos motifs vectoriels pour découpe laser." },
    ],
  }),
  component: StudioPage,
});

type Tool = "select" | "polyline" | "curve" | "rect" | "circle" | "diamond" | "text";

type Shape = {
  id: string;
  label: string;
  pts: Poly;
  closed: boolean;
};

function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Lissage de Catmull-Rom pour convertir des points de contrôle en courbe fluide. */
function catmullRomSpline(ctrl: Poly, closed: boolean, segments = 14): Poly {
  if (ctrl.length < 3) return ctrl;
  const out: Poly = [];
  const n = ctrl.length;
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = ctrl[(i - 1 + n) % n]!;
    const p1 = ctrl[i]!;
    const p2 = ctrl[(i + 1) % n]!;
    const p3 = ctrl[(i + 2) % n]!;
    const q0 = !closed && i === 0 ? p1 : p0;
    const q3 = !closed && i === n - 2 ? p2 : p3;
    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-q0[0] + p2[0]) * t +
          (2 * q0[0] - 5 * p1[0] + 4 * p2[0] - q3[0]) * t2 +
          (-q0[0] + 3 * p1[0] - 3 * p2[0] + q3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-q0[1] + p2[1]) * t +
          (2 * q0[1] - 5 * p1[1] + 4 * p2[1] - q3[1]) * t2 +
          (-q0[1] + 3 * p1[1] - 3 * p2[1] + q3[1]) * t3);
      out.push([x, y]);
    }
  }
  if (!closed) out.push(ctrl[n - 1]!);
  return out;
}

/** Convertit un texte en contours vectoriels (polygones) via échantillonnage haute précision. */
function textToPolys(text: string, cx: number, cy: number, sizeMm: number, stencilBridge: boolean): Poly[] {
  if (!text.trim()) return [];
  const c = document.createElement("canvas");
  const scale = 6;
  const fontSize = Math.max(40, Math.round(sizeMm * scale));
  const ctx = c.getContext("2d")!;
  ctx.font = `bold ${fontSize}px sans-serif`;
  const metrics = ctx.measureText(text);
  const w = Math.ceil(metrics.width + fontSize * 1.2);
  const h = Math.ceil(fontSize * 1.6);
  c.width = w;
  c.height = h;

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#000";
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2);

  // Ajout de ponts verticaux (pochoir) pour retenir l'intérieur des lettres (O, A, D, B, etc.)
  if (stencilBridge) {
    ctx.fillStyle = "#fff";
    const bridgeW = Math.max(3, Math.round(fontSize * 0.045));
    const step = Math.round(fontSize * 0.52);
    for (let x = step; x < w; x += step) {
      ctx.fillRect(x - bridgeW / 2, 0, bridgeW, h);
    }
  }

  // Détection des contours par Marching Squares simplifié sur grille régulière
  const img = ctx.getImageData(0, 0, w, h).data;
  const isBlack = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return img[(y * w + x) * 4]! < 128;
  };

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
          contour.push([cx + (cx0 - w / 2) / scale, cy + (cy0 - h / 2) / scale]);
          let found = false;
          for (let i = 0; i < 8; i++) {
            const nd = (dir + 6 + i) % 8;
            const nx = cx0 + dirs[nd]![0]!;
            const ny = cy0 + dirs[nd]![1]!;
            if (isBlack(nx, ny)) {
              cx0 = nx;
              cy0 = ny;
              dir = nd;
              found = true;
              break;
            }
          }
          if (!found) break;
          guard++;
        } while ((cx0 !== x || cy0 !== y) && guard < 15000);

        // Décimation douce pour alléger le DXF
        if (contour.length > 10) {
          const reduced: Poly = [];
          const stride = Math.max(1, Math.floor(contour.length / 180));
          for (let k = 0; k < contour.length; k += stride) reduced.push(contour[k]!);
          if (reduced.length > 3) polys.push(reduced);
        }
      }
    }
  }
  return polys;
}

function StudioPage() {
  // Dimensions de la tôle de travail (mm)
  const [sheetW, setSheetW] = useState(900);
  const [sheetH, setSheetH] = useState(2100);
  const [margin, setMargin] = useState(30);

  // Calque photo de référence (décalque)
  const [refImg, setRefImg] = useState<string | null>(null);
  const [refOpacity, setRefOpacity] = useState(0.45);
  const [refScale, setRefScale] = useState(100);
  const [refRot, setRefRot] = useState(0);
  const [refX, setRefX] = useState(0);
  const [refY, setRefY] = useState(0);

  // Outils & dessin
  const [tool, setTool] = useState<Tool>("curve");
  const [snapGrid, setSnapGrid] = useState(true);
  const [gridStep, setGridStep] = useState(10);
  const [mirrorH, setMirrorH] = useState(true);
  const [mirrorV, setMirrorV] = useState(false);

  const [shapes, setShapes] = useState<Shape[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftPts, setDraftPts] = useState<Poly>([]);
  const [cursorPt, setCursorPt] = useState<Pt | null>(null);
  const [dragStart, setDragStart] = useState<Pt | null>(null);

  // Paramètres Texte & Répétition
  const [textInput, setTextInput] = useState("AHT DESIGN");
  const [textSize, setTextSize] = useState(90);
  const [stencilMode, setStencilMode] = useState(true);
  const [radialCount, setRadialCount] = useState(8);

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Raccourcis clavier (Échap pour annuler le tracé en cours, Entrée pour valider, Ctrl+Z pour annuler)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDraftPts([]);
        setDragStart(null);
      } else if (e.key === "Enter" && draftPts.length > 1) {
        finishFreehand(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        setShapes((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draftPts, tool]);

  function onUploadRef(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRefImg(reader.result as string);
    reader.readAsDataURL(file);
  }

  function toBoardCoords(clientX: number, clientY: number): Pt {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const res = pt.matrixTransform(ctm.inverse());
    let x = Math.max(0, Math.min(sheetW, res.x));
    let y = Math.max(0, Math.min(sheetH, res.y));
    if (snapGrid && gridStep > 0) {
      x = Math.round(x / gridStep) * gridStep;
      y = Math.round(y / gridStep) * gridStep;
    }
    return [x, y];
  }

  function addShape(label: string, pts: Poly, closed = true) {
    if (pts.length < 2) return;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setShapes((prev) => [...prev, { id, label, pts, closed }]);
    setSelectedId(id);
  }

  function finishFreehand(closeShape: boolean) {
    if (draftPts.length < 2) {
      setDraftPts([]);
      return;
    }
    const finalPts = tool === "curve" ? catmullRomSpline(draftPts, closeShape, 14) : draftPts;
    addShape(tool === "curve" ? "Courbe lisse" : "Polyligne", finalPts, closeShape);
    setDraftPts([]);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    const pt = toBoardCoords(e.clientX, e.clientY);

    if (tool === "polyline" || tool === "curve") {
      // Si on clique près du premier point, on ferme automatiquement le polygone
      if (draftPts.length >= 3) {
        const first = draftPts[0]!;
        if (Math.hypot(pt[0] - first[0], pt[1] - first[1]) < Math.max(12, gridStep * 1.2)) {
          finishFreehand(true);
          return;
        }
      }
      setDraftPts((prev) => [...prev, pt]);
    } else if (tool === "rect" || tool === "circle" || tool === "diamond") {
      setDragStart(pt);
    } else if (tool === "text") {
      const polys = textToPolys(textInput, pt[0], pt[1], textSize, stencilMode);
      polys.forEach((p, idx) => addShape(`Texte (${textInput}) #${idx + 1}`, p, true));
    }
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    setCursorPt(toBoardCoords(e.clientX, e.clientY));
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (!dragStart) return;
    const end = toBoardCoords(e.clientX, e.clientY);
    const [x0, y0] = dragStart;
    const [x1, y1] = end;
    setDragStart(null);

    if (Math.hypot(x1 - x0, y1 - y0) < 4) return;

    if (tool === "rect") {
      addShape("Rectangle", [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true);
    } else if (tool === "circle") {
      const r = Math.hypot(x1 - x0, y1 - y0);
      const pts: Poly = [];
      const steps = 64;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push([x0 + Math.cos(a) * r, y0 + Math.sin(a) * r]);
      }
      addShape("Cercle", pts, true);
    } else if (tool === "diamond") {
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      addShape("Losange", [[mx, y0], [x1, my], [mx, y1], [x0, my]], true);
    }
  }

  /** Duplique l'élément sélectionné en rosace autour du centre de la tôle. */
  function duplicateRadial() {
    const sel = shapes.find((s) => s.id === selectedId);
    if (!sel || radialCount < 2) return;
    const cx = sheetW / 2;
    const cy = sheetH / 2;
    const clones: Shape[] = [];
    for (let k = 1; k < radialCount; k++) {
      const angle = (k / radialCount) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const rotPts: Poly = sel.pts.map(([x, y]) => {
        const dx = x - cx;
        const dy = y - cy;
        return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
      });
      clones.push({
        id: `${Date.now()}_r${k}`,
        label: `${sel.label} (Rosace ${k + 1})`,
        pts: rotPts,
        closed: sel.closed,
      });
    }
    setShapes((prev) => [...prev, ...clones]);
  }

  /** Génère tous les tracés finaux incluant les symétries actives. */
  const allCuts = useMemo(() => {
    const out: Poly[] = [];
    for (const s of shapes) {
      out.push(s.pts);
      if (mirrorH) {
        out.push(s.pts.map(([x, y]) => [sheetW - x, y]));
      }
      if (mirrorV) {
        out.push(s.pts.map(([x, y]) => [x, sheetH - y]));
      }
      if (mirrorH && mirrorV) {
        out.push(s.pts.map(([x, y]) => [sheetW - x, sheetH - y]));
      }
    }
    return out;
  }, [shapes, mirrorH, mirrorV, sheetW, sheetH]);

  const outerRect: Poly = [[0, 0], [sheetW, 0], [sheetW, sheetH], [0, sheetH]];
  const innerRect: Poly = [[margin, margin], [sheetW - margin, margin], [sheetW - margin, sheetH - margin], [margin, sheetH - margin]];

  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rotate-45 bg-primary" />
            <h1 className="text-lg font-extrabold tracking-tight">LaserMetal <span className="text-primary">Atelier DAO</span></h1>
          </div>
          <Link to="/" className="btn-ghost text-xs">← Retour Vectorisation Auto</Link>
        </div>

        <div className="flex items-center gap-2">
          <button className="btn-ghost text-xs" disabled={shapes.length === 0} onClick={() => setShapes((p) => p.slice(0, -1))}>Annuler (Ctrl+Z)</button>
          <button className="btn-ghost text-xs" disabled={shapes.length === 0} onClick={() => { setShapes([]); setSelectedId(null); }}>Tout effacer</button>
          <button className="btn-ghost" disabled={allCuts.length === 0} onClick={() => download(`atelier_${sheetW}x${sheetH}.svg`, toSVG(outerRect, allCuts, sheetW, sheetH), "image/svg+xml")}>Export SVG</button>
          <button className="btn-primary" disabled={allCuts.length === 0} onClick={() => download(`atelier_${sheetW}x${sheetH}.dxf`, toDXF(outerRect, allCuts, sheetH), "application/dxf")}>Export DXF 1:1</button>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[360px_1fr]">
        <aside className="space-y-4 overflow-y-auto border-r border-border bg-sidebar p-4 lg:max-h-[calc(100vh-57px)]">
          {/* 1. Outils de dessin */}
          <section className="panel">
            <div className="step"><span className="step-n">1</span>Outils de dessin CAO</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ["curve", "Courbe lisse"],
                ["polyline", "Polyligne"],
                ["rect", "Rectangle"],
                ["circle", "Cercle"],
                ["diamond", "Losange"],
                ["text", "Texte / Pochoir"],
              ] as [Tool, string][]).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => { setTool(id); setDraftPts([]); setDragStart(null); }}
                  className={`rounded border px-2 py-2 text-xs font-medium transition ${tool === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-secondary hover:bg-secondary/80"}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {(tool === "polyline" || tool === "curve") && draftPts.length > 0 && (
              <div className="mt-2 flex gap-2">
                <button className="btn-primary flex-1 text-xs" onClick={() => finishFreehand(true)}>Fermer la forme</button>
                <button className="btn-ghost flex-1 text-xs" onClick={() => finishFreehand(false)}>Terminer ouvert</button>
              </div>
            )}

            {tool === "text" && (
              <div className="mt-3 space-y-2 rounded bg-secondary/60 p-2.5 text-xs">
                <div>
                  <span className="label">Texte à découper (cliquez sur la tôle pour placer)</span>
                  <input className="field" value={textInput} onChange={(e) => setTextInput(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="label">Hauteur (mm)</span>
                    <input className="field" type="number" min={15} max={600} value={textSize} onChange={(e) => setTextSize(+e.target.value)} />
                  </div>
                  <label className="mt-5 flex cursor-pointer items-center gap-1.5">
                    <input type="checkbox" checked={stencilMode} onChange={(e) => setStencilMode(e.target.checked)} className="accent-primary" />
                    <span>Ponts pochoir</span>
                  </label>
                </div>
              </div>
            )}

            <div className="mt-3 space-y-1.5 rounded bg-secondary/60 p-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={mirrorH} onChange={(e) => setMirrorH(e.target.checked)} className="accent-primary" />
                <span>Miroir temps réel Gauche / Droite</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={mirrorV} onChange={(e) => setMirrorV(e.target.checked)} className="accent-primary" />
                <span>Miroir temps réel Haut / Bas</span>
              </label>
              <div className="flex items-center justify-between pt-1">
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={snapGrid} onChange={(e) => setSnapGrid(e.target.checked)} className="accent-primary" />
                  <span>Aimant grille (mm)</span>
                </label>
                <input type="number" min={1} max={100} value={gridStep} onChange={(e) => setGridStep(Math.max(1, +e.target.value))} className="w-16 rounded border border-border bg-background px-2 py-0.5 text-right font-mono" />
              </div>
            </div>
          </section>

          {/* 2. Calque photo modèle (Décalque) */}
          <section className="panel">
            <div className="step"><span className="step-n">2</span>Calque photo modèle (Décalque)</div>
            <label className="btn-ghost w-full cursor-pointer text-xs">
              {refImg ? "Changer l'image modèle" : "Importer une photo à décalquer"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onUploadRef(e.target.files?.[0])} />
            </label>
            {refImg && (
              <div className="mt-2 space-y-2 text-xs">
                <div>
                  <span className="label">Opacité : {Math.round(refOpacity * 100)}%</span>
                  <input type="range" min={0.1} max={1} step={0.05} value={refOpacity} onChange={(e) => setRefOpacity(+e.target.value)} className="w-full accent-primary" />
                </div>
                <div>
                  <span className="label">Zoom modèle : {refScale}%</span>
                  <input type="range" min={20} max={250} value={refScale} onChange={(e) => setRefScale(+e.target.value)} className="w-full accent-primary" />
                </div>
                <div>
                  <span className="label">Rotation : {refRot}°</span>
                  <input type="range" min={-45} max={45} step={0.5} value={refRot} onChange={(e) => setRefRot(+e.target.value)} className="w-full accent-primary" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><span className="label">Décalage X (mm)</span><input type="number" className="field" value={refX} onChange={(e) => setRefX(+e.target.value)} /></div>
                  <div><span className="label">Décalage Y (mm)</span><input type="number" className="field" value={refY} onChange={(e) => setRefY(+e.target.value)} /></div>
                </div>
                <button className="btn-ghost w-full text-xs text-destructive" onClick={() => setRefImg(null)}>Retirer la photo modèle</button>
              </div>
            )}
          </section>

          {/* 3. Dimensions tôle & Répétition */}
          <section className="panel">
            <div className="step"><span className="step-n">3</span>Tôle & Répétition Rosace</div>
            <div className="grid grid-cols-3 gap-2">
              <div><span className="label">Largeur</span><input className="field" type="number" min={100} value={sheetW} onChange={(e) => setSheetW(Math.max(50, +e.target.value))} /></div>
              <div><span className="label">Hauteur</span><input className="field" type="number" min={100} value={sheetH} onChange={(e) => setSheetH(Math.max(50, +e.target.value))} /></div>
              <div><span className="label">Marge</span><input className="field" type="number" min={0} value={margin} onChange={(e) => setMargin(Math.max(0, +e.target.value))} /></div>
            </div>

            {selectedId && (
              <div className="mt-3 rounded bg-secondary/60 p-2 text-xs">
                <span className="label">Répétition circulaire (Rosace) sur la sélection :</span>
                <div className="mt-1 flex gap-2">
                  <input type="number" min={2} max={36} value={radialCount} onChange={(e) => setRadialCount(Math.max(2, +e.target.value))} className="field w-20" />
                  <button className="btn-primary flex-1 text-xs" onClick={duplicateRadial}>Répéter ×{radialCount}</button>
                </div>
              </div>
            )}

            {shapes.length > 0 && (
              <div className="mt-3 max-h-36 space-y-1 overflow-y-auto text-xs">
                <span className="label">Objets tracés ({shapes.length}) :</span>
                {shapes.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`flex cursor-pointer items-center justify-between rounded px-2 py-1 ${selectedId === s.id ? "bg-primary/20 text-primary font-semibold" : "bg-secondary/50"}`}
                  >
                    <span className="truncate">{s.label}</span>
                    <button
                      onClick={(e) => { e.stopPropagation(); setShapes((p) => p.filter((x) => x.id !== s.id)); }}
                      className="ml-2 text-destructive hover:underline"
                    >
                      Suppr.
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Zone de dessin interactive */}
        <main className="blueprint relative flex flex-col p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
            <span>Tôle : {sheetW} × {sheetH} mm · Contours finaux : {allCuts.length}</span>
            {cursorPt && <span>Curseur : X = {cursorPt[0].toFixed(0)} mm · Y = {cursorPt[1].toFixed(0)} mm</span>}
          </div>

          <svg
            ref={svgRef}
            viewBox={`${-sheetW * 0.08} ${-sheetH * 0.05} ${sheetW * 1.16} ${sheetH * 1.1}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="mx-auto h-[calc(100vh-130px)] min-h-[450px] w-full cursor-crosshair select-none touch-none"
          >
            {/* Fond de tôle */}
            <rect x={0} y={0} width={sheetW} height={sheetH} className="fill-sheet stroke-foreground" strokeWidth={3} />

            {/* Image de référence (décalque) */}
            {refImg && (
              <g transform={`translate(${sheetW / 2 + refX}, ${sheetH / 2 + refY}) rotate(${refRot}) scale(${refScale / 100})`}>
                <image
                  href={refImg}
                  x={-sheetW / 2}
                  y={-sheetH / 2}
                  width={sheetW}
                  height={sheetH}
                  opacity={refOpacity}
                  preserveAspectRatio="xMidYMid meet"
                />
              </g>
            )}

            {/* Marge de soudure */}
            {margin > 0 && (
              <rect
                x={margin}
                y={margin}
                width={Math.max(0, sheetW - 2 * margin)}
                height={Math.max(0, sheetH - 2 * margin)}
                fill="none"
                className="stroke-dim"
                strokeWidth={1.5}
                strokeDasharray="12 8"
              />
            )}

            {/* Axes de symétrie */}
            {mirrorH && <line x1={sheetW / 2} y1={0} x2={sheetW / 2} y2={sheetH} stroke="#38bdf8" strokeWidth={1.5} strokeDasharray="16 8" />}
            {mirrorV && <line x1={0} y1={sheetH / 2} x2={sheetW} y2={sheetH / 2} stroke="#38bdf8" strokeWidth={1.5} strokeDasharray="16 8" />}

            {/* Tracés validés (avec symétries) */}
            {allCuts.map((poly, idx) => (
              <path key={idx} d={polyToPath(poly)} fill="rgba(249,115,22,0.12)" className="stroke-primary" strokeWidth={2.5} />
            ))}

            {/* Tracé en cours (Courbe ou Polyligne) */}
            {draftPts.length > 0 && (
              <g>
                <polyline
                  points={[...draftPts, ...(cursorPt ? [cursorPt] : [])].map(([x, y]) => `${x},${y}`).join(" ")}
                  fill="none"
                  stroke="#22c55e"
                  strokeWidth={2.5}
                />
                {draftPts.map(([x, y], idx) => (
                  <circle key={idx} cx={x} cy={y} r={idx === 0 ? 8 : 5} fill={idx === 0 ? "#ef4444" : "#22c55e"} />
                ))}
              </g>
            )}

            {/* Aperçu glisser-déposer (Rectangle / Cercle / Losange) */}
            {dragStart && cursorPt && (
              <g stroke="#22c55e" strokeWidth={2} fill="none" strokeDasharray="8 6">
                {tool === "rect" && (
                  <rect
                    x={Math.min(dragStart[0], cursorPt[0])}
                    y={Math.min(dragStart[1], cursorPt[1])}
                    width={Math.abs(cursorPt[0] - dragStart[0])}
                    height={Math.abs(cursorPt[1] - dragStart[1])}
                  />
                )}
                {tool === "circle" && (
                  <circle
                    cx={dragStart[0]}
                    cy={dragStart[1]}
                    r={Math.hypot(cursorPt[0] - dragStart[0], cursorPt[1] - dragStart[1])}
                  />
                )}
                {tool === "diamond" && (
                  <polygon
                    points={`${(dragStart[0] + cursorPt[0]) / 2},${dragStart[1]} ${cursorPt[0]},${(dragStart[1] + cursorPt[1]) / 2} ${(dragStart[0] + cursorPt[0]) / 2},${cursorPt[1]} ${dragStart[0]},${(dragStart[1] + cursorPt[1]) / 2}`}
                  />
                )}
              </g>
            )}
          </svg>
        </main>
      </div>
    </div>
  );
}

