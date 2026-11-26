import { createServerFn } from "@tanstack/react-start";

const PROMPT = `You are a precision CAD/CAM technical draftsman preparing vector-ready artwork for CNC laser and plasma cutting of decorative sheet metal.
Reconstruct the decorative pattern from this reference image into an exact, distortion-free 2D orthographic CAD blueprint:
- GEOMETRIC CORRECTION: Fix all perspective distortion, lens warping, skew, and hand-drawn irregularities. Reconstruct circles and rings as mathematically true circles, straight lines as strictly horizontal/vertical/parallel, and repetitive motifs with uniform spacing and consistent bridge thickness.
- EXACT SYMMETRY: Enforce strict bilateral and radial symmetry wherever the pattern is intended to be symmetrical.
- CLEANLINESS: Completely remove shadows, perspective depth, metal reflections, background scenery, rust, noise, and surface textures.
- STRICT MONOCHROME: Output ONLY solid pure black (#000000) shapes on a solid pure white (#FFFFFF) background. Zero grey tones, zero anti-aliasing blur, zero gradients, zero borders or text.
- FULL BLEED: Crop tightly to the pattern boundaries so the design fills the entire canvas cleanly edge-to-edge.`;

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
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return { error: "Clé GEMINI_API_KEY manquante dans les paramètres du projet." };
    }

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: PROMPT },
                { inlineData: { mimeType: data.mimeType, data: data.data } },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["IMAGE"],
          },
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        const msg = json?.error?.message || "Erreur API Google AI Studio.";
        return { error: msg };
      }

      const parts = json?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p: any) => p.inlineData?.data);
      if (!imgPart) {
        return { error: "L'IA n'a pas renvoyé d'image. Essayez une autre photo." };
      }

      const outMime = imgPart.inlineData.mimeType || "image/png";
      return { image: `data:${outMime};base64,${imgPart.inlineData.data}` };
    } catch {
      return { error: "Échec de connexion à Google AI Studio. Réessayez." };
    }
  });
