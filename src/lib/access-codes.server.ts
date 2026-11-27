// Server-only: never imported by client code.
const DEFAULT_PLATFORM = ["AHT2026", "LASERPRO", "ADMIN99"];
const DEFAULT_EXPORT = ["DXF2026", "EXPORT11", "AHTMASTER"];

function list(envName: string, fallback: string[]) {
  const raw = process.env[envName];
  return raw ? raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) : fallback;
}

export function isPlatformCode(code: string) {
  return list("PLATFORM_ACCESS_CODES", DEFAULT_PLATFORM).includes(code.trim().toUpperCase());
}
export function isExportCode(code: string) {
  return list("EXPORT_ACCESS_CODES", DEFAULT_EXPORT).includes(code.trim().toUpperCase());
}
