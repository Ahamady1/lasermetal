import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CUSTOM_AUTO_DESIGNS,
  LIBRARY_MOTIFS,
  PRESETS,
  THICKNESSES,
  bridgeToRectPoly,
  computeLayout,
  generateAutoBridges,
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
      { title: "LaserMetal Pro — Studio CNC Ultra-Simple" },
      { name: "description", content: "Importez un dessin, activez les ponts automatiques anti-chute et exportez en DXF 1:1 et G-Code." },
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
      if (pts.length >= 3) polys.push(pts.map(([x, y]) => [x, -y] as Pt));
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
    if (code === 2 && val === "ENTITIES") { inEntities = true; continue; }
    if (!inEntities) continue;
    if (code === 0) {
      flushEntity();
      if (val === "ENDSEC" || val === "EOF") break;
      entityType = val;
      continue;
    }
    if (entityType === "LWPOLYLINE") {
      if (code === 10) { lastX = parseFloat(val); hasX = true; }
      else if (code === 20 && hasX) { lastY = parseFloat(val); pts.push([lastX, lastY]); hasX = false; }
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
      const steps = Math.min(180, Math.max(12, Math.round(len / 3)));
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
  if (cfg.decimals === 0) return `${Math.round(amount).toLocaleString("fr-FR")} ${cfg.symbol}`;
  return `${amount.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cfg.symbol}`;
}

