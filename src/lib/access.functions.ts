import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY
) as string | undefined;

const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export const ADMIN_MASTER_CODES = [
  "AHT-PRO-2026",
  "ADMIN-2-2026", // Remplace par ton 2e code admin si tu veux
];

async function checkCode(
  rawCode: string,
  type: "platform" | "export",
): Promise<{ ok: boolean }> {
  const cleaned = (rawCode ?? "").trim().toUpperCase();
  if (!cleaned) return { ok: false };

  // 1. Accès direct pour les 2 codes Admin (sans dépendre de Supabase)
  if (ADMIN_MASTER_CODES.includes(cleaned)) {
    return { ok: true };
  }

  if (!supabase) return { ok: false };

  // 2. Lecture directe de la table lasermetal_codes (fini l'erreur RPC 404 / PGRST202)
  const { data, error } = await supabase
    .from("lasermetal_codes")
    .select("id, code, code_type, is_active, used_count, max_uses, expires_at")
    .eq("code", cleaned)
    .maybeSingle();

  if (error || !data) {
    console.error("Erreur Supabase SELECT :", error?.message || "Code introuvable");
    return { ok: false };
  }

  if (!data.is_active) return { ok: false };
  if (data.code_type !== type && data.code_type !== "both") return { ok: false };
  if (data.expires_at && new Date(data.expires_at) < new Date()) return { ok: false };
  if (data.max_uses !== null && data.used_count >= data.max_uses) return { ok: false };

  await supabase
    .from("lasermetal_codes")
    .update({ used_count: (data.used_count || 0) + 1 })
    .eq("id", data.id);

  return { ok: true };
}

export async function verifyPlatformCode({
  data,
}: {
  data: { code: string };
}): Promise<{ ok: boolean }> {
  return checkCode(data.code, "platform");
}

export async function verifyExportCode({
  data,
}: {
  data: { code: string };
}): Promise<{ ok: boolean }> {
  return checkCode(data.code, "export");
}
