function nameHint(idToken: string): string | undefined {
  try {
    const [header, payload, signature, ...rest] = idToken.split(".");
    if (!header || !signature || rest.length || !payload || payload.length % 4 === 1 || !/^[A-Za-z0-9_-]+$/.test(payload)) return;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let bits = 0;
    let count = 0;
    let escaped = "";
    for (const char of payload) {
      bits = (bits << 6) | alphabet.indexOf(char);
      count += 6;
      if (count >= 8) {
        count -= 8;
        escaped += "%" + ((bits >> count) & 255).toString(16).padStart(2, "0");
      }
    }
    const json = decodeURIComponent(escaped);
    const claims = JSON.parse(json) as Record<string, unknown>;
    const clean = (value: unknown) =>
      typeof value === "string" && !value.includes("@") ? value.trim() : "";
    const name = clean(claims.name) || [clean(claims.given_name), clean(claims.family_name)].filter(Boolean).join(" ");
    return name.slice(0, 40).trim() || undefined;
  } catch {
    return undefined;
  }
}

// The ID token supplies a display hint only. The API authorizes both requests.
export async function seedDisplayName(idToken: string, profile: {
  read: () => Promise<string | null | undefined>;
  save: (name: string) => Promise<void>;
}): Promise<void> {
  const name = nameHint(idToken);
  if (name && await profile.read() === null) await profile.save(name);
}
