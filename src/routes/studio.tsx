import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { offsetPolygon, polyToPath, syncStudioLive, toDXF, toSVG, tracedataToPolys, type Poly, type Pt } from "@/lib/cad";

export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: [
      { title: "LaserMetal Illustrator Studio — CAO Vectorielle" },
      { name: "description", content: "Espace de dessin vectoriel complet inspiré d'Adobe Illustrator pour découpe laser." },
    ],
  }),
  component: IllustratorClone,
});

type Tool =
  | "select"      // V - Sélection (Flèche noire)
  | "node"        // A - Sélection directe (Flèche blanche)
  | "pen"         // P - Plume Bézier
  | "pencil"      // N - Crayon
  | "rect"        // M - Rectangle
  | "ellipse"     // L - Ellipse
  | "line"        // \ - Trait / Segment
  | "text"        // T - Texte
  | "rotate"      // R - Rotation
  | "scale"       // S - Mise à l'échelle
  | "eyedropper"  // I - Pipette (copie style/taille)
  | "artboard"    // Shift+O - Plan de travail
  | "hand"        // H - Main
  | "zoom";       // Z - Zoom

type Anchor = { x: number; y: number; inX: number; inY: number; outX: number; outY: number };

type Shape = {
  id: string;
  name: string;
  pts: Poly;
  closed: boolean;
  fill: boolean;
  stroke: boolean;
  visible: boolean;
  locked: boolean;
};

type BBox = { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number; cx: number; cy: number };

function getBBox(pts: Poly): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0, cx: 0, cy: 0 };
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function anchorsToPoly(anchors: Anchor[], closed: boolean, steps = 18): Poly {
  if (anchors.length < 2) return anchors.map((a) => [a.x, a.y]);
  const out: Poly = [];
  const count = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < count; i++) {
    const a0 = anchors[i]!, a1 = anchors[(i + 1) % anchors.length]!;
    const isLine = Math.hypot(a0.outX - a0.x, a0.outY - a0.y) < 0.05 && Math.hypot(a1.inX - a1.x, a1.inY - a1.y) < 0.05;
    if (isLine) {
      if (i === 0) out.push([a0.x, a0.y]);
      out.push([a1.x, a1.y]);
    } else {
      for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
        const t = s / steps, u = 1 - t;
        out.push([
          u * u * u * a0.x + 3 * u * u * t * a0.outX + 3 * u * t * t * a1.inX + t * t * t * a1.x,
          u * u * u * a0.y + 3 * u * u * t * a0.outY + 3 * u * t * t * a1.inY + t * t * t * a1.y,
        ]);
      }
    }
  }
  return out;
}

function simplifyPoly(pts: Poly, eps: number): Poly {
  if (pts.length < 3) return pts;
  let dmax = 0, idx = 0;
  const [x1, y1] = pts[0]!, [x2, y2] = pts[pts.length - 1]!;
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]!;
    const d = Math.abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / len;
    if (d > dmax) { idx = i; dmax = d; }
  }
  if (dmax > eps) {
    const r1 = simplifyPoly(pts.slice(0, idx + 1), eps);
    const r2 = simplifyPoly(pts.slice(idx), eps);
    return [...r1.slice(0, -1), ...r2];
  }
  return [pts[0]!, pts[pts.length - 1]!];
}

