// Twilio calls this once the other side has stopped talking after pickup (or after 3 s of silence).
// Before Doch says a word, we decide what picked up (fix 2, Tue 20 Oct 2026):
//   a person          → hand the call to Doch DE, with the right opening (fix 1)
//   a queue recording → keep listening (another <Gather>) until a person speaks, max 2 minutes
//   closed message    → hang up, outcome closed
//   keypad menu       → hang up, outcome phone_menu (Doch can't press keys yet)
// Every pickup result is logged as a "Heard at pickup" event, to tune the confidence cut-off later.
//
// Answer fast (23 Oct 2026): the moment a person is heard, Twilio plays "Hallo, guten Tag."
// (public/audio/hello-de.mp3, made with `npm run hello:make`) and then connects Doch DE,
// whose First message is {{opening_line}} ("Spreche ich mit …?", or the AI line if their greeting named the business). Before this, the receptionist heard
// up to 3 s of silence after her greeting, said "Hallo?", and Doch's opening landed on top of it.

import { after } from "next/server";

import { greetingNamesBusiness, registerCall } from "@/lib/proof/agent";
import { getCall, takeCallForConnect } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { callbackToken, publicBaseUrl } from "@/lib/proof/config";
import { classifyPickup, PICKUP_ENDINGS, QUEUE_CAP_MS, type PickupKind } from "@/lib/proof/pickup";
import { aiLine, businessCheck, callPurpose, callReason, openingLine } from "@/lib/opening";

const xml = (body: string) =>
  new Response(body, { headers: { "content-type": "text/xml" } });

const HANGUP = `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`;

// Played before Doch DE connects, so the person hears a reply straight away.
// Must match the First message in ElevenLabs, which is {{opening_line}} (see src/lib/opening.ts).
const helloClipUrl = () => `${publicBaseUrl()}/audio/hello-de.mp3`;

// ElevenLabs returns TwiML like <Response><Connect>…</Connect></Response>. Put the hello in front.
function withHello(twiml: string): string {
  const play = `<Play>${xmlAttr(helloClipUrl())}</Play>`;
  const out = twiml.replace(/<Response(\s[^>]*)?>/, (open) => `${open}${play}`);
  if (out === twiml) throw new Error("Couldn't add the hello clip: no <Response> in ElevenLabs' TwiML");
  return out;
}

function xmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Warm-up ping, sent by /api/proof/call while the phone is still ringing,
// so this function isn't starting cold at the moment the business picks up.
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(null, { status: 204 });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const form = await request.formData();
  const heard = String(form.get("SpeechResult") ?? "").trim();
  const rawConfidence = form.get("Confidence");
  const confidence = rawConfidence === null || rawConfidence === "" ? null : Number(rawConfidence);
  const callId = url.searchParams.get("call") ?? "";

  // Queue state travels in the URL, so each Twilio request knows where we are.
  const inQueue = url.searchParams.get("mode") === "queue";
  const queueStarted = Number(url.searchParams.get("started")) || startedAt;
  const round = Number(url.searchParams.get("n")) || 0;
  // A welcome recording that named the business ("Willkommen bei Dentalogikum") counts as the check.
  let namedEarlier = url.searchParams.get("named") === "1";

  const call = await getCall(callId).catch(() => null);
  if (!call || call.connected_at) return xml(HANGUP); // stale or repeated request

  const businessName = call.variables.business_name ?? "";
  const userName = call.variables.user_name ?? "";
  const kind: PickupKind = classifyPickup(heard, Number.isFinite(confidence) ? confidence : null, inQueue ? "queue" : "first");
  const elapsedMs = inQueue ? startedAt - queueStarted : 0;
  if (heard && greetingNamesBusiness(heard, businessName)) namedEarlier = true;

  // Not awaited here: every millisecond before Doch answers is silence on the line.
  const heardWrite = publishSafe(call.id, {
    type: "status",
    status: `Heard at pickup: ${JSON.stringify({ text: heard, confidence, kind, mode: inQueue ? "queue" : "first", round, elapsedMs })}`,
    at: new Date().toISOString(),
  });

  const end = async (outcome: keyof typeof PICKUP_ENDINGS) => {
    await heardWrite;
    await publishSafe(call.id, { type: "status", status: PICKUP_ENDINGS[outcome], at: new Date().toISOString() });
    return xml(HANGUP);
  };

  if (kind === "closed") return end("closed");
  if (kind === "menu") return end("phone_menu");

  // Keep waiting: a queue line, or nothing at all once we're already in the queue (music, silence).
  if (kind === "queue" || (inQueue && kind === "empty")) {
    if (inQueue && elapsedMs >= QUEUE_CAP_MS) return end("queue_timeout");
    await heardWrite;
    if (!inQueue) {
      await publishSafe(call.id, { type: "status", status: "Waiting in their queue", at: new Date().toISOString() });
    }
    const next = new URL(url.toString());
    next.searchParams.set("mode", "queue");
    next.searchParams.set("started", String(queueStarted));
    next.searchParams.set("n", String(round + 1));
    if (namedEarlier) next.searchParams.set("named", "1");
    const action = xmlAttr(next.toString());
    return xml(
      `<?xml version="1.0" encoding="UTF-8"?><Response>` +
        `<Gather input="speech" language="de-DE" speechTimeout="auto" timeout="10"` +
        ` actionOnEmptyResult="true" action="${action}" method="POST"/>` +
        `<Redirect method="POST">${action}</Redirect>` +
        `</Response>`,
    );
  }

  // A person (or a silent first pickup, the 3 s fallback). Hand over exactly once.
  const taken = await takeCallForConnect(call.id);
  if (!taken) {
    await heardWrite;
    return xml(HANGUP);
  }

  const named = namedEarlier;
  const reason = callReason(taken.variables.call_goal ?? "");
  const purpose = callPurpose(taken.variables.call_goal ?? "");

  const statusWrite = publishSafe(taken.id, {
    type: "status",
    status: heard
      ? `Greeting heard: "${heard}" (${named ? "greeting names the business, no check" : "greeting doesn't name the business, Doch asks first"})`
      : "No greeting heard, Doch asks who it reached first",
    at: new Date().toISOString(),
  });

  try {
    const registerStart = Date.now();
    const twiml = await registerCall({
      from: taken.from_number,
      to: taken.to_number,
      // call_id lets the ask_user tool tell us which call (and whose screen) a question is for.
      variables: {
        ...taken.variables,
        call_id: taken.id,
        greeting: heard || "(nichts)",
        business_check: businessCheck(named),
        call_reason: reason,
        call_purpose: purpose,
        // First message is just "{{opening_line}}" (after the hello clip): "Spreche ich mit X?", or the AI line
        // straight away if their greeting already named the business. ai_line is what Doch says after their "Ja".
        opening_line: openingLine(userName, businessName, named),
        ai_line: aiLine(userName, businessName, !named),
      },
    });
    const registerMs = Date.now() - registerStart;
    const answer = withHello(twiml);
    // Timing for the speed check: how long our side kept the line silent after the greeting.
    const ourMs = Date.now() - startedAt;
    console.log(`[timing] pickup: person heard, TwiML back in ${ourMs} ms (ElevenLabs register ${registerMs} ms)`);
    // The log writes finish after Twilio has its answer, so they never add silence on the line.
    after(async () => {
      await Promise.all([heardWrite, statusWrite]);
      await publishSafe(taken.id, {
        type: "status",
        status: `Handed to Doch: ${ourMs} ms on our side (ElevenLabs register ${registerMs} ms), hello clip first`,
        at: new Date().toISOString(),
      });
    });
    return xml(answer);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[proof/connect]", message);
    await heardWrite;
    await publishSafe(taken.id, { type: "error", message, at: new Date().toISOString() });
    return xml(HANGUP);
  }
}
