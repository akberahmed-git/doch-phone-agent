@AGENTS.md

# Doch

Doch makes phone calls in German for English speakers in Germany. You brief it in English, it calls the business in German, pauses to ask you only when it has to, and reports back what was agreed.

Solo portfolio project by Akber. Hard stop Sun 1 Nov 2026. Keep scope tight.

## Stack
- Next.js (App Router, TypeScript), deployed on Vercel
- Supabase: database for calls, live captions, Needs you questions and verification. The browser polls `/api/proof/events` for its own call about once a second (no public table access, RLS on with no policies)
- Twilio: places the calls. Caller ID is the user's own verified mobile, never a bought number
- ElevenLabs Agents: two agents, both on Claude Sonnet 5
  - Doch EN: English briefing in the browser
  - Doch DE: the German phone call
- Live captions: the live call screen shows ElevenLabs' own transcript, polled through `/api/proof/live` (since 16 Oct). Twilio `<Start><Transcription>` (Deepgram nova-3, `de-DE`, both tracks, partial results), translated on our server, still runs as the fallback. `multi` mislabelled one-word answers as other languages, so it's off
- Report transcript: ElevenLabs' own transcript of the call, found by our `call_id` dynamic variable. Live captions are only the fallback

## How a call works
1. User briefs Doch EN. Its Data Collection fields arrive in the post-call webhook as `analysis.data_collection_results`.
2. Those become the plan card and Doch DE's dynamic variables: `user_name`, `business_name`, `call_goal`, `cleared_details`, `available_times`, `proxy_reason`. At pickup the server adds `greeting`, `business_check`, `call_reason` and `opening_tail` (see `src/lib/opening.ts`).
3. Our server places the call through the Twilio API using ElevenLabs "register call", with our own TwiML wrapping it (transcription first, then connect to Doch DE). Before Doch speaks, `/api/proof/connect` classifies what picked up (`src/lib/proof/pickup.ts`): it waits out queue recordings (max 2 minutes) and hangs up on closed messages and keypad menus.
4. Twilio posts each utterance to our callback (with the call's ID in the URL). We translate it and save German plus English to Supabase as the fallback captions. The live call screen polls `/api/proof/live` for ElevenLabs' transcript.
5. No take-over. The user never joins the call. When Doch needs them, it asks through the Needs you sheet (`ask_user`, D-013).

## Sample call
Only on `/?sample`, the link the case study embeds (Akber, 31 Dec 2026). The live app at doch.akberahmed.com never offers it, and "Make a live call" in the sample opens the live app in a new tab. The practice (Praxis Klein) is made up, the call is always simulated and nobody is dialled. Two ways in:
- **Talk to Doch:** the visitor speaks with the "Doch EN Demo" agent in ElevenLabs, a copy of Doch EN that only books a check-up. `/api/demo/session` gives a signed link, `/api/demo/plan` reads the transcript and returns the days and times. Limits are set in ElevenLabs on that agent: 20 a day, 3 minutes each, no audio stored, transcripts deleted after 1 day.
- **Watch a sample:** a scripted briefing (Sarah Malone). Also the fallback when talking isn't possible.
The call script is built from the visitor's times in `src/lib/sample-call.ts` and played by `src/components/doch/useSampleCall.ts`, so Doch only agrees to what the plan or their answer allows. Never guess Frau or Herr for a visitor. On the plan, visitors can tap what happens if their times are full, or tap "Change something with Doch" to talk again. Real calls still always need a verified number. Links: `/?sample` opens on the welcome (the case study embed), `/?call` starts a real call.

## Rules
- Never put the Twilio Account SID, Auth Token or any API key in code, commits, logs or this file. Secrets live in `.env.local` and in Vercel env vars only.
- After the hello, Doch DE first checks who picked up ("Spreche ich mit {Geschäft}?", Akber's call, 30 Oct 2026, because one fixed line felt like a script). Right after their yes it says it's an AI assistant (EU AI Act Art. 50): "Ich bin die digitale Sprachassistentin von Herrn Ahmed. Darf ich kurz eine Frage stellen?" (no second mention of the business). If their greeting already named the business, the check is skipped and the AI line comes first, with the name: "... von Herrn Ahmed und rufe bei {Geschäft} an. Darf ich kurz eine Frage stellen?" The ElevenLabs First message is just `{{opening_line}}`; `{{ai_line}}` is what Doch says after the yes. The wording is "digitale Sprachassistentin", without "KI" (Akber's choice, 30 Oct 2026). Since 30 Oct 2026 Doch no longer asks to record (Akber's call, after 7 of 8 businesses hung up in the intro). Audio is saved for 1 day and deleted by hand after listening, transcripts for about 30 days; src/lib/no-recording.ts stays in place but never triggers. Doch never speaks into a queue recording.
- Doch never says date of birth, insurance or bank details out loud.
- Calls only to German numbers, Mon to Fri 8 to 18.
- Audio to and from Twilio is μ-law 8000 Hz. Max 4 media forks per call.
- The calling hours and test call limit are shown before the briefing (`/api/allowance`), never first after "Make the call". Outside hours the plan is kept under "Calls to make" on Calls (not "Upcoming": that sounds like Doch calls by itself). Appointments live in the report, with Add to calendar. Doch never calls on its own.
- Public demo limits: 2 calls per verified number, a daily total, German numbers only, an off switch, 7 minute cap.

## Working with Akber
- He's a designer, first Claude Code project. Explain what you changed in plain words.
- Small commits, one change each. Show him the exact git commands.
- No em dashes in UI copy or docs. Natural, human tone.
- Never ask "should I take the earliest?" It sounds like the earliest on the days they gave (Bisma's test, 31 Dec 2026). Ask one yes or no question ("If Monday's full, is another day okay?"), never two in one ("... or should I check with you first?"), because people answer that with "yes" (Akber's test, same day). Keep the time of day.
- Doch EN never works dates out itself. It gets a `calendar` variable from the app (`src/lib/dates.ts`), and no call is placed while a weekday and its date don't match.
- Leave any metric empty until it's measured.

## Commands
- `npm run dev` start locally
- `npm run build` check it builds before pushing
- `npm run lint` check the code
- `npm run test:names` check the no-article rule for business names
- `npm run test:dates` check the calendar and the weekday and date check
- Claude Code hook: before Claude Code commits or pushes, `.claude/hooks/check-before-commit.mjs` runs lint and the tests and blocks the commit if either fails
