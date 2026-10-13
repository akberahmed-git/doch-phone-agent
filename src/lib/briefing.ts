// Doch EN, the English briefing agent. The fields it collects (ElevenLabs "Data Collection")
// become the call plan. The list lives in briefing-fields.json, shared with scripts/sync-briefing-fields.mjs.

import fields from "./briefing-fields.json";

export const BRIEFING_FIELDS = fields;

export type BriefingField = keyof typeof BRIEFING_FIELDS;
export type BriefingResult = Partial<Record<BriefingField, string>>;
