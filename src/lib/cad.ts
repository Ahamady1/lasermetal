/**
 * Calcule la distance minimale entre un polygone et un ensemble de segments/points cibles,
 * et retourne le segment de pont le plus court pour relier un îlot flottant à la matière solide.
 */
function closestSegmentToTargets(island: Poly, targets: Poly[]): { p1: Pt; p2: Pt; dist: number } | null {
  let best: { p1: Pt; p2: Pt; dist: number } | null = null;

  for (const [ix, iy] of island) {
    for (const target of targets) {
      for (let i = 0; i < target.length; i++) {
        const [ax, ay] = target[i]!;
        const [bx, by] = target[(i + 1) % target.length]!;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((ix - ax) * dx + (iy - ay) * dy) / len2)) : 0;
        const px = ax + t * dx;
        const py = ay + t * dy;
        const dist = Math.hypot(ix - px, iy - py);
        if (!best || dist < best.dist) {
          best = { p1: [px, py], p2: [ix, iy], dist };
        }
      }
    }
  }
  return best;
}

/**
 * Détecte automatiquement les îlots flottants (contours imbriqués ou déconnectés)
 * et génère les ponts de maintien nécessaires à la stabilité de la tôle.
 */
export function generateAutoBridges(
  polys: Poly[],
  areaW: number,
  areaH: number,
  bridgeWidthMm = 4,
): BridgeSegment[] {
  if (polys.length === 0) return [];

  const framePoly: Poly = [
    [0, 0],
    [areaW, 0],
    [areaW, areaH],
    [0, areaH],
  ];

  // Trier du plus grand au plus petit pour rattacher progressivement de l'extérieur vers l'intérieur
  const indexed = polys
    .map((poly, idx) => ({ poly, idx, area: polyArea(poly) }))
    .filter((item) => item.poly.length >= 3 && item.area > 25)
    .sort((a, b) => b.area - a.area);

  const solidAnchors: Poly[] = [framePoly];
  const autoBridges: BridgeSegment[] = [];

  const isInsidePoly = (pt: Pt, container: Poly): boolean => {
    let inside = false;
    const [x, y] = pt;
    for (let i = 0, j = container.length - 1; i < container.length; j = i++) {
      const [xi, yi] = container[i]!, [xj, yj] = container[j]!;
      const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  for (let i = 0; i < indexed.length; i++) {
    const current = indexed[i]!;
    const samplePt = current.poly[0]!;

    // Vérifier si ce contour est contenu dans un contour parent (donc un îlot potentiel)
    let nestingDepth = 0;
    for (let j = 0; j < i; j++) {
      if (isInsidePoly(samplePt, indexed[j]!.poly)) {
        nestingDepth++;
      }
    }

    // Les niveaux pairs (îlots intérieurs fermés) nécessitent un pont vers la matière solide
    if (nestingDepth >= 1 && nestingDepth % 2 === 0) {
      const link = closestSegmentToTargets(current.poly, solidAnchors);
      if (link && link.dist >= 1) {
        // Prolonger légèrement le pont de 2 mm dans chaque bord pour garantir la fusion géométrique
        const vx = link.p2[0] - link.p1[0];
        const vy = link.p2[1] - link.p1[1];
        const len = Math.hypot(vx, vy) || 1;
        const ux = vx / len;
        const uy = vy / len;

        autoBridges.push({
          id: `auto_br_${current.idx}_${i}`,
          p1: [link.p1[0] - ux * 2, link.p1[1] - uy * 2],
          p2: [link.p2[0] + ux * 2, link.p2[1] + uy * 2],
          widthMm: bridgeWidthMm,
        });
      }
    }

    solidAnchors.push(current.poly);
  }

  return autoBridges;
}
