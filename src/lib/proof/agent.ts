// Proof 1: talking to ElevenLabs, and deciding how Doch opens the call.

export type DynamicVariables = Record<string, string>;

// Asks ElevenLabs to register the call. Returns TwiML that connects the call to Doch DE.
export async function registerCall(opts: {
  from: string;
  to: string;
  variables: DynamicVariables;
}): Promise<string> {
  const reg = await fetch("https://api.elevenlabs.io/v1/convai/twilio/register-call", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "xi-api-key": process.env.ELEVENLABS_API_KEY!,
    },
    body: JSON.stringify({
      agent_id: process.env.ELEVENLABS_AGENT_ID_CALL,
      from_number: opts.from,
      to_number: opts.to,
      direction: "outbound",
      conversation_initiation_client_data: { dynamic_variables: opts.variables },
    }),
  });
  const text = await reg.text();
  if (!reg.ok) throw new Error(`ElevenLabs register call failed (${reg.status}): ${text}`);
  // The response is TwiML, sometimes wrapped as a JSON string.
  let twiml = text.trim();
  if (twiml.startsWith('"')) twiml = JSON.parse(twiml) as string;
  if (!twiml.includes("<Response")) {
    throw new Error(`ElevenLabs did not return TwiML: ${twiml.slice(0, 200)}`);
  }
  return twiml;
}

const ARTICLES = new Set(["der", "die", "das", "den", "dem", "des", "bei", "beim", "von"]);
const GENERIC = new Set([
  "praxis", "hausverwaltung", "verwaltung", "gmbh", "kundenservice", "service",
  "ag", "kg", "und", "dr", "doktor", "zahnarzt", "zahnarztpraxis", "apotheke",
]);

function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9 ]/g, " ");
}

// True if the greeting clearly names the business, e.g. "Praxis Atmaca, guten Tag"
// for "der Praxis Atmaca". Only distinctive words count ("Atmaca", not "Praxis").
// When unsure it says false, so Doch asks. An extra check is polite; a missed one isn't.
export function greetingNamesBusiness(greeting: string, businessName: string): boolean {
  const heard = ` ${normalise(greeting)} `;
  const words = normalise(businessName)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !ARTICLES.has(w) && !GENERIC.has(w));
  if (words.length === 0) return false;
  const heardWords = heard.trim().split(/\s+/);
  return words.some(
    (w) =>
      heard.includes(` ${w} `) ||
      heard.includes(` ${w}`) ||
      // Tolerate a small mishearing of longer names, e.g. "Atmaja" for "Atmaca".
      (w.length >= 5 && heardWords.some((h) => h.length >= 4 && similarity(h, w) >= 0.8)),
  );
}

// 1 = identical, 0 = nothing in common (Levenshtein distance relative to length).
function similarity(a: string, b: string): number {
  const m = a.length, n = b.length;
  const d: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return 1 - d[n] / Math.max(m, n);
}
