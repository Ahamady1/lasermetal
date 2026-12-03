import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { computeLayout, polyToPath } from "@/lib/cad";
import {
  EXCLUSIVE_MOTIFS,
  generateExclusiveMotif,
  type ExclusiveMotifSpec,
  type ExclusiveUniverse,
} from "@/lib/exclusive-motifs";

export const Route = createFileRoute("/collections")({
  head: () => ({
    meta: [
      { title: "Galerie Prestige & Biomimétisme — LaserMetal Pro" },
      {
        name: "description",
        content:
          "Collection exclusive de 24 modèles complexes, biomimétiques et architecturaux prêts pour la découpe laser et plasma CNC.",
      },
    ],
  }),
  component: CollectionsPage,
});

const UNIVERSE_CATEGORIES: Array<"Tous" | ExclusiveUniverse> = [
  "Tous",
  "Biomimétisme & Nature",
  "Architecture & Fractales",
  "Géométrie Sacrée & Orientale",
  "Portails Prestige 2 Battants",
];

const FINISH_STYLES: Record<
  "steel" | "corten" | "black" | "gold" | "inox",
  { label: string; dot: string; c1: string; c2: string; edge: string }
> = {
  steel: { label: "Acier", dot: "#64748b", c1: "#64748b", c2: "#334155", edge: "#ea580c" },
  black: { label: "Noir RAL", dot: "#18181b", c1: "#27272a", c2: "#09090b", edge: "#ea580c" },
  corten: { label: "Corten", dot: "#9a3412", c1: "#9a3412", c2: "#431407", edge: "#f97316" },
  gold: { label: "Laiton / Or", dot: "#ca8a04", c1: "#ca8a04", c2: "#854d0e", edge: "#fde047" },
  inox: { label: "Inox", dot: "#cbd5e1", c1: "#cbd5e1", c2: "#94a3b8", edge: "#0284c7" },
};

