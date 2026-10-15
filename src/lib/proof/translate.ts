// German to English for live captions.
// Uses Claude if ANTHROPIC_API_KEY is set, otherwise DeepL if DEEPL_API_KEY is set.
// With neither, captions show German only.

const SYSTEM =
  "You translate one line from a German phone call into natural, plain English. " +
  "The call may switch to English: if the line is already English, return it as it is, only fixing obvious recognition errors. " +
  "Reply with the English only. No quotes, no notes, no explanations, no alternatives, even if a word looks misheard. " +
  "If a word is unclear, translate your best guess and move on. Keep names, numbers and dates exactly as said.";

// A safety net: if the model still adds a note ("Actually, ... likely means ..."), keep only the first sentence group
// before it, so captions never show commentary.
export function cleanTranslation(text: string): string {
  const note = text.search(/\s(Actually|Note|Possibly|It likely|This likely|Likely|Or:|Alternatively)[,: ]/);
  return (note > 0 ? text.slice(0, note) : text).replace(/^["“]|["”]$/g, "").trim();
}

// Names in the call, spelled correctly. The live transcript may get them wrong.
function systemPrompt(names: string[]): string {
  if (names.length === 0) return SYSTEM;
  return (
    SYSTEM +
    " These names may appear misspelled in the German line; always write them exactly like this: " +
    names.join(", ") +
    "."
  );
}

export function translator(): "claude" | "deepl" | "none" {
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.DEEPL_API_KEY) return "deepl";
  return "none";
}

export async function toEnglish(german: string, names: string[] = []): Promise<string | undefined> {
  const which = translator();
  if (which === "claude") return viaClaude(german, names);
  if (which === "deepl") return viaDeepL(german);
  return undefined;
}

async function viaClaude(german: string, names: string[]): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_TRANSLATE_MODEL || "claude-haiku-5-5",
      max_tokens: 300,
      system: systemPrompt(names),
      messages: [{ role: "user", content: german }],
    }),
  });
  if (!res.ok) throw new Error(`Claude translation failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { content: { type: string; text?: string }[] };
  return cleanTranslation(
    data.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join(""),
  );
}

async function viaDeepL(german: string): Promise<string> {
  const key = process.env.DEEPL_API_KEY!;
  const host = key.endsWith(":fx") ? "api-free.deepl.com" : "api.deepl.com";
  const res = await fetch(`https://${host}/v2/translate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `DeepL-Auth-Key ${key}`,
    },
    body: JSON.stringify({ text: [german], source_lang: "DE", target_lang: "EN-GB" }),
  });
  if (!res.ok) throw new Error(`DeepL translation failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as { translations: { text: string }[] };
  return data.translations[0]?.text ?? "";
}

// Translates a whole transcript in one request (for the report). Lines already in English come
// back unchanged. Returns an empty list if it fails, so the report shows the original only.
export async function toEnglishMany(lines: string[], names: string[] = []): Promise<string[]> {
  if (!process.env.ANTHROPIC_API_KEY || lines.length === 0) return [];
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model: process.env.ANTHROPIC_TRANSLATE_MODEL || "claude-haiku-5-5",
        max_tokens: 4000,
        system:
          systemPrompt(names) +
          " You get a JSON array of lines from one phone call, some German, some English. " +
          "Reply with only a JSON array of the same length: each line in English, English lines unchanged.",
        messages: [{ role: "user", content: JSON.stringify(lines) }],
      }),
    });
    if (!res.ok) throw new Error(`Claude said ${res.status}`);
    const data = (await res.json()) as { content: { type: string; text?: string }[] };
    const text = data.content.filter((c) => c.type === "text").map((c) => c.text).join("");
    const parsed = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== lines.length) throw new Error("wrong number of lines back");
    return parsed.map(String);
  } catch (err) {
    console.error("[translate] transcript:", err instanceof Error ? err.message : err);
    return [];
  }
}
