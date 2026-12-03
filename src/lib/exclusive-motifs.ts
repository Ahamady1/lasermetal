import type { Poly, Pt } from "./cad";

export type ExclusiveMotifId =
  // Biomimétisme & Nature (8)
  | "bio_banian_veins"
  | "bio_dragonfly_voronoi"
  | "bio_brain_coral"
  | "bio_sea_urchin"
  | "bio_pangolin_fibonacci"
  | "bio_canopy_monumental"
  | "bio_monstera_tropical"
  | "bio_peacock_plumes"
  // Architecture & Fractales (6)
  | "geo_basalt_crystals"
  | "geo_desert_dunes"
  | "geo_parametric_wave"
  | "geo_origami_facets"
  | "geo_tesseract_tunnel"
  | "geo_voronoi_gradient"
  // Géométrie Sacrée & Orientale (5)
  | "sacred_alhambra_star16"
  | "sacred_mandala_sunburst"
  | "sacred_kufi_labyrinth"
  | "sacred_rose_cathedral"
  | "sacred_torus_vortex"
  // Portails Prestige 2 Battants (5)
  | "portal_imperial_crown"
  | "portal_savanna_horizon"
  | "portal_art_deco_palace"
  | "portal_bamboo_sanctuary"
  | "portal_celestial_astrolabe";

export type ExclusiveUniverse =
  | "Biomimétisme & Nature"
  | "Architecture & Fractales"
  | "Géométrie Sacrée & Orientale"
  | "Portails Prestige 2 Battants";

