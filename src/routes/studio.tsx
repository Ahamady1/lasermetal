import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { offsetPolygon, polyToPath, syncStudioLive, toDXF, toSVG, tracedataToPolys, type Poly, type Pt } from "@/lib/cad";

export const Route = createFileRoute("/studio")({
  head: () => ({
    meta: [
      { title: "Atelier Vectoriel — LaserMetal Pro" },
      { name: "description", content: "Studio vectoriel complet type Illustrator pour découpe laser et plasma." },
    ],
  }),
  component: StudioIllustrator,
});

type Tool = "select" | "node" | "pen" | "pencil" | "rect" | "ellipse" | "polygon" | "text" | "hand" | "zoom";

type Anchor = {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
};

type Shape = {
  id: string;
  name: string;
  pts: Poly;
  closed: boolean;
  locked?: boolean;
  visible?: boolean;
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

/** Convertit une séquence d'ancres Bézier cubiques (avec poignées tangentes) en polygone précis. */
function anchorsToPoly(anchors: Anchor[], closed: boolean, stepsPerSeg = 18): Poly {
  if (anchors.length < 2) return anchors.map((a) => [a.x, a.y]);
  const out: Poly = [];
  const count = closed ? anchors.length : anchors.length - 1;
  for (let i = 0; i < count; i++) {
    const a0 = anchors[i]!;
    const a1 = anchors[(i + 1) % anchors.length]!;
    const isStraight =
      Math.hypot(a0.outX - a0.x, a0.outY - a0.y) < 0.05 &&
      Math.hypot(a1.inX - a1.x, a1.inY - a1.y) < 0.05;
    if (isStraight) {
      if (i === 0) out.push([a0.x, a0.y]);
      out.push([a1.x, a1.y]);
    } else {
      for (let s = i === 0 ? 0 : 1; s <= stepsPerSeg; s++) {
        const t = s / stepsPerSeg;
        const u = 1 - t;
        const b0 = u * u * u;
        const b1 = 3 * u * u * t;
        const b2 = 3 * u * t * t;
        const b3 = t * t * t;
        out.push([
          b0 * a0.x + b1 * a0.outX + b2 * a1.inX + b3 * a1.x,
          b0 * a0.y + b1 * a0.outY + b2 * a1.inY + b3 * a1.y,
        ]);
      }
    }
  }
  return out;
}

/** Simplification RDP pour nettoyer un tracé à main levée (outil Crayon). */
function simplifyPoly(pts: Poly, eps: number): Poly {
  if (pts.length < 3) return pts;
  let dmax = 0, idx = 0;
  const [x1, y1] = pts[0]!, [x2, y2] = pts[pts.length - 1]!;
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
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

function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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

function StudioIllustrator() {
  const navigate = useNavigate();

  // Plan de travail (Artboard)
  const [sheetW, setSheetW] = useState(900);
  const [sheetH, setSheetH] = useState(2100);
  const [margin, setMargin] = useState(30);

  // Vue & Navigation (Zoom / Pan / Règles)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Pt>([0, 0]);
  const [isPanning, setIsPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const panOrigin = useRef<Pt>([0, 0]);

  // Calque Image de Référence + Vectorisation dynamique
  const [refImg, setRefImg] = useState<string | null>(null);
  const [refOpacity, setRefOpacity] = useState(0.45);
  const [refScale, setRefScale] = useState(100);
  const [refRot, setRefRot] = useState(0);
  const [refX, setRefX] = useState(0);
  const [refY, setRefY] = useState(0);
  const [traceThresh, setTraceThresh] = useState(128);
  const [traceInvert, setTraceInvert] = useState(false);

  // Outils & Contraintes
  const [tool, setTool] = useState<Tool>("select");
  const [snapGrid, setSnapGrid] = useState(true);
  const [gridStep, setGridStep] = useState(10);
  const [mirrorH, setMirrorH] = useState(true);
  const [mirrorV, setMirrorV] = useState(false);

  // Objets & Historique
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [history, setHistory] = useState<Shape[][]>([]);
  const [redoStack, setRedoStack] = useState<Shape[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState<number | null>(null);

  // Interactions de transformation (Boîte englobante Illustrator : déplacement, 8 poignées scale, rotation)
  const [transformMode, setTransformMode] = useState<
    | null
    | { type: "move"; startPt: Pt; origPts: Poly }
    | { type: "scale"; handle: string; origBox: BBox; origPts: Poly }
    | { type: "rotate"; center: Pt; startAngle: number; origPts: Poly }
    | { type: "node"; nodeIdx: number }
  >(null);

  // Outil Plume de Bézier (ancres + poignées tangentes) & Crayon libre
  const [penAnchors, setPenAnchors] = useState<Anchor[]>([]);
  const [draggingHandle, setDraggingHandle] = useState(false);
  const [pencilPts, setPencilPts] = useState<Poly>([]);
  const [dragShapeStart, setDragShapeStart] = useState<Pt | null>(null);
  const [cursorPt, setCursorPt] = useState<Pt | null>(null);

  // Paramètres avancés
  const [polySides, setPolySides] = useState(6);
  const [starMode, setStarMode] = useState(false);
  const [textInput, setTextInput] = useState("AHT DESIGN");
  const [textSize, setTextSize] = useState(90);
  const [stencilMode, setStencilMode] = useState(true);
  const [offsetMm, setOffsetMm] = useState(8);
  const [radialCount, setRadialCount] = useState(8);
  const [gridCols, setGridCols] = useState(2);
  const [gridRows, setGridRows] = useState(2);
  const [gridGap, setGridGap] = useState(20);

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

  // Tous les tracés finaux incluant les symétries temps réel
  const allCuts = useMemo(() => {
    const out: Poly[] = [];
    for (const s of shapes) {
      if (s.visible === false) continue;
      out.push(s.pts);
      if (mirrorH) out.push(s.pts.map(([x, y]) => [sheetW - x, y]));
      if (mirrorV) out.push(s.pts.map(([x, y]) => [x, sheetH - y]));
      if (mirrorH && mirrorV) out.push(s.pts.map(([x, y]) => [sheetW - x, sheetH - y]));
    }
    return out;
  }, [shapes, mirrorH, mirrorV, sheetW, sheetH]);

  // SYNCHRONISATION AUTOMATIQUE EN TEMPS RÉEL VERS LA PAGE PRINCIPALE (/)
  useEffect(() => {
    syncStudioLive(allCuts, sheetW, sheetH);
  }, [allCuts, sheetW, sheetH]);

  // Raccourcis clavier Adobe Illustrator
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.code === "Space") { e.preventDefault(); setSpaceDown(true); return; }
      if (e.key === "Escape") {
        setPenAnchors([]); setPencilPts([]); setDragShapeStart(null); setTransformMode(null);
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
              s.id === selectedId && s.pts.length > 3
                ? { ...s, pts: s.pts.filter((_, idx) => idx !== selectedNodeIdx) }
                : s,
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
      else if (e.key.toLowerCase() === "h") setTool("hand");
      else if (e.key.toLowerCase() === "z") setTool("zoom");
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [penAnchors, selectedId, selectedNodeIdx, tool, shapes]);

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
    commitShapes((prev) => [...prev, { id, name, pts, closed, visible: true }]);
    setSelectedId(id);
  }

  function finishPen(closed: boolean) {
    if (penAnchors.length < 2) { setPenAnchors([]); return; }
    const poly = anchorsToPoly(penAnchors, closed, 18);
    addShape("Tracé Plume", poly, closed);
    setPenAnchors([]);
    setDraggingHandle(false);
  }

  /** Vectorisation dynamique intégrée dans l'atelier (comme "Vectorisation de l'image" dans Illustrator). */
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
      visible: true,
    }));
    commitShapes((prev) => [...prev, ...newShapes]);
    setTool("node");
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (e.button === 1 || spaceDown || tool === "hand") {
      setIsPanning(true);
      panOrigin.current = [e.clientX - pan[0], e.clientY - pan[1]];
      return;
    }
    if (tool === "zoom") {
      setZoom((z) => Math.max(0.25, Math.min(8, +(z + (e.altKey ? -0.35 : 0.35)).toFixed(2))));
      return;
    }
    if (e.button !== 0) return;
    const pt = toBoardCoords(e.clientX, e.clientY);

    if (tool === "select") {
      setSelectedId(null);
      return;
    }
    if (tool === "node") {
      setSelectedNodeIdx(null);
      return;
    }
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
    } else if (tool === "rect" || tool === "ellipse" || tool === "polygon") {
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

    // Poignées tangentes de Bézier lors du glisser avec l'outil Plume (P)
    if (tool === "pen" && draggingHandle && penAnchors.length > 0) {
      setPenAnchors((prev) =>
        prev.map((a, idx) => {
          if (idx !== prev.length - 1) return a;
          const dx = rawPt[0] - a.x;
          const dy = rawPt[1] - a.y;
          return { ...a, outX: a.x + dx, outY: a.y + dy, inX: a.x - dx, inY: a.y - dy };
        }),
      );
      return;
    }

    // Crayon libre (N)
    if (tool === "pencil" && pencilPts.length > 0) {
      setPencilPts((prev) => [...prev, rawPt]);
      return;
    }

    // Transformations actives (Déplacement, Redimensionnement 8 poignées, Rotation, Édition de nœud)
    if (!transformMode || !selectedId) return;

    if (transformMode.type === "node") {
      setShapes((prev) =>
        prev.map((s) =>
          s.id === selectedId
            ? { ...s, pts: s.pts.map((p, i) => (i === transformMode.nodeIdx ? snapPt : p)) }
            : s,
        ),
      );
    } else if (transformMode.type === "move") {
      const dx = snapPt[0] - transformMode.startPt[0];
      const dy = snapPt[1] - transformMode.startPt[1];
      setShapes((prev) =>
        prev.map((s) =>
          s.id === selectedId ? { ...s, pts: transformMode.origPts.map(([x, y]) => [x + dx, y + dy]) } : s,
        ),
      );
    } else if (transformMode.type === "rotate") {
      const curAngle = Math.atan2(rawPt[1] - transformMode.center[1], rawPt[0] - transformMode.center[0]);
      let delta = curAngle - transformMode.startAngle;
      if (e.shiftKey) {
        const step = (15 * Math.PI) / 180;
        delta = Math.round(delta / step) * step;
      }
      const cos = Math.cos(delta), sin = Math.sin(delta);
      const [cx, cy] = transformMode.center;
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
      if (h.includes("s")) max
