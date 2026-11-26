import { createServerFn } from "@tanstack/react-start";

const PROMPT = `You are a CAD preparation assistant for laser/plasma cutting of decorative steel sheets.
Reproduce the decorative pattern from this photo or sketch as a clean flat 2D technical drawing:
- correct the perspective so the pattern is seen perfectly front-on and rectangular,
- remove noise, shadows, texture, background, rust and defects,
- output STRICTLY pure black (#000) shapes on pure white (#fff), no grey, no gradients, no text,
- ultra-sharp crisp edges, smooth regular curves, symmetric where the original is symmetric,
- the pattern must fill the whole image.`;

export const reproduceMotif = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const o = d as { data?: unknown; mimeType?: unknown };
    if (typeof o?.data !== "string" || o.data.length < 100 || o.data.length > 8_000_000)
      throw new Error("Image invalide");
    const mt = o.mimeType;
    if (mt !== "image/jpeg" && mt !== "image/png" && mt !== "image/webp") throw new Error("Format non supporté");
    return { data: o.data, mimeType: mt };
  })
  .handler(async ({ data }) => {
    const { generateImage, GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const r = await generateImage({
        model: "google/gemini-3-pro-image",
        contents: [{ role: "user", parts: [{ text: PROMPT }, { inlineData: { mimeType: data.mimeType, data: data.data } }] }],
      });
      const b64 = r.data[0]?.b64_json;
      if (!b64) return { error: "L'IA n'a pas renvoyé d'image. Essayez une autre photo." };
      return { image: `data:image/png;base64,${b64}` };
    } catch (e) {
      if (e instanceof GatewayError) {
        if (e.name === "PaymentRequiredError") return { error: "Crédits IA épuisés. Ajoutez des crédits à votre espace." };
        if (e.name === "RateLimitError") return { error: "Trop de demandes, réessayez dans un instant." };
        return { error: "Le service IA a échoué. Réessayez." };
      }
      throw e;
    }
  });
