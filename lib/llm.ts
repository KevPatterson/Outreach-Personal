import { z } from "zod";

/**
 * Capa de abstracción de LLM.
 * - Proveedor por defecto: Gemini (tier gratis), alternativa: Groq.
 * - Se elige con LLM_PROVIDER=gemini|groq.
 * - Todas las salidas se validan con zod y se reintenta si el JSON es inválido.
 */

export interface LlmMessage {
  role: "system" | "user";
  content: string;
}

interface Provider {
  generate(messages: LlmMessage[], json: boolean): Promise<string>;
}

class GeminiProvider implements Provider {
  private apiKey = process.env.GEMINI_API_KEY || "";
  private model = "gemini-1.5-flash";

  async generate(messages: LlmMessage[]): Promise<string> {
    if (!this.apiKey) throw new Error("Falta GEMINI_API_KEY.");
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const user = messages.filter((m) => m.role === "user").map((m) => m.content).join("\n");
    const prompt = system ? `${system}\n\n${user}` : user;
    const url =
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent` +
      `?key=${this.apiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini error ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
    if (!text) throw new Error("Gemini devolvió una respuesta vacía.");
    return text;
  }
}

class GroqProvider implements Provider {
  private apiKey = process.env.GROQ_API_KEY || "";
  private model = "llama-3.1-8b-instant";

  async generate(messages: LlmMessage[], json = false): Promise<string> {
    if (!this.apiKey) throw new Error("Falta GROQ_API_KEY.");
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.4,
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Groq error ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error("Groq devolvió una respuesta vacía.");
    return text;
  }
}

function getProvider(): Provider {
  const provider = (process.env.LLM_PROVIDER || "gemini").toLowerCase();
  return provider === "groq" ? new GroqProvider() : new GeminiProvider();
}

/** Extrae el primer bloque JSON de un texto (tolerante a markdown). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No se encontró un objeto JSON en la respuesta del LLM.");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Genera contenido estructurado: llama al LLM, parsea JSON y valida con zod.
 * Reintenta hasta `maxRetries` veces si el JSON es inválido.
 */
export async function generateJson<T extends z.ZodTypeAny>(
  schema: T,
  messages: LlmMessage[],
  maxRetries = 2
): Promise<z.infer<T>> {
  const provider = getProvider();
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const raw = await provider.generate(messages);
      const parsed = schema.parse(extractJson(raw));
      return parsed as z.infer<T>;
    } catch (err) {
      lastError = err;
      // En el reintento pedimos explícitamente solo JSON para aumentar las probabilidades.
      if (attempt < maxRetries) {
        messages = [
          ...messages,
          {
            role: "user",
            content:
              "Tu respuesta anterior no era JSON válido o no cumplía el esquema pedido. " +
              "Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional ni markdown.",
          },
        ];
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** Genera texto libre (sin validación de esquema). */
export async function generateText(messages: LlmMessage[]): Promise<string> {
  return getProvider().generate(messages);
}
