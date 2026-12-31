// Proof 1: place a call through Twilio, answered by Doch DE, with live transcription.
//
// 1. Twilio places the call from the user's own verified number, after the demo limits are checked.
// 2. On pickup, <Start><Transcription> sends every line to our callback for captions.
// 3. <Gather> listens until the business finishes its greeting (or 3 s of silence).
// 4. /api/proof/connect decides what picked up. A person: it registers the call with ElevenLabs
//    and hands it to Doch DE. A queue recording: it keeps listening. Closed or a keypad menu: it hangs up.

import { dateProblem } from "@/lib/dates";
import { after } from "next/server";
import { db } from "@/lib/db";
import { callBlockedReason } from "@/lib/limits";
import { createCall, setCallSid } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { callbackToken, isGermanNumber, publicBaseUrl, requireEnv } from "@/lib/proof/config";
import { translator } from "@/lib/proof/translate";
import { checkPass } from "@/lib/callerPass";
import { isVerifiedCallerId } from "@/lib/twilio";
import { stripArticle } from "@/lib/germanName";
import { dative } from "@/lib/intro";

type Body = {
  to?: string;
  // How Doch names the user: "Frau Malone", "Jo Malone", or the first name on personal calls.
  userName?: string;
  userFullName?: string;
  userFirstName?: string;
  businessName?: string;
  relationship?: string;
  callGoal?: string;
  clearedDetails?: string;
  availableTimes?: string;
  callType?: string;
  proxyReason?: string;
  // What Doch must never mention, e.g. a surprise. Empty is fine.
  secrets?: string;
  // The user's own verified number. Required: Doch never calls from a shared number.
  callerId?: string;
  // Signed when this browser verified callerId. Without it, nobody can borrow a verified number.
  callerPass?: string;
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
  let callId: string | null = null;
  try {
    requireEnv([
      "ELEVENLABS_API_KEY",
      "ELEVENLABS_AGENT_ID_CALL",
      "TWILIO_ACCOUNT_SID",
      "TWILIO_API_KEY_SID",
      "TWILIO_API_KEY_SECRET",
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
    // Every call goes out from the caller's own number, never a shared one.
    const from = (body.callerId ?? "").replace(/[^\d+]/g, "");
    if (!from || !(await isVerifiedCallerId(from))) {
      return Response.json(
        { error: "Your number isn't verified yet. Go to Profile, tap your mobile number, and answer the call." },
        { status: 400 },
      );
    }
    if (!checkPass(from, body.callerPass)) {
      return Response.json(
        { error: "Please confirm your number again. Go to Profile, tap your mobile number, and answer the call." },
        { status: 403 },
      );
    }
    const blocked = await callBlockedReason(from);
    if (blocked) return Response.json({ error: blocked }, { status: 429 });
    // Doch says this name to the business, so never fall back to someone else's.
    const userName = body.userName?.trim();
    if (!userName) {
      return Response.json({ error: "Add your full name in Profile first. Doch says it when it calls." }, { status: 400 });
    }
    // Last check before anyone is dialled: "Tuesday 6 January" when Tuesday is the 5th never goes out.
    const wrongDate = dateProblem(body.availableTimes ?? "");
    if (wrongDate) return Response.json({ error: `Check the times in the plan. ${wrongDate}` }, { status: 400 });
    const dynamicVariables = {
      user_name: userName,
      // The same after "von" in the First message: "von Herrn Ahmed".
      user_name_dativ: dative(userName),
      // Bookings and record lookups use the full name, spelled if asked (Doch DE v0.18).
      user_full_name: body.userFullName?.trim() || userName,
      user_first_name: body.userFirstName?.trim() || userName.split(" ")[0],
      // Never with an article: "bei Mimi Nails", not "bei der Mimi Nails".
      business_name: stripArticle(body.businessName || "Hausverwaltung Muster"),
      // "keine" tells the prompt this is a first contact.
      relationship: body.relationship?.trim() || "keine",
      call_goal: body.callGoal || "Einen Termin für eine Wasserhahn-Reparatur vereinbaren.",
      cleared_details: body.clearedDetails?.trim() || "Name",
      // No times from the user means none. It used to fall back to "Montag bis Freitag, 9 bis 17 Uhr",
      // which let Doch agree to slots the user never gave (User 1 and User 2, 16 Oct; fix 4).
      // With "keine", Doch asks the user before agreeing to any time.
      available_times: body.availableTimes?.trim() || "keine",
      // "appointment", "information", "other", or "unbekannt". Doch DE reads it in "The call".
      call_type: ["appointment", "information", "other"].includes(body.callType ?? "") ? body.callType! : "unbekannt",
      proxy_reason: body.proxyReason?.trim() || "",
      secrets: body.secrets?.trim() || "",
    };

    // Proper nouns for this call, so the transcriber and the translator spell them right.
    const names = properNouns([
      dynamicVariables.user_name,
      dynamicVariables.user_full_name,
      dynamicVariables.business_name,
      dynamicVariables.relationship,
      dynamicVariables.cleared_details,
    ]);
    const hints = [...names, "Hausverwaltung", "Praxis", "Termin", "Rechnung", "kläre"].join(", ");

    // Live transcription for the captions
    // On a call we place, inbound_track is the business, outbound_track is Doch.
    callId = await createCall({ from, to, variables: dynamicVariables, names });
    const q = `token=${encodeURIComponent(token)}&call=${callId}`;
    const transcriptionUrl = `${base}/api/proof/transcription?${q}`;
    const transcription =
      `<Start><Transcription` +
      ` name="doch-captions"` +
      ` statusCallbackUrl="${xmlAttr(transcriptionUrl)}"` +
      // German only. "multi" guessed a language per utterance, so one-word answers came out as
      // Spanish or Russian ("Genau" became "Que no", shown as "No way", 15 Oct Praxis Atmaca call).
      // English calls get garbled captions live, but the report uses ElevenLabs' transcript.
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
    // <Gather> listens until they stop talking for 1 s (or 3 s of nothing, like a person saying "Hallo?"),
    // then Twilio asks /api/proof/connect, which waits out queue recordings and then hands the call to Doch DE.
    // The AI disclosure stays in the agent's First message field, guaranteed word for word.
    const connectUrl = `${base}/api/proof/connect?${q}`;
    const twiml =
      `<?xml version="1.0" encoding="UTF-8"?><Response>` +
      transcription +
      `<Gather input="speech" language="de-DE" speechTimeout="1" timeout="3" hints="${xmlAttr(hints)}"` +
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
      StatusCallback: `${base}/api/proof/status?${q}`,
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

    if (callData.sid) await setCallSid(callId, callData.sid);
    // Wake /api/proof/connect while the phone rings, so it answers fast after the greeting.
    after(() =>
      fetch(`${base}/api/proof/connect?token=${encodeURIComponent(token)}&warm=1`, {
        signal: AbortSignal.timeout(5000),
      }).catch(() => undefined),
    );
    await publishSafe(callId, { type: "status", status: `Calling ${to}…`, at: new Date().toISOString() });
    await publishSafe(callId, {
      type: "status",
      status: `Translation: ${translator() === "none" ? "off (no key set)" : translator()}`,
      at: new Date().toISOString(),
    });
    return Response.json({ callId, callSid: callData.sid });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[proof/call]", message);
    // A call that never started doesn't count towards the limits.
    if (callId) await db().from("calls").delete().eq("id", callId);
    return Response.json({ error: message }, { status: 500 });
  }
}
