import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY
) as string | undefined;

const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

async function checkCode(
  rawCode: string,
  type: "platform" | "export",
): Promise<{ ok: boolean }> {
  const cleaned = (rawCode ?? "").trim().toUpperCase();
  if (!cleaned || !supabase) return { ok: false };

  const { data, error } = await supabase.rpc("verify_lasermetal_code", {
    p_code: cleaned,
    p_type: type,
  });

  if (error) {
    console.error("Erreur Supabase RPC :", error.message);
    return { ok: false };
  }

  return { ok: data === true };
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
