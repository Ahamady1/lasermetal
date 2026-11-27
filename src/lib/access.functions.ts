import { createServerFn } from "@tanstack/react-start";

const codeInput = (d: unknown) => {
  const c = (d as { code?: unknown })?.code;
  if (typeof c !== "string" || c.length > 64) throw new Error("Code invalide");
  return { code: c };
};

export const verifyPlatformCode = createServerFn({ method: "POST" })
  .inputValidator(codeInput)
  .handler(async ({ data }) => {
    const { isPlatformCode } = await import("./access-codes.server");
    return { ok: isPlatformCode(data.code) };
  });

export const verifyExportCode = createServerFn({ method: "POST" })
  .inputValidator(codeInput)
  .handler(async ({ data }) => {
    const { isExportCode } = await import("./access-codes.server");
    return { ok: isExportCode(data.code) };
  });