function CollectionsPage() {
  const navigate = useNavigate();
  const [universeFilter, setUniverseFilter] = useState<"Tous" | ExclusiveUniverse>("Tous");
  const [searchQuery, setSearchQuery] = useState("");
  const [globalFinish, setGlobalFinish] = useState<"steel" | "corten" | "black" | "gold" | "inox" | "auto">("auto");
  const [inspectedMotif, setInspectedMotif] = useState<ExclusiveMotifSpec | null>(null);

  const filteredMotifs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return EXCLUSIVE_MOTIFS.filter((m) => {
      const matchUniverse = universeFilter === "Tous" || m.universe === universeFilter;
      if (!matchUniverse) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.subtitle.toLowerCase().includes(q) ||
        m.usageTag.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [universeFilter, searchQuery]);

  function openInStudio(spec: ExclusiveMotifSpec) {
    const activeFinish = globalFinish === "auto" ? spec.recommendedFinish : globalFinish;
    const leafW = spec.recommendedDoubleLeaf
      ? Math.round((spec.recommendedW - 12) / 2)
      : spec.recommendedW;
    const innerW = Math.max(200, leafW - 2 * spec.recommendedMargin);
    const innerH = Math.max(200, spec.recommendedH - 2 * spec.recommendedMargin);
    const generated = generateExclusiveMotif(spec.id, innerW, innerH);

    try {
      const existingRaw = localStorage.getItem("lasermetal_autosave_v1");
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      const nextSnapshot = {
        ...existing,
        sourceTab: "vector_import",
        activeCustomId: null,
        activeLibraryId: null,
        importedVectorName: `Collection Prestige — ${spec.title}`,
        drawnBasePolys: [],
        bridges: [],
        trace: generated,
        preset: "custom",
        w: spec.recommendedW,
        h: spec.recommendedH,
        isDoubleLeaf: spec.recommendedDoubleLeaf,
        centerGapMm: 12,
        margin: spec.recommendedMargin,
        mode: "fit",
        metalFinish: activeFinish,
      };
      localStorage.setItem("lasermetal_autosave_v1", JSON.stringify(nextSnapshot));
      localStorage.removeItem("lasermetal_active_project_id_v1");
    } catch {
      // Ignore storage error
    }

    navigate({ to: "/" });
  }

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900">
      {/* --- BARRE SUPÉRIEURE --- */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-xs backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-200 bg-orange-50">
              <div className="h-3.5 w-3.5 rotate-45 bg-orange-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-tight text-slate-900">
                  LaserMetal <span className="text-orange-600">Prestige</span>
                </h1>
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                  {EXCLUSIVE_MOTIFS.length} MODÈLES EXCLUSIFS
                </span>
              </div>
              <p className="font-mono text-[11px] text-slate-500">
                Biomimétisme, Géométrie Sacrée & Portails 2 Battants · Zéro pièce flottante
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate({ to: "/" })}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-600"
          >
            ← Retour au Studio CAO
          </button>
        </div>
      </header>

      {/* --- BARRE DE FILTRES, RECHERCHE & RENDU MÉTAL --- */}
      <div className="mx-auto max-w-7xl px-4 pt-6">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {UNIVERSE_CATEGORIES.map((cat) => {
                const count =
                  cat === "Tous"
                    ? EXCLUSIVE_MOTIFS.length
                    : EXCLUSIVE_MOTIFS.filter((m) => m.universe === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setUniverseFilter(cat)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      universeFilter === cat
                        ? "bg-orange-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {cat} ({count})
                  </button>
                );
              })}
            </div>

            <div className="w-full sm:w-64">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un motif, portail, banian..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-orange-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold text-slate-500">Finition aperçu :</span>
              <button
                type="button"
                onClick={() => setGlobalFinish("auto")}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  globalFinish === "auto"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Conseillée
              </button>
              {(Object.keys(FINISH_STYLES) as Array<keyof typeof FINISH_STYLES>).map((key) => {
                const st = FINISH_STYLES[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setGlobalFinish(key)}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      globalFinish === key
                        ? "bg-orange-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: st.dot }}
                    />
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* --- COMPTEUR DYNAMIQUE --- */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-xs text-slate-500">
          <span>
            Affichage :{" "}
            <strong className="text-slate-900">
              {filteredMotifs.length} modèle(s) exclusif(s)
            </strong>{" "}
            sur {EXCLUSIVE_MOTIFS.length}
          </span>
          <span>Compatible Laser Fibre & Plasma CNC · Export DXF 1:1 en mm</span>
        </div>

        {/* --- GRILLE DES MODÈLES EXCLUSIFS --- */}
        {filteredMotifs.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500">
            Aucun modèle ne correspond à votre recherche « {searchQuery} ».
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-6 pb-12 md:grid-cols-2 lg:grid-cols-3">
            {filteredMotifs.map((spec) => {
              const finishKey = globalFinish === "auto" ? spec.recommendedFinish : globalFinish;
              return (
                <MotifShowcaseCard
                  key={spec.id}
                  spec={spec}
                  finishKey={finishKey}
                  onInspect={() => setInspectedMotif(spec)}
                  onUse={() => openInStudio(spec)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* --- MODALE D'INSPECTION GRAND FORMAT --- */}
      {inspectedMotif && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-orange-600">
                  {inspectedMotif.universe} · {inspectedMotif.usageTag}
                </span>
                <h2 className="text-lg font-black text-slate-900">{inspectedMotif.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedMotif(null)}
                className="rounded-lg px-2.5 py-1 text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="grid flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1.2fr_1fr]">
              <div className="flex items-center justify-center bg-slate-950 p-6">
                <MotifSvgPreview
                  spec={inspectedMotif}
                  finishKey={globalFinish === "auto" ? inspectedMotif.recommendedFinish : globalFinish}
                  tall
                />
              </div>

              <div className="flex flex-col justify-between space-y-4 p-5 text-xs">
                <div className="space-y-3">
                  <p className="leading-relaxed text-slate-600">{inspectedMotif.description}</p>

                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Format conseillé :</span>
                      <strong className="text-slate-900">
                        {inspectedMotif.recommendedW} × {inspectedMotif.recommendedH} mm
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Configuration :</span>
                      <strong className="text-slate-900">
                        {inspectedMotif.recommendedDoubleLeaf
                          ? "2 Battants Symétriques"
                          : "Panneau / Vantail simple"}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Barrette métal min. :</span>
                      <strong className="text-emerald-700">
                        {inspectedMotif.minMetalBridgeMm} mm (Compatible Plasma)
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Pièces flottantes :</span>
                      <strong className="text-emerald-700">0 (100 % solidaire)</strong>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openInStudio(inspectedMotif)}
                  className="w-full rounded-xl bg-orange-600 py-3 text-xs font-bold text-white shadow-md transition hover:bg-orange-500"
                >
                  Ouvrir et calibrer ce modèle dans le Studio →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MotifShowcaseCard({
  spec,
  finishKey,
  onInspect,
  onUse,
}: {
  spec: ExclusiveMotifSpec;
  finishKey: "steel" | "corten" | "black" | "gold" | "inox";
  onInspect: () => void;
  onUse: () => void;
}) {
  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-orange-400 hover:shadow-md">
      <div
        onClick={onInspect}
        className="relative flex h-64 cursor-pointer items-center justify-center bg-slate-950 p-4"
        title="Cliquer pour agrandir la fiche technique"
      >
        <MotifSvgPreview spec={spec} finishKey={finishKey} />
        <span className="absolute top-3 left-3 rounded-full border border-white/15 bg-slate-900/85 px-2.5 py-0.5 font-mono text-[10px] font-bold text-orange-400">
          {spec.usageTag}
        </span>
        <span className="absolute right-3 bottom-3 rounded-lg bg-black/70 px-2 py-0.5 font-mono text-[10px] text-slate-300">
          {spec.recommendedW} × {spec.recommendedH} mm
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-orange-600">
            {spec.universe}
          </div>
          <h3 className="mt-0.5 text-sm font-black text-slate-900">{spec.title}</h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">{spec.description}</p>
        </div>

        <div className="mt-4 flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={onInspect}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            Détails
          </button>
          <button
            type="button"
            onClick={onUse}
            className="flex-1 rounded-xl bg-orange-600 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-orange-500"
          >
            Ouvrir dans le Studio →
          </button>
        </div>
      </div>
    </div>
  );
}

function MotifSvgPreview({
  spec,
  finishKey,
  tall = false,
}: {
  spec: ExclusiveMotifSpec;
  finishKey: "steel" | "corten" | "black" | "gold" | "inox";
  tall?: boolean;
}) {
  const { layout, leafW, totalW, gap } = useMemo(() => {
    const g = 12;
    const lw = spec.recommendedDoubleLeaf ? Math.round((spec.recommendedW - g) / 2) : spec.recommendedW;
    const iw = Math.max(200, lw - 2 * spec.recommendedMargin);
    const ih = Math.max(200, spec.recommendedH - 2 * spec.recommendedMargin);
    const motif = generateExclusiveMotif(spec.id, iw, ih);
    const lay = computeLayout(motif.polys, motif.w, motif.h, {
      w: lw,
      h: spec.recommendedH,
      margin: spec.recommendedMargin,
      mode: "fit",
      tileW: 300,
      angleDeg: 0,
    });
    return {
      layout: lay,
      leafW: lw,
      totalW: spec.recommendedDoubleLeaf ? lw * 2 + g : lw,
      gap: g,
    };
  }, [spec]);

  const pal = FINISH_STYLES[finishKey];
  const gradId = `grad_${spec.id}_${finishKey}`;
  const rightCuts = useMemo(() => {
    if (!spec.recommendedDoubleLeaf) return [];
    return layout.cuts.map((poly) => [...poly].reverse().map(([x, y]) => [leafW - x, y] as [number, number]));
  }, [spec.recommendedDoubleLeaf, layout.cuts, leafW]);

  return (
    <svg
      viewBox={`-20 -20 ${totalW + 40} ${layout.totalH + 40}`}
      className={tall ? "max-h-[420px] w-full" : "h-full w-full"}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={pal.c1} />
          <stop offset="50%" stopColor={pal.c2} />
          <stop offset="100%" stopColor={pal.c1} />
        </linearGradient>
      </defs>

      <path
        d={polyToPath(layout.outer) + layout.cuts.map(polyToPath).join("")}
        fillRule="evenodd"
        fill={`url(#${gradId})`}
        stroke={pal.edge}
        strokeWidth={Math.max(2, totalW * 0.0022)}
      />

      {spec.recommendedDoubleLeaf && (
        <g transform={`translate(${leafW + gap}, 0)`}>
          <path
            d={polyToPath(layout.outer) + rightCuts.map(polyToPath).join("")}
            fillRule="evenodd"
            fill={`url(#${gradId})`}
            stroke={pal.edge}
            strokeWidth={Math.max(2, totalW * 0.0022)}
          />
        </g>
      )}
    </svg>
  );
}