export type ExclusiveMotifSpec = {
  id: ExclusiveMotifId;
  title: string;
  subtitle: string;
  universe: ExclusiveUniverse;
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
  // --- 1. BIOMIMÉTISME & NATURE ---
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
      "Inspiré de la nervation des feuilles tropicales : une nervure centrale sinueuse distribue des alvéoles asymétriques effilées, assurant une rigidité totale sans îlot flottant.",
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
      "Reproduction des nervures d'ailes d'odonates : grandes cellules polygonales souples au cœur qui se densifient en micro-mailles rigides vers les bords.",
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
      "Inspiré des récifs coralliens : des rubans sinueux entrelacés créent un jeu d'ombres mouvantes sous le soleil avec des ponts de métal épais.",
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
      "Agencement mathématique du nombre d'or (137,5°) présent dans les pommes de pin et les écailles de pangolin : chaque pétale pivote harmonieusement.",
  },
  {
    id: "bio_monstera_tropical",
    title: "Feuilles de Monstera & Lianes",
    subtitle: "Claustra végétal perforé grand format",
    universe: "Biomimétisme & Nature",
    usageTag: "Brise-vue & Terrasse",
    recommendedW: 1200,
    recommendedH: 2200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "black",
    minMetalBridgeMm: 10,
    description:
      "Grandes palmes tropicales entrecroisées avec fenestrations latérales symétriques, offrant une occultation élégante tout en laissant passer la brise.",
  },
  {
    id: "bio_peacock_plumes",
    title: "Plumes de Paon & Ocelles Rayonnants",
    subtitle: "Éventails biologiques superposés",
    universe: "Biomimétisme & Nature",
    usageTag: "Porte d'entrée Signature",
    recommendedW: 1000,
    recommendedH: 2100,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "gold",
    minMetalBridgeMm: 8,
    description:
      "Inspiré des ocelles de plumes de paon : arcs concentriques étagés en quinconce avec barbes rayonnantes reliées aux tiges principales.",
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
      "Conçu pour les portails doubles symétriques : les racines s'ancrent en partie basse tandis que les branches et feuillages rayonnent vers le haut.",
  },

  // --- 2. ARCHITECTURE & FRACTALES ---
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
  {
    id: "geo_parametric_wave",
    title: "Façade Paramétrique Cinétique",
    subtitle: "Modulation d'ouverture par onde sinusoïdale",
    universe: "Architecture & Fractales",
    usageTag: "Façade & Habillage Mural",
    recommendedW: 1250,
    recommendedH: 2500,
    recommendedDoubleLeaf: false,
    recommendedMargin: 30,
    recommendedFinish: "inox",
    minMetalBridgeMm: 8,
    description:
      "Architecture paramétrique contemporaine : la taille et l'inclinaison des fentes varient selon une double onde créant un effet de drapé métallique.",
  },
  {
    id: "geo_origami_facets",
    title: "Origami Facetté & Diamants Pliés",
    subtitle: "Triangulation architecturale basse-polygone",
    universe: "Architecture & Fractales",
    usageTag: "Porte Blindée & Portail",
    recommendedW: 1000,
    recommendedH: 2100,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "steel",
    minMetalBridgeMm: 9,
    description:
      "Maillage triangulaire inspiré du pliage origami : chaque facette alterne orientation et ouverture pour capter la lumière sous tous les angles.",
  },
  {
    id: "geo_tesseract_tunnel",
    title: "Perspective Hypercube & Vortex Carré",
    subtitle: "Illusion optique de profondeur infinie",
    universe: "Architecture & Fractales",
    usageTag: "Claustra & Médaillon",
    recommendedW: 1200,
    recommendedH: 1200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "black",
    minMetalBridgeMm: 8,
    description:
      "Cadres imbriqués en rotation progressive créant un tunnel visuel saisissant, avec croisillons de renfort diagonaux intégrés.",
  },
  {
    id: "geo_voronoi_gradient",
    title: "Dégradé Alvéolaire & Intimité Basse",
    subtitle: "Plein en bas, ajouré progressif vers le haut",
    universe: "Architecture & Fractales",
    usageTag: "Portail & Clôture Villa",
    recommendedW: 1500,
    recommendedH: 2000,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "corten",
    minMetalBridgeMm: 10,
    description:
      "Idéal pour préserver l'intimité d'une cour : les ouvertures sont fines et discrètes en partie basse puis s'ouvrent largement vers le ciel.",
  },

  // --- 3. GÉOMÉTRIE SACRÉE & ORIENTALE ---
  {
    id: "sacred_alhambra_star16",
    title: "Étoile d'Alhambra 16 Pointes",
    subtitle: "Entrelacs mauresques haute précision",
    universe: "Géométrie Sacrée & Orientale",
    usageTag: "Porte & Moucharabieh",
    recommendedW: 1200,
    recommendedH: 2100,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "gold",
    minMetalBridgeMm: 8,
    description:
      "Rosaces géométriques à 16 branches entourées de pétales lancéolés et de croisillons étoilés dans la pure tradition architecturale andalouse.",
  },
  {
    id: "sacred_mandala_sunburst",
    title: "Mandala Solaire & 5 Couronnes",
    subtitle: "Rayonnement sacré haute densité",
    universe: "Géométrie Sacrée & Orientale",
    usageTag: "Panneau Carré & Centre Portail",
    recommendedW: 1200,
    recommendedH: 1200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "corten",
    minMetalBridgeMm: 8,
    description:
      "Cinq anneaux concentriques de pétales en quinconce rayonnant depuis un cœur étoilé, offrant un équilibre mécanique parfait.",
  },
  {
    id: "sacred_kufi_labyrinth",
    title: "Labyrinthe Kufi & Méandres Carrés",
    subtitle: "Calligraphie géométrique orthogonale",
    universe: "Géométrie Sacrée & Orientale",
    usageTag: "Porte & Claustra Moderne",
    recommendedW: 1000,
    recommendedH: 2000,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "black",
    minMetalBridgeMm: 10,
    description:
      "Inspiré du style koufique carré : rubans orthogonaux imbriqués à 90° formant des motifs continus très robustes à la découpe.",
  },
  {
    id: "sacred_rose_cathedral",
    title: "Grand Vitrail & Ogives Gothiques",
    subtitle: "Rosace rayonnante sur colonnade lancéolée",
    universe: "Géométrie Sacrée & Orientale",
    usageTag: "Grande Porte 2200 mm",
    recommendedW: 1000,
    recommendedH: 2200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "inox",
    minMetalBridgeMm: 9,
    description:
      "Association d'une rosace supérieure à 16 rayons et de trois grandes lancettes ogivales en partie basse pour une allure monumentale.",
  },
  {
    id: "sacred_torus_vortex",
    title: "Tore Géométrique & Fleur de Vie",
    subtitle: "Entrelacs circulaires harmoniques",
    universe: "Géométrie Sacrée & Orientale",
    usageTag: "Médaillon & Garde-corps",
    recommendedW: 1200,
    recommendedH: 1200,
    recommendedDoubleLeaf: false,
    recommendedMargin: 35,
    recommendedFinish: "gold",
    minMetalBridgeMm: 8,
    description:
      "Spirales toroïdales entrecroisées générant un motif hypnotique de pétales courbes parfaitement calibrés pour la buse laser.",
  },

  // --- 4. PORTAILS PRESTIGE 2 BATTANTS ---
  {
    id: "portal_imperial_crown",
    title: "Grand Portail Royal — Double Médaillon",
    subtitle: "Deux vantaux symétriques avec coupole centrale",
    universe: "Portails Prestige 2 Battants",
    usageTag: "Portail Villa 3600 × 2200",
    recommendedW: 3600,
    recommendedH: 2200,
    recommendedDoubleLeaf: true,
    recommendedMargin: 40,
    recommendedFinish: "black",
    minMetalBridgeMm: 10,
    description:
      "Quand les deux battants sont fermés, les demi-rosaces s'assemblent au centre pour former un médaillon royal monumental sur fond de treillis diamant.",
  },
  {
    id: "portal_savanna_horizon",
    title: "Portail Savane & Soleil Levant (2V)",
    subtitle: "Fresque panoramique africaine 2 battants",
    universe: "Portails Prestige 2 Battants",
    usageTag: "Portail Résidence 3600 × 2200",
    recommendedW: 3600,
    recommendedH: 2200,
    recommendedDoubleLeaf: true,
    recommendedMargin: 40,
    recommendedFinish: "corten",
    minMetalBridgeMm: 11,
    description:
      "Composition panoramique sur 3,60 m : soleil rayonnant central encadré de silhouettes de baobabs stylisés et strates de savane.",
  },
  {
    id: "portal_art_deco_palace",
    title: "Portail Palais Art Déco & Rayons d'Or",
    subtitle: "Éventails géométriques et lignes verticales",
    universe: "Portails Prestige 2 Battants",
    usageTag: "Portail Prestige 3400 × 2200",
    recommendedW: 3400,
    recommendedH: 2200,
    recommendedDoubleLeaf: true,
    recommendedMargin: 40,
    recommendedFinish: "gold",
    minMetalBridgeMm: 10,
    description:
      "Esthétique des grands hôtels années 1930 : arcs concentriques rayonnants en partie haute soutenus par de hautes colonnades élancées.",
  },
  {
    id: "portal_bamboo_sanctuary",
    title: "Portail Bambou Zen & Clairière (2V)",
    subtitle: "Cannes élancées et feuillage asymétrique",
    universe: "Portails Prestige 2 Battants",
    usageTag: "Portail Jardin 3200 × 2100",
    recommendedW: 3200,
    recommendedH: 2100,
    recommendedDoubleLeaf: true,
    recommendedMargin: 35,
    recommendedFinish: "black",
    minMetalBridgeMm: 10,
    description:
      "Tiges de bambou segmentées inclinées avec feuilles effilées : un rendu épuré, moderne et très rapide à découper au plasma comme au laser.",
  },
  {
    id: "portal_celestial_astrolabe",
    title: "Portail Astrolabe & Constellation (2V)",
    subtitle: "Cadrans astronomiques symétriques",
    universe: "Portails Prestige 2 Battants",
    usageTag: "Portail Architecte 3600 × 2200",
    recommendedW: 3600,
    recommendedH: 2200,
    recommendedDoubleLeaf: true,
    recommendedMargin: 40,
    recommendedFinish: "inox",
    minMetalBridgeMm: 9,
    description:
      "Chaque vantail arbore un cadran astronomique multi-anneaux gradué entouré de rayons célestes et d'une bordure géométrique.",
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

  // 1. Nervures de Banian Sacré
  if (id === "bio_banian_veins") {
    const tiers = Math.max(8, Math.round(h / 135));
    const marginX = 34;
    const marginY = 34;
    const rowH = (h - marginY * 2) / tiers;

    for (let r = 0; r < tiers; r++) {
      const t = (r + 0.5) / tiers;
      const yMid = marginY + (r + 0.5) * rowH;
      const spineX = cx + Math.sin(t * Math.PI * 2.2) * (w * 0.08);
      const halfRib = Math.max(12, w * 0.022);
      const yTop = yMid - rowH * 0.36;
      const yBot = yMid + rowH * 0.36;
      const tipRise = rowH * 0.28;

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

  // 2. Aile de Libellule & Cellules Voronoi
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
          polys.push([inset(p00), inset(p10), [mx + (p00[0] - mx) * 0.2, my - 6]]);
          polys.push([inset(p11), inset(p01), [mx + (p11[0] - mx) * 0.2, my + 6]]);
        } else {
          polys.push([inset(p00), inset(p10), inset(p11), inset(p01)]);
        }
      }
    }
    return { polys, w, h };
  }

  // 3. Corail Cérébriforme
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

  // 4. Test d'Oursin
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

  // 5. Écailles de Pangolin / Spirales d'Or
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

  // 6. Feuilles de Monstera Tropicales
  if (id === "bio_monstera_tropical") {
    const cols = 2;
    const rows = Math.max(3, Math.round(h / 480));
    const cellW = (w - 70) / cols;
    const cellH = (h - 70) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lx = 35 + cellW * (c + 0.5);
        const ly = 35 + cellH * (r + 0.5);
        const rot = ((r + c) % 2 === 0 ? -1 : 1) * 0.28;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const lobeCount = 4;
        const lobeH = (cellH * 0.78) / lobeCount;
        for (let l = 0; l < lobeCount; l++) {
          const yOff = -cellH * 0.36 + l * lobeH;
          const spanX = cellW * (0.42 - Math.abs(l - 1.5) * 0.05);
          for (const side of [-1, 1]) {
            const pts: Pt[] = [
              [side * 12, yOff],
              [side * spanX, yOff - lobeH * 0.2],
              [side * (spanX * 0.92), yOff + lobeH * 0.45],
              [side * 12, yOff + lobeH * 0.55],
            ];
            polys.push(pts.map(([px, py]) => [lx + px * cos - py * sin, ly + px * sin + py * cos]));
          }
        }
      }
    }
    return { polys, w, h };
  }

  // 7. Plumes de Paon & Ocelles
  if (id === "bio_peacock_plumes") {
    const cols = Math.max(2, Math.round(w / 320));
    const rows = Math.max(3, Math.round(h / 360));
    const cellW = (w - 60) / cols;
    const cellH = (h - 60) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shiftX = r % 2 === 1 ? cellW * 0.22 : -cellW * 0.22;
        const px = Math.max(120, Math.min(w - 120, 30 + cellW * (c + 0.5) + shiftX));
        const py = 30 + cellH * (r + 0.52);
        const maxR = Math.min(cellW * 0.36, cellH * 0.42);
        for (const [rIn, rOut, rays] of [
          [maxR * 0.22, maxR * 0.52, 8],
          [maxR * 0.62, maxR * 0.96, 12],
        ] as [number, number, number][]) {
          for (let i = 0; i < rays; i++) {
            const a0 = -Math.PI * 0.85 + (i / rays) * Math.PI * 1.7 + 0.03;
            const a1 = -Math.PI * 0.85 + ((i + 1) / rays) * Math.PI * 1.7 - 0.03;
            polys.push([
              [px + Math.cos(a0) * rIn, py + Math.sin(a0) * rIn],
              [px + Math.cos(a0) * rOut, py + Math.sin(a0) * rOut],
              [px + Math.cos(a1) * rOut, py + Math.sin(a1) * rOut],
              [px + Math.cos(a1) * rIn, py + Math.sin(a1) * rIn],
            ]);
          }
        }
      }
    }
    return { polys, w, h };
  }

  // 8. Canopée & Racines Monumentales
  if (id === "bio_canopy_monumental") {
    const trunkW = w * 0.08;
    const groundY = h - 40;
    const crownY = h * 0.34;

    const trunkRows = 5;
    const trunkTop = h * 0.52;
    const trunkStep = (groundY - trunkTop - 60) / trunkRows;
    for (let r = 0; r < trunkRows; r++) {
      const y0 = trunkTop + r * trunkStep + 8;
      const y1 = y0 + trunkStep - 16;
      const flair = r === trunkRows - 1 ? w * 0.06 : 0;
      polys.push([[36, y0], [cx - trunkW - flair, y0], [cx - trunkW - flair - 16, y1], [36, y1]]);
      polys.push([[cx + trunkW + flair, y0], [w - 36, y0], [w - 36, y1], [cx + trunkW + flair + 16, y1]]);
    }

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

  // 9. Orgues de Basalte 3D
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

  // 10. Dunes du Sahel
  if (id === "geo_desert_dunes") {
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

  // 11. Façade Paramétrique Cinétique
  if (id === "geo_parametric_wave") {
    const cols = Math.max(7, Math.round(w / 95));
    const rows = Math.max(12, Math.round(h / 95));
    const stepX = (w - 60) / cols;
    const stepY = (h - 60) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = 30 + stepX * (c + 0.5);
        const py = 30 + stepY * (r + 0.5);
        const wave = Math.sin(c * 0.55 + r * 0.35);
        const slotW = stepX * (0.24 + (wave + 1) * 0.14);
        const slotH = stepY * 0.38;
        const tilt = wave * 0.42;
        const cos = Math.cos(tilt), sin = Math.sin(tilt);
        const rect: Pt[] = [
          [-slotW, -slotH],
          [slotW, -slotH],
          [slotW, slotH],
          [-slotW, slotH],
        ];
        polys.push(rect.map(([lx, ly]) => [px + lx * cos - ly * sin, py + lx * sin + ly * cos]));
      }
    }
    return { polys, w, h };
  }

  // 12. Origami Facetté
  if (id === "geo_origami_facets") {
    const cols = Math.max(4, Math.round(w / 170));
    const rows = Math.max(6, Math.round(h / 190));
    const cellW = (w - 60) / cols;
    const cellH = (h - 60) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x0 = 30 + c * cellW + 10;
        const x1 = 30 + (c + 1) * cellW - 10;
        const y0 = 30 + r * cellH + 10;
        const y1 = 30 + (r + 1) * cellH - 10;
        const xm = (x0 + x1) / 2;
        const ym = (y0 + y1) / 2;
        if ((r + c) % 2 === 0) {
          polys.push([[x0, y0], [x1, y0], [xm, ym - 10]]);
          polys.push([[x0, y1], [x1, y1], [xm, ym + 10]]);
        } else {
          polys.push([[x0, y0], [x0, y1], [xm - 10, ym]]);
          polys.push([[x1, y0], [x1, y1], [xm + 10, ym]]);
        }
      }
    }
    return { polys, w, h };
  }

  // 13. Perspective Hypercube & Vortex Carré
  if (id === "geo_tesseract_tunnel") {
    const rings = 7;
    const maxHalf = Math.min(w, h) * 0.43;
    for (let i = 0; i < rings; i++) {
      const rOut = maxHalf * (1 - i * 0.125);
      const rIn = rOut * 0.84;
      const rot = i * 0.14;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const rotPt = (x: number, y: number): Pt => [cx + x * cos - y * sin, cy + x * sin + y * cos];
      // 4 côtés séparés par des ponts diagonaux aux 4 angles
      const gap = rOut * 0.18;
      polys.push([rotPt(-rOut + gap, -rOut), rotPt(rOut - gap, -rOut), rotPt(rIn - gap * 0.8, -rIn), rotPt(-rIn + gap * 0.8, -rIn)]);
      polys.push([rotPt(rOut, -rOut + gap), rotPt(rOut, rOut - gap), rotPt(rIn, rIn - gap * 0.8), rotPt(rIn, -rIn + gap * 0.8)]);
      polys.push([rotPt(rOut - gap, rOut), rotPt(-rOut + gap, rOut), rotPt(-rIn + gap * 0.8, rIn), rotPt(rIn - gap * 0.8, rIn)]);
      polys.push([rotPt(-rOut, rOut - gap), rotPt(-rOut, -rOut + gap), rotPt(-rIn, -rIn + gap * 0.8), rotPt(-rIn, rIn - gap * 0.8)]);
    }
    return { polys, w, h };
  }

  // 14. Dégradé Alvéolaire & Intimité Basse
  if (id === "geo_voronoi_gradient") {
    const cols = Math.max(6, Math.round(w / 110));
    const rows = Math.max(10, Math.round(h / 105));
    const stepX = (w - 60) / cols;
    const stepY = (h - 60) / rows;
    for (let r = 0; r < rows; r++) {
      const progress = 1 - r / Math.max(1, rows - 1); // 0 en bas, 1 en haut
      const rad = Math.min(stepX, stepY) * (0.14 + progress * 0.31);
      for (let c = 0; c < cols; c++) {
        const hx = 30 + stepX * (c + 0.5) + (r % 2 === 1 ? stepX * 0.22 : -stepX * 0.22);
        const hy = 30 + stepY * (r + 0.5);
        const hex: Poly = [];
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          hex.push([hx + Math.cos(a) * rad, hy + Math.sin(a) * rad]);
        }
        polys.push(hex);
      }
    }
    return { polys, w, h };
  }

  // 15. Étoile d'Alhambra 16 Pointes
  if (id === "sacred_alhambra_star16") {
    const centersY = h > w * 1.3 ? [h * 0.28, h * 0.72] : [cy];
    const rBase = Math.min(w * 0.38, h * 0.22);
    centersY.forEach((my) => {
      for (const [rIn, rOut] of [
        [rBase * 0.18, rBase * 0.52],
        [rBase * 0.6, rBase * 0.98],
      ] as [number, number][]) {
        for (let i = 0; i < 16; i++) {
          const a0 = (i / 16) * Math.PI * 2 + 0.03;
          const a1 = ((i + 1) / 16) * Math.PI * 2 - 0.03;
          const am = (a0 + a1) / 2;
          polys.push([
            [cx + Math.cos(a0) * rIn, my + Math.sin(a0) * rIn],
            [cx + Math.cos(am) * rOut, my + Math.sin(am) * rOut],
            [cx + Math.cos(a1) * rIn, my + Math.sin(a1) * rIn],
          ]);
        }
      }
    });
    return { polys, w, h };
  }

  // 16. Mandala Solaire 5 Couronnes
  if (id === "sacred_mandala_sunburst") {
    const rMax = Math.min(w, h) * 0.44;
    const rings = [
      { r0: rMax * 0.12, r1: rMax * 0.28, n: 8, off: 0 },
      { r0: rMax * 0.31, r1: rMax * 0.48, n: 16, off: Math.PI / 16 },
      { r0: rMax * 0.51, r1: rMax * 0.68, n: 16, off: 0 },
      { r0: rMax * 0.71, r1: rMax * 0.86, n: 24, off: Math.PI / 24 },
      { r0: rMax * 0.89, r1: rMax * 1.0, n: 32, off: 0 },
    ];
    for (const rg of rings) {
      for (let i = 0; i < rg.n; i++) {
        const a0 = rg.off + (i / rg.n) * Math.PI * 2 + 0.02;
        const a1 = rg.off + ((i + 1) / rg.n) * Math.PI * 2 - 0.02;
        const am = (a0 + a1) / 2;
        polys.push([
          [cx + Math.cos(am) * rg.r0, cy + Math.sin(am) * rg.r0],
          [cx + Math.cos(a0) * ((rg.r0 + rg.r1) * 0.5), cy + Math.sin(a0) * ((rg.r0 + rg.r1) * 0.5)],
          [cx + Math.cos(am) * rg.r1, cy + Math.sin(am) * rg.r1],
          [cx + Math.cos(a1) * ((rg.r0 + rg.r1) * 0.5), cy + Math.sin(a1) * ((rg.r0 + rg.r1) * 0.5)],
        ]);
      }
    }
    return { polys, w, h };
  }

  // 17. Labyrinthe Kufi
  if (id === "sacred_kufi_labyrinth") {
    const cols = Math.max(2, Math.round((w - 60) / 240));
    const rows = Math.max(3, Math.round((h - 60) / 240));
    const stepX = (w - 60) / cols;
    const stepY = (h - 60) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const mx = 30 + stepX * (c + 0.5);
        const my = 30 + stepY * (r + 0.5);
        const maxR = Math.min(stepX, stepY) * 0.42;
        [0.45, 0.72, 1.0].forEach((k, idx) => {
          const rad = maxR * k;
          const th = rad * 0.14;
          const gap = rad * 0.24;
          if (idx % 2 === 0) {
            polys.push([[mx - rad, my - rad], [mx + rad - gap, my - rad], [mx + rad - gap, my - rad + th], [mx - rad, my - rad + th]]);
            polys.push([[mx - rad + gap, my + rad - th], [mx + rad, my + rad - th], [mx + rad, my + rad], [mx - rad + gap, my + rad]]);
          } else {
            polys.push([[mx - rad, my - rad + gap], [mx - rad + th, my - rad + gap], [mx - rad + th, my + rad], [mx - rad, my + rad]]);
            polys.push([[mx + rad - th, my - rad], [mx + rad, my - rad], [mx + rad, my + rad - gap], [mx + rad - th, my + rad - gap]]);
          }
        });
      }
    }
    return { polys, w, h };
  }

  // 18. Grand Vitrail & Ogives Gothiques
  if (id === "sacred_rose_cathedral") {
    const roseY = h * 0.25;
    const rOut = Math.min(w * 0.4, h * 0.18);
    for (const [ri, ro] of [
      [rOut * 0.22, rOut * 0.54],
      [rOut * 0.62, rOut],
    ] as [number, number][]) {
      for (let i = 0; i < 16; i++) {
        const a0 = (i / 16) * Math.PI * 2 + 0.03;
        const a1 = ((i + 1) / 16) * Math.PI * 2 - 0.03;
        polys.push([
          [cx + Math.cos(a0) * ri, roseY + Math.sin(a0) * ri],
          [cx + Math.cos(a0) * ro, roseY + Math.sin(a0) * ro],
          [cx + Math.cos(a1) * ro, roseY + Math.sin(a1) * ro],
          [cx + Math.cos(a1) * ri, roseY + Math.sin(a1) * ri],
        ]);
      }
    }
    const lancets = 3;
    const lancetW = (w - 80) / lancets;
    const topOgiveY = h * 0.48;
    const botOgiveY = h - 40;
    for (let l = 0; l < lancets; l++) {
      const lx0 = 40 + l * lancetW + 14;
      const lx1 = 40 + (l + 1) * lancetW - 14;
      const lxm = (lx0 + lx1) / 2;
      polys.push([[lx0, topOgiveY + 130], [lxm, topOgiveY], [lx1, topOgiveY + 130]]);
      polys.push([[lx0, topOgiveY + 160], [lx1, topOgiveY + 160], [lx1, botOgiveY], [lx0, botOgiveY]]);
    }
    return { polys, w, h };
  }

  // 19. Tore Géométrique & Fleur de Vie
  if (id === "sacred_torus_vortex") {
    const rMax = Math.min(w, h) * 0.44;
    const rings = 5;
    const segs = 18;
    for (let r = 0; r < rings; r++) {
      const r0 = rMax * (0.16 + r * 0.165);
      const r1 = r0 + rMax * 0.125;
      const twist = r * 0.18;
      for (let s = 0; s < segs; s++) {
        const a0 = twist + (s / segs) * Math.PI * 2 + 0.035;
        const a1 = twist + ((s + 1) / segs) * Math.PI * 2 - 0.035;
        polys.push([
          [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0],
          [cx + Math.cos(a0 + 0.16) * r1, cy + Math.sin(a0 + 0.16) * r1],
          [cx + Math.cos(a1 + 0.16) * r1, cy + Math.sin(a1 + 0.16) * r1],
          [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0],
        ]);
      }
    }
    return { polys, w, h };
  }

  // 20. Grand Portail Royal — Double Médaillon
  if (id === "portal_imperial_crown") {
    // Demi-médaillon sur le bord droit du vantail gauche (s'assemble en rosace complète au centre du portail)
    const hubX = w - 24;
    const hubY = cy;
    const rMax = Math.min(w * 0.72, h * 0.34);
    for (const [ri, ro, n] of [
      [rMax * 0.18, rMax * 0.44, 7],
      [rMax * 0.5, rMax * 0.76, 11],
      [rMax * 0.82, rMax * 1.0, 15],
    ] as [number, number, number][]) {
      for (let i = 0; i < n; i++) {
        const a0 = Math.PI * 0.52 + (i / n) * Math.PI * 0.96 + 0.025;
        const a1 = Math.PI * 0.52 + ((i + 1) / n) * Math.PI * 0.96 - 0.025;
        const am = (a0 + a1) / 2;
        polys.push([
          [hubX + Math.cos(a0) * ri, hubY + Math.sin(a0) * ri],
          [hubX + Math.cos(am) * ro, hubY + Math.sin(am) * ro],
          [hubX + Math.cos(a1) * ri, hubY + Math.sin(a1) * ri],
        ]);
      }
    }
    // Treillis diamant périphérique
    const cols = Math.max(4, Math.round(w / 140));
    const rows = Math.max(6, Math.round(h / 160));
    const stepX = (w - 60) / cols;
    const stepY = (h - 60) / rows;
    const d = Math.min(stepX, stepY) * 0.34;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const dx = 30 + stepX * (c + 0.5);
        const dy = 30 + stepY * (r + 0.5);
        if (Math.hypot(dx - hubX, dy - hubY) < rMax * 1.12) continue;
        polys.push([[dx, dy - d], [dx + d, dy], [dx, dy + d], [dx - d, dy]]);
      }
    }
    return { polys, w, h };
  }

  // 21. Portail Savane & Soleil Levant
  if (id === "portal_savanna_horizon") {
    const sunX = w - 30;
    const sunY = h * 0.26;
    const rMax = Math.min(w * 0.65, h * 0.24);
    for (let i = 0; i < 10; i++) {
      const a0 = Math.PI * 0.55 + (i / 10) * Math.PI * 0.9 + 0.03;
      const a1 = Math.PI * 0.55 + ((i + 1) / 10) * Math.PI * 0.9 - 0.03;
      polys.push([
        [sunX + Math.cos(a0) * (rMax * 0.28), sunY + Math.sin(a0) * (rMax * 0.28)],
        [sunX + Math.cos(a0) * rMax, sunY + Math.sin(a0) * rMax],
        [sunX + Math.cos(a1) * rMax, sunY + Math.sin(a1) * rMax],
        [sunX + Math.cos(a1) * (rMax * 0.28), sunY + Math.sin(a1) * (rMax * 0.28)],
      ]);
    }
    // Silhouette baobab stylisé + strates horizontales
    const rows = 6;
    const startY = h * 0.48;
    const rowH = (h - startY - 40) / rows;
    const trunkCenter = w * 0.42;
    for (let r = 0; r < rows; r++) {
      const y0 = startY + r * rowH + 6;
      const y1 = y0 + rowH - 14;
      const trunkHalf = w * (r === rows - 1 ? 0.14 : 0.09);
      polys.push([[32, y0], [trunkCenter - trunkHalf, y0], [trunkCenter - trunkHalf, y1], [32, y1]]);
      polys.push([[trunkCenter + trunkHalf, y0], [w - 32, y0], [w - 32, y1], [trunkCenter + trunkHalf, y1]]);
    }
    return { polys, w, h };
  }

  // 22. Portail Palais Art Déco
  if (id === "portal_art_deco_palace") {
    const archY = h * 0.36;
    const maxR = Math.min(w * 0.44, h * 0.32);
    for (let aIdx = 0; aIdx < 4; aIdx++) {
      const rIn = maxR * (0.2 + aIdx * 0.21);
      const rOut = rIn + maxR * 0.13;
      const fan: Poly = [];
      for (let i = 0; i <= 18; i++) {
        const ang = Math.PI - (i / 18) * Math.PI;
        fan.push([cx + Math.cos(ang) * rOut, archY - Math.sin(ang) * rOut]);
      }
      for (let i = 18; i >= 0; i--) {
        const ang = Math.PI - (i / 18) * Math.PI;
        fan.push([cx + Math.cos(ang) * rIn, archY - Math.sin(ang) * rIn]);
      }
      polys.push(fan);
    }
    const cols = Math.max(5, Math.round(w / 145));
    const colW = (w - 80) / cols;
    for (let c = 0; c < cols; c++) {
      const x0 = 40 + c * colW + 12;
      const x1 = 40 + (c + 1) * colW - 12;
      polys.push([[x0, archY + 55], [x1, archY + 55], [x1, h - 45], [x0, h - 45]]);
    }
    return { polys, w, h };
  }

  // 23. Portail Bambou Zen
  if (id === "portal_bamboo_sanctuary") {
    const stalks = Math.max(4, Math.round(w / 220));
    const stepX = (w - 80) / stalks;
    for (let s = 0; s < stalks; s++) {
      const sx = 40 + stepX * (s + 0.5);
      const tilt = (s % 2 === 0 ? 1 : -1) * 16;
      const segs = 4;
      const segH = (h - 80) / segs;
      for (let k = 0; k < segs; k++) {
        const y0 = 40 + k * segH + 8;
        const y1 = y0 + segH - 18;
        const x0 = sx + (k - 1.5) * tilt;
        const x1 = sx + (k - 0.5) * tilt;
        polys.push([[x0 - 15, y0], [x0 + 15, y0], [x1 + 15, y1], [x1 - 15, y1]]);
        const dir = (k + s) % 2 === 0 ? 1 : -1;
        polys.push([
          [x1 + dir * 22, y1],
          [x1 + dir * 68, y1 - 28],
          [x1 + dir * 102, y1 - 14],
          [x1 + dir * 58, y1 + 10],
        ]);
      }
    }
    return { polys, w, h };
  }

  // 24. Portail Astrolabe & Constellation
  const rMax = Math.min(w * 0.42, h * 0.24);
  for (const [ri, ro, segs] of [
    [rMax * 0.25, rMax * 0.45, 8],
    [rMax * 0.54, rMax * 0.74, 12],
    [rMax * 0.82, rMax * 1.0, 16],
  ] as [number, number, number][]) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2 + 0.04;
      const a1 = ((i + 1) / segs) * Math.PI * 2 - 0.04;
      polys.push([
        [cx + Math.cos(a0) * ri, cy + Math.sin(a0) * ri],
        [cx + Math.cos(a0) * ro, cy + Math.sin(a0) * ro],
        [cx + Math.cos(a1) * ro, cy + Math.sin(a1) * ro],
        [cx + Math.cos(a1) * ri, cy + Math.sin(a1) * ri],
      ]);
    }
  }
  return { polys, w, h };
}
