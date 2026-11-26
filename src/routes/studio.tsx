import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { polyToPath, sendStudioToMain, toDXF, toSVG, type Poly, type Pt } from "@/lib/cad";

export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: [
      { title: "Atelier DAO & Dessin — LaserMetal Pro" },
      { name: "description", content: "Modélisez, éditez les nœuds, décalquez une photo et envoyez vers la tôle." },
    ],
  }),
  component: StudioPage,
});

type Tool = "select" | "node" | "curve" | "polyline" | "rect" | "circle" | "polygon" | "text";

type Shape = {
  id: string;
  label: string;
  pts: Poly;
  closed: boolean;
};

function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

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
      const t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-q0[0] + p2[0]) * t + (2 * q0[0] - 5 * p1[0] + 4 * p2[0] - q3[0]) * t2 + (-q0[0] + 3 * p1[0] - 3 * p2[0] + q3[0]) * t3),
        0.5 * (2 * p1[1] + (-q0[1] + p2[1]) * t + (2 * q0[1] - 5 * p1[1] + 4 * p2[1] - q3[1]) * t2 + (-q0[1] + 3 * p1[1] - 3 * p2[1] + q3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(ctrl[n - 1]!);
  return out;
}

function shapeCenter(pts: Poly): Pt {
  let sx = 0, sy = 0;
  for (const [x, y] of pts) { sx += x; sy += y; }
  return [sx / Math.max(1, pts.length), sy / Math.max(1, pts.length)];
}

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
  c.width = w; c.height = h;

  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#000"; ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2);

  if (stencilBridge) {
    ctx.fillStyle = "#fff";
    const bridgeW = Math.max(3, Math.round(fontSize * 0.045));
    const step = Math.round(fontSize * 0.52);
    for (let x = step; x < w; x += step) ctx.fillRect(x - bridgeW / 2, 0, bridgeW, h);
  }

  const img = ctx.getImageData(0, 0, w, h).data;
  const isBlack = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && img[(y * w + x) * 4]! < 128;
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
            const nx = cx0 + dirs[nd]![0]!, ny = cy0 + dirs[nd]![1]!;
            if (isBlack(nx, ny)) { cx0 = nx; cy0 = ny; dir = nd; found = true; break; }
          }
          if (!found) break;
          guard++;
        } while ((cx0 !== x || cy0 !== y) && guard < 15000);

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
  const navigate = useNavigate();

  // Tôle de travail (mm)
  const [sheetW, setSheetW] = useState(900);
  const [sheetH, setSheetH] = useState(2100);
  const [margin, setMargin] = useState(30);

  // Vue & Zoom (Pan / Zoom comme Illustrator)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Pt>([0, 0]);
  const [isPanning, setIsPanning] = useState(false);
  const panOrigin = useRef<Pt>([0, 0]);

  // Calque photo modèle (décalque)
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
  const [history, setHistory] = useState<Shape[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragNodeIdx, setDragNodeIdx] = useState<number | null>(null);
  const [moveShapeStart, setMoveShapeStart] = useState<Pt | null>(null);

  const [draftPts, setDraftPts] = useState<Poly>([]);
  const [cursorPt, setCursorPt] = useState<Pt | null>(null);
  const [dragStart, setDragStart] = useState<Pt | null>(null);

  // Paramètres avancés (Polygone, Texte, Transformation, Rosace)
  const [polySides, setPolySides] = useState(6);
  const [textInput, setTextInput] = useState("AHT DESIGN");
  const [textSize, setTextSize] = useState(90);
  const [stencilMode, setStencilMode] = useState(true);
  const [radialCount, setRadialCount] = useState(8);
  const [rotStep, setRotStep] = useState(15);
  const [scaleStep, setScaleStep] = useState(110);

  const svgRef = useRef<SVGSVGElement | null>(null);

  function commitShapes(updater: (prev: Shape[]) => Shape[]) {
    setShapes((prev) => {
      setHistory((h) => [...h.slice(-25), prev]);
      return updater(prev);
    });
  }

  function undo() {
    setHistory((h) => {
      if (h.length === 0) return h;
      const last = h[h.length - 1]!;
      setShapes(last);
      return h.slice(0, -1);
    });
  }

  // Raccourcis clavier style Illustrator (V, A, P, R, C, T, Suppr, Ctrl+Z, Ctrl+D)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "Escape") {
        setDraftPts([]); setDragStart(null); setDragNodeIdx(null); setMoveShapeStart(null);
      } else if (e.key === "Enter" && draftPts.length > 1) {
        finishFreehand(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault(); undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedId) {
        e.preventDefault(); duplicateSelected();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        commitShapes((p) => p.filter((x) => x.id !== selectedId));
        setSelectedId(null);
      } else if (e.key.toLowerCase() === "v") setTool("select");
      else if (e.key.toLowerCase() === "a") setTool("node");
      else if (e.key.toLowerCase() === "p") setTool("curve");
      else if (e.key.toLowerCase() === "r") setTool("rect");
      else if (e.key.toLowerCase() === "c") setTool("circle");
      else if (e.key.toLowerCase() === "t") setTool("text");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draftPts, tool, selectedId]);

  function onUploadRef(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRefImg(reader.result as string);
    reader.readAsDataURL(file);
  }

  function toBoardCoords(clientX: number, clientY: number, applySnap = true): Pt {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const res = pt.matrixTransform(ctm.inverse());
    let x = res.x, y = res.y;
    if (applySnap && snapGrid && gridStep > 0) {
      x = Math.round(x / gridStep) * gridStep;
      y = Math.round(y / gridStep) * gridStep;
    }
    return [x, y];
  }

  function addShape(label: string, pts: Poly, closed = true) {
    if (pts.length < 2) return;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    commitShapes((prev) => [...prev, { id, label, pts, closed }]);
    setSelectedId(id);
  }

  function finishFreehand(closeShape: boolean) {
    if (draftPts.length < 2) { setDraftPts([]); return; }
    const finalPts = tool === "curve" ? catmullRomSpline(draftPts, closeShape, 14) : draftPts;
    addShape(tool === "curve" ? "Courbe Bézier" : "Polyligne", finalPts, closeShape);
    setDraftPts([]);
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    // Clic milieu ou Alt+clic pour déplacer la vue (Pan)
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      setIsPanning(true);
      panOrigin.current = [e.clientX - pan[0], e.clientY - pan[1]];
      return;
    }
    if (e.button !== 0) return;
    const pt = toBoardCoords(e.clientX, e.clientY);

    if (tool === "select") {
      setMoveShapeStart(pt);
      return;
    }
    if (tool === "node") return;

    if (tool === "polyline" || tool === "curve") {
      if (draftPts.length >= 3) {
        const first = draftPts[0]!;
        if (Math.hypot(pt[0] - first[0], pt[1] - first[1]) < Math.max(12, gridStep * 1.2)) {
          finishFreehand(true);
          return;
        }
      }
      setDraftPts((prev) => [...prev, pt]);
    } else if (tool === "rect" || tool === "circle" || tool === "polygon") {
      setDragStart(pt);
    } else if (tool === "text") {
      const polys = textToPolys(textInput, pt[0], pt[1], textSize, stencilMode);
      polys.forEach((p, idx) => addShape(`Texte (${textInput}) #${idx + 1}`, p, true));
    }
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (isPanning) {
      setPan([e.clientX - panOrigin.current[0], e.clientY - panOrigin.current[1]]);
      return;
    }
    const pt = toBoardCoords(e.clientX, e.clientY);
    setCursorPt(pt);

    // Déplacement d'un sommet individuel (Outil Nœuds / Flèche blanche)
    if (tool === "node" && selectedId && dragNodeIdx !== null) {
      setShapes((prev) =>
        prev.map((s) =>
          s.id === selectedId
            ? { ...s, pts: s.pts.map((p, i) => (i === dragNodeIdx ? pt : p)) }
            : s,
        ),
      );
      return;
    }

    // Déplacement de toute la forme sélectionnée (Outil Sélection / Flèche noire)
    if (tool === "select" && selectedId && moveShapeStart) {
      const dx = pt[0] - moveShapeStart[0];
      const dy = pt[1] - moveShapeStart[1];
      if (dx !== 0 || dy !== 0) {
        setShapes((prev) =>
          prev.map((s) =>
            s.id === selectedId
              ? { ...s, pts: s.pts.map(([x, y]) => [x + dx, y + dy]) }
              : s,
          ),
        );
        setMoveShapeStart(pt);
      }
    }
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (isPanning) { setIsPanning(false); return; }
    if (dragNodeIdx !== null) { setDragNodeIdx(null); return; }
    if (moveShapeStart) { setMoveShapeStart(null); return; }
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
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push([x0 + Math.cos(a) * r, y0 + Math.sin(a) * r]);
      }
      addShape("Cercle", pts, true);
    } else if (tool === "polygon") {
      const r = Math.hypot(x1 - x0, y1 - y0);
      const startA = Math.atan2(y1 - y0, x1 - x0);
      const pts: Poly = [];
      for (let i = 0; i < polySides; i++) {
        const a = startA + (i / polySides) * Math.PI * 2;
        pts.push([x0 + Math.cos(a) * r, y0 + Math.sin(a) * r]);
      }
      addShape(`Polygone (${polySides} côtés)`, pts, true);
    }
  }

  /** Transformations sur l'objet sélectionné (Rotation, Échelle, Duplication, Rosace). */
  function transformSelected(fn: (pt: Pt, center: Pt) => Pt) {
    if (!selectedId) return;
    commitShapes((prev) =>
      prev.map((s) => {
        if (s.id !== selectedId) return s;
        const c = shapeCenter(s.pts);
        return { ...s, pts: s.pts.map((p) => fn(p, c)) };
      }),
    );
  }

  function rotateSelected(deg: number) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    transformSelected(([x, y], [cx, cy]) => [
      cx + (x - cx) * cos - (y - cy) * sin,
      cy + (x - cx) * sin + (y - cy) * cos,
    ]);
  }

  function scaleSelected(pct: number) {
    const k = pct / 100;
    transformSelected(([x, y], [cx, cy]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  }

  function duplicateSelected() {
    const sel = shapes.find((s) => s.id === selectedId);
    if (!sel) return;
    addShape(`${sel.label} (copie)`, sel.pts.map(([x, y]) => [x + 20, y + 20]), sel.closed);
  }

  function duplicateRadial() {
    const sel = shapes.find((s) => s.id === selectedId);
    if (!sel || radialCount < 2) return;
    const cx = sheetW / 2, cy = sheetH / 2;
    const clones: Shape[] = [];
    for (let k = 1; k < radialCount; k++) {
      const a = (k / radialCount) * Math.PI * 2;
      const cos = Math.cos(a), sin = Math.sin(a);
      clones.push({
        id: `${Date.now()}_r${k}`,
        label: `${sel.label} (Rosace ${k + 1})`,
        pts: sel.pts.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos]),
        closed: sel.closed,
      });
    }
    commitShapes((prev) => [...prev, ...clones]);
  }

  /** Tous les tracés finaux incluant les miroirs temps réel. */
  const allCuts = useMemo(() => {
    const out: Poly[] = [];
    for (const s of shapes) {
      out.push(s.pts);
      if (mirrorH) out.push(s.pts.map(([x, y]) => [sheetW - x, y]));
      if (mirrorV) out.push(s.pts.map(([x, y]) => [x, sheetH - y]));
      if (mirrorH && mirrorV) out.push(s.pts.map(([x, y]) => [sheetW - x, sheetH - y]));
    }
    return out;
  }, [shapes, mirrorH, mirrorV, sheetW, sheetH]);

  /** Envoie directement le dessin vers la page principale (/) pour mosaïque, escalier, poids et DXF. */
  function exportToMainSheet() {
    if (allCuts.length === 0) return;
    sendStudioToMain(allCuts, sheetW, sheetH);
    navigate({ to: "/" });
  }

  const outerRect: Poly = [[0, 0], [sheetW, 0], [sheetW, sheetH], [0, sheetH]];
  const selectedShape = shapes.find((s) => s.id === selectedId);

  const vw = (sheetW * 1.16) / zoom;
  const vh = (sheetH * 1.1) / zoom;
  const vx = -sheetW * 0.08 + (sheetW * 1.16 - vw) / 2 - pan[0] * (vw / 800);
  const vy = -sheetH * 0.05 + (sheetH * 1.1 - vh) / 2 - pan[1] * (vh / 800);

  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="h-3 w-3 rotate-45 bg-primary" />
          <h1 className="text-lg font-extrabold tracking-tight">LaserMetal <span className="text-primary">Atelier DAO</span></h1>
          <Link to="/" className="btn-ghost text-xs">← Page principale</Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost text-xs" disabled={history.length === 0} onClick={undo}>Annuler (Ctrl+Z)</button>
          <button className="btn-ghost text-xs" disabled={shapes.length === 0} onClick={() => { commitShapes(() => []); setSelectedId(null); }}>Vider</button>
          <button className="btn-ghost text-xs" disabled={allCuts.length === 0} onClick={() => download(`atelier_${sheetW}x${sheetH}.svg`, toSVG(outerRect, allCuts, sheetW, sheetH), "image/svg+xml")}>Export SVG</button>
          <button className="btn-ghost text-xs" disabled={allCuts.length === 0} onClick={() => download(`atelier_${sheetW}x${sheetH}.dxf`, toDXF(outerRect, allCuts, sheetH), "application/dxf")}>DXF Direct</button>
          <button className="btn-primary text-xs" disabled={allCuts.length === 0} onClick={exportToMainSheet}>
            Envoyer vers la tôle principale →
          </button>
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[370px_1fr]">
        <aside className="space-y-4 overflow-y-auto border-r border-border bg-sidebar p-4 lg:max-h-[calc(100vh-57px)]">
          {/* 1. Outils vectoriels type Illustrator */}
          <section className="panel">
            <div className="step"><span className="step-n">1</span>Outils Vectoriels (Raccourcis)</div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                ["select", "Sélection / Déplacer (V)"],
                ["node", "Éditer les points (A)"],
                ["curve", "Plume / Courbe lisse (P)"],
                ["polyline", "Segments / Polyligne"],
                ["rect", "Rectangle (R)"],
                ["circle", "Cercle (C)"],
                ["polygon", "Polygone / Étoile"],
                ["text", "Texte Pochoir (T)"],
              ] as [Tool, string][]).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => { setTool(id); setDraftPts([]); setDragStart(null); }}
                  className={`rounded border px-2 py-2 text-left text-xs font-medium transition ${tool === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-secondary hover:bg-secondary/80"}`}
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

            {tool === "polygon" && (
              <div className="mt-2 flex items-center justify-between rounded bg-secondary/60 p-2 text-xs">
                <span>Nombre de côtés (3 à 16) :</span>
                <input type="number" min={3} max={16} value={polySides} onChange={(e) => setPolySides(Math.max(3, Math.min(16, +e.target.value)))} className="field w-20" />
              </div>
            )}

            {tool === "text" && (
              <div className="mt-2 space-y-2 rounded bg-secondary/60 p-2.5 text-xs">
                <div>
                  <span className="label">Texte (cliquez sur la tôle pour poser)</span>
                  <input className="field" value={textInput} onChange={(e) => setTextInput(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="label">Taille (mm)</span>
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

          {/* 2. Transformations & Propriétés de l'objet sélectionné */}
          {selectedShape && (
            <section className="panel border-primary/40">
              <div className="step"><span className="step-n">★</span>Édition : {selectedShape.label}</div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button className="btn-ghost" onClick={duplicateSelected}>Dupliquer (Ctrl+D)</button>
                <button className="btn-ghost text-destructive" onClick={() => { commitShapes((p) => p.filter((x) => x.id !== selectedId)); setSelectedId(null); }}>Supprimer (Suppr)</button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div className="flex gap-1">
                  <input type="number" value={rotStep} onChange={(e) => setRotStep(+e.target.value)} className="field w-14" />
                  <button className="btn-ghost flex-1 px-1" onClick={() => rotateSelected(rotStep)}>Pivoter °</button>
                </div>
                <div className="flex gap-1">
                  <input type="number" value={scaleStep} onChange={(e) => setScaleStep(+e.target.value)} className="field w-16" />
                  <button className="btn-ghost flex-1 px-1" onClick={() => scaleSelected(scaleStep)}>Échelle %</button>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Rosace ×</span>
                <input type="number" min={2} max={36} value={radialCount} onChange={(e) => setRadialCount(Math.max(2, +e.target.value))} className="field w-16" />
                <button className="btn-primary flex-1 text-xs" onClick={duplicateRadial}>Répéter en cercle</button>
              </div>
            </section>
          )}

          {/* 3. Calque photo modèle (Décalque) */}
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

          {/* 4. Dimensions tôle & Calques */}
          <section className="panel">
            <div className="step"><span className="step-n">3</span>Planche de travail & Calques</div>
            <div className="grid grid-cols-3 gap-2">
              <div><span className="label">Largeur</span><input className="field" type="number" min={100} value={sheetW} onChange={(e) => setSheetW(Math.max(50, +e.target.value))} /></div>
              <div><span className="label">Hauteur</span><input className="field" type="number" min={100} value={sheetH} onChange={(e) => setSheetH(Math.max(50, +e.target.value))} /></div>
              <div><span className="label">Marge</span><input className="field" type="number" min={0} value={margin} onChange={(e) => setMargin(Math.max(0, +e.target.value))} /></div>
            </div>

            {shapes.length > 0 && (
              <div className="mt-3 max-h-40 space-y-1 overflow-y-auto text-xs">
                <span className="label">Calques ({shapes.length}) :</span>
                {shapes.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`flex cursor-pointer items-center justify-between rounded px-2 py-1 ${selectedId === s.id ? "bg-primary/20 text-primary font-semibold" : "bg-secondary/50"}`}
                  >
                    <span className="truncate">{s.label} ({s.pts.length} pts)</span>
                    <button
                      onClick={(e) => { e.stopPropagation(); commitShapes((p) => p.filter((x) => x.id !== s.id)); }}
                      className="ml-2 text-destructive hover:underline"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Zone de dessin interactive avec Zoom & Pan */}
        <main className="blueprint relative flex flex-col p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
            <span>Tôle : {sheetW} × {sheetH} mm · Contours : {allCuts.length} · Zoom : {Math.round(zoom * 100)}%</span>
            <div className="flex items-center gap-1.5">
              <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.25).toFixed(2)))}>-</button>
              <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => { setZoom(1); setPan([0, 0]); }}>100%</button>
              <button className="btn-ghost px-2 py-0.5 text-xs" onClick={() => setZoom((z) => Math.min(6, +(z + 0.25).toFixed(2)))}>+</button>
              {cursorPt && <span className="ml-2">X:{cursorPt[0].toFixed(0)} Y:{cursorPt[1].toFixed(0)} mm</span>}
            </div>
          </div>

          <svg
            ref={svgRef}
            viewBox={`${vx} ${vy} ${vw} ${vh}`}
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(0.3, Math.min(6, +(z + (e.deltaY < 0 ? 0.15 : -0.15)).toFixed(2))));
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="mx-auto h-[calc(100vh-130px)] min-h-[450px] w-full cursor-crosshair select-none touch-none"
          >
            <rect x={0} y={0} width={sheetW} height={sheetH} className="fill-sheet stroke-foreground" strokeWidth={3 / zoom} />

            {refImg && (
              <g transform={`translate(${sheetW / 2 + refX}, ${sheetH / 2 + refY}) rotate(${refRot}) scale(${refScale / 100})`}>
                <image href={refImg} x={-sheetW / 2} y={-sheetH / 2} width={sheetW} height={sheetH} opacity={refOpacity} preserveAspectRatio="xMidYMid meet" />
              </g>
            )}

            {margin > 0 && (
              <rect x={margin} y={margin} width={Math.max(0, sheetW - 2 * margin)} height={Math.max(0, sheetH - 2 * margin)} fill="none" className="stroke-dim" strokeWidth={1.5 / zoom} strokeDasharray="12 8" />
            )}

            {mirrorH && <line x1={sheetW / 2} y1={0} x2={sheetW / 2} y2={sheetH} stroke="#38bdf8" strokeWidth={1.5 / zoom} strokeDasharray="16 8" />}
            {mirrorV && <line x1={0} y1={sheetH / 2} x2={sheetW} y2={sheetH / 2} stroke="#38bdf8" strokeWidth={1.5 / zoom} strokeDasharray="16 8" />}

            {/* Copies miroirs */}
            {allCuts.map((poly, idx) => (
              <path key={idx} d={polyToPath(poly)} fill="rgba(249,115,22,0.10)" className="stroke-primary" strokeWidth={2 / zoom} />
            ))}

            {/* Formes maîtresses cliquables pour sélection / édition */}
            {shapes.map((s) => {
              const isSel = s.id === selectedId;
              return (
                <g key={s.id} onPointerDown={(e) => {
                  if (tool === "select" || tool === "node") {
                    e.stopPropagation();
                    setSelectedId(s.id);
                    if (tool === "select") setMoveShapeStart(toBoardCoords(e.clientX, e.clientY));
                  }
                }}>
                  <path
                    d={polyToPath(s.pts)}
                    fill={isSel ? "rgba(56,189,248,0.18)" : "transparent"}
                    stroke={isSel ? "#38bdf8" : "transparent"}
                    strokeWidth={(isSel ? 3 : 8) / zoom}
                    className={tool === "select" || tool === "node" ? "cursor-move" : ""}
                  />
                  {/* Poignées de nœuds (Outil Flèche blanche / A) */}
                  {isSel && tool === "node" && s.pts.map(([nx, ny], idx) => (
                    <rect
                      key={idx}
                      x={nx - 5 / zoom}
                      y={ny - 5 / zoom}
                      width={10 / zoom}
                      height={10 / zoom}
                      fill="#fff"
                      stroke="#0284c7"
                      strokeWidth={2 / zoom}
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setDragNodeIdx(idx);
                      }}
                    />
                  ))}
                </g>
              );
            })}

            {/* Tracé en cours */}
            {draftPts.length > 0 && (
              <g>
                <polyline
                  points={[...draftPts, ...(cursorPt ? [cursorPt] : [])].map(([x, y]) => `${x},${y}`).join(" ")}
                  fill="none"
                  stroke="#22c55e"
                  strokeWidth={2.5 / zoom}
                />
                {draftPts.map(([x, y], idx) => (
                  <circle key={idx} cx={x} cy={y} r={(idx === 0 ? 8 : 5) / zoom} fill={idx === 0 ? "#ef4444" : "#22c55e"} />
                ))}
              </g>
            )}

            {/* Aperçu forme en cours de glisser */}
            {dragStart && cursorPt && (
              <g stroke="#22c55e" strokeWidth={2 / zoom} fill="none" strokeDasharray="8 6">
                {tool === "rect" && (
                  <rect x={Math.min(dragStart[0], cursorPt[0])} y={Math.min(dragStart[1], cursorPt[1])} width={Math.abs(cursorPt[0] - dragStart[0])} height={Math.abs(cursorPt[1] - dragStart[1])} />
                )}
                {tool === "circle" && (
                  <circle cx={dragStart[0]} cy={dragStart[1]} r={Math.hypot(cursorPt[0] - dragStart[0], cursorPt[1] - dragStart[1])} />
                )}
                {tool === "polygon" && (() => {
                  const r = Math.hypot(cursorPt[0] - dragStart[0], cursorPt[1] - dragStart[1]);
                  const startA = Math.atan2(cursorPt[1] - dragStart[1], cursorPt[0] - dragStart[0]);
                  const pts = Array.from({ length: polySides }, (_, i) => {
                    const a = startA + (i / polySides) * Math.PI * 2;
                    return `${dragStart[0] + Math.cos(a) * r},${dragStart[1] + Math.sin(a) * r}`;
                  }).join(" ");
                  return <polygon points={pts} />;
                })()}
              </g>
            )}
          </svg>
        </main>
      </div>
    </div>
  );
}
