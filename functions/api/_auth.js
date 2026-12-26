const COOKIE = "usha_admin_session";

async function signature(payload, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function issueSession(env) {
  const payload = btoa(JSON.stringify({ exp: Date.now() + 8 * 60 * 60 * 1000 }))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return payload + "." + await signature(payload, env.ADMIN_SESSION_SECRET || env.ADMIN_PASSWORD || "");
}

export async function validSession(request, env) {
  const secret = env.ADMIN_SESSION_SECRET || env.ADMIN_PASSWORD || "";
  if (!secret) return false;
  const raw = (request.headers.get("Cookie") || "").split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="));
  if (!raw) return false;
  try {
    const token = decodeURIComponent(raw.slice(COOKIE.length + 1));
    const parts = token.split(".");
    if (parts.length !== 2 || parts[1] !== await signature(parts[0], secret)) return false;
    const payload = parts[0].replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(payload + "=".repeat((4 - payload.length % 4) % 4)));
    return Number(data.exp) > Date.now();
  } catch { return false; }
}

export function sessionCookie(value, maxAge) {
  return COOKIE + "=" + value + "; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=" + maxAge;
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}

export async function requestBody(request) {
  try { return await request.json(); } catch { return null; }
}

export async function constantTimeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
