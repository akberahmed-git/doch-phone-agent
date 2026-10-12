// Reads and checks the settings Proof 1 needs. Never logs secret values.

export function publicBaseUrl(): string {
  const url = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (!url || !url.startsWith("https://")) {
    throw new Error(
      "PUBLIC_BASE_URL is missing. Start ngrok (npx ngrok http 3000) and put its https address in .env.local.",
    );
  }
  return url;
}

export function callbackToken(): string {
  const token = process.env.PROOF_CALLBACK_TOKEN;
  if (!token || token.length < 16) {
    throw new Error("PROOF_CALLBACK_TOKEN is missing or shorter than 16 characters.");
  }
  return token;
}

export function requireEnv(names: string[]) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) throw new Error(`Missing in .env.local: ${missing.join(", ")}`);
}

export function isGermanNumber(n: string): boolean {
  return /^\+49\d{6,14}$/.test(n);
}
