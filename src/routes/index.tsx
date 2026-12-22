import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  PRESETS,
  THICKNESSES,
  LIBRARY_MOTIFS,
  CUSTOM_AUTO_DESIGNS,
  computeLayout,
  generateLibraryMotif,
  generateCustomSizedMotif,
  generateStencilTextPolys,
  generateAutoBridges,
  polyToPath,
  sheetStats,
  toDXF,
  toSVG,
  type LibraryMotifId,
  type CustomAutoDesignId,
  type Poly,
  type BridgeSegment,
} from "../lib/cad";
import { ADMIN_MASTER_CODES, verifyPlatformCode } from "../lib/access.functions";

export const Route = createFileRoute("/")({
  component: LaserMetalStudio,
});

const DEFAULT_PRICE_PER_M = 1200; // FCFA / mètre linéaire de coupe
function extractCleanCutoutShapes(polys: Poly[], w: number, h: number) {
  return { polys, w, h };
}

function LaserMetalStudio() {
  // === ACCÈS PLATEFORME ===
  const [unlocked, setUnlocked] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Connexion automatique via lien ?code=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get("code")?.trim().toUpperCase();
    if (!urlCode) return;

    setCodeInput(urlCode);
    if (ADMIN_MASTER_CODES.includes(urlCode)) {
      setUnlocked(true);
      return;
    }

    setAuthLoading(true);
    verifyPlatformCode({ data: { code: urlCode } })
      .then((res) => {
        if (res.ok) {
          setUnlocked(true);
        } else {
          setAuthError("Lien d'accès invalide, suspendu ou quota épuisé.");
        }
      })
      .catch(() => setAuthError("Erreur de connexion. Vérifiez votre réseau."))
      .finally(() => setAuthLoading(false));
  }, []);

  // === INTERFACE 2 ÉTAPES ===
  const [step, setStep] = useState<"motif" | "tole">("motif");
  const [motifMode, setMotifMode] = useState<"import" | "catalogue" | "texte">("catalogue");
  const [showSettings, setShowSettings] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  // === PARAMÈTRES TÔLE ===
  const [w, setW] = useState(1500);
  const [h, setH] = useState(2200);
  const [margin, setMargin] = useState(35);
  const [thickness, setThickness] = useState<number>(2);
  const [fitMode, setFitMode] = useState<"fit" | "stretch" | "tile">("fit");
  const [autoBridge, setAutoBridge] = useState(true);
  const [zoom, setZoom] = useState(100);

  // === MOTIF ACTIF ===
  const [polys, setPolys] = useState<Poly[]>([]);
  const [srcW, setSrcW] = useState(900);
  const [srcH, setSrcH] = useState(2100);
  const [selectedMotif, setSelectedMotif] = useState<string>("arche");
  const [customText, setCustomText] = useState("AHT DESIGN");
  const [stencilBridge, setStencilBridge] = useState(true);
  const [importStatus, setImportStatus] = useState("");

  // === EXPORT ===
  const [exportMsg, setExportMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const innerW = Math.max(100, w - margin * 2);
  const innerH = Math.max(100, h - margin * 2);

  // Calcul des ponts anti-chute
  const bridges: BridgeSegment[] = useMemo(() => {
    if (!autoBridge || polys.length === 0) return [];
    return generateAutoBridges(polys, srcW, srcH, 4);
  }, [autoBridge, polys, srcW, srcH]);

  // Calcul de la mise en tôle
  const layout = useMemo(
    () =>
      computeLayout(polys, srcW, srcH, {
        w,
        h,
        margin,
        mode: fitMode,
        tileW: Math.min(600, innerW),
        angleDeg: 0,
        bridges,
      }),
    [polys, srcW, srcH, w, h, margin, fitMode, innerW, bridges],
  );

  const stats = useMemo(
    () => sheetStats(w, h, thickness, layout.cutoutAreaM2),
    [w, h, thickness, layout.cutoutAreaM2],
  );

  const estimatedPrice = Math.round(layout.cutLengthMeters * DEFAULT_PRICE_PER_M);

  // === ACTIONS ===
  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");

    const cleaned = codeInput.trim().toUpperCase();
    if (ADMIN_MASTER_CODES.includes(cleaned)) {
      setUnlocked(true);
      return;
    }

    setAuthLoading(true);
    try {
      const res = await verifyPlatformCode({ data: { code: cleaned } });
      if (res.ok) {
        setUnlocked(true);
      } else {
        setAuthError("Code d'accès invalide, suspendu ou quota épuisé.");
      }
    } catch {
      setAuthError("Erreur de connexion. Vérifiez votre réseau.");
    } finally {
      setAuthLoading(false);
    }
  }

  function loadMotifById(id: string) {
    setSelectedMotif(id);
    if (CUSTOM_AUTO_DESIGNS.some((m) => m.id === id)) {
      const res = generateCustomSizedMotif(id as CustomAutoDesignId, innerW, innerH);
      setPolys(res.polys);
      setSrcW(res.w);
      setSrcH(res.h);
      return;
    }
    if (EXTRA_LIBRARY_MOTIFS.some((m) => m.id === id)) {
      const res = generateExtraLibraryMotif(id as ExtraLibraryMotifId);
      setPolys(res.polys);
      setSrcW(res.w);
      setSrcH(res.h);
      return;
    }
    const res = generateLibraryMotif(id as LibraryMotifId);
    setPolys(res.polys);
    setSrcW(res.w);
    setSrcH(res.h);
  }

  function handleGenerateText() {
    const res = generateStencilTextPolys(customText, stencilBridge);
    setPolys(res.polys);
    setSrcW(res.w);
    setSrcH(res.h);
    setImportStatus(`Texte « ${customText.trim() || "AHT DESIGN"} » généré`);
  }

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus("Analyse du fichier...");

    try {
      if (file.name.toLowerCase().endsWith(".svg")) {
        const text = await file.text();
        const doc = new DOMParser().parseFromString(text, "image/svg+xml");
        const pathEls = Array.from(doc.querySelectorAll("polygon, polyline"));
        const parsed: Poly[] = [];
        for (const el of pathEls) {
          const ptsAttr = el.getAttribute("points") || "";
          const pts: Poly = ptsAttr
            .trim()
            .split(/[\s,]+/)
            .reduce<Poly>((acc, _, i, arr) => {
              if (i % 2 === 0 && arr[i + 1]) {
                acc.push([parseFloat(arr[i]!), parseFloat(arr[i + 1]!)]);
              }
              return acc;
            }, []);
          if (pts.length >= 3) parsed.push(pts);
        }
        if (parsed.length > 0) {
          const clean = extractCleanCutoutShapes(parsed, 1000, 1000);
          setPolys(clean.polys);
          setSrcW(clean.w);
          setSrcH(clean.h);
          setImportStatus(`SVG importé (${clean.polys.length} découpes)`);
        } else {
          setImportStatus("SVG chargé. Utilisez un fichier vectorisé en polygones ou une image PNG/JPG.");
        }
        return;
      }

      if (file.type.startsWith("image/")) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const maxDim = 420;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const cw = Math.max(64, Math.round(img.width * scale));
          const ch = Math.max(64, Math.round(img.height * scale));
          const c = document.createElement("canvas");
          c.width = cw;
          c.height = ch;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(img, 0, 0, cw, ch);
          const data = ctx.getImageData(0, 0, cw, ch).data;

          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            sum += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
          }
          const avg = sum / (cw * ch);
          const isDark = (x: number, y: number) => {
            if (x < 0 || y < 0 || x >= cw || y >= ch) return false;
            const i = (y * cw + x) * 4;
            const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
            return lum < avg * 0.92;
          };

          const visited = new Uint8Array(cw * ch);
          const extracted: Poly[] = [];
          const dirs: [number, number][] = [
            [1, 0], [1, 1], [0, 1], [-1, 1],
            [-1, 0], [-1, -1], [0, -1], [1, -1],
          ];

          for (let y = 1; y < ch - 1; y++) {
            for (let x = 1; x < cw - 1; x++) {
              if (isDark(x, y) && !isDark(x - 1, y) && !visited[y * cw + x]) {
                const contour: Poly = [];
                let cx0 = x, cy0 = y, dir = 0, guard = 0;
                do {
                  visited[cy0 * cw + cx0] = 1;
                  contour.push([cx0, cy0]);
                  let found = false;
                  for (let i = 0; i < 8; i++) {
                    const nd = (dir + 6 + i) % 8;
                    const nx = cx0 + dirs[nd]![0];
                    const ny = cy0 + dirs[nd]![1];
                    if (isDark(nx, ny)) {
                      cx0 = nx;
                      cy0 = ny;
                      dir = nd;
                      found = true;
                      break;
                    }
                  }
                  if (!found) break;
                  guard++;
                } while ((cx0 !== x || cy0 !== y) && guard < 12000);

                if (contour.length > 16) {
                  const stride = Math.max(1, Math.floor(contour.length / 120));
                  const reduced = contour.filter((_, idx) => idx % stride === 0);
                  if (reduced.length >= 4) extracted.push(reduced);
                }
              }
            }
          }

          URL.revokeObjectURL(url);
          const clean = extractCleanCutoutShapes(extracted, cw, ch);
          if (clean.polys.length > 0) {
            setPolys(clean.polys);
            setSrcW(clean.w);
            setSrcH(clean.h);
            setImportStatus(`Image vectorisée (${clean.polys.length} formes)`);
          } else {
            setImportStatus("Aucun motif détecté. Essayez une image noir & blanc plus contrastée.");
          }
        };
        img.src = url;
        return;
      }

      setImportStatus("Format non supporté. Utilisez PNG, JPG ou SVG.");
    } catch {
      setImportStatus("Erreur lors de la lecture du fichier.");
    }
  }

  function downloadBlob(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportDXF() {
    const dxf = toDXF(layout.outer, layout.cuts, layout.totalH, layout.floatingIndices, layout.bridgePolys);
    downloadBlob(dxf, `lasermetal_${w}x${h}mm.dxf`, "application/dxf");
    setExportMsg("DXF 1:1 téléchargé !");
    setTimeout(() => setExportMsg(""), 3000);
  }

  function handleExportSVG() {
    const svg = toSVG(layout.outer, layout.cuts, w, layout.totalH, layout.bridgePolys);
    downloadBlob(svg, `lasermetal_${w}x${h}mm.svg`, "image/svg+xml");
    setExportMsg("SVG téléchargé !");
    setTimeout(() => setExportMsg(""), 3000);
  }

  // === ÉCRAN DE CONNEXION ===
  if (!unlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl border border-slate-100">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-orange-500 flex items-center justify-center text-white font-black text-xl shadow-md">
              ◆
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                LaserMetal <span className="text-orange-500">Pro</span>
              </h1>
              <p className="text-xs text-slate-500">Studio Découpe Laser & Plasma</p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Code d'accès atelier
              </label>
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="EX: AHT-PRO-2026"
                className="w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-center font-mono text-lg font-bold tracking-widest focus:border-orange-500 focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold py-3.5 transition shadow-md disabled:opacity-60"
            >
              {authLoading ? "Vérification..." : "Ouvrir le studio CNC"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // === INTERFACE PRINCIPALE EN 2 ÉTAPES ===
  const svgPath = polyToPath(layout.outer) + layout.cuts.map(polyToPath).join("");
  const bridgesPath = layout.bridgePolys.map(polyToPath).join("");
  const bgClass = darkMode ? "bg-slate-950 text-slate-100" : "bg-slate-50 text-slate-900";
  const cardClass = darkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200";

  return (
    <div className={`min-h-screen flex flex-col ${bgClass}`}>
      {/* === BARRE DU HAUT ULTRA-COURTE === */}
      <header className={`h-16 px-4 border-b flex items-center justify-between gap-3 sticky top-0 z-20 ${cardClass}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-500 flex items-center justify-center text-white font-black shadow">
            ◆
          </div>
          <span className="font-extrabold text-lg tracking-tight">
            LaserMetal <span className="text-orange-500">Pro</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/collections"
            className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 font-bold text-sm hover:bg-amber-100 transition"
          >
            Galerie
          </Link>

          <button
            onClick={handleExportDXF}
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm shadow transition"
          >
            Télécharger DXF
          </button>

          <div className="relative">
            <button
              onClick={() => setShowSettings((v) => !v)}
              title="Options & Admin"
              className={`w-10 h-10 rounded-xl border flex items-center justify-center text-lg transition ${cardClass} hover:border-orange-400`}
            >
              ⚙
            </button>

            {showSettings && (
              <div className={`absolute right-0 mt-2 w-56 rounded-2xl border shadow-xl p-2 z-30 ${cardClass}`}>
                <button
                  onClick={() => {
                    handleExportSVG();
                    setShowSettings(false);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold hover:bg-orange-50 hover:text-orange-700"
                >
                  Exporter en SVG
                </button>
                <button
                  onClick={() => {
                    setDarkMode((v) => !v);
                    setShowSettings(false);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold hover:bg-orange-50 hover:text-orange-700"
                >
                  {darkMode ? "Passer en Mode Clair" : "Passer en Mode Sombre"}
                </button>
                <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                <button
                  onClick={() => {
                    setUnlocked(false);
                    setShowSettings(false);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  Verrouiller le studio
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {exportMsg && (
        <div className="bg-emerald-600 text-white text-center py-2 text-sm font-bold">
          {exportMsg}
        </div>
      )}

      {/* === CORPS PRINCIPAL === */}
      <main className="flex-1 flex flex-col lg:flex-row gap-4 p-4 max-w-[1600px] w-full mx-auto">
        {/* === PANNEAU GAUCHE : 2 ÉTAPES SEULEMENT === */}
        <aside className={`w-full lg:w-[360px] shrink-0 rounded-2xl border p-4 flex flex-col gap-4 ${cardClass}`}>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              onClick={() => setStep("motif")}
              className={`py-2.5 rounded-lg text-sm font-extrabold transition ${
                step === "motif"
                  ? "bg-orange-500 text-white shadow"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              1. Motif
            </button>
            <button
              onClick={() => setStep("tole")}
              className={`py-2.5 rounded-lg text-sm font-extrabold transition ${
                step === "tole"
                  ? "bg-orange-500 text-white shadow"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              2. Tôle
            </button>
          </div>

          {step === "motif" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  onClick={() => setMotifMode("import")}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    motifMode === "import"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "border-slate-200 hover:border-orange-400"
                  }`}
                >
                  Importer
                </button>
                <button
                  onClick={() => setMotifMode("catalogue")}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    motifMode === "catalogue"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "border-slate-200 hover:border-orange-400"
                  }`}
                >
                  Modèles
                </button>
                <button
                  onClick={() => setMotifMode("texte")}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    motifMode === "texte"
                      ? "bg-slate-900 text-white border-slate-900"
                      : "border-slate-200 hover:border-orange-400"
                  }`}
                >
                  Texte
                </button>
              </div>

              {motifMode === "import" && (
                <div className="space-y-3">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,.svg"
                    onChange={handleFileImport}
                    className="hidden"
                  />
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-8 rounded-2xl border-2 border-dashed border-orange-300 bg-orange-50/60 text-orange-700 font-bold text-sm hover:bg-orange-50 transition"
                  >
                    + Importer une Photo, PNG, JPG ou SVG
                  </button>
                  {importStatus && (
                    <p className="text-xs text-center font-medium text-slate-500">
                      {importStatus}
                    </p>
                  )}
                </div>
              )}

              {motifMode === "catalogue" && (
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-slate-500">
                    Choisir un modèle prêt à découper
                  </label>
                  <select
                    value={selectedMotif}
                    onChange={(e) => loadMotifById(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
                  >
                    <optgroup label="Sur Mesure Automatique">
                      {CUSTOM_AUTO_DESIGNS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                   <optgroup label="Nouveaux Modèles Pro">
                      {EXTRA_LIBRARY_MOTIFS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                      ))}
                    </optgroup>
                    <optgroup label="Catalogue Classique">
                      {LIBRARY_MOTIFS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>

                  <button
                    onClick={() => loadMotifById(selectedMotif)}
                    className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm shadow transition"
                  >
                    Appliquer ce modèle sur la tôle
                  </button>
                </div>
              )}

              {motifMode === "texte" && (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder="EX: AHT DESIGN"
                    className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3.5 py-2.5 font-bold text-sm focus:border-orange-500 focus:outline-none"
                  />
                  <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stencilBridge}
                      onChange={(e) => setStencilBridge(e.target.checked)}
                      className="mt-0.5 accent-orange-500"
                    />
                    <span>Ponts pochoir automatiques (retient l'intérieur des lettres O, A, D, B...)</span>
                  </label>
                  <button
                    onClick={handleGenerateText}
                    className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm shadow transition"
                  >
                    Générer le tracé texte
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5">
                  Format rapide
                </label>
                <select
                  onChange={(e) => {
                    const p = PRESETS.find((x) => x.id === e.target.value);
                    if (p) {
                      setW(p.w);
                      setH(p.h);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2.5 text-sm font-semibold"
                >
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Largeur (mm)
                  </label>
                  <input
                    type="number"
                    value={w}
                    onChange={(e) => setW(Math.max(200, Number(e.target.value) || 200))}
                    className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Hauteur (mm)
                  </label>
                  <input
                    type="number"
                    value={h}
                    onChange={(e) => setH(Math.max(200, Number(e.target.value) || 200))}
                    className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Épaisseur (mm)
                  </label>
                  <select
                    value={thickness}
                    onChange={(e) => setThickness(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm font-bold"
                  >
                    {THICKNESSES.map((t) => (
                      <option key={t} value={t}>
                        {t} mm
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Marge cadre (mm)
                  </label>
                  <input
                    type="number"
                    value={margin}
                    onChange={(e) => setMargin(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-bold text-emerald-900">
                    Anti-chute automatique
                  </div>
                  <div className="text-xs text-emerald-700">
                    {bridges.length} pont(s) de maintien actif(s)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoBridge}
                  onChange={(e) => setAutoBridge(e.target.checked)}
                  className="w-5 h-5 accent-emerald-600"
                />
              </label>

              <div className="grid grid-cols-3 gap-1.5">
                {(["fit", "stretch", "tile"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setFitMode(m)}
                    className={`py-2 rounded-lg text-xs font-bold border ${
                      fitMode === m
                        ? "bg-slate-900 text-white border-slate-900"
                        : "border-slate-200"
                    }`}
                  >
                    {m === "fit" ? "Ajuster" : m === "stretch" ? "Étirer" : "Répéter"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* === ZONE CENTRALE : APERÇU ÉPURÉ === */}
        <section className={`flex-1 rounded-2xl border relative flex flex-col overflow-hidden min-h-[520px] ${cardClass}`}>
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-xl border bg-white/90 text-slate-900 px-2 py-1 text-xs font-bold shadow-sm">
            <button onClick={() => setZoom((z) => Math.max(50, z - 15))} className="px-1.5">
              -
            </button>
            <span>{zoom}%</span>
            <button onClick={() => setZoom((z) => Math.min(200, z + 15))} className="px-1.5">
              +
            </button>
          </div>

          <div className="flex-1 flex items-center justify-center p-6 overflow-auto bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px]">
            <svg
              viewBox={`-40 -40 ${w + 80} ${layout.totalH + 80}`}
              style={{
                width: `${zoom}%`,
                maxWidth: "700px",
                maxHeight: "65vh",
              }}
              className="drop-shadow-lg transition-all"
            >
              <path
                d={svgPath}
                fill={darkMode ? "#1e293b" : "#334155"}
                fillRule="evenodd"
                stroke="#f97316"
                strokeWidth={Math.max(3, w / 250)}
              />
              {bridgesPath && (
                <path
                  d={bridgesPath}
                  fill={darkMode ? "#1e293b" : "#334155"}
                  stroke="#22c55e"
                  strokeWidth={Math.max(2, w / 300)}
                />
              )}
            </svg>
          </div>

          <footer className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-mono">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-bold">
                {w}×{h} mm
              </span>
              <span className="text-slate-400">•</span>
              <span>Ép. {thickness} mm</span>
              <span className="text-slate-400">•</span>
              <span>Coupe : {layout.cutLengthMeters.toFixed(2)} m</span>
              <span className="text-slate-400">•</span>
              <span>Poids : {stats.netWeight.toFixed(1)} kg</span>
            </div>
            <div className="font-bold text-orange-600">
              Estimé : {estimatedPrice.toLocaleString("fr-FR")} FCFA
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
}
