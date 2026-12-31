"use client";

// Getting Doch's voice going on a phone. iPhones only play sound that starts from a tap, and they
// pause it when the microphone switches on or the permission question appears. So: ask for the
// microphone inside the tap, keep it on for the whole talk, and restart the sound if it was paused.

type Link = { signedUrl: string; today?: string };
export type VoiceStart = { mic: Promise<MediaStream>; link: Promise<Link> };

const LINK_MAX_AGE_MS = 8 * 60_000; // ElevenLabs links work for 15 minutes
// On iPhones the voice library downloads this 2 MB file before it can play anything, and it only
// starts after the tap. Loading it early puts it in the browser's cache. Same address as in the library
// (addLibsamplerateModule.js in @elevenlabs/client): if theirs changes, this just stops helping.
const RESAMPLER = "https://cdn.jsdelivr.net/npm/@alexanderolsen/libsamplerate-js@2.1.2/dist/libsamplerate.worklet.js";
let early: { link: Promise<Link>; at: number } | null = null;

async function fetchLink(): Promise<Link> {
  const res = await fetch("/api/demo/session", { method: "POST" });
  const data = (await res.json().catch(() => ({}))) as Partial<Link>;
  if (!res.ok || !data.signedUrl) throw new Error("No link to Doch.");
  return { signedUrl: data.signedUrl, today: data.today };
}

// Get the link before it's needed, so Doch starts talking right after the tap. Unused links cost nothing.
export function warmUp() {
  // iPhone browsers only: the others don't use it.
  if (/iPhone|iPad|iPod/.test(navigator.platform) || (navigator.userAgent.includes("Mac") && "ontouchend" in document)) {
    void fetch(RESAMPLER, { cache: "force-cache" }).catch(() => {});
  }
  if (early && Date.now() - early.at < LINK_MAX_AGE_MS) return;
  const link = fetchLink();
  early = { link, at: Date.now() };
  link.catch(() => {
    early = null; // the tap will try again
  });
}

// Call this directly in a tap handler, before anything else.
export function startVoice(): VoiceStart {
  const mic = navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({ audio: true }) : Promise.reject(new Error("No microphone here."));
  const link = early && Date.now() - early.at < LINK_MAX_AGE_MS ? early.link.catch(fetchLink) : fetchLink();
  early = null; // each link is for one talk
  // Whoever uses these handles the errors. This only stops "unhandled" warnings if they leave first.
  mic.catch(() => {});
  link.catch(() => {});
  return { mic, link };
}

export function stopMic(start: VoiceStart) {
  start.mic.then((stream) => stream.getTracks().forEach((t) => t.stop())).catch(() => {});
}

// The library doesn't notice when a phone pauses its sound, so check, and start it again.
// Reaches into the library's own player: if that ever changes, this simply does nothing.
export function keepSoundOn(conversation: unknown): () => void {
  const parts = conversation as { output?: { context?: AudioContext; audioElement?: HTMLAudioElement }; input?: { context?: AudioContext } };
  const check = () => {
    for (const context of [parts.output?.context, parts.input?.context]) {
      if (context && context.state !== "running" && context.state !== "closed") void context.resume?.().catch(() => {});
    }
    const player = parts.output?.audioElement;
    if (player?.paused) void player.play?.().catch(() => {});
  };
  check();
  const timer = window.setInterval(check, 250);
  // A tap anywhere is the one thing a phone never refuses.
  window.addEventListener("pointerup", check);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("pointerup", check);
  };
}
