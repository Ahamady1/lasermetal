import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

async function checkCode(
  rawCode: string,
  type: "platform" | "export",
): Promise<{ ok: boolean }> {
  const cleaned = (rawCode ?? "").trim().toUpperCase();
  if (!cleaned) return { ok: false };

  if (supabase) {
    const { data, error } = await supabase.rpc("verify_lasermetal_code", {
      p_code: cleaned,
      p_type: type,
    });
    if (!error && data === true) {
      return { ok: true };
    }
  }

  return { ok: false };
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
