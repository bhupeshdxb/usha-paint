import { issueSession, sessionCookie, validSession, json, requestBody, constantTimeEqual } from "./_auth.js";

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === "GET") return json({ authenticated: await validSession(request, env) });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await requestBody(request);
  if (!body) return json({ error: "Invalid request body." }, 400);
  if (body.action === "logout") return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
  if (body.action !== "login") return json({ error: "Unknown action" }, 400);
  const expected = env.ADMIN_PASSWORD || "";
  const supplied = String(body.password || "");
  if (!expected || !(await constantTimeEqual(supplied, expected)))
    return json({ error: "Incorrect password or admin password is not configured." }, 401);
  if (!env.ADMIN_SESSION_SECRET) return json({ error: "ADMIN_SESSION_SECRET is not configured." }, 500);
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(await issueSession(env), 28800) });
}
