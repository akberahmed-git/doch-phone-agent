// How Doch says a contact's name. Never with an article: "bei Mimi Nails", never "bei der Mimi Nails".
// User 2's call (16 Oct) had Doch say "der Mimi Nails", because the app used to pre-fill "der".
// Strips one leading der, die, das, den, dem or des (any case). Articles inside the name stay.

const LEADING_ARTICLE = /^(der|die|das|den|dem|des)\s+/i;

export function stripArticle(name: string): string {
  const trimmed = name.trim();
  const stripped = trimmed.replace(LEADING_ARTICLE, "").trim();
  return stripped || trimmed;
}
