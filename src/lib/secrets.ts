export type Leak = { kind: string; preview: string };

const patterns: [string, RegExp][] = [
  ["Stripe secret key", /\b[sr]k_live_[A-Za-z0-9]{16,}/g],
  ["Stripe webhook secret", /\bwhsec_[A-Za-z0-9+/]{24,}/g],
  ["Anthropic API key", /\bsk-ant-[A-Za-z0-9_-]{24,}/g],
  ["OpenAI API key", /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{24,}/g],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{16,}/g],
  ["AWS access key", /\bAKIA[A-Z0-9]{16}\b/g],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g],
  ["Resend API key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/g],
  ["Private key file", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\s*(?:\\n)?[A-Za-z0-9+/]{20,}/g],
  ["Database password", /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:"'`<>/]+:[^\s@"'`<>$[\]{}]{4,}@[^\s"'`<>]+/g],
];

const jwt = /\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;

export function findSecrets(code: string): Leak[] {
  const found = new Map<string, Leak>();
  const add = (kind: string, value: string) => found.set(value, { kind, preview: mask(value) });

  for (const [kind, pattern] of patterns)
    for (const [value] of code.matchAll(pattern)) add(kind, value);

  // Supabase's anon key is meant to be public. The service_role key is not,
  // and the only difference is a word inside the token.
  for (const [token, payload] of code.matchAll(jwt))
    if (roleOf(payload) === "service_role") add("Supabase service_role key", token);

  return [...found.values()];
}

function roleOf(payload: string): unknown {
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role;
  } catch {
    return undefined;
  }
}

// enough to recognise the key, never enough to use it
function mask(value: string): string {
  if (value.includes("PRIVATE KEY")) return "-----BEGIN PRIVATE KEY-----";
  if (value.includes("://")) return `${value.split("://")[0]}://…`;
  return `${value.slice(0, 8)}…`;
}
