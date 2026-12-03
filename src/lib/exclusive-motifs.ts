import type { Poly, Pt } from "./cad";

export type ExclusiveMotifId =
  | "bio_banian_veins"
  | "bio_dragonfly_voronoi"
  | "bio_brain_coral"
  | "bio_sea_urchin"
  | "bio_pangolin_fibonacci"
  | "bio_canopy_monumental"
  | "geo_basalt_crystals"
  | "geo_desert_dunes";

export type ExclusiveMotifSpec = {
  id: ExclusiveMotifId;
  title: string;
  subtitle: string;
  universe: "Biomimétisme & Nature" | "Architecture & Fractales";
  usageTag: string;
  recommendedW: number;
  recommendedH: number;
  recommendedDoubleLeaf: boolean;
  recommendedMargin: number;
  recommendedFinish: "steel" | "corten" | "black" | "gold" | "inox";
  minMetalBridgeMm: number;
  description: string;
};

export const EXCLUSIVE_MOTIFS: ExclusiveMotifSpec[] = [
  {
    id: "bio_banian_veins",
    title: "Nervures de Banian Sacré",
    subtitle: "Réseau vasculaire organique ramifié",
    universe: "Biomimétisme & Nature",
    usageTag: "Porte d'entrée & Claustra",
    recommendedW: 1000,
    recommendedH: 2100,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "corten",
    minMetalBridgeMm: 9,
    description:
      "Inspiré de la nervation des feuilles tropicales : une nervure centrale sinueuse distribue des alvéoles asymétriques effilées, assurant une rigidité structurelle totale sans aucun îlot flottant.",
  },
  {
    id: "bio_dragonfly_voronoi",
    title: "Aile de Libellule & Cellules Voronoi",
    subtitle: "Structure alvéolaire biomimétique haute résistance",
    universe: "Biomimétisme & Nature",
    usageTag: "Garde-corps & Brise-soleil",
    recommendedW: 1500,
    recommendedH: 1000,
    recommendedDoubleLeaf: false,
    recommendedMargin: 30,
    recommendedFinish: "black",
    minMetalBridgeMm: 8,
    description:
      "Reproduction des nervures d'ailes d'odonates : grandes cellules polygonales souples au cœur qui se densifient en micro-mailles rigides vers la périphérie.",
  },
  {
    id: "bio_brain_coral",
    title: "Corail Cérébriforme & Méandres Marins",
    subtitle: "Sillons organiques continus haute densité",
    universe: "Biomimétisme & Nature",
    usageTag: "Façade & Panneau décoratif",
    recommendedW: 1200,
    recommendedH: 2000,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "gold",
    minMetalBridgeMm: 10,
    description:
      "Inspiré des récifs coralliens : des rubans sinueux entrelacés créent un jeu d'ombres mouvantes sous le soleil tout en conservant des ponts de métal épais idéaux pour le plasma et le laser.",
  },
  {
    id: "bio_sea_urchin",
    title: "Test d'Oursin & Rayons Calcaires",
    subtitle: "Rosace biomimétique à 10 fuseaux perforés",
    universe: "Biomimétisme & Nature",
    usageTag: "Médaillon & Portail Prestige",
    recommendedW: 1200,
    recommendedH: 1200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 40,
    recommendedFinish: "inox",
    minMetalBridgeMm: 8,
    description:
      "Géométrie inspirée du squelette calcaire marin : côtes méridiennes rayonnantes ponctuées d'ouvertures graduées du pôle vers l'équateur.",
  },
  {
    id: "bio_pangolin_fibonacci",
    title: "Écailles de Pangolin & Spirales d'Or",
    subtitle: "Phyllotaxie logarithmique à double rotation",
    universe: "Biomimétisme & Nature",
    usageTag: "Portail & Enseigne Signature",
    recommendedW: 1500,
    recommendedH: 2200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 40,
    recommendedFinish: "corten",
    minMetalBridgeMm: 9,
    description:
      "Agencement mathématique du nombre d'or (137,5°) présent dans les pommes de pin et les écailles de pangolin : chaque pétale pivote et s'élargit harmonieusement.",
  },
  {
    id: "bio_canopy_monumental",
    title: "Canopée & Racines Monumentales",
    subtitle: "Composition panoramique spéciale 2 battants",
    universe: "Biomimétisme & Nature",
    usageTag: "Grand Portail 2 Battants",
    recommendedW: 3600,
    recommendedH: 2200,
    recommendedDoubleLeaf: true,
    recommendedMargin: 40,
    recommendedFinish: "black",
    minMetalBridgeMm: 12,
    description:
      "Conçu pour les portails doubles symétriques : les racines s'ancrent en partie basse tandis que les branches et feuillages rayonnent vers le haut de chaque vantail.",
  },
  {
    id: "geo_basalt_crystals",
    title: "Orgues de Basalte & Prismes 3D",
    subtitle: "Colonnes minérales fracturées en perspective",
    universe: "Architecture & Fractales",
    usageTag: "Portail Contemporain",
    recommendedW: 1500,
    recommendedH: 2200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "black",
    minMetalBridgeMm: 9,
    description:
      "Inspiré des formations volcaniques hexagonales : facettes prismatiques biseautées créant une illusion de relief architectural profond sur tôle plane.",
  },
  {
    id: "geo_desert_dunes",
    title: "Dunes du Sahel & Ondes Éoliennes",
    subtitle: "Strates topographiques sculptées par le vent",
    universe: "Architecture & Fractales",
    usageTag: "Garde-corps & Clôture",
    recommendedW: 1800,
    recommendedH: 900,
    recommendedDoubleLeaf: false,
    recommendedMargin: 28,
    recommendedFinish: "corten",
    minMetalBridgeMm: 8,
    description:
      "Courbes de niveau naturelles reproduisant les crêtes de sable modelées par l'harmattan, avec ajours profilés en goutte d'eau.",
  },
];

