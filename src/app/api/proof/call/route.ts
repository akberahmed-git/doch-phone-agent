// Proof 1: place a call through Twilio, answered by Doch DE, with live transcription.
//
// 1. Twilio places the call from the user's verified number (or TWILIO_CALLER_ID).
// 2. On pickup, <Start><Transcription> sends every line to our callback for captions.
// 3. <Gather> listens until the business finishes its greeting (or 3 s of silence).
// 4. /api/proof/connect then registers the call with ElevenLabs and hands it to Doch DE.

import { publish, reset } from "@/lib/proof/captions";
import { callbackToken, isGermanNumber, publicBaseUrl, requireEnv } from "@/lib/proof/config";
import { translator } from "@/lib/proof/translate";
import { savePendingCall } from "@/lib/proof/pending";
import { setCallNames } from "@/lib/proof/translate";
import { isVerifiedCallerId } from "@/lib/twilio";

type Body = {
  to?: string;
  userName?: string;
  businessName?: string;
  relationship?: string;
  callGoal?: string;
  clearedDetails?: string;
  availableTimes?: string;
  proxyReason?: string;
  // The user's own verified number. Without it we fall back to TWILIO_CALLER_ID.
  callerId?: string;
};

function xmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Capitalised words and multi-word names (e.g. "Akber Ahmed", "Prinz-Eugen-Straße") from the call details.
function properNouns(texts: string[]): string[] {
  const skip = new Set(["Tenant", "Customer", "Patient", "Address", "Email", "Mobile", "Phone", "Report", "Weekday", "Weekdays", "Name", "Adresse", "Handynummer", "E-Mail", "Mieter", "Mieterin", "Patient", "Patientin", "Bestellnummer", "Berlin", "Hinterhaus", "Etage", "Ihnen", "Sie", "Ihre", "Ihr", "Der", "Die", "Das"]);
  const found = new Set<string>();
  for (const t of texts) {
    for (const w of (t ?? "").match(/[A-ZÄÖÜ][\wäöüßÄÖÜ-]{2,}/g) ?? []) {
      if (!skip.has(w)) found.add(w);
    }
  }
  return [...found].slice(0, 20);
}

export async function POST(request: Request) {
  try {
    requireEnv([
      "ELEVENLABS_API_KEY",
      "ELEVENLABS_AGENT_ID_CALL",
      "TWILIO_ACCOUNT_SID",
      "TWILIO_API_KEY_SID",
      "TWILIO_API_KEY_SECRET",
      "TWILIO_CALLER_ID",
    ]);
    const base = publicBaseUrl();
    const token = callbackToken();

    const body = (await request.json()) as Body;
    const to = (body.to ?? "").replace(/[\s()-]/g, "");
    if (!isGermanNumber(to)) {
      return Response.json(
        { error: "Use a German number in +49 format, e.g. +4915112345678." },
        { status: 400 },
      );
    }

    // Call from the user's own number, but only if Twilio confirms it's verified on our account.
    // Nobody can make Doch call from a number they haven't proven is theirs.
    let from = process.env.TWILIO_CALLER_ID!;
    const callerId = (body.callerId ?? "").replace(/[^\d+]/g, "");
    if (callerId) {
      if (!(await isVerifiedCallerId(callerId))) {
        return Response.json(
          { error: "Your number isn't verified yet. Go to Profile, tap Re-verify, and answer the call." },
          { status: 400 },
        );
      }
      from = callerId;
    }
    const dynamicVariables = {
      user_name: body.userName || "Akber Ahmed",
      business_name: body.businessName || "der Hausverwaltung Muster",
      // "keine" tells the prompt this is a first contact.
      relationship: body.relationship?.trim() || "keine",
      call_goal: body.callGoal || "Einen Termin für eine Wasserhahn-Reparatur vereinbaren.",
      cleared_details: body.clearedDetails?.trim() || "Name",
      available_times: body.availableTimes?.trim() || "Montag bis Freitag, 9 bis 17 Uhr",
      proxy_reason: body.proxyReason?.trim() || "",
    };

    // Proper nouns for this call, so the transcriber and the translator spell them right.
    const names = properNouns([
      dynamicVariables.user_name,
      dynamicVariables.business_name,
      dynamicVariables.relationship,
      dynamicVariables.cleared_details,
    ]);
    setCallNames(names);
    const hints = [...names, "Hausverwaltung", "Praxis", "Termin", "Rechnung"].join(", ");

    // Live transcription for the captions
    // On a call we place, inbound_track is the business, outbound_track is Doch.
    const transcriptionUrl = `${base}/api/proof/transcription?token=${encodeURIComponent(token)}`;
    const transcription =
      `<Start><Transcription` +
      ` name="doch-captions"` +
      ` statusCallbackUrl="${xmlAttr(transcriptionUrl)}"` +
      ` languageCode="de-DE"` +
      ` track="both_tracks"` +
      ` inboundTrackLabel="business"` +
      ` outboundTrackLabel="doch"` +
      ` transcriptionEngine="deepgram"` +
      ` speechModel="nova-3"` +
      ` partialResults="true"` +
      ` hints="${xmlAttr(hints)}"` +
      ` /></Start>`;
    // Let the business finish its greeting before Doch speaks.
    // <Gather> listens until they stop talking (or 3 s of nothing, like a person saying "Hallo?"),
    // then Twilio asks /api/proof/connect, which hands the call to Doch DE.
    // The AI disclosure stays in the agent's First message field, guaranteed word for word.
    const key = savePendingCall({ from, to, variables: dynamicVariables });
    const connectUrl = `${base}/api/proof/connect?token=${encodeURIComponent(token)}&key=${key}`;
    const twiml =
      `<?xml version="1.0" encoding="UTF-8"?><Response>` +
      transcription +
      `<Gather input="speech" language="de-DE" speechTimeout="auto" timeout="3" hints="${xmlAttr(hints)}"` +
      ` actionOnEmptyResult="true" action="${xmlAttr(connectUrl)}" method="POST"/>` +
      `<Redirect method="POST">${xmlAttr(connectUrl)}</Redirect>` +
      `</Response>`;

    // Twilio places the call
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const auth = Buffer.from(
      `${process.env.TWILIO_API_KEY_SID}:${process.env.TWILIO_API_KEY_SECRET}`,
    ).toString("base64");
    const form = new URLSearchParams({
      To: to,
      From: from,
      Twiml: twiml,
      TimeLimit: "420",
      StatusCallback: `${base}/api/proof/status?token=${encodeURIComponent(token)}`,
    });
    for (const e of ["initiated", "ringing", "answered", "completed"]) {
      form.append("StatusCallbackEvent", e);
    }
    const call = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form,
    });
    const callData = (await call.json()) as { sid?: string; message?: string; code?: number };
    if (!call.ok) {
      throw new Error(`Twilio call failed (${call.status}, code ${callData.code}): ${callData.message}`);
    }

    reset();
    publish({ type: "status", status: `Calling ${to}…`, at: new Date().toISOString() });
    publish({
      type: "status",
      status: `Translation: ${translator() === "none" ? "off (no key set)" : translator()}`,
      at: new Date().toISOString(),
    });
    return Response.json({ callSid: callData.sid });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[proof/call]", message);
    publish({ type: "error", message, at: new Date().toISOString() });
    return Response.json({ error: message }, { status: 500 });
  }
}
