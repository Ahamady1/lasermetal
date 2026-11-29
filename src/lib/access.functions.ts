import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";

function getSupabaseServer() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

async function checkCode(rawCode: string, type: "platform" | "export"): Promise<boolean> {
  const cleaned = (rawCode ?? "").trim().toUpperCase();
  if (!cleaned) return false;

  const supabase = getSupabaseServer();
  if (supabase) {
    const { data, error } = await supabase.rpc("verify_lasermetal_code", {
      p_code: cleaned,
      p_type: type,
    });
    if (!error && data === true) return true;
  }

  // Repli optionnel via variables d'environnement (.env / Vercel)
  const envRaw =
    type === "platform"
      ? process.env.LASERMETAL_PLATFORM_CODES
      : process.env.LASERMETAL_EXPORT_CODES;

  if (envRaw) {
    const fallbackList = envRaw
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);
    if (fallbackList.includes(cleaned)) return true;
  }

  return false;
}

export const verifyPlatformCode = createServerFn({ method: "POST" })
  .inputValidator((data: { code: string }) => data)
  .handler(async ({ data }) => {
    const ok = await checkCode(data.code, "platform");
    return { ok };
  });

export const verifyExportCode = createServerFn({ method: "POST" })
  .inputValidator((data: { code: string }) => data)
  .handler(async ({ data }) => {
    const ok = await checkCode(data.code, "export");
    return { ok };
  });