function textToPolys(text: string, cx: number, cy: number, sizeMm: number, stencil: boolean): Poly[] {
  if (!text.trim()) return [];
  const c = document.createElement("canvas");
  const scale = 6, fontSize = Math.max(40, Math.round(sizeMm * scale));
  const ctx = c.getContext("2d")!;
  ctx.font = `bold ${fontSize}px sans-serif`;
  const m = ctx.measureText(text);
  const w = Math.ceil(m.width + fontSize * 1.2), h = Math.ceil(fontSize * 1.6);
  c.width = w; c.height = h;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#000"; ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2);

  if (stencil) {
    ctx.fillStyle = "#fff";
    const bw = Math.max(3, Math.round(fontSize * 0.045)), step = Math.round(fontSize * 0.52);
    for (let x = step; x < w; x += step) ctx.fillRect(x - bw / 2, 0, bw, h);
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

function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function IllustratorClone() {
  const navigate = useNavigate();

  // Plan de travail (Document en Millimètres)
  const [sheetW, setSheetW] = useState(900);
  const [sheetH, setSheetH] = useState(2100);
  const [margin, setMargin] = useState(30);

  // Vue, Règles, Grilles & Magnétisme (Panneau Propriétés Illustrator)
  const [zoom, setZoom] = useState(0.35);
  const [pan, setPan] = useState<Pt>([0, 0]);
  const [isPanning, setIsPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const panOrigin = useRef<Pt>([0, 0]);

  const [showRulers, setShowRulers] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [snapGrid, setSnapGrid] = useState(true);
  const [gridStep, setGridStep] = useState(10);
  const [keyIncrement, setKeyIncrement] = useState(1);

  // Onglets panneau de droite (Propriétés / Calques / Bibliothèques)
  const [rightTab, setRightTab] = useState<"props" | "layers" | "library">("props");
  const [activeMenu, setActiveMenu] = useState<string | null>(null);

  // Calque Image & Vectorisation dynamique
  const [refImg, setRefImg] = useState<string | null>(null);
  const [refOpacity, setRefOpacity] = useState(0.5);
  const [refScale, setRefScale] = useState(100);
  const [refRot, setRefRot] = useState(0);
  const [refX, setRefX] = useState(0);
  const [refY, setRefY] = useState(0);
  const [traceThresh, setTraceThresh] = useState(128);
  const [traceInvert, setTraceInvert] = useState(false);

  // Outils & Symétrie
  const [tool, setTool] = useState<Tool>("select");
  const [mirrorH, setMirrorH] = useState(true);
  const [mirrorV, setMirrorV] = useState(false);
  const [fillActive, setFillActive] = useState(false);
  const [strokeActive, setStrokeActive] = useState(true);

  // Objets & Historique
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [history, setHistory] = useState<Shape[][]>([]);
  const [redoStack, setRedoStack] = useState<Shape[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState<number | null>(null);

  // Transformations interactives
  const [transformMode, setTransformMode] = useState<
    | null
    | { type: "move"; startPt: Pt; origPts: Poly }
    | { type: "scale"; handle: string; origBox: BBox; origPts: Poly }
    | { type: "rotate"; center: Pt; startAngle: number; origPts: Poly }
    | { type: "node"; nodeIdx: number }
  >(null);

  const [penAnchors, setPenAnchors] = useState<Anchor[]>([]);
  const [draggingHandle, setDraggingHandle] = useState(false);
  const [pencilPts, setPencilPts] = useState<Poly>([]);
  const [dragShapeStart, setDragShapeStart] = useState<Pt | null>(null);
  const [cursorPt, setCursorPt] = useState<Pt | null>(null);

  // Paramètres outils
  const [polySides, setPolySides] = useState(6);
  const [starMode, setStarMode] = useState(false);
  const [textInput, setTextInput] = useState("AHT DESIGN");
  const [textSize, setTextSize] = useState(90);
  const [stencilMode, setStencilMode] = useState(true);
  const [offsetMm, setOffsetMm] = useState(10);
  const [radialCount, setRadialCount] = useState(8);

  const svgRef = useRef<SVGSVGElement | null>(null);

  function commitShapes(updater: (prev: Shape[]) => Shape[]) {
    setShapes((prev) => {
      setHistory((h) => [...h.slice(-30), prev]);
      setRedoStack([]);
      return updater(prev);
    });
  }

  function undo() {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1]!;
      setRedoStack((r) => [...r, shapes]);
      setShapes(prev);
      return h.slice(0, -1);
    });
  }

  function redo() {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1]!;
      setHistory((h) => [...h, shapes]);
      setShapes(next);
      return r.slice(0, -1);
    });
  }

  // Calcul des tracés finaux avec miroirs
  const allCuts = useMemo(() => {
    const out: Poly[] = [];
    for (const s of shapes) {
      if (!s.visible) continue;
      out.push(s.pts);
      if (mirrorH) out.push(s.pts.map(([x, y]) => [sheetW - x, y]));
      if (mirrorV) out.push(s.pts.map(([x, y]) => [x, sheetH - y]));
      if (mirrorH && mirrorV) out.push(s.pts.map(([x, y]) => [sheetW - x, sheetH - y]));
    }
    return out;
  }, [shapes, mirrorH, mirrorV, sheetW, sheetH]);

  // SYNCHRONISATION AUTOMATIQUE EN TEMPS RÉEL VERS LA PAGE PRINCIPALE
  useEffect(() => {
    syncStudioLive(allCuts, sheetW, sheetH);
  }, [allCuts, sheetW, sheetH]);

  // Raccourcis clavier Adobe Illustrator (Flèches directionnelles avec Incrément clavier, V, A, P, N, M, L, T, R, S, H, Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.code === "Space") { e.preventDefault(); setSpaceDown(true); return; }

      // Déplacement au clavier par incrément exact (comme "Incrément clavier" dans Illustrator)
      if (selectedId && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? keyIncrement * 10 : keyIncrement;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        commitShapes((prev) =>
          prev.map((s) => (s.id === selectedId ? { ...s, pts: s.pts.map(([x, y]) => [x + dx, y + dy]) } : s)),
        );
        return;
      }

      if (e.key === "Escape") {
        setPenAnchors([]); setPencilPts([]); setDragShapeStart(null); setTransformMode(null); setActiveMenu(null);
      } else if (e.key === "Enter" && penAnchors.length > 1) {
        finishPen(false);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault(); redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault(); undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selectedId) {
        e.preventDefault(); duplicateSelected();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (tool === "node" && selectedId && selectedNodeIdx !== null) {
          commitShapes((prev) =>
            prev.map((s) =>
              s.id === selectedId && s.pts.length > 3 ? { ...s, pts: s.pts.filter((_, i) => i !== selectedNodeIdx) } : s,
            ),
          );
          setSelectedNodeIdx(null);
        } else if (selectedId) {
          commitShapes((p) => p.filter((x) => x.id !== selectedId));
          setSelectedId(null);
        }
      } else if (e.key.toLowerCase() === "v") setTool("select");
      else if (e.key.toLowerCase() === "a") setTool("node");
      else if (e.key.toLowerCase() === "p") setTool("pen");
      else if (e.key.toLowerCase() === "n") setTool("pencil");
      else if (e.key.toLowerCase() === "m") setTool("rect");
      else if (e.key.toLowerCase() === "l") setTool("ellipse");
      else if (e.key.toLowerCase() === "t") setTool("text");
      else if (e.key.toLowerCase() === "r") setTool("rotate");
      else if (e.key.toLowerCase() === "s") setTool("scale");
      else if (e.key.toLowerCase() === "h") setTool("hand");
      else if (e.key.toLowerCase() === "z") setTool("zoom");
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceDown(false); };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => { window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); };
  }, [penAnchors, selectedId, selectedNodeIdx, tool, shapes, keyIncrement]);

  function toBoardCoords(clientX: number, clientY: number, useSnap = true): Pt {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const res = pt.matrixTransform(ctm.inverse());
    let x = res.x, y = res.y;
    if (useSnap && snapGrid && gridStep > 0) {
      x = Math.round(x / gridStep) * gridStep;
      y = Math.round(y / gridStep) * gridStep;
    }
    return [x, y];
  }

  function addShape(name: string, pts: Poly, closed = true) {
    if (pts.length < 2) return;
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    commitShapes((prev) => [...prev, { id, name, pts, closed, fill: fillActive, stroke: strokeActive, visible: true, locked: false }]);
    setSelectedId(id);
  }

  function finishPen(closed: boolean) {
    if (penAnchors.length < 2) { setPenAnchors([]); return; }
    addShape("Tracé Plume", anchorsToPoly(penAnchors, closed, 18), closed);
    setPenAnchors([]);
    setDraggingHandle(false);
  }

  async function vectorizeRefImageIntoLayers() {
    if (!refImg) return;
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = refImg;
    });
    const targetMax = 1800;
    const k = targetMax / Math.max(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.filter = "blur(2px)";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.filter = "none";

    const id = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < id.data.length; i += 4) {
      const l = 0.299 * id.data[i]! + 0.587 * id.data[i + 1]! + 0.114 * id.data[i + 2]!;
      let dark = l < traceThresh;
      if (traceInvert) dark = !dark;
      const v = dark ? 0 : 255;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
    }
    const ImageTracer = (await import("imagetracerjs")).default;
    const td = ImageTracer.imagedataToTracedata(id, {
      numberofcolors: 2, colorsampling: 0,
      pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
      ltres: 0.7, qtres: 0.7, pathomit: 16, rightangleenhance: false, blurradius: 0,
    });
    const polys = tracedataToPolys(td);
    const fitScale = Math.min((sheetW - 2 * margin) / c.width, (sheetH - 2 * margin) / c.height);
    const ox = (sheetW - c.width * fitScale) / 2;
    const oy = (sheetH - c.height * fitScale) / 2;

    const newShapes: Shape[] = polys.map((p, idx) => ({
      id: `${Date.now()}_v${idx}`,
      name: `Tracé vectorisé #${idx + 1}`,
      pts: p.map(([x, y]) => [ox + x * fitScale, oy + y * fitScale]),
      closed: true,
      fill: false,
      stroke: true,
      visible: true,
      locked: false,
    }));
    commitShapes((prev) => [...prev, ...newShapes]);
    setTool("node");
    setRightTab("layers");
  }

  function insertPresetMotif(type: "arabesque" | "rosette" | "arch") {
    const cx = sheetW / 2, cy = sheetH / 2;
    if (type === "rosette") {
      const pts: Poly = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const r = 160 + 45 * Math.cos(8 * a);
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      addShape("Rosace 8 pétales", pts, true);
    } else if (type === "arch") {
      const w = Math.min(400, sheetW * 0.5), h = Math.min(700, sheetH * 0.4);
      const pts: Poly = [[cx - w / 2, cy + h / 2], [cx - w / 2, cy - h * 0.1]];
      for (let i = 0; i <= 24; i++) {
        const a = Math.PI - (i / 24) * Math.PI;
        pts.push([cx + Math.cos(a) * (w / 2), cy - h * 0.1 - Math.sin(a) * (h * 0.4)]);
      }
      pts.push([cx + w / 2, cy + h / 2]);
      addShape("Arche mauresque", pts, true);
    } else {
      const pts = anchorsToPoly(
        [
          { x: cx - 120, y: cy + 120, inX: cx - 120, inY: cy + 120, outX: cx - 140, outY: cy - 40 },
          { x: cx, y: cy - 140, inX: cx - 70, inY: cy - 140, outX: cx + 70, outY: cy - 140 },
          { x: cx + 120, y: cy + 120, inX: cx + 140, inY: cy - 40, outX: cx + 120, outY: cy + 120 },
        ],
        true,
        20,
      );
      addShape("Ogive / Arabesque", pts, true);
    }
  }

  const selectedShape = shapes.find((s) => s.id === selectedId);
  const selBox = useMemo(() => (selectedShape ? getBBox(selectedShape.pts) : null), [selectedShape]);

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    setActiveMenu(null);
    if (e.button === 1 || spaceDown || tool === "hand") {
      setIsPanning(true);
      panOrigin.current = [e.clientX - pan[0], e.clientY - pan[1]];
      return;
    }
    if (tool === "zoom") {
      setZoom((z) => Math.max(0.15, Math.min(6, +(z + (e.altKey ? -0.15 : 0.15)).toFixed(2))));
      return;
    }
    if (e.button !== 0) return;
    const pt = toBoardCoords(e.clientX, e.clientY);

    if (tool === "rotate" && selectedShape && selBox) {
      const raw = toBoardCoords(e.clientX, e.clientY, false);
      setTransformMode({
        type: "rotate",
        center: [selBox.cx, selBox.cy],
        startAngle: Math.atan2(raw[1] - selBox.cy, raw[0] - selBox.cx),
        origPts: selectedShape.pts,
      });
      return;
    }
    if (tool === "scale" && selectedShape && selBox) {
      setTransformMode({ type: "scale", handle: "se", origBox: selBox, origPts: selectedShape.pts });
      return;
    }
    if (tool === "select") { setSelectedId(null); return; }
    if (tool === "node") { setSelectedNodeIdx(null); return; }

    if (tool === "pen") {
      if (penAnchors.length >= 3) {
        const first = penAnchors[0]!;
        if (Math.hypot(pt[0] - first.x, pt[1] - first.y) < Math.max(12, gridStep * 1.2)) {
          finishPen(true);
          return;
        }
      }
      setPenAnchors((prev) => [...prev, { x: pt[0], y: pt[1], inX: pt[0], inY: pt[1], outX: pt[0], outY: pt[1] }]);
      setDraggingHandle(true);
    } else if (tool === "pencil") {
      setPencilPts([toBoardCoords(e.clientX, e.clientY, false)]);
    } else if (tool === "rect" || tool === "ellipse" || tool === "line") {
      setDragShapeStart(pt);
    } else if (tool === "text") {
      const polys = textToPolys(textInput, pt[0], pt[1], textSize, stencilMode);
      polys.forEach((p, idx) => addShape(`Texte "${textInput}" #${idx + 1}`, p, true));
    }
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (isPanning) {
      setPan([e.clientX - panOrigin.current[0], e.clientY - panOrigin.current[1]]);
      return;
    }
    const rawPt = toBoardCoords(e.clientX, e.clientY, false);
    const snapPt = toBoardCoords(e.clientX, e.clientY, true);
    setCursorPt(snapPt);

    if (tool === "pen" && draggingHandle && penAnchors.length > 0) {
      setPenAnchors((prev) =>
        prev.map((a, idx) => {
          if (idx !== prev.length - 1) return a;
          const dx = rawPt[0] - a.x, dy = rawPt[1] - a.y;
          return { ...a, outX: a.x + dx, outY: a.y + dy, inX: a.x - dx, inY: a.y - dy };
        }),
      );
      return;
    }
    if (tool === "pencil" && pencilPts.length > 0) {
      setPencilPts((prev) => [...prev, rawPt]);
      return;
    }
    if (!transformMode || !selectedId) return;

    if (transformMode.type === "node") {
      setShapes((prev) =>
        prev.map((s) => (s.id === selectedId ? { ...s, pts: s.pts.map((p, i) => (i === transformMode.nodeIdx ? snapPt : p)) } : s)),
      );
    } else if (transformMode.type === "move") {
      const dx = snapPt[0] - transformMode.startPt[0], dy = snapPt[1] - transformMode.startPt[1];
      setShapes((prev) =>
        prev.map((s) => (s.id === selectedId ? { ...s, pts: transformMode.origPts.map(([x, y]) => [x + dx, y + dy]) } : s)),
      );
    } else if (transformMode.type === "rotate") {
      const curAngle = Math.atan2(rawPt[1] - transformMode.center[1], rawPt[0] - transformMode.center[0]);
      let delta = curAngle - transformMode.startAngle;
      if (e.shiftKey) delta = Math.round(delta / ((15 * Math.PI) / 180)) * ((15 * Math.PI) / 180);
      const cos = Math.cos(delta), sin = Math.sin(delta), [cx, cy] = transformMode.center;
      setShapes((prev) =>
        prev.map((s) =>
          s.id === selectedId
            ? { ...s, pts: transformMode.origPts.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos]) }
            : s,
        ),
      );
    } else if (transformMode.type === "scale") {
      const b = transformMode.origBox;
      let { minX, minY, maxX, maxY } = b;
      const h = transformMode.handle;
      if (h.includes("w")) minX = snapPt[0];
      if (h.includes("e")) maxX = snapPt[0];
      if (h.includes("n")) minY = snapPt[1];
      if (h.includes("s")) maxY = snapPt[1];
      const sx = Math.max(5, maxX - minX) / Math.max(1, b.w);
      const sy = Math.max(5, maxY - minY) / Math.max(1, b.h);
      setShapes((prev) =>
        prev.map((s) =>
          s.id === selectedId
            ? { ...s, pts: transformMode.origPts.map(([x, y]) => [minX + (x - b.minX) * sx, minY + (y - b.minY) * sy]) }
            : s,
        ),
      );
    }
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    if (isPanning) { setIsPanning(false); return; }
    if (draggingHandle) { setDraggingHandle(false); return; }

    if (tool === "pencil" && pencilPts.length > 2) {
      const cleaned = simplifyPoly(pencilPts, 2.5);
      const isClosed = Math.hypot(cleaned[0]![0] - cleaned[cleaned.length - 1]![0], cleaned[0]![1] - cleaned[cleaned.length - 1]![1]) < 15;
      addShape("Tracé Crayon", isClosed ? cleaned.slice(0, -1) : cleaned, isClosed);
      setPencilPts([]);
      return;
    }
    if (transformMode) { setTransformMode(null); return; }
    if (!dragShapeStart) return;

    const end = toBoardCoords(e.clientX, e.clientY);
    const [x0, y0] = dragShapeStart, [x1, y1] = end;
    setDragShapeStart(null);
    if (Math.hypot(x1 - x0, y1 - y0) < 4) return;

    if (tool === "rect") {
      addShape("Rectangle", [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true);
    } else if (tool === "ellipse") {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
      addShape("Ellipse", Array.from({ length: 64 }, (_, i) => [cx + Math.cos((i / 64) * Math.PI * 2) * rx, cy + Math.sin((i / 64) * Math.PI * 2) * ry]), true);
    } else if (tool === "line") {
      addShape("Segment", [[x0, y0], [x1, y1]], false);
    }
  }

  function alignSelected(axis: "left" | "centerH" | "right" | "top" | "centerV" | "bottom") {
    if (!selectedShape || !selBox) return;
    let dx = 0, dy = 0;
    if (axis === "left") dx = margin - selBox.minX;
    if (axis === "centerH") dx = sheetW / 2 - selBox.cx;
    if (axis === "right") dx = sheetW - margin - selBox.maxX;
    if (axis === "top") dy = margin - selBox.minY;
    if (axis === "centerV") dy = sheetH / 2 - selBox.cy;
    if (axis === "bottom") dy = sheetH - margin - selBox.maxY;
    commitShapes((prev) => prev.map((s) => (s.id === selectedShape.id ? { ...s, pts: s.pts.map(([x, y]) => [x + dx, y + dy]) } : s)));
  }

  function duplicateSelected() {
    if (!selectedShape) return;
    addShape(`${selectedShape.name} (copie)`, selectedShape.pts.map(([x, y]) => [x + 25, y + 25]), selectedShape.closed);
  }

  function duplicateRadial() {
    if (!selectedShape || radialCount < 2) return;
    const cx = sheetW / 2, cy = sheetH / 2;
    const clones: Shape[] = [];
    for (let k = 1; k < radialCount; k++) {
      const a = (k / radialCount) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
      clones.push({
        id: `${Date.now()}_r${k}`,
        name: `${selectedShape.name} (Rosace ${k + 1})`,
        pts: selectedShape.pts.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos]),
        closed: selectedShape.closed, fill: selectedShape.fill, stroke: selectedShape.stroke, visible: true, locked: false,
      });
    }
    commitShapes((prev) => [...prev, ...clones]);
  }

  const outerRect: Poly = [[0, 0], [sheetW, 0], [sheetW, sheetH], [0, sheetH]];
  const baseScale = Math.max(sheetW, sheetH) * 0.65;
  const vw = baseScale / zoom;
  const vh = baseScale / zoom;
  const vx = sheetW / 2 - vw / 2 - pan[0] * (vw / 700);
  const vy = sheetH / 2 - vh / 2 - pan[1] * (vh / 700);

  // Barre d'outils verticale gauche fidèle à Adobe Illustrator
  const LEFT_TOOLS: { id: Tool; key: string; label: string; svg: JSX.Element }[] = [
    { id: "select", key: "V", label: "Sélection (V)", svg: <path d="M5 3l12 9-5 1.5 3 6.5-2.5 1-3-6.5L5 18V3z" fill="currentColor" /> },
    { id: "node", key: "A", label: "Sélection directe / Nœuds (A)", svg: <path d="M5 3l12 9-5 1.5 3 6.5-2.5 1-3-6.5L5 18V3z" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
    { id: "pen", key: "P", label: "Plume Bézier (P)", svg: <path d="M12 2l7 11-4 4-3-2-3 2-4-4 7-11zm0 7a1.5 1.5 0 100 3 1.5 1.5 0 000-3z" fill="currentColor" /> },
    { id: "pencil", key: "N", label: "Crayon libre (N)", svg: <path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.7 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor" /> },
    { id: "rect", key: "M", label: "Rectangle (M)", svg: <rect x="4" y="5" width="16" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
    { id: "ellipse", key: "L", label: "Ellipse / Cercle (L)", svg: <ellipse cx="12" cy="12" rx="8" ry="6" fill="none" stroke="currentColor" strokeWidth="1.8" /> },
    { id: "line", key: "\\", label: "Trait / Segment (\\)", svg: <line x1="4" y1="20" x2="20" y2="4" stroke="currentColor" strokeWidth="2" /> },
    { id: "text", key: "T", label: "Texte & Pochoir (T)", svg: <path d="M5 5h14v3h-5.5v11h-3V8H5V5z" fill="currentColor" /> },
    { id: "rotate", key: "R", label: "Rotation (R)", svg: <path d="M12 4V1L8 5l4 4V6c3.3 0 6 2.7 6 6s-2.7 6-6 6-6-2.7-6-6H4c0 4.4 3.6 8 8 8s8-3.6 8-8-3.6-8-8-8z" fill="currentColor" /> },
    { id: "scale", key: "S", label: "Mise à l'échelle (S)", svg: <path d="M4 14h6v6H4v-6zm8-10h8v8h-8V4zm-1 9l4-4" stroke="currentColor" strokeWidth="1.8" fill="none" /> },
    { id: "hand", key: "H", label: "Main / Déplacer vue (H)", svg: <path d="M9 11V4a1.5 1.5 0 013 0v6h1V3a1.5 1.5 0 013 0v7h1V5a1.5 1.5 0 013 0v9a6 6 0 01-6 6h-3a5 5 0 01-4.5-2.8L4 12.5a1.5 1.5 0 012.5-1.5L9 13v-2z" fill="currentColor" /> },
    { id: "zoom", key: "Z", label: "Zoom (Z)", svg: <path d="M10.5 3a7.5 7.5 0 105.03 13.06l4.2 4.2 1.42-1.42-4.2-4.2A7.5 7.5 0 0010.5 3zm0 2a5.5 5.5 0 110 11 5.5 5.5 0 010-11z" fill="currentColor" /> },
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#2b2b2b] font-sans text-[#e5e5e5] select-none">
      {/* 1. Barre de menus supérieure façon Adobe Illustrator */}
      <header className="relative z-30 flex h-9 items-center justify-between border-b border-[#1c1c1c] bg-[#323232] px-3 text-xs">
        <div className="flex items-center gap-1">
          <span className="mr-2 flex items-center gap-1.5 rounded bg-[#ff9a00] px-1.5 py-0.5 font-extrabold text-[#1e1e1e]">
            Ai
          </span>
          {[
            {
              id: "fichier", label: "Fichier", items: [
                { label: "Nouveau plan de travail (900 × 2100 mm)", action: () => { setSheetW(900); setSheetH(2100); commitShapes(() => []); } },
                { label: "Exporter en DXF 1:1 (Découpe Laser)", action: () => download(`modele_${sheetW}x${sheetH}.dxf`, toDXF(outerRect, allCuts, sheetH), "application/dxf") },
                { label: "Exporter en SVG Vectoriel", action: () => download(`modele_${sheetW}x${sheetH}.svg`, toSVG(outerRect, allCuts, sheetW, sheetH), "image/svg+xml") },
                { label: "Retourner à LaserMetal Pro (Tôle)", action: () => navigate({ to: "/" }) },
              ],
            },
            {
              id: "edition", label: "Édition", items: [
                { label: "Annuler (Ctrl+Z)", action: undo },
                { label: "Rétablir (Ctrl+Shift+Z)", action: redo },
                { label: "Dupliquer la sélection (Ctrl+D)", action: duplicateSelected },
                { label: "Tout effacer", action: () => commitShapes(() => []) },
              ],
            },
            {
              id: "objet", label: "Objet", items: [
                { label: "Décalage de tracé (+10 mm)", action: () => selectedShape && addShape(`${selectedShape.name} +10mm`, offsetPolygon(selectedShape.pts, 10), true) },
                { label: "Répétition circulaire (Rosace ×8)", action: duplicateRadial },
                { label: "Activer / Désactiver Miroir Gauche-Droite", action: () => setMirrorH((v) => !v) },
                { label: "Activer / Désactiver Miroir Haut-Bas", action: () => setMirrorV((v) => !v) },
              ],
            },
            {
              id: "affichage", label: "Affichage", items: [
                { label: "Zoom avant (+)", action: () => setZoom((z) => Math.min(6, +(z + 0.2).toFixed(2))) },
                { label: "Zoom arrière (-)", action: () => setZoom((z) => Math.max(0.15, +(z - 0.2).toFixed(2))) },
                { label: "Ajuster le plan de travail à l'écran", action: () => { setZoom(0.35); setPan([0, 0]); } },
                { label: `${showRulers ? "✓" : "  "} Afficher les règles`, action: () => setShowRulers((v) => !v) },
                { label: `${showGrid ? "✓" : "  "} Afficher la grille`, action: () => setShowGrid((v) => !v) },
              ],
            },
          ].map((menu) => (
            <div key={menu.id} className="relative">
              <button
                onClick={() => setActiveMenu(activeMenu === menu.id ? null : menu.id)}
                className={`rounded px-2.5 py-1 hover:bg-[#464646] ${activeMenu === menu.id ? "bg-[#464646]" : ""}`}
              >
                {menu.label}
              </button>
              {activeMenu === menu.id && (
                <div className="absolute left-0 top-full mt-0.5 w-64 rounded border border-[#1c1c1c] bg-[#2a2a2a] py-1 shadow-xl">
                  {menu.items.map((it, idx) => (
                    <button
                      key={idx}
                      onClick={() => { it.action(); setActiveMenu(null); }}
                      className="block w-full px-3 py-1.5 text-left hover:bg-[#0d66d0] hover:text-white"
                    >
                      {it.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Onglet document + Bouton retour synchronisé */}
        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-emerald-400 sm:inline">● Synchro auto avec la tôle</span>
          <button
            onClick={() => navigate({ to: "/" })}
            className="rounded bg-[#0d66d0] px-3 py-1 font-semibold text-white hover:bg-[#1473e6]"
          >
            Appliquer sur la tôle principale ({allCuts.length}) →
          </button>
        </div>
      </header>

      {/* Barre d'onglet document sous le menu (comme "B.pdf* @ 33,33% (CMJN/Aperçu GPU)") */}
      <div className="flex h-7 items-center justify-between border-b border-[#1c1c1c] bg-[#262626] px-2 text-[11px] text-[#b3b3b3]">
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-2 rounded-t border-t-2 border-[#0d66d0] bg-[#383838] px-3 py-1 text-white">
            <span>Modele_Tole.dxf* @ {Math.round(zoom * 100)}% (CAO / Millimètres)</span>
          </div>
        </div>
        <div className="flex items-center gap-3 pr-2 font-mono">
          {cursorPt && <span>X: {cursorPt[0].toFixed(1)} mm · Y: {cursorPt[1].toFixed(1)} mm</span>}
        </div>
      </div>

      {/* Corps principal : Barre d'outils gauche + Espace de travail gris #535353 + Panneau Propriétés droit */}
      <div className="grid flex-1 grid-cols-[46px_1fr_290px] overflow-hidden">
        {/* Barre d'outils verticale gauche Illustrator */}
        <aside className="flex flex-col items-center justify-between border-r border-[#1c1c1c] bg-[#323232] py-2">
          <div className="flex flex-col items-center gap-1">
            {LEFT_TOOLS.map((t) => (
              <button
                key={t.id}
                title={t.label}
                onClick={() => { setTool(t.id); setPenAnchors([]); setDragShapeStart(null); }}
                className={`flex h-8 w-8 items-center justify-center rounded transition ${
                  tool === t.id ? "bg-[#1e1e1e] text-[#38bdf8] ring-1 ring-[#38bdf8]/50" : "text-[#cccccc] hover:bg-[#424242]"
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4">{t.svg}</svg>
              </button>
            ))}
          </div>

          {/* Sélecteur Fond / Contour (les deux carrés superposés en bas de la barre Illustrator) */}
          <div className="flex flex-col items-center gap-2 pb-1">
            <div className="relative h-8 w-8" title="Fond / Contour">
              <button
                onClick={() => setFillActive((v) => !v)}
                className={`absolute left-0 top-0 h-5 w-5 border border-[#888] ${fillActive ? "bg-white" : "bg-[#262626]"}`}
                title="Activer/Désactiver Fond"
              />
              <button
                onClick={() => setStrokeActive((v) => !v)}
                className={`absolute bottom-0 right-0 h-5 w-5 border-2 ${strokeActive ? "border-[#ff9a00] bg-[#323232]" : "border-[#666] bg-[#323232]"}`}
                title="Activer/Désactiver Contour de coupe"
              />
            </div>
          </div>
        </aside>

        {/* Espace de travail central (Fond gris Illustrator #535353 + Plan de travail blanc #ffffff) */}
        <main className="relative flex flex-col overflow-hidden bg-[#535353]">
          {/* Barre contextuelle d'outil */}
          {(tool === "pen" || tool === "text" || refImg) && (
            <div className="flex flex-wrap items-center gap-3 border-b border-[#1c1c1c] bg-[#383838] px-3 py-1 text-xs">
              {tool === "pen" && (
                <>
                  <span className="text-[#b3b3b3]">Plume : cliquez pour un angle, cliquer-glisser pour courber.</span>
                  {penAnchors.length > 1 && (
                    <>
                      <button className="rounded bg-[#0d66d0] px-2 py-0.5 text-white" onClick={() => finishPen(true)}>Fermer la forme</button>
                      <button className="rounded bg-[#4a4a4a] px-2 py-0.5" onClick={() => finishPen(false)}>Terminer (Entrée)</button>
                    </>
                  )}
                </>
              )}
              {tool === "text" && (
                <>
                  <span>Texte :</span>
                  <input value={textInput} onChange={(e) => setTextInput(e.target.value)} className="w-32 rounded border border-[#555] bg-[#262626] px-2 py-0.5 text-white" />
                  <span>Taille (mm) :</span>
                  <input type="number" value={textSize} onChange={(e) => setTextSize(+e.target.value)} className="w-16 rounded border border-[#555] bg-[#262626] px-1.5 py-0.5 text-white" />
                  <label className="flex cursor-pointer items-center gap-1">
                    <input type="checkbox" checked={stencilMode} onChange={(e) => setStencilMode(e.target.checked)} />
                    <span>Ponts pochoir</span>
                  </label>
                </>
              )}
              {refImg && (
                <button onClick={vectorizeRefImageIntoLayers} className="ml-auto rounded bg-[#ff9a00] px-2.5 py-0.5 font-semibold text-[#1e1e1e] hover:bg-[#ffb03a]">
                  Vectorisation dynamique de l'image
                </button>
              )}
            </div>
          )}

          {/* Règle horizontale supérieure */}
          {showRulers && (
            <div className="flex h-5 items-center border-b border-[#222] bg-[#2c2c2c] pl-5 font-mono text-[9px] text-[#999]">
              {Array.from({ length: 13 }, (_, i) => (
                <div key={i} className="flex-1 border-l border-[#444] pl-1">{Math.round((i - 2) * 100)}</div>
              ))}
            </div>
          )}

          <div className="relative flex flex-1 overflow-hidden">
            {/* Règle verticale gauche */}
            {showRulers && (
              <div className="flex w-5 flex-col justify-between border-r border-[#222] bg-[#2c2c2c] py-2 font-mono text-[8px] text-[#999]">
                {Array.from({ length: 11 }, (_, i) => (
                  <span key={i} className="-rotate-90 text-center">{i * 200}</span>
                ))}
              </div>
            )}

            <svg
              ref={svgRef}
              viewBox={`${vx} ${vy} ${vw} ${vh}`}
              onWheel={(e) => {
                e.preventDefault();
                setZoom((z) => Math.max(0.15, Math.min(6, +(z + (e.deltaY < 0 ? 0.08 : -0.08)).toFixed(2))));
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className={`h-full w-full touch-none ${tool === "hand" || spaceDown ? "cursor-grab" : tool === "select" ? "cursor-default" : "cursor-crosshair"}`}
            >
              <defs>
                <pattern id="aiGrid" width={gridStep * 5} height={gridStep * 5} patternUnits="userSpaceOnUse">
                  <path d={`M ${gridStep * 5} 0 L 0 0 0 ${gridStep * 5}`} fill="none" stroke="#e2e8f0" strokeWidth={1 / zoom} />
                </pattern>
              </defs>

              {/* Plan de travail blanc Illustrator avec ombre portée */}
              <rect x={8 / zoom} y={8 / zoom} width={sheetW} height={sheetH} fill="rgba(0,0,0,0.35)" />
              <rect x={0} y={0} width={sheetW} height={sheetH} fill="#ffffff" stroke="#111111" strokeWidth={2 / zoom} />
              {showGrid && <rect x={0} y={0} width={sheetW} height={sheetH} fill="url(#aiGrid)" pointerEvents="none" />}

              {/* Image de référence importée */}
              {refImg && (
                <g transform={`translate(${sheetW / 2 + refX}, ${sheetH / 2 + refY}) rotate(${refRot}) scale(${refScale / 100})`}>
                  <image href={refImg} x={-sheetW / 2} y={-sheetH / 2} width={sheetW} height={sheetH} opacity={refOpacity} preserveAspectRatio="xMidYMid meet" />
                </g>
              )}

              {/* Repères (Marge de soudure + Axes de symétrie) */}
              {showGuides && margin > 0 && (
                <rect x={margin} y={margin} width={Math.max(0, sheetW - 2 * margin)} height={Math.max(0, sheetH - 2 * margin)} fill="none" stroke="#00b4d8" strokeWidth={1.2 / zoom} strokeDasharray="10 6" />
              )}
              {showGuides && mirrorH && <line x1={sheetW / 2} y1={0} x2={sheetW / 2} y2={sheetH} stroke="#00b4d8" strokeWidth={1.2 / zoom} strokeDasharray="14 6" />}
              {showGuides && mirrorV && <line x1={0} y1={sheetH / 2} x2={sheetW} y2={sheetH / 2} stroke="#00b4d8" strokeWidth={1.2 / zoom} strokeDasharray="14 6" />}

              {/* Rendu vectoriel complet (avec symétries) */}
              {allCuts.map((poly, idx) => (
                <path key={idx} d={polyToPath(poly)} fill={fillActive ? "rgba(17,17,17,0.85)" : "none"} stroke="#111111" strokeWidth={2 / zoom} />
              ))}

              {/* Formes maîtresses interactives */}
              {shapes.map((s) => {
                if (!s.visible) return null;
                const isSel = s.id === selectedId;
                return (
                  <g key={s.id}>
                    <path
                      d={polyToPath(s.pts)}
                      fill="transparent"
                      stroke={isSel ? "#0d66d0" : "transparent"}
                      strokeWidth={(isSel ? 2.5 : 10) / zoom}
                      onPointerDown={(e) => {
                        if (s.locked) return;
                        if (tool === "select" || tool === "node" || tool === "rotate" || tool === "scale") {
                          e.stopPropagation();
                          setSelectedId(s.id);
                          if (tool === "select") setTransformMode({ type: "move", startPt: toBoardCoords(e.clientX, e.clientY), origPts: s.pts });
                        }
                      }}
                      onDoubleClick={(e) => {
                        if (tool === "node" && !s.locked) {
                          e.stopPropagation();
                          const pt = toBoardCoords(e.clientX, e.clientY);
                          let bestIdx = 0, bestDist = Infinity;
                          for (let i = 0; i < s.pts.length; i++) {
                            const p1 = s.pts[i]!, p2 = s.pts[(i + 1) % s.pts.length]!;
                            const d = Math.hypot(pt[0] - (p1[0] + p2[0]) / 2, pt[1] - (p1[1] + p2[1]) / 2);
                            if (d < bestDist) { bestDist = d; bestIdx = i + 1; }
                          }
                          commitShapes((prev) => prev.map((sh) => (sh.id === s.id ? { ...sh, pts: [...sh.pts.slice(0, bestIdx), pt, ...sh.pts.slice(bestIdx)] } : sh)));
                          setSelectedNodeIdx(bestIdx);
                        }
                      }}
                    />
                    {isSel && tool === "node" && s.pts.map(([nx, ny], idx) => (
                      <rect
                        key={idx}
                        x={nx - 4.5 / zoom}
                        y={ny - 4.5 / zoom}
                        width={9 / zoom}
                        height={9 / zoom}
                        fill={selectedNodeIdx === idx ? "#0d66d0" : "#ffffff"}
                        stroke="#0d66d0"
                        strokeWidth={1.5 / zoom}
                        className="cursor-pointer"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedNodeIdx(idx);
                          setTransformMode({ type: "node", nodeIdx: idx });
                        }}
                      />
                    ))}
                  </g>
                );
              })}

              {/* Boîte englobante Illustrator (8 poignées + poignée rotation) */}
              {selectedShape && selBox && tool === "select" && !selectedShape.locked && (() => {
                const { minX, minY, maxX, maxY, cx, cy } = selBox;
                const hs = 7 / zoom, rotY = minY - 26 / zoom;
                const handles = [
                  { id: "nw", x: minX, y: minY, c: "nwse-resize" }, { id: "n", x: cx, y: minY, c: "ns-resize" },
                  { id: "ne", x: maxX, y: minY, c: "nesw-resize" }, { id: "e", x: maxX, y: cy, c: "ew-resize" },
                  { id: "se", x: maxX, y: maxY, c: "nwse-resize" }, { id: "s", x: cx, y: maxY, c: "ns-resize" },
                  { id: "sw", x: minX, y: maxY, c: "nesw-resize" }, { id: "w", x: minX, y: cy, c: "ew-resize" },
                ];
                return (
                  <g>
                    <rect x={minX} y={minY} width={maxX - minX} height={maxY - minY} fill="none" stroke="#0d66d0" strokeWidth={1.5 / zoom} pointerEvents="none" />
                    <line x1={cx} y1={minY} x2={cx} y2={rotY} stroke="#0d66d0" strokeWidth={1.5 / zoom} />
                    <circle
                      cx={cx} cy={rotY} r={5.5 / zoom} fill="#0d66d0" stroke="#fff" strokeWidth={1.5 / zoom} className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const p = toBoardCoords(e.clientX, e.clientY, false);
                        setTransformMode({ type: "rotate", center: [cx, cy], startAngle: Math.atan2(p[1] - cy, p[0] - cx), origPts: selectedShape.pts });
                      }}
                    />
                    {handles.map((h) => (
                      <rect
                        key={h.id} x={h.x - hs / 2} y={h.y - hs / 2} width={hs} height={hs}
                        fill="#ffffff" stroke="#0d66d0" strokeWidth={1.5 / zoom} style={{ cursor: h.c }}
                        onPointerDown={(e) => { e.stopPropagation(); setTransformMode({ type: "scale", handle: h.id, origBox: selBox, origPts: selectedShape.pts }); }}
                      />
                    ))}
                  </g>
                );
              })()}

              {/* Tracé Plume Bézier en cours */}
              {penAnchors.length > 0 && (
                <g>
                  <polyline
                    points={anchorsToPoly(
                      cursorPt && !draggingHandle
                        ? [...penAnchors, { x: cursorPt[0], y: cursorPt[1], inX: cursorPt[0], inY: cursorPt[1], outX: cursorPt[0], outY: cursorPt[1] }]
                        : penAnchors,
                      false, 16,
                    ).map(([x, y]) => `${x},${y}`).join(" ")}
                    fill="none" stroke="#0d66d0" strokeWidth={2 / zoom}
                  />
                  {penAnchors.map((a, idx) => (
                    <g key={idx}>
                      {(Math.hypot(a.outX - a.x, a.outY - a.y) > 0.5 || Math.hypot(a.inX - a.x, a.inY - a.y) > 0.5) && (
                        <>
                          <line x1={a.inX} y1={a.inY} x2={a.outX} y2={a.outY} stroke="#0d66d0" strokeWidth={1.2 / zoom} />
                          <circle cx={a.inX} cy={a.inY} r={3.5 / zoom} fill="#0d66d0" />
                          <circle cx={a.outX} cy={a.outY} r={3.5 / zoom} fill="#0d66d0" />
                        </>
                      )}
                      <rect x={a.x - 4 / zoom} y={a.y - 4 / zoom} width={8 / zoom} height={8 / zoom} fill={idx === 0 ? "#ef4444" : "#ffffff"} stroke="#0d66d0" strokeWidth={1.5 / zoom} />
                    </g>
                  ))}
                </g>
              )}

              {pencilPts.length > 1 && <polyline points={pencilPts.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#0d66d0" strokeWidth={2 / zoom} />}

              {dragShapeStart && cursorPt && (
                <g stroke="#0d66d0" strokeWidth={1.8 / zoom} fill="none" strokeDasharray="6 4">
                  {tool === "rect" && <rect x={Math.min(dragShapeStart[0], cursorPt[0])} y={Math.min(dragShapeStart[1], cursorPt[1])} width={Math.abs(cursorPt[0] - dragShapeStart[0])} height={Math.abs(cursorPt[1] - dragShapeStart[1])} />}
                  {tool === "ellipse" && <ellipse cx={(dragShapeStart[0] + cursorPt[0]) / 2} cy={(dragShapeStart[1] + cursorPt[1]) / 2} rx={Math.abs(cursorPt[0] - dragShapeStart[0]) / 2} ry={Math.abs(cursorPt[1] - dragShapeStart[1]) / 2} />}
                  {tool === "line" && <line x1={dragShapeStart[0]} y1={dragShapeStart[1]} x2={cursorPt[0]} y2={cursorPt[1]} />}
                </g>
              )}
            </svg>
          </div>

          {/* Barre d'état inférieure Illustrator (Zoom + Navigation + Outil actif) */}
          <div className="flex h-6 items-center justify-between border-t border-[#1c1c1c] bg-[#2c2c2c] px-3 text-[11px] text-[#b3b3b3]">
            <div className="flex items-center gap-2">
              <select
                value={Math.round(zoom * 100)}
                onChange={(e) => setZoom(+e.target.value / 100)}
                className="rounded border border-[#444] bg-[#222] px-1.5 py-0.2 text-white"
              >
                {[25, 33, 50, 75, 100, 150, 200, 300].map((z) => (
                  <option key={z} value={z}>{z}%</option>
                ))}
              </select>
              <span>| Plan de travail 1 |</span>
              <span className="text-white">{LEFT_TOOLS.find((t) => t.id === tool)?.label}</span>
            </div>
            <span>Contours totaux : {allCuts.length}</span>
          </div>
        </main>

        {/* 3. Panneau latéral droit fidèle à Illustrator : Propriétés / Calques / Bibliothèques */}
        <aside className="flex flex-col border-l border-[#1c1c1c] bg-[#323232] text-xs">
          {/* Onglets supérieurs */}
          <div className="flex border-b border-[#1c1c1c] bg-[#292929]">
            {[
              { id: "props", label: "Propriétés" },
              { id: "layers", label: `Calques (${shapes.length})` },
              { id: "library", label: "Bibliothèques" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setRightTab(tab.id as any)}
                className={`flex-1 py-2 text-center font-medium transition ${
                  rightTab === tab.id ? "border-b-2 border-[#0d66d0] bg-[#323232] text-white" : "text-[#999] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-3">
            {rightTab === "props" && (
              <>
                <div className="text-[11px] text-[#999]">{selectedShape ? selectedShape.name : "Auc. sélect."}</div>

                {/* Section Document (fidèle à ta capture Illustrator) */}
                <div className="space-y-2 border-t border-[#424242] pt-2.5">
                  <div className="font-semibold text-white">Document</div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#b3b3b3]">Unités :</span>
                    <span className="rounded border border-[#4a4a4a] bg-[#262626] px-2 py-0.5 text-white">Millimètres</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-[#999]">Largeur (L)</span>
                      <input type="number" value={sheetW} onChange={(e) => setSheetW(Math.max(50, +e.target.value))} className="mt-0.5 w-full rounded border border-[#4a4a4a] bg-[#262626] px-2 py-1 text-white" />
                    </div>
                    <div>
                      <span className="text-[10px] text-[#999]">Hauteur (H)</span>
                      <input type="number" value={sheetH} onChange={(e) => setSheetH(Math.max(50, +e.target.value))} className="mt-0.5 w-full rounded border border-[#4a4a4a] bg-[#262626] px-2 py-1 text-white" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#b3b3b3]">Marge soudure (mm) :</span>
                    <input type="number" value={margin} onChange={(e) => setMargin(Math.max(0, +e.target.value))} className="w-20 rounded border border-[#4a4a4a] bg-[#262626] px-2 py-1 text-right text-white" />
                  </div>
                </div>

                {/* Section Règle et grilles & Repères */}
                <div className="space-y-2 border-t border-[#424242] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#b3b3b3]">Règle et grilles</span>
                    <div className="flex gap-1">
                      <button onClick={() => setShowRulers((v) => !v)} className={`rounded border px-2 py-1 ${showRulers ? "border-[#0d66d0] bg-[#1e1e1e] text-white" : "border-[#4a4a4a] text-[#999]"}`} title="Règles">📏</button>
                      <button onClick={() => setShowGrid((v) => !v)} className={`rounded border px-2 py-1 ${showGrid ? "border-[#0d66d0] bg-[#1e1e1e] text-white" : "border-[#4a4a4a] text-[#999]"}`} title="Grille">⊞</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#b3b3b3]">Repères & Symétrie</span>
                    <div className="flex gap-1">
                      <button onClick={() => setShowGuides((v) => !v)} className={`rounded border px-2 py-1 ${showGuides ? "border-[#0d66d0] bg-[#1e1e1e] text-white" : "border-[#4a4a4a] text-[#999]"}`} title="Repères">╋</button>
                      <button onClick={() => setMirrorH((v) => !v)} className={`rounded border px-2 py-1 ${mirrorH ? "border-[#0d66d0] bg-[#1e1e1e] text-white" : "border-[#4a4a4a] text-[#999]"}`} title="Miroir Gauche/Droite">◫</button>
                      <button onClick={() => setMirrorV((v) => !v)} className={`rounded border px-2 py-1 ${mirrorV ? "border-[#0d66d0] bg-[#1e1e1e] text-white" : "border-[#4a4a4a] text-[#999]"}`} title="Miroir Haut/Bas">⊟</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#b3b3b3]">Magnétisme grille (mm)</span>
                    <div className="flex items-center gap-1">
                      <input type="checkbox" checked={snapGrid} onChange={(e) => setSnapGrid(e.target.checked)} />
                      <input type="number" min={1} max={100} value={gridStep} onChange={(e) => setGridStep(Math.max(1, +e.target.value))} className="w-14 rounded border border-[#4a4a4a] bg-[#262626] px-1.5 py-0.5 text-right text-white" />
                    </div>
                  </div>
                </div>

                {/* Section Préférences (Incrément clavier) */}
                <div className="space-y-2 border-t border-[#424242] pt-2.5">
                  <div className="font-semibold text-white">Préférences</div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#b3b3b3]">Incrément clavier</span>
                    <div className="flex items-center gap-1">
                      <input type="number" step={0.5} min={0.1} value={keyIncrement} onChange={(e) => setKeyIncrement(Math.max(0.1, +e.target.value))} className="w-16 rounded border border-[#4a4a4a] bg-[#262626] px-1.5 py-0.5 text-right text-white" />
                      <span className="text-[#999]">mm</span>
                    </div>
                  </div>
                </div>

                {/* Section Transformation & Alignement (si un objet est sélectionné) */}
                {selectedShape && selBox && (
                  <div className="space-y-2 border-t border-[#424242] pt-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#38bdf8]">Transformation & Alignement</span>
                      <button onClick={() => { commitShapes((p) => p.filter((x) => x.id !== selectedId)); setSelectedId(null); }} className="text-red-400 hover:underline">Suppr.</button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                      <div className="rounded bg-[#262626] px-2 py-1">X: {Math.round(selBox.minX)} mm</div>
                      <div className="rounded bg-[#262626] px-2 py-1">Y: {Math.round(selBox.minY)} mm</div>
                      <div className="rounded bg-[#262626] px-2 py-1">L: {Math.round(selBox.w)} mm</div>
                      <div className="rounded bg-[#262626] px-2 py-1">H: {Math.round(selBox.h)} mm</div>
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      <button className="rounded bg-[#424242] py-1 hover:bg-[#555]" onClick={() => alignSelected("left")} title="Aligner à gauche">⇤</button>
                      <button className="rounded bg-[#424242] py-1 hover:bg-[#555]" onClick={() => alignSelected("centerH")} title="Centrer H">↔</button>
                      <button className="rounded bg-[#424242] py-1 hover:bg-[#555]" onClick={() => alignSelected("right")} title="Aligner à droite">⇥</button>
                      <button className="rounded bg-[#424242] py-1 hover:bg-[#555]" onClick={() => alignSelected("top")} title="Aligner en haut">⇡</button>
                      <button className="rounded bg-[#424242] py-1 hover:bg-[#555]" onClick={() => alignSelected("centerV")} title="Centrer V">↕</button>
                      <button className="rounded bg-[#424242] py-1 hover:bg-[#555]" onClick={() => alignSelected("bottom")} title="Aligner en bas">⇣</button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input type="number" value={offsetMm} onChange={(e) => setOffsetMm(+e.target.value)} className="w-14 rounded border border-[#4a4a4a] bg-[#262626] px-1.5 py-1 text-white" />
                      <button onClick={() => addShape(`${selectedShape.name} +${offsetMm}mm`, offsetPolygon(selectedShape.pts, offsetMm), true)} className="flex-1 rounded bg-[#424242] py-1 hover:bg-[#555]">
                        Décalage (mm)
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#999]">Rosace ×</span>
                      <input type="number" min={2} max={36} value={radialCount} onChange={(e) => setRadialCount(Math.max(2, +e.target.value))} className="w-14 rounded border border-[#4a4a4a] bg-[#262626] px-1.5 py-1 text-white" />
                      <button onClick={duplicateRadial} className="flex-1 rounded bg-[#0d66d0] py-1 text-white hover:bg-[#1473e6]">
                        Répéter cercle
                      </button>
                    </div>
                  </div>
                )}

                {/* Section Sélections rapides / Import Image & Vectorisation */}
                <div className="space-y-2 border-t border-[#424242] pt-2.5">
                  <div className="font-semibold text-white">Sélections rapides & Image</div>
                  <label className="block w-full cursor-pointer rounded border border-[#555] bg-[#3c3c3c] py-1.5 text-center text-white hover:bg-[#4a4a4a]">
                    {refImg ? "Changer la photo modèle" : "Importer une image modèle"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => setRefImg(r.result as string);
                      r.readAsDataURL(f);
                    }} />
                  </label>

                  {refImg && (
                    <div className="space-y-2 rounded bg-[#262626] p-2">
                      <div className="flex justify-between text-[11px]">
                        <span>Opacité : {Math.round(refOpacity * 100)}%</span>
                        <span>Zoom : {refScale}%</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input type="range" min={0.1} max={1} step={0.05} value={refOpacity} onChange={(e) => setRefOpacity(+e.target.value)} />
                        <input type="range" min={20} max={250} value={refScale} onChange={(e) => setRefScale(+e.target.value)} />
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <input type="number" value={refRot} onChange={(e) => setRefRot(+e.target.value)} className="rounded border border-[#444] bg-[#1e1e1e] px-1 py-0.5 text-white" title="Rotation °" />
                        <input type="number" value={refX} onChange={(e) => setRefX(+e.target.value)} className="rounded border border-[#444] bg-[#1e1e1e] px-1 py-0.5 text-white" title="X mm" />
                        <input type="number" value={refY} onChange={(e) => setRefY(+e.target.value)} className="rounded border border-[#444] bg-[#1e1e1e] px-1 py-0.5 text-white" title="Y mm" />
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span>Seuil : {traceThresh}</span>
                        <label className="flex items-center gap-1"><input type="checkbox" checked={traceInvert} onChange={(e) => setTraceInvert(e.target.checked)} /> Inverser</label>
                      </div>
                      <input type="range" min={20} max={235} value={traceThresh} onChange={(e) => setTraceThresh(+e.target.value)} className="w-full" />
                      <button onClick={vectorizeRefImageIntoLayers} className="w-full rounded bg-[#ff9a00] py-1.5 font-semibold text-[#1e1e1e]">
                        Vectoriser l'image
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {rightTab === "layers" && (
              <div className="space-y-1.5">
                <div className="font-semibold text-white">Calques du document</div>
                {shapes.length === 0 && <p className="text-[#999]">Aucun tracé sur le plan de travail.</p>}
                {shapes.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`flex cursor-pointer items-center justify-between rounded px-2 py-1.5 ${selectedId === s.id ? "bg-[#0d66d0] text-white" : "bg-[#262626] hover:bg-[#3a3a3a]"}`}
                  >
                    <span className="truncate">{s.name}</span>
                    <div className="flex items-center gap-1.5">
                      <button onClick={(e) => { e.stopPropagation(); setShapes((p) => p.map((x) => (x.id === s.id ? { ...x, visible: !x.visible } : x))); }}>{s.visible ? "👁" : "🚫"}</button>
                      <button onClick={(e) => { e.stopPropagation(); setShapes((p) => p.map((x) => (x.id === s.id ? { ...x, locked: !x.locked } : x))); }}>{s.locked ? "🔒" : "🔓"}</button>
                      <button onClick={(e) => { e.stopPropagation(); commitShapes((p) => p.filter((x) => x.id !== s.id)); }} className="text-red-300">×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {rightTab === "library" && (
              <div className="space-y-2">
                <div className="font-semibold text-white">Bibliothèque Tôlerie & Ferronnerie</div>
                <p className="text-[11px] text-[#999]">Cliquez pour insérer un motif vectoriel prêt à découper :</p>
                <button onClick={() => insertPresetMotif("rosette")} className="w-full rounded bg-[#3c3c3c] py-2 text-left px-3 hover:bg-[#4a4a4a]">✦ Rosace géométrique 8 pétales</button>
                <button onClick={() => insertPresetMotif("arch")} className="w-full rounded bg-[#3c3c3c] py-2 text-left px-3 hover:bg-[#4a4a4a]">⌂ Arche de porte mauresque</button>
                <button onClick={() => insertPresetMotif("arabesque")} className="w-full rounded bg-[#3c3c3c] py-2 text-left px-3 hover:bg-[#4a4a4a]">❧ Ogive / Arabesque symétrique</button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