export function generateExclusiveMotif(
  id: ExclusiveMotifId,
  targetW = 1000,
  targetH = 2000,
): { polys: Poly[]; w: number; h: number } {
  const w = Math.max(300, targetW);
  const h = Math.max(300, targetH);
  const cx = w / 2;
  const cy = h / 2;
  const polys: Poly[] = [];

  if (id === "bio_banian_veins") {
    const tiers = Math.max(8, Math.round(h / 135));
    const marginX = 34;
    const marginY = 34;
    const usableH = h - marginY * 2;
    const rowH = usableH / tiers;

    for (let r = 0; r < tiers; r++) {
      const t = (r + 0.5) / tiers;
      const yMid = marginY + (r + 0.5) * rowH;
      const spineWave = Math.sin(t * Math.PI * 2.2) * (w * 0.08);
      const spineX = cx + spineWave;
      const halfRib = Math.max(12, w * 0.022);
      const yTop = yMid - rowH * 0.36;
      const yBot = yMid + rowH * 0.36;
      const tipRise = rowH * 0.28;

      // Lobe gauche principal + alvéole secondaire près du bord
      const leftSplitX = marginX + (spineX - halfRib - marginX) * 0.62;
      polys.push([
        [spineX - halfRib, yTop],
        [leftSplitX, yTop - tipRise * 0.6],
        [leftSplitX - 8, yBot - tipRise * 0.5],
        [spineX - halfRib, yBot],
      ]);
      polys.push([
        [leftSplitX - 22, yTop - tipRise * 0.65],
        [marginX, yTop - tipRise],
        [marginX, yBot - tipRise * 0.85],
        [leftSplitX - 30, yBot - tipRise * 0.55],
      ]);

      // Lobe droit principal + alvéole secondaire
      const rightSplitX = spineX + halfRib + (w - marginX - (spineX + halfRib)) * 0.38;
      polys.push([
        [spineX + halfRib, yTop],
        [rightSplitX, yTop - tipRise * 0.6],
        [rightSplitX + 8, yBot - tipRise * 0.5],
        [spineX + halfRib, yBot],
      ]);
      polys.push([
        [rightSplitX + 22, yTop - tipRise * 0.65],
        [w - marginX, yTop - tipRise],
        [w - marginX, yBot - tipRise * 0.85],
        [rightSplitX + 30, yBot - tipRise * 0.55],
      ]);
    }
    return { polys, w, h };
  }

  if (id === "bio_dragonfly_voronoi") {
    const cols = Math.max(5, Math.round(w / 145));
    const rows = Math.max(5, Math.round(h / 145));
    const pad = 28;
    const cellW = (w - pad * 2) / cols;
    const cellH = (h - pad * 2) / rows;

    const nodes: Pt[][] = [];
    for (let r = 0; r <= rows; r++) {
      const rowPts: Pt[] = [];
      for (let c = 0; c <= cols; c++) {
        const bx = pad + c * cellW;
        const by = pad + r * cellH;
        const isEdge = r === 0 || r === rows || c === 0 || c === cols;
        const jx = isEdge ? 0 : Math.sin(r * 2.1 + c * 1.7) * cellW * 0.24;
        const jy = isEdge ? 0 : Math.cos(r * 1.6 - c * 2.3) * cellH * 0.24;
        rowPts.push([bx + jx, by + jy]);
      }
      nodes.push(rowPts);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p00 = nodes[r]![c]!;
        const p10 = nodes[r]![c + 1]!;
        const p11 = nodes[r + 1]![c + 1]!;
        const p01 = nodes[r + 1]![c]!;
        const mx = (p00[0] + p10[0] + p11[0] + p01[0]) / 4;
        const my = (p00[1] + p10[1] + p11[1] + p01[1]) / 4;

        const distNorm = Math.hypot((mx - cx) / (w / 2), (my - cy) / (h / 2));
        const shrink = distNorm > 0.68 ? 0.72 : 0.82;
        const inset = (p: Pt): Pt => [mx + (p[0] - mx) * shrink, my + (p[1] - my) * shrink];

        if ((r + c) % 3 === 0 && distNorm > 0.55) {
          // Subdivision triangulaire biomimétique sur les bords
          polys.push([inset(p00), inset(p10), [mx + (p00[0] - mx) * 0.2, my - 6]]);
          polys.push([inset(p11), inset(p01), [mx + (p11[0] - mx) * 0.2, my + 6]]);
        } else {
          polys.push([inset(p00), inset(p10), inset(p11), inset(p01)]);
        }
      }
    }
    return { polys, w, h };
  }

  if (id === "bio_brain_coral") {
    const bands = Math.max(6, Math.round(h / 125));
    const padX = 36;
    const padY = 36;
    const bandH = (h - padY * 2) / bands;

    for (let b = 0; b < bands; b++) {
      const yCenter = padY + (b + 0.5) * bandH;
      const segs = 3;
      const segW = (w - padX * 2) / segs;

      for (let s = 0; s < segs; s++) {
        const x0 = padX + s * segW + 8;
        const x1 = padX + (s + 1) * segW - 8;
        const top: Poly = [];
        const bot: Poly = [];
        const steps = 18;
        const amp = bandH * 0.24;
        const thick = bandH * 0.26;

        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = x0 + u * (x1 - x0);
          const wave = Math.sin(u * Math.PI * 2 + b * 1.1 + s * 0.8) * amp;
          top.push([x, yCenter + wave - thick]);
          bot.unshift([x, yCenter + wave + thick]);
        }
        polys.push([...top, ...bot]);
      }
    }
    return { polys, w, h };
  }

  if (id === "bio_sea_urchin") {
    const rMax = Math.min(w, h) * 0.44;
    const sectors = 10;
    const rings = 5;

    for (let s = 0; s < sectors; s++) {
      const a0 = (s / sectors) * Math.PI * 2 + 0.045;
      const a1 = ((s + 1) / sectors) * Math.PI * 2 - 0.045;
      const am = (a0 + a1) / 2;

      for (let r = 0; r < rings; r++) {
        const rIn = rMax * (0.14 + r * 0.175);
        const rOut = rIn + rMax * 0.135;
        if (r % 2 === 0) {
          polys.push([
            [cx + Math.cos(a0) * rIn, cy + Math.sin(a0) * rIn],
            [cx + Math.cos(a0) * rOut, cy + Math.sin(a0) * rOut],
            [cx + Math.cos(a1) * rOut, cy + Math.sin(a1) * rOut],
            [cx + Math.cos(a1) * rIn, cy + Math.sin(a1) * rIn],
          ]);
        } else {
          polys.push([
            [cx + Math.cos(a0 + 0.02) * rIn, cy + Math.sin(a0 + 0.02) * rIn],
            [cx + Math.cos(a0 + 0.02) * rOut, cy + Math.sin(a0 + 0.02) * rOut],
            [cx + Math.cos(am - 0.025) * rOut, cy + Math.sin(am - 0.025) * rOut],
            [cx + Math.cos(am - 0.025) * rIn, cy + Math.sin(am - 0.025) * rIn],
          ]);
          polys.push([
            [cx + Math.cos(am + 0.025) * rIn, cy + Math.sin(am + 0.025) * rIn],
            [cx + Math.cos(am + 0.025) * rOut, cy + Math.sin(am + 0.025) * rOut],
            [cx + Math.cos(a1 - 0.02) * rOut, cy + Math.sin(a1 - 0.02) * rOut],
            [cx + Math.cos(a1 - 0.02) * rIn, cy + Math.sin(a1 - 0.02) * rIn],
          ]);
        }
      }
    }
    return { polys, w, h };
  }

  if (id === "bio_pangolin_fibonacci") {
    const maxR = Math.min(w, h) * 0.44;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const count = 88;

    for (let i = 3; i < count; i++) {
      const frac = i / count;
      const dist = Math.sqrt(frac) * maxR;
      const theta = i * goldenAngle;
      const px = cx + Math.cos(theta) * dist;
      const py = cy + Math.sin(theta) * dist;
      const scaleW = 14 + frac * 28;
      const scaleH = 18 + frac * 34;
      const rot = theta + Math.PI / 2;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);

      const local: Pt[] = [
        [0, -scaleH],
        [scaleW * 0.85, -scaleH * 0.15],
        [scaleW * 0.55, scaleH * 0.75],
        [-scaleW * 0.55, scaleH * 0.75],
        [-scaleW * 0.85, -scaleH * 0.15],
      ];
      polys.push(local.map(([lx, ly]) => [px + lx * cos - ly * sin, py + lx * sin + ly * cos]));
    }
    return { polys, w, h };
  }

  if (id === "bio_canopy_monumental") {
    // Racines basses + tronc central élancé + couronne de feuillage géométrique organique
    const trunkW = w * 0.08;
    const groundY = h - 40;
    const crownY = h * 0.34;

    // Ajours autour du tronc (gauche & droite)
    const trunkRows = 5;
    const trunkTop = h * 0.52;
    const trunkStep = (groundY - trunkTop - 60) / trunkRows;
    for (let r = 0; r < trunkRows; r++) {
      const y0 = trunkTop + r * trunkStep + 8;
      const y1 = y0 + trunkStep - 16;
      const flair = r === trunkRows - 1 ? w * 0.06 : 0;
      polys.push([
        [36, y0],
        [cx - trunkW - flair, y0],
        [cx - trunkW - flair - 16, y1],
        [36, y1],
      ]);
      polys.push([
        [cx + trunkW + flair, y0],
        [w - 36, y0],
        [w - 36, y1],
        [cx + trunkW + flair + 16, y1],
      ]);
    }

    // Couronne de feuilles rayonnantes
    const rays = 15;
    const rIn = Math.min(w, h) * 0.1;
    const rOut = Math.min(w * 0.44, h * 0.32);
    for (let i = 0; i < rays; i++) {
      const a = Math.PI * 1.04 + (i / (rays - 1)) * Math.PI * 0.92;
      const da = 0.065;
      polys.push([
        [cx + Math.cos(a - da * 0.5) * rIn, crownY + Math.sin(a - da * 0.5) * rIn],
        [cx + Math.cos(a - da) * (rOut * 0.72), crownY + Math.sin(a - da) * (rOut * 0.72)],
        [cx + Math.cos(a) * rOut, crownY + Math.sin(a) * rOut],
        [cx + Math.cos(a + da) * (rOut * 0.72), crownY + Math.sin(a + da) * (rOut * 0.72)],
        [cx + Math.cos(a + da * 0.5) * rIn, crownY + Math.sin(a + da * 0.5) * rIn],
      ]);
    }
    return { polys, w, h };
  }

  if (id === "geo_basalt_crystals") {
    const cols = Math.max(5, Math.round(w / 145));
    const padX = 32;
    const colW = (w - padX * 2) / cols;

    for (let c = 0; c < cols; c++) {
      const x0 = padX + c * colW + 8;
      const x1 = padX + (c + 1) * colW - 8;
      const xm = (x0 + x1) / 2;
      const segs = 4;
      let curY = 36;

      for (let s = 0; s < segs; s++) {
        const segH = (h - 72) / segs;
        const nextY = curY + segH - 18;
        const bevel = 24 + ((c + s) % 3) * 14;
        polys.push([
          [x0, curY + bevel],
          [xm, curY],
          [x1, curY + bevel],
          [x1, nextY - bevel],
          [xm, nextY],
          [x0, nextY - bevel],
        ]);
        curY += segH;
      }
    }
    return { polys, w, h };
  }

  // geo_desert_dunes
  const layers = Math.max(5, Math.round(h / 130));
  const padX = 34;
  const padY = 34;
  const stepY = (h - padY * 2) / layers;

  for (let l = 0; l < layers; l++) {
    const baseY = padY + (l + 0.5) * stepY;
    const top: Poly = [];
    const bot: Poly = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = padX + u * (w - padX * 2);
      const crest = Math.sin(u * Math.PI * 2 + l * 0.85) * (stepY * 0.28);
      const taper = Math.sin(u * Math.PI) * (stepY * 0.26) + 6;
      top.push([x, baseY + crest - taper]);
      bot.unshift([x, baseY + crest + taper]);
    }
    polys.push([...top, ...bot]);
  }
  return { polys, w, h };
}
