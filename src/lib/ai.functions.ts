import { createServerFn } from "@tanstack/react-start";

const SVG_PROMPT = `You are an expert CAD/CAM vector draftsman for CNC laser and plasma cutting of decorative steel panels.
Analyze the decorative pattern in this image and reconstruct it as a clean, distortion-free, mathematically symmetric 2D SVG vector graphic.

STRICT RULES:
1. GEOMETRIC RECONSTRUCTION: Fix all perspective skew, camera angle distortion, lens warping, and hand-drawn flaws. Use true geometric primitives (<circle>, <ellipse>, <rect>, <polygon>, and smooth symmetric <path> cubic Bézier curves).
2. SYMMETRY: Enforce exact bilateral and radial symmetry wherever the pattern is symmetrical.
3. COLORS & CONTRAST:
   - Use a solid pure white background (<rect width="100%" height="100%" fill="#ffffff"/>).
   - Draw all cut-out openings as solid pure black shapes (fill="#000000" stroke="none").
   - Ensure the outer frame and connecting metal bridges remain white so the sheet stays structurally intact when cut.
4. VIEWBOX: Set a crisp viewBox matching the exact aspect ratio of the pattern (e.g., viewBox="0 0 1000 2000" for a 1:2 vertical panel, or viewBox="0 0 1000 1000" for a square panel) and fill the frame cleanly.
5. OUTPUT FORMAT: Output ONLY valid raw <svg>...</svg> XML code. Do NOT include markdown backticks (\`\`\`svg), comments, or explanations.`;

const MODELS = ["gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-3-flash-preview"];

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
    const apiKey = process.env['GEMINI_API_KEY'];
    if (!apiKey) {
      return { error: "Clé GEMINI_API_KEY manquante dans les paramètres du projet." };
    }

    let lastError = "Erreur API Google AI Studio.";

    for (const model of MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: SVG_PROMPT },
                  { inlineData: { mimeType: data.mimeType, data: data.data } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
            },
          }),
        });

        const json = await res.json();
        if (!res.ok) {
          lastError = json?.error?.message || lastError;
          // Si le modèle est surchargé (503) ou limité (429), on passe au modèle suivant
          if (res.status === 503 || res.status === 429 || res.status === 404) continue;
          return { error: lastError };
        }

        const rawText: string = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const svgMatch = rawText.match(/<svg[\s\S]*<\/svg>/i);
        if (!svgMatch) {
          lastError = "L'IA n'a pas pu reconstruire le tracé vectoriel.";
          continue;
        }

        const cleanSvg = svgMatch[0].includes("xmlns=")
          ? svgMatch[0]
          : svgMatch[0].replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');

        const base64Svg = Buffer.from(cleanSvg, "utf-8").toString("base64");
        return { image: `data:image/svg+xml;base64,${base64Svg}` };
      } catch {
        lastError = "Échec de connexion à Google AI Studio.";
      }
    }

    return { error: `${lastError} Réessayez dans quelques secondes.` };
  });