function App() {
  const navigate = useNavigate();

  // --- AUTHENTIFICATION CLOUD SUPABASE ---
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

  const [pendingExport, setPendingExport] = useState<"dxf" | "gcode" | "pdf" | "nested_dxf" | null>(null);
  const [exportCodeInput, setExportCodeInput] = useState("");
  const [exportCodeError, setExportCodeError] = useState<string | null>(null);
  const [verifiedExportCode, setVerifiedExportCode] = useState<string | null>(null);

  // --- ADMIN CLOUD ---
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
    try {
      const list = await cloudListAdminCodes(master);
      setAdminCodes(list);
    } catch {
      setAdminMasterError("Erreur de connexion Supabase.");
    }
    setAdminLoading(false);
  }

  // --- MODE INTERFACE : EXPRESS (3 ÉTAPES) VS EXPERT ---
  const [expertMode, setExpertMode] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

  // --- ÉTAPE 1 : SOURCE (PHOTO, DXF, CATALOGUE, TEXTE) ---
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>("Aucun fichier chargé");
  const [threshold, setThreshold] = useState(128);
  const [invertColors, setInvertColors] = useState(true);
  const [symH, setSymH] = useState(false);
  const [stencilText, setStencilText] = useState("AHT DESIGN");
  const [activeCustomId, setActiveCustomId] = useState<CustomAutoDesignId | null>(null);
  const [activeLibraryId, setActiveLibraryId] = useState<LibraryMotifId | null>(null);
  const [trace, setTrace] = useState<{ polys: Poly[]; w: number; h: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // --- ÉTAPE 2 : RÉGLER LA TÔLE ---
  const [w, setW] = useState(1240);
  const [h, setH] = useState(1500);
  const [thick, setThick] = useState<number>(2);
  const [margin, setMargin] = useState(35);
  const [isDoubleLeaf, setIsDoubleLeaf] = useState(false);
  const [centerGapMm, setCenterGapMm] = useState(12);
  const [mode, setMode] = useState<"fit" | "stretch" | "tile">("fit");
  const [tileW, setTileW] = useState(300);

  // --- ÉTAPE 3 : ANTI-CHUTE & PONTS AUTOMATIQUES ---
  const [autoBridgeEnabled, setAutoBridgeEnabled] = useState(true);
  const [bridgeWidthMm, setBridgeWidthMm] = useState<number>(4);
  const [manualBridges, setManualBridges] = useState<BridgeSegment[]>([]);
  const [manualBridgeMode, setManualBridgeMode] = useState(false);
  const [bridgeStartPt, setBridgeStartPt] = useState<Pt | null>(null);

  // --- EXPERT : IMBRICATION & TARIFS ---
  const [stdSheetId, setStdSheetId] = useState<string>("s_2500_1250");
  const [nestQuantity, setNestQuantity] = useState<number>(2);
  const [currency, setCurrency] = useState<CurrencyCode>("FCFA");
  const [steelPricePerKg, setSteelPricePerKg] = useState(850);
  const [cutPricePerMeter, setCutPricePerMeter] = useState(1200);
  const [workshopName, setWorkshopName] = useState("AHT DESIGN");
  const [clientName, setClientName] = useState("");

  // --- AFFICHAGE PLAN ---
  const [metalFinish, setMetalFinish] = useState<"black" | "corten" | "steel" | "inox">("black");
  const [lightBackdrop, setLightBackdrop] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [panOffset, setPanOffset] = useState<Pt>([0, 0]);

  const leafW = isDoubleLeaf ? Math.max(250, Math.round((w - centerGapMm) / 2)) : w;
  const leafH = h;
  const innerDrawW = Math.max(200, leafW - 2 * margin);
  const innerDrawH = Math.max(200, leafH - 2 * margin);

  // Recalcul automatique des modèles paramétriques
  useEffect(() => {
    if (!activeCustomId) return;
    setTrace(generateCustomSizedMotif(activeCustomId, innerDrawW, innerDrawH, { kickplateMm: 600 }));
  }, [activeCustomId, innerDrawW, innerDrawH]);

  // Re-vectorisation instantanée si l'utilisateur ajuste le seuil ou l'inversion sur une photo
  useEffect(() => {
    if (!sourcePreviewUrl) return;
    let cancelled = false;
    runImageVectorize(sourcePreviewUrl, threshold, invertColors, symH).then((res) => {
      if (!cancelled && res) setTrace(res);
    });
    return () => { cancelled = true; };
  }, [sourcePreviewUrl, threshold, invertColors, symH]);

  async function runImageVectorize(src: string, thresh: number, inv: boolean, mirror: boolean) {
    try {
      const img = await loadImage(src);
      const targetMax = 1800;
      const k = targetMax / Math.max(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.filter = "blur(2px)";
      ctx.drawImage(img, 0, 0, c.width, c.height);
      ctx.filter = "none";

      if (mirror) {
        const halfW = Math.floor(c.width / 2);
        ctx.save();
        ctx.translate(c.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(c, 0, 0, halfW, c.height, 0, 0, halfW, c.height);
        ctx.restore();
      }

      const id = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < id.data.length; i += 4) {
        const l = 0.299 * id.data[i]! + 0.587 * id.data[i + 1]! + 0.114 * id.data[i + 2]!;
        let isDark = l < thresh;
        if (inv) isDark = !isDark;
        const v = isDark ? 0 : 255;
        id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
        id.data[i + 3] = 255;
      }

      const ImageTracer = (await import("imagetracerjs")).default;
      const td = ImageTracer.imagedataToTracedata(id, {
        numberofcolors: 2,
        colorsampling: 0,
        pal: [{ r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 255, b: 255, a: 255 }],
        ltres: 0.9,
        qtres: 0.9,
        pathomit: 22,
        rightangleenhance: false,
        blurradius: 0,
      });
      return { polys: tracedataToPolys(td), w: c.width, h: c.height };
    } catch {
      return null;
    }
  }

  // --- CALCUL DES PONTS AUTOMATIQUES ANTI-CHUTE ---
  const autoBridges = useMemo(() => {
    if (!autoBridgeEnabled || !trace || trace.polys.length === 0) return [];
    // Mettre les polygones à l'échelle de la zone utile en mm pour calculer des ponts exacts
    const scaleX = innerDrawW / Math.max(1, trace.w);
    const scaleY = innerDrawH / Math.max(1, trace.h);
    const scaledPolys: Poly[] = trace.polys.map((p) =>
      p.map(([x, y]) => [x * scaleX, y * scaleY] as Pt),
    );
    return generateAutoBridges(scaledPolys, innerDrawW, innerDrawH, bridgeWidthMm);
  }, [autoBridgeEnabled, trace, innerDrawW, innerDrawH, bridgeWidthMm]);

  const allBridges = useMemo(
    () => [...autoBridges, ...manualBridges],
    [autoBridges, manualBridges],
  );

  const leftLeafLayout = useMemo(
    () =>
      computeLayout(trace?.polys ?? [], trace?.w ?? 0, trace?.h ?? 0, {
        w: leafW,
        h: leafH,
        margin,
        mode,
        tileW,
        angleDeg: 0,
        bridges: allBridges,
      }),
    [trace, leafW, leafH, margin, mode, tileW, allBridges],
  );

  const rightLeafCuts = useMemo(
    () => (isDoubleLeaf ? mirrorPolysHorizontal(leftLeafLayout.cuts, leafW) : []),
    [isDoubleLeaf, leftLeafLayout.cuts, leafW],
  );

  const rightLeafBridgePolys = useMemo(
    () => (isDoubleLeaf ? mirrorPolysHorizontal(leftLeafLayout.bridgePolys, leafW) : []),
    [isDoubleLeaf, leftLeafLayout.bridgePolys, leafW],
  );

  // --- CALCULS POIDS, PRIX, AVANCE & NESTING ---
  const machineType: "laser" | "plasma" = bridgeWidthMm <= 5 ? "laser" : "plasma";
  const feedRateRecommended = recommendedFeedRate(machineType, thick);
  const leafMultiplier = isDoubleLeaf ? 2 : 1;
  const singleStats = sheetStats(leafW, leafH, thick, leftLeafLayout.cutoutAreaM2);
  const grossWeight = singleStats.grossWeight * leafMultiplier;
  const netWeight = singleStats.netWeight * leafMultiplier;
  const totalCutLengthMeters = leftLeafLayout.cutLengthMeters * leafMultiplier;
  const estimatedTotalCost = grossWeight * steelPricePerKg + totalCutLengthMeters * cutPricePerMeter;

  const floatingCount = autoBridgeEnabled ? 0 : leftLeafLayout.floatingIndices.length;

  const selectedStdSheet = useMemo(
    () => STANDARD_SHEETS.find((s) => s.id === stdSheetId) ?? STANDARD_SHEETS[1]!,
    [stdSheetId],
  );
  const nestingResult = useMemo(
    () =>
      computeSheetNesting(
        leafW,
        leftLeafLayout.totalH,
        isDoubleLeaf ? Math.max(2, nestQuantity) : Math.max(1, nestQuantity),
        selectedStdSheet.w,
        selectedStdSheet.h,
        8,
        10,
      ),
    [leafW, leftLeafLayout.totalH, isDoubleLeaf, nestQuantity, selectedStdSheet],
  );

  // --- IMPORTATION FICHIER UNIVERSELLE (IMAGE, DXF, SVG) ---
  async function handleUniversalUpload(file?: File) {
    if (!file) return;
    setErr(null);
    setBusy("Traitement du fichier…");
    setActiveCustomId(null);
    setActiveLibraryId(null);
    setManualBridges([]);
    setSourceLabel(file.name);

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith(".dxf") || lower.endsWith(".svg")) {
        setSourcePreviewUrl(null);
        const text = await file.text();
        const parsed = lower.endsWith(".dxf") ? parseExternalDXF(text) : parseExternalSVG(text);
        if (parsed.polys.length === 0) {
          setErr("Aucun contour fermé trouvé dans ce fichier.");
        } else {
          setTrace(parsed);
          setMobilePanelOpen(false);
        }
      } else {
        const res = await fileToDataUrl(file);
        setSourcePreviewUrl(res.url);
        const vec = await runImageVectorize(res.url, threshold, invertColors, symH);
        if (vec && vec.polys.length > 0) {
          setTrace(vec);
          setMobilePanelOpen(false);
        } else {
          setErr("Impossible d'extraire des contours nets sur cette image.");
        }
      }
    } catch {
      setErr("Erreur lors du chargement du fichier.");
    }
    setBusy(null);
  }

  function applyQuickPreset(presetId: string) {
    const p = PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setW(p.w);
    setH(p.h);
    setIsDoubleLeaf(!!p.doubleLeaf);
  }

  function applyQuickModel(type: "custom" | "library" | "text", id?: string) {
    setSourcePreviewUrl(null);
    setManualBridges([]);
    setErr(null);
    if (type === "custom" && id) {
      setActiveLibraryId(null);
      setActiveCustomId(id as CustomAutoDesignId);
      setSourceLabel(CUSTOM_AUTO_DESIGNS.find((x) => x.id === id)?.label ?? "Modèle sur mesure");
      setTrace(generateCustomSizedMotif(id as CustomAutoDesignId, innerDrawW, innerDrawH, { kickplateMm: 600 }));
    } else if (type === "library" && id) {
      setActiveCustomId(null);
      setActiveLibraryId(id as LibraryMotifId);
      setSourceLabel(LIBRARY_MOTIFS.find((x) => x.id === id)?.label ?? "Catalogue");
      setTrace(generateLibraryMotif(id as LibraryMotifId));
    } else if (type === "text") {
      setActiveCustomId(null);
      setActiveLibraryId(null);
      setSourceLabel(`Texte : ${stencilText}`);
      setTrace(generateStencilTextPolys(stencilText, true));
    }
    setMobilePanelOpen(false);
  }

  // --- GESTION AUTH & EXPORTS ---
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
    } else {
      setLoginError("Code d'accès invalide ou expiré.");
    }
  }

  function executeExport(target: "dxf" | "gcode" | "pdf" | "nested_dxf") {
    const baseName = `lasermetal_${w}x${h}`;
    if (target === "dxf") {
      if (isDoubleLeaf) {
        download(`${baseName}_Gauche.dxf`, toDXF(leftLeafLayout.outer, leftLeafLayout.cuts, leftLeafLayout.totalH, [], leftLeafLayout.bridgePolys), "application/dxf");
        setTimeout(() => {
          download(`${baseName}_Droit.dxf`, toDXF(leftLeafLayout.outer, rightLeafCuts, leftLeafLayout.totalH, [], rightLeafBridgePolys), "application/dxf");
        }, 300);
      } else {
        download(`${baseName}.dxf`, toDXF(leftLeafLayout.outer, leftLeafLayout.cuts, leftLeafLayout.totalH, [], leftLeafLayout.bridgePolys), "application/dxf");
      }
    } else if (target === "gcode") {
      download(
        `${baseName}.nc`,
        toGCode(leftLeafLayout.outer, leftLeafLayout.cuts, { machineType, thicknessMm: thick, totalH: leftLeafLayout.totalH }),
        "text/plain",
      );
    } else if (target === "nested_dxf") {
      download(
        `Calepinage_${selectedStdSheet.w}x${selectedStdSheet.h}_${baseName}.dxf`,
        buildNestedSheetDXF(nestingResult, leftLeafLayout.outer, leftLeafLayout.cuts, leafW, leftLeafLayout.totalH),
        "application/dxf",
      );
    } else if (target === "pdf") {
      openQuotePDF();
    }
  }

  function requestProtectedExport(type: "dxf" | "gcode" | "pdf" | "nested_dxf") {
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
      setExportCodeError("Code de téléchargement invalide ou quota atteint.");
      return;
    }
    setVerifiedExportCode(cleaned);
    const target = pendingExport;
    setPendingExport(null);
    if (target) executeExport(target);
  }

  function openQuotePDF() {
    if (!trace) return;
    const today = new Date().toLocaleDateString("fr-FR");
    const ref = `DEV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><title>Devis ${ref}</title>
<style>body{font-family:Arial,sans-serif;padding:28px;color:#0f172a}.top{display:flex;justify-content:space-between;border-bottom:3px solid #ea580c;padding-bottom:12px;margin-bottom:18px}table{width:100%;border-collapse:collapse;margin-top:16px}th{background:#0f172a;color:#fff;padding:8px;text-align:left}td{border-bottom:1px solid #e2e8f0;padding:8px}.right{text-align:right}.total{font-weight:900;color:#ea580c;font-size:15px}</style></head>
<body>
<div class="top"><div><strong style="font-size:20px">${escapeHtml(workshopName)}</strong><br/><span style="font-size:12px;color:#475569">Découpe Laser & Plasma CNC</span></div><div class="right"><strong>DEVIS ${ref}</strong><br/>Date : ${today}<br/>Client : ${escapeHtml(clientName || "Atelier / Particulier")}</div></div>
<p><strong>Dimensions :</strong> ${w} × ${h} mm · <strong>Épaisseur :</strong> ${thick} mm · <strong>Ponts anti-chute :</strong> ${allBridges.length} (${bridgeWidthMm} mm)</p>
<table><thead><tr><th>Désignation</th><th class="right">Quantité</th><th class="right">Montant</th></tr></thead>
<tbody>
<tr><td>Tôle acier ${thick} mm (Poids brut : ${grossWeight.toFixed(1)} kg / Net : ${netWeight.toFixed(1)} kg)</td><td class="right">${grossWeight.toFixed(1)} kg</td><td class="right">${formatMoney(grossWeight * steelPricePerKg, currency)}</td></tr>
<tr><td>Découpe CNC ${machineType.toUpperCase()} (${leftLeafLayout.cuts.length * leafMultiplier} contours)</td><td class="right">${totalCutLengthMeters.toFixed(2)} m</td><td class="right">${formatMoney(totalCutLengthMeters * cutPricePerMeter, currency)}</td></tr>
<tr class="total"><td colspan="2">TOTAL ESTIMÉ HORS POSE</td><td class="right">${formatMoney(estimatedTotalCost, currency)}</td></tr>
</tbody></table>
<script>window.onload=()=>setTimeout(()=>window.print(),250);</script></body></html>`;
    const win = window.open("", "_blank");
    if (win) { win.document.write(html); win.document.close(); }
  }

  // --- ÉCRAN DE CONNEXION ---
  if (!isUnlocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0d0d0d] p-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-zinc-900 p-8 shadow-2xl">
          <div className="mb-6 flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/10">
              <div className="h-4 w-4 rotate-45 bg-orange-500" />
            </div>
            <div>
              <h1 className="text-xl font-black">LaserMetal <span className="text-orange-500">Pro</span></h1>
              <p className="font-mono text-xs text-zinc-400">Studio CNC ultra-simple</p>
            </div>
          </div>
          <form onSubmit={handlePlatformLogin} className="space-y-4">
            <input
              type="password"
              className="w-full rounded-2xl border border-white/15 bg-black/60 px-4 py-3.5 text-center font-mono text-base tracking-[0.25em] text-white uppercase outline-none focus:border-orange-500"
              placeholder="CODE ATELIER"
              value={loginCode}
              onChange={(e) => setLoginCode(e.target.value)}
              autoFocus
            />
            {loginError && <p className="text-xs text-red-400">{loginError}</p>}
            <button
              type="submit"
              disabled={authChecking}
              className="w-full rounded-2xl bg-gradient-to-r from-orange-600 to-amber-500 py-3.5 text-sm font-black text-white shadow-lg"
            >
              {authChecking ? "Vérification…" : "Ouvrir le studio"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex h-screen flex-col overflow-hidden font-sans ${lightBackdrop ? "bg-slate-100 text-slate-900" : "bg-[#0d0d0d] text-white"}`}>
      {/* MODALE GUIDE RAPIDE */}
      {guideModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900 p-6 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <h2 className="text-sm font-black text-orange-400">Guide rapide en 30 secondes</h2>
              <button onClick={() => setGuideModalOpen(false)} className="text-zinc-400 hover:text-white">✕</button>
            </div>
            <ol className="space-y-3 text-xs leading-relaxed text-zinc-300">
              <li><strong className="text-white">1. Charger mon image :</strong> Importez une photo, un dessin noir & blanc ou un fichier DXF/SVG (ou choisissez un modèle prêt à découper).</li>
              <li><strong className="text-white">2. Régler la tôle :</strong> Ajustez la largeur, la hauteur et l'épaisseur de l'acier en millimètres.</li>
              <li><strong className="text-white">3. Anti-chute automatique :</strong> Laissez l'interrupteur vert actif pour relier automatiquement toutes les pièces intérieures au cadre.</li>
              <li><strong className="text-white">4. Télécharger :</strong> Cliquez sur <strong>TÉLÉCHARGER LE DXF</strong> ou <strong>GÉNÉRER G-CODE CNC</strong> en haut.</li>
            </ol>
          </div>
        </div>
      )}

      {/* MODALE ADMIN CODES CLOUD */}
      {adminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-black uppercase">Administration Codes Cloud (Supabase)</h2>
              <button onClick={() => setAdminModalOpen(false)} className="text-slate-400 hover:text-slate-700">✕</button>
            </div>
            {!adminAuthed ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const k = adminMasterInput.trim().toUpperCase();
                  if (k === ADMIN_MASTER_SECRET) {
                    setAdminAuthed(true);
                    setAdminMasterKey(k);
                    await refreshCloudCodes(k);
                  } else {
                    setAdminMasterError("Code maître incorrect.");
                  }
                }}
                className="space-y-3"
              >
                <input
                  type="password"
                  value={adminMasterInput}
                  onChange={(e) => setAdminMasterInput(e.target.value)}
                  placeholder="CODE MAÎTRE"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-center font-mono uppercase"
                  autoFocus
                />
                {adminMasterError && <p className="text-xs text-red-600">{adminMasterError}</p>}
                <button type="submit" className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white">Déverrouiller</button>
              </form>
            ) : (
              <div className="space-y-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const rnd = Math.random().toString(36).substring(2, 7).toUpperCase();
                    const prefix = newCodeScope === "platform" ? "AHT-ACC" : "AHT-DXF";
                    const code = (newCodeCustomValue.trim() || `${prefix}-${rnd}`).toUpperCase();
                    setAdminLoading(true);
                    await cloudCreateAdminCode(adminMasterKey, {
                      code,
                      scope: newCodeScope,
                      label: newCodeLabel.trim() || "Client Atelier",
                      maxUses: newCodeMaxUses > 0 ? newCodeMaxUses : null,
                    });
                    setNewCodeLabel("");
                    setNewCodeCustomValue("");
                    await refreshCloudCodes(adminMasterKey);
                  }}
                  className="grid grid-cols-2 gap-2 rounded-xl bg-orange-50 p-3 text-xs sm:grid-cols-4"
                >
                  <select value={newCodeScope} onChange={(e) => setNewCodeScope(e.target.value as "platform" | "export")} className="rounded-lg border bg-white px-2 py-1.5 font-bold">
                    <option value="export">Export DXF/CNC</option>
                    <option value="platform">Accès Studio</option>
                  </select>
                  <input value={newCodeLabel} onChange={(e) => setNewCodeLabel(e.target.value)} placeholder="Nom client" className="rounded-lg border bg-white px-2 py-1.5" />
                  <input value={newCodeCustomValue} onChange={(e) => setNewCodeCustomValue(e.target.value)} placeholder="Code (auto)" className="rounded-lg border bg-white px-2 py-1.5 font-mono uppercase" />
                  <select value={newCodeMaxUses} onChange={(e) => setNewCodeMaxUses(+e.target.value)} className="rounded-lg border bg-white px-2 py-1.5 font-mono font-bold">
                    <option value={1}>1 fois</option>
                    <option value={3}>3 fois</option>
                    <option value={10}>10 fois</option>
                    <option value={0}>Illimité</option>
                  </select>
                  <button type="submit" disabled={adminLoading} className="col-span-2 rounded-lg bg-orange-600 py-2 font-bold text-white sm:col-span-4">
                    + Créer le code dans le Cloud
                  </button>
                </form>

                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {adminCodes.map((c) => (
                    <div key={c.id} className="flex items-center justify-between rounded-xl border p-2.5 text-xs">
                      <div>
                        <span className="font-mono font-black">{c.code}</span>{" "}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">{c.scope}</span>
                        <div className="text-[10px] text-slate-500">{c.label} · {c.used_count}/{c.max_uses ?? "∞"}</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => { navigator.clipboard?.writeText(c.code); setCopiedCodeId(c.id); setTimeout(() => setCopiedCodeId(null), 1500); }}
                          className="rounded border px-2 py-1 font-semibold"
                        >
                          {copiedCodeId === c.id ? "Copié ✓" : "Copier"}
                        </button>
                        <button
                          onClick={async () => { await cloudToggleAdminCode(adminMasterKey, c.id); await refreshCloudCodes(adminMasterKey); }}
                          className={`rounded px-2 py-1 font-bold ${c.active ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}
                        >
                          {c.active ? "Actif" : "Suspendu"}
                        </button>
                        <button
                          onClick={async () => { await cloudDeleteAdminCode(adminMasterKey, c.id); await refreshCloudCodes(adminMasterKey); }}
                          className="rounded bg-red-50 px-2 py-1 text-red-600"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALE CODE EXPORT */}
      {pendingExport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-xs font-black uppercase text-orange-600">Code de téléchargement</span>
              <button onClick={() => setPendingExport(null)} className="text-slate-400">✕</button>
            </div>
            <form onSubmit={confirmProtectedExport} className="space-y-3">
              <input
                type="password"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-center font-mono text-base uppercase"
                placeholder="AHT-DXF-..."
                value={exportCodeInput}
                onChange={(e) => setExportCodeInput(e.target.value)}
                autoFocus
              />
              {exportCodeError && <p className="text-xs text-red-600">{exportCodeError}</p>}
              <button type="submit" disabled={authChecking} className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white">
                {authChecking ? "Validation…" : "Valider & Télécharger"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== BARRE SUPÉRIEURE ULTRA-CLAIRE ==================== */}
      <header className={`flex h-16 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-5 ${lightBackdrop ? "border-slate-200 bg-white" : "border-white/10 bg-[#141414]"}`}>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-orange-500/40 bg-orange-500/15">
            <div className="h-4 w-4 rotate-45 border-2 border-orange-500 bg-orange-500/30" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-black tracking-tight sm:text-lg">
                LaserMetal <span className="text-orange-500">Pro</span>
              </h1>
              <span className="hidden rounded-full bg-orange-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-orange-400 sm:inline">
                {expertMode ? "Mode Expert" : "Studio CNC ultra-simple"}
              </span>
            </div>
            <p className="hidden font-mono text-[11px] text-zinc-400 sm:block">
              {w} × {h} mm · Acier {thick} mm · {allBridges.length} pont{allBridges.length > 1 ? "s" : ""} anti-chute
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!trace}
            onClick={() => requestProtectedExport("dxf")}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-500 px-3.5 py-2.5 text-xs font-black text-white shadow-lg shadow-orange-600/25 transition hover:brightness-110 disabled:opacity-40 sm:px-4"
          >
            <span>⬇ TÉLÉCHARGER LE DXF</span>
          </button>

          <button
            type="button"
            disabled={!trace}
            onClick={() => requestProtectedExport("gcode")}
            className={`hidden items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition disabled:opacity-40 md:flex ${
              lightBackdrop
                ? "border-slate-300 bg-slate-900 text-white hover:bg-slate-800"
                : "border-white/15 bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <span>⚙ GÉNÉRER G-CODE CNC</span>
          </button>

          <button
            type="button"
            onClick={() => setExpertMode((v) => !v)}
            className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
              expertMode
                ? "border-orange-500 bg-orange-500/20 text-orange-400"
                : lightBackdrop
                  ? "border-slate-300 bg-slate-100 text-slate-700"
                  : "border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10"
            }`}
          >
            {expertMode ? "Mode Simple" : "Mode Expert"}
          </button>

          <button
            type="button"
            onClick={() => setGuideModalOpen(true)}
            className={`hidden rounded-xl border px-3 py-2 text-xs font-semibold sm:inline-block ${
              lightBackdrop ? "border-slate-200 text-slate-600" : "border-white/15 text-zinc-300 hover:bg-white/10"
            }`}
          >
            ? Guide rapide
          </button>
        </div>
      </header>

      {/* ==================== CORPS PRINCIPAL : 3 ÉTAPES À GAUCHE + PLAN AU CENTRE ==================== */}
      <div className="relative grid min-h-0 flex-1 lg:grid-cols-[430px_1fr]">
        {/* COLONNE GAUCHE : LES 3 BLOCS ESSENTIELS */}
        <aside
          className={`${
            mobilePanelOpen
              ? "fixed inset-x-0 top-16 bottom-16 z-40 flex flex-col overflow-y-auto p-4 shadow-2xl lg:static lg:inset-auto"
              : "hidden lg:flex lg:flex-col lg:overflow-y-auto lg:p-4"
          } space-y-4 border-r ${
            lightBackdrop ? "border-slate-200 bg-slate-50" : "border-white/10 bg-[#121212]"
          }`}
        >
          {/* BLOC 1 : CHARGER MON IMAGE */}
          <section className={`rounded-2xl border p-4 ${lightBackdrop ? "border-slate-200 bg-white" : "border-white/10 bg-[#1b1b1e]"}`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider text-orange-500">
                1. Charger mon image
              </h2>
              <button
                type="button"
                onClick={() => navigate({ to: "/collections" })}
                className="font-mono text-[11px] font-bold text-amber-400 hover:underline"
              >
                Galerie 24 modèles →
              </button>
            </div>

            <div className="flex items-center gap-3">
              <label className="flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-orange-500/50 bg-orange-500/10 px-3 py-3.5 text-center transition hover:bg-orange-500/20">
                <span className="text-xs font-black text-orange-400">
                  ↑ IMPORTER PHOTO OU DESSIN
                </span>
                <span className="mt-0.5 text-[10px] text-zinc-400">
                  JPG, PNG, Croquis, DXF, SVG
                </span>
                <input
                  type="file"
                  accept="image/*,.dxf,.svg,image/svg+xml"
                  className="hidden"
                  onChange={(e) => handleUniversalUpload(e.target.files?.[0])}
                />
              </label>

              {sourcePreviewUrl && (
                <img
                  src={sourcePreviewUrl}
                  alt="Miniature"
                  className="h-16 w-16 shrink-0 rounded-xl border border-white/20 bg-white object-contain p-1"
                />
              )}
            </div>

            <div className="mt-2 truncate font-mono text-[11px] text-zinc-400">
              Actif : <strong className={lightBackdrop ? "text-slate-900" : "text-white"}>{sourceLabel}</strong>
            </div>

            {/* Réglages rapides si une photo est chargée */}
            {sourcePreviewUrl && (
              <div className="mt-3 space-y-2 border-t border-white/10 pt-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Contraste N&B ({threshold})</span>
                  <input
                    type="range"
                    min={30}
                    max={225}
                    value={threshold}
                    onChange={(e) => setThreshold(+e.target.value)}
                    className="w-36 accent-orange-500"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                    <input type="checkbox" checked={invertColors} onChange={(e) => setInvertColors(e.target.checked)} className="accent-orange-500" />
                    <span>Silhouette en métal plein</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                    <input type="checkbox" checked={symH} onChange={(e) => setSymH(e.target.checked)} className="accent-orange-500" />
                    <span>Symétrie G/D</span>
                  </label>
                </div>
              </div>
            )}

            {/* Raccourcis modèles prêts en 1 clic */}
            <div className="mt-3 border-t border-white/10 pt-2.5">
              <div className="mb-1.5 text-[10px] font-bold uppercase text-zinc-400">Ou démarrer avec un modèle prêt :</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyQuickModel("custom", "auto_soubassement_grille")}
                  className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-left text-[11px] font-semibold hover:border-orange-500/50"
                >
                  Portail + Soubassement
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickModel("library", "mandala")}
                  className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-left text-[11px] font-semibold hover:border-orange-500/50"
                >
                  Rosace Mandalas
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickModel("library", "tree_of_life")}
                  className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-left text-[11px] font-semibold hover:border-orange-500/50"
                >
                  Arbre de Vie
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickModel("text")}
                  className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-left text-[11px] font-semibold hover:border-orange-500/50"
                >
                  Enseigne Texte Pochoir
                </button>
              </div>
            </div>
          </section>

          {/* BLOC 2 : RÉGLER LA TÔLE */}
          <section className={`rounded-2xl border p-4 ${lightBackdrop ? "border-slate-200 bg-white" : "border-white/10 bg-[#1b1b1e]"}`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-wider text-orange-500">
                2. Régler la tôle
              </h2>
              <select
                onChange={(e) => applyQuickPreset(e.target.value)}
                defaultValue=""
                className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${
                  lightBackdrop ? "border-slate-300 bg-slate-50 text-slate-800" : "border-white/15 bg-black/40 text-zinc-200"
                }`}
              >
                <option value="" disabled>Formats standards…</option>
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="w-24 text-zinc-400">Largeur (mm)</span>
                <input
                  type="number"
                  min={100}
                  max={6000}
                  value={w}
                  onChange={(e) => setW(Math.max(100, +e.target.value))}
                  className={`w-20 rounded-lg border px-2 py-1 font-mono font-bold ${
                    lightBackdrop ? "border-slate-300 bg-slate-50" : "border-white/15 bg-black/50 text-white"
                  }`}
                />
                <input
                  type="range"
                  min={300}
                  max={4000}
                  step={10}
                  value={Math.min(4000, w)}
                  onChange={(e) => setW(+e.target.value)}
                  className="flex-1 accent-orange-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="w-24 text-zinc-400">Hauteur (mm)</span>
                <input
                  type="number"
                  min={100}
                  max={4000}
                  value={h}
                  onChange={(e) => setH(Math.max(100, +e.target.value))}
                  className={`w-20 rounded-lg border px-2 py-1 font-mono font-bold ${
                    lightBackdrop ? "border-slate-300 bg-slate-50" : "border-white/15 bg-black/50 text-white"
                  }`}
                />
                <input
                  type="range"
                  min={300}
                  max={3000}
                  step={10}
                  value={Math.min(3000, h)}
                  onChange={(e) => setH(+e.target.value)}
                  className="flex-1 accent-orange-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-zinc-400">Épaisseur</span>
                <div className="flex gap-1.5">
                  {[1.5, 2, 3, 4].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setThick(t)}
                      className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold transition ${
                        thick === t
                          ? "bg-orange-600 text-white shadow-xs"
                          : lightBackdrop
                            ? "border border-slate-300 bg-slate-100 text-slate-700"
                            : "border border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {t} mm
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* BLOC 3 : ANTI-CHUTE & PONTS AUTOMATIQUES */}
          <section className={`rounded-2xl border p-4 ${lightBackdrop ? "border-slate-200 bg-white" : "border-white/10 bg-[#1b1b1e]"}`}>
            <h2 className="mb-3 text-xs font-black uppercase tracking-wider text-orange-500">
              3. Anti-chute & Ponts automatiques
            </h2>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-orange-500/40 bg-orange-500/10 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-sm">🔗</span>
                <span className="text-xs font-bold">
                  Vérifier la rigidité / Anti-chute{" "}
                  <strong className={autoBridgeEnabled ? "text-emerald-400" : "text-zinc-400"}>
                    ({autoBridgeEnabled ? "Actif ✓" : "Désactivé"})
                  </strong>
                </span>
              </div>
              <input
                type="checkbox"
                checked={autoBridgeEnabled}
                onChange={(e) => setAutoBridgeEnabled(e.target.checked)}
                className="h-5 w-5 accent-emerald-500"
              />
            </label>

            <div className="mt-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Épaisseur des ponts : <strong className={lightBackdrop ? "text-slate-900" : "text-white"}>{bridgeWidthMm} mm</strong></span>
                <span className="font-mono text-[10px] text-orange-400">{allBridges.length} pont{allBridges.length > 1 ? "s" : ""} posé{allBridges.length > 1 ? "s" : ""}</span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                step={1}
                value={bridgeWidthMm}
                onChange={(e) => setBridgeWidthMm(+e.target.value)}
                className="w-full accent-orange-500"
              />
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>Fin (Laser 2-4 mm)</span>
                <span>Fort (Plasma 6-10 mm)</span>
              </div>
            </div>

            {/* Voyant de sécurité découpe */}
            <div
              className={`mt-3 rounded-xl border px-3 py-2 text-xs font-semibold ${
                !trace
                  ? "border-white/10 bg-white/5 text-zinc-400"
                  : floatingCount === 0
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                    : "border-red-500/40 bg-red-500/15 text-red-400"
              }`}
            >
              {!trace
                ? "En attente d'un dessin ou d'une image…"
                : floatingCount === 0
                  ? `✓ 0 pièce détachée · 100 % stable pour la découpe`
                  : `⚠ ${floatingCount} pièce(s) flottante(s) risquent de tomber — activez Anti-chute !`}
            </div>
          </section>

          {/* BLOC EXPERT (UNIQUEMENT SI L'UTILISATEUR ACTIVE "MODE EXPERT") */}
          {expertMode && (
            <section className={`space-y-3 rounded-2xl border border-orange-500/40 p-4 text-xs ${lightBackdrop ? "bg-orange-50/50" : "bg-zinc-900"}`}>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-black uppercase text-orange-500">Options Expert Atelier</span>
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(true)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  Admin Codes
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsDoubleLeaf((v) => !v)}
                  className={`rounded-lg border py-1.5 font-bold ${isDoubleLeaf ? "border-orange-500 bg-orange-600 text-white" : "border-white/15 bg-white/5"}`}
                >
                  {isDoubleLeaf ? "Portail 2 Battants ✓" : "1 Vantail simple"}
                </button>
                <button
                  type="button"
                  onClick={() => { setManualBridgeMode((v) => !v); setBridgeStartPt(null); }}
                  className={`rounded-lg border py-1.5 font-bold ${manualBridgeMode ? "border-emerald-500 bg-emerald-600 text-white" : "border-white/15 bg-white/5"}`}
                >
                  {manualBridgeMode ? "Cliquer 2 pts sur plan" : "+ Pont manuel"}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span>Cadre soudure (mm) :</span>
                <input type="number" value={margin} onChange={(e) => setMargin(Math.max(0, +e.target.value))} className="w-20 rounded border border-white/15 bg-black/40 px-2 py-1 font-mono" />
              </div>

              {/* Imbrication sur feuille standard */}
              <div className="space-y-1.5 border-t border-white/10 pt-2">
                <div className="font-bold text-blue-400">Imbrication feuille standard :</div>
                <select value={stdSheetId} onChange={(e) => setStdSheetId(e.target.value)} className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1.5">
                  {STANDARD_SHEETS.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <div className="flex items-center justify-between text-[11px]">
                  <span>Capacité : <strong>{nestingResult.panelsPerSheet} / feuille</strong> (Chute {nestingResult.scrapPct.toFixed(0)}%)</span>
                  <button
                    type="button"
                    disabled={!trace || nestingResult.panelsPerSheet === 0}
                    onClick={() => requestProtectedExport("nested_dxf")}
                    className="rounded bg-blue-600 px-2.5 py-1 font-bold text-white disabled:opacity-40"
                  >
                    DXF Imbriqué
                  </button>
                </div>
              </div>

              {/* Devis PDF */}
              <div className="space-y-1.5 border-t border-white/10 pt-2">
                <div className="flex gap-1">
                  {(["FCFA", "EUR", "USD", "MAD"] as CurrencyCode[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setCurrency(c);
                        setSteelPricePerKg(CURRENCY_CONFIG[c].defaultSteel);
                        setCutPricePerMeter(CURRENCY_CONFIG[c].defaultCut);
                      }}
                      className={`flex-1 rounded py-1 font-mono text-[10px] font-bold ${currency === c ? "bg-orange-600 text-white" : "bg-white/10"}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!trace}
                  onClick={() => requestProtectedExport("pdf")}
                  className="w-full rounded-lg bg-white py-2 font-bold text-slate-900 disabled:opacity-40"
                >
                  Imprimer Devis PDF ({formatMoney(estimatedTotalCost, currency)})
                </button>
              </div>
            </section>
          )}

          {busy && <p className="animate-pulse font-mono text-xs text-orange-400">{busy}</p>}
          {err && <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-400">{err}</p>}
        </aside>

        {/* ==================== ZONE CENTRALE : APERÇU DU PLAN DE DÉCOUPE ==================== */}
        <main className="relative flex min-h-0 flex-col p-3 pb-20 lg:p-5 lg:pb-5">
          {/* Barre d'outils compacte au-dessus du plan */}
          <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "black", label: "Noir" },
                  { id: "corten", label: "Corten" },
                  { id: "steel", label: "Acier" },
                  { id: "inox", label: "Inox" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMetalFinish(m.id)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                    metalFinish === m.id
                      ? "bg-orange-600 text-white"
                      : lightBackdrop
                        ? "bg-white text-slate-700 shadow-2xs"
                        : "bg-white/10 text-zinc-300 hover:bg-white/20"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 font-mono">
              <button
                onClick={() => setLightBackdrop((v) => !v)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  lightBackdrop ? "bg-slate-900 text-white" : "bg-white text-slate-900"
                }`}
              >
                {lightBackdrop ? "☾ Sombre" : "☀ Clair"}
              </button>
              <button
                onClick={() => setPreviewZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                className="rounded-lg bg-white/10 px-2 py-1 font-bold"
              >
                -
              </button>
              <span className="text-[11px] font-bold">{Math.round(previewZoom * 100)}%</span>
              <button
                onClick={() => setPreviewZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
                className="rounded-lg bg-white/10 px-2 py-1 font-bold"
              >
                +
              </button>
            </div>
          </div>

          {/* Cadre de visualisation SVG */}
          <div
            className={`relative flex-1 overflow-hidden rounded-3xl border shadow-inner ${
              lightBackdrop ? "border-slate-300 bg-white" : "border-white/10 bg-[#18181b]"
            }`}
          >
            <SimplePreview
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
              pan={panOffset}
              onPanChange={setPanOffset}
              metalFinish={metalFinish}
              lightBackdrop={lightBackdrop}
              manualBridgeMode={manualBridgeMode}
              bridgeStartPt={bridgeStartPt}
              onAddManualBridge={(pt) => {
                const innerPt: Pt = [pt[0] - margin, pt[1] - margin];
                if (!bridgeStartPt) {
                  setBridgeStartPt(innerPt);
                } else {
                  setManualBridges((prev) => [
                    ...prev,
                    { id: `mbr_${Date.now()}`, p1: bridgeStartPt, p2: innerPt, widthMm: bridgeWidthMm },
                  ]);
                  setBridgeStartPt(null);
                  setManualBridgeMode(false);
                }
              }}
            />

            {!trace && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
                <div className="max-w-sm rounded-3xl border border-white/15 bg-zinc-900/95 p-6 text-center text-white shadow-2xl">
                  <p className="text-sm font-black">Commencez à l'étape 1</p>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    Importez votre photo, dessin ou fichier DXF à gauche (ou appuyez sur <strong>Réglages</strong> en bas sur mobile).
                  </p>
                </div>
              </div>
            )}

            {/* BANDEAU DE SYNTHÈSE EN BAS DU PLAN */}
            <div
              className={`pointer-events-none absolute inset-x-4 bottom-4 mx-auto max-w-xl rounded-2xl border px-4 py-2.5 text-center font-mono text-xs shadow-xl backdrop-blur ${
                lightBackdrop
                  ? "border-slate-200 bg-white/95 text-slate-800"
                  : "border-white/15 bg-zinc-900/90 text-zinc-200"
              }`}
            >
              Poids estimé : <strong>{Math.round(grossWeight)} kg</strong> · Coupe :{" "}
              <strong>{Math.round(totalCutLengthMeters)} m</strong> · Devis rapide :{" "}
              <strong className="text-orange-500">{formatMoney(estimatedTotalCost, currency)}</strong>
            </div>
          </div>
        </main>
      </div>

      {/* BARRE MOBILE SIMPLIFIÉE */}
      <div className="fixed inset-x-3 bottom-3 z-50 flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-zinc-900/95 p-2 shadow-2xl backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePanelOpen((v) => !v)}
          className="flex-1 rounded-xl bg-white/10 py-2.5 text-xs font-black text-white"
        >
          {mobilePanelOpen ? "Voir le Plan ✕" : "⚙ Réglages (3 étapes)"}
        </button>
        <button
          type="button"
          disabled={!trace}
          onClick={() => requestProtectedExport("gcode")}
          className="rounded-xl bg-emerald-600 px-3 py-2.5 font-mono text-xs font-bold text-white disabled:opacity-40"
        >
          G-Code
        </button>
        <button
          type="button"
          disabled={!trace}
          onClick={() => requestProtectedExport("dxf")}
          className="rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-40"
        >
          DXF
        </button>
      </div>
    </div>
  );
}

function SimplePreview({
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
  pan,
  onPanChange,
  metalFinish,
  lightBackdrop,
  manualBridgeMode,
  bridgeStartPt,
  onAddManualBridge,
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
  pan: Pt;
  onPanChange: (p: Pt) => void;
  metalFinish: "black" | "corten" | "steel" | "inox";
  lightBackdrop: boolean;
  manualBridgeMode: boolean;
  bridgeStartPt: Pt | null;
  onAddManualBridge: (sheetPt: Pt) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [panning, setPanning] = useState(false);
  const lastPtRef = useRef<Pt | null>(null);

  const displayW = isDoubleLeaf ? w * 2 + centerGapMm : w;
  const rightOffset = w + centerGapMm;
  const s = Math.max(displayW, layout.totalH);
  const pad = s * 0.12;
  const fs = s * 0.022;
  const sw = s * 0.0014;
  const H = layout.totalH;
  const vw = (displayW + pad * 2) / zoom;
  const vh = (H + pad * 2) / zoom;
  const vx = -pad + (displayW + pad * 2 - vw) / 2 + pan[0];
  const vy = -pad + (H + pad * 2 - vh) / 2 + pan[1];
  const fragileSet = new Set(layout.floatingIndices);

  const finishMap: Record<typeof metalFinish, { c1: string; c2: string; edge: string }> = {
    black: { c1: "#18181b", c2: "#09090b", edge: "#f97316" },
    corten: { c1: "#9a3412", c2: "#431407", edge: "#fb923c" },
    steel: { c1: "#64748b", c2: "#334155", edge: "#ea580c" },
    inox: { c1: "#cbd5e1", c2: "#94a3b8", edge: "#0284c7" },
  };
  const pal = finishMap[metalFinish];
  const dimColor = lightBackdrop ? "#334155" : "#94a3b8";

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

  return (
    <svg
      ref={svgRef}
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      onPointerDown={(e) => {
        if (manualBridgeMode) {
          const pt = clientToSheetCoords(e.clientX, e.clientY);
          if (pt) onAddManualBridge(pt);
          return;
        }
        setPanning(true);
        lastPtRef.current = [e.clientX, e.clientY];
      }}
      onPointerMove={(e) => {
        if (!panning || !lastPtRef.current || !svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const dx = e.clientX - lastPtRef.current[0];
        const dy = e.clientY - lastPtRef.current[1];
        lastPtRef.current = [e.clientX, e.clientY];
        const scale = Math.max(vw / Math.max(1, rect.width), vh / Math.max(1, rect.height));
        onPanChange([pan[0] - dx * scale, pan[1] - dy * scale]);
      }}
      onPointerUp={() => { setPanning(false); lastPtRef.current = null; }}
      onPointerLeave={() => { setPanning(false); lastPtRef.current = null; }}
      className={`h-full w-full select-none touch-none ${manualBridgeMode ? "cursor-crosshair" : "cursor-grab"}`}
    >
      <defs>
        <linearGradient id="metalGradSimple" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.c1} />
          <stop offset="100%" stopColor={pal.c2} />
        </linearGradient>
      </defs>

      {/* Fond clair dans le cadre pour faire ressortir les découpes */}
      <rect x={0} y={0} width={w} height={H} fill={lightBackdrop ? "#f8fafc" : "#ffffff"} />

      <path
        d={polyToPath(layout.outer) + layout.cuts.map(polyToPath).join("")}
        fillRule="evenodd"
        fill="url(#metalGradSimple)"
      />
      <path d={polyToPath(layout.outer)} fill="none" stroke={pal.edge} strokeWidth={sw * 1.4} />

      {layout.cuts.map((c, idx) => {
        const isFragile = fragileSet.has(idx);
        return (
          <path
            key={idx}
            d={polyToPath(c)}
            fill={isFragile ? "rgba(239,68,68,0.3)" : "none"}
            stroke={isFragile ? "#ef4444" : pal.edge}
            strokeWidth={isFragile ? sw * 1.8 : sw * 1.1}
          />
        );
      })}

      {/* Ponts automatiques et manuels en métal plein */}
      {layout.bridgePolys.map((bp, idx) => (
        <path key={`br-${idx}`} d={polyToPath(bp)} fill="url(#metalGradSimple)" stroke="#22c55e" strokeWidth={sw} />
      ))}

      {bridgeStartPt && (
        <circle cx={bridgeStartPt[0] + margin} cy={bridgeStartPt[1] + margin} r={sw * 4} fill="#22c55e" />
      )}

      {isDoubleLeaf && (
        <g transform={`translate(${rightOffset}, 0)`}>
          <rect x={0} y={0} width={w} height={H} fill={lightBackdrop ? "#f8fafc" : "#ffffff"} />
          <path d={polyToPath(layout.outer) + rightLeafCuts.map(polyToPath).join("")} fillRule="evenodd" fill="url(#metalGradSimple)" />
          <path d={polyToPath(layout.outer)} fill="none" stroke={pal.edge} strokeWidth={sw * 1.4} />
          {rightLeafCuts.map((c, idx) => (
            <path key={`rc-${idx}`} d={polyToPath(c)} fill="none" stroke={pal.edge} strokeWidth={sw * 1.1} />
          ))}
          {rightLeafBridgePolys.map((bp, idx) => (
            <path key={`rbr-${idx}`} d={polyToPath(bp)} fill="url(#metalGradSimple)" stroke="#22c55e" strokeWidth={sw} />
          ))}
        </g>
      )}

      {/* Cotes en mm */}
      <g fill={dimColor} stroke={dimColor} className="font-mono" fontSize={fs} strokeWidth={sw}>
        <line x1={0} y1={-fs * 0.7} x2={displayW} y2={-fs * 0.7} />
        <text x={displayW / 2} y={-fs * 1.1} textAnchor="middle" stroke="none">{totalPortalW} mm</text>
        <line x1={displayW + fs * 0.7} y1={0} x2={displayW + fs * 0.7} y2={H} />
        <text x={displayW + fs * 1.3} y={H / 2} textAnchor="middle" stroke="none" transform={`rotate(90 ${displayW + fs * 1.3} ${H / 2})`}>{h} mm</text>
      </g>
    </svg>
  );
}
