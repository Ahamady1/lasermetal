import { describe, it, expect } from "vitest";
import { sheetStats, toDXF, computeLayout } from "./cad";

describe("cad", () => {
  it("poids acier 1000x2000 ép. 2 mm = 2 m², 31.4 kg", () => {
    const s = sheetStats(1000, 2000, 2);
    expect(s.grossArea).toBeCloseTo(2);
    expect(s.grossWeight).toBeCloseTo(31.4);
  });
  it("DXF en millimètres ($INSUNITS = 4)", () => {
    const d = toDXF([[0, 0], [10, 0], [10, 10]], [], 10);
    expect(d).toContain("$INSUNITS\n70\n4");
    expect(d).toContain("LWPOLYLINE");
  });
  it("adapter : motif dans la marge de 30 mm", () => {
    const l = computeLayout([], 100, 100, { w: 900, h: 2100, margin: 30, mode: "fit", tileW: 200, angleDeg: 0 });
    expect(l.motifW).toBeCloseTo(840);
  });
  it("mosaïque : tuiles de 200 mm sans déformation", () => {
    const l = computeLayout([], 100, 100, { w: 1000, h: 2000, margin: 30, mode: "tile", tileW: 200, angleDeg: 0 });
    expect(l.cols).toBe(4);
    expect(l.rows).toBe(9);
    expect(l.motifH).toBeCloseTo(200);
  });
});
