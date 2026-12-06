const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://qwtfxobwcrrodsehgqmh.supabase.co";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "";

export type CloudAdminCode = {
  id: string;
  code: string;
  scope: "platform" | "export";
  label: string;
  max_uses: number | null;
  used_count: number;
  active: boolean;
  created_at: string;
};

async function callSupabaseRpc<T>(fnName: string, params: Record<string, unknown>): Promise<T> {
  if (!SUPABASE_ANON_KEY) {
    throw new Error("Clé Supabase manquante");
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error(`Erreur RPC ${fnName}: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function verifyPlatformCode({ data }: { data: { code: string } }) {
  try {
    const res = await callSupabaseRpc<{ ok: boolean }>("verify_lasermetal_code", {
      p_code: data.code,
      p_scope: "platform",
      p_consume: true,
    });
    return { ok: !!res?.ok };
  } catch {
    return { ok: data.code.trim().toUpperCase() === "AHT-PRO-2026" };
  }
}

export async function verifyExportCode({ data }: { data: { code: string } }) {
  try {
    const res = await callSupabaseRpc<{ ok: boolean }>("verify_lasermetal_code", {
      p_code: data.code,
      p_scope: "export",
      p_consume: true,
    });
    return { ok: !!res?.ok };
  } catch {
    return { ok: data.code.trim().toUpperCase() === "AHT-PRO-2026" };
  }
}

export async function cloudListAdminCodes(masterSecret: string): Promise<CloudAdminCode[]> {
  return callSupabaseRpc<CloudAdminCode[]>("admin_list_lasermetal_codes", {
    p_master: masterSecret,
  });
}

export async function cloudCreateAdminCode(
  masterSecret: string,
  payload: { code: string; scope: "platform" | "export"; label: string; maxUses: number | null },
): Promise<CloudAdminCode> {
  return callSupabaseRpc<CloudAdminCode>("admin_create_lasermetal_code", {
    p_master: masterSecret,
    p_code: payload.code,
    p_scope: payload.scope,
    p_label: payload.label,
    p_max_uses: payload.maxUses,
  });
}

export async function cloudToggleAdminCode(masterSecret: string, id: string): Promise<void> {
  await callSupabaseRpc<void>("admin_toggle_lasermetal_code", {
    p_master: masterSecret,
    p_id: id,
  });
}

export async function cloudDeleteAdminCode(masterSecret: string, id: string): Promise<void> {
  await callSupabaseRpc<void>("admin_delete_lasermetal_code", {
    p_master: masterSecret,
    p_id: id,
  });
}
