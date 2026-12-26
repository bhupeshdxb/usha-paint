import { validSession, json } from "./_auth.js";

const API = "https://api.github.com";
async function github(env, path, options = {}) {
  const owner = env.GITHUB_OWNER || "bhupeshdxb";
  const repo = env.GITHUB_REPO || "usha-paint";
  const response = await fetch(API + "/repos/" + owner + "/" + repo + "/contents/" + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + env.GITHUB_TOKEN,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "USHA-PAINTS-Cloudflare",
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || ("GitHub API error " + response.status));
  return data;
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!(await validSession(request, env))) return json({ error: "Please sign in again." }, 401);
  if (!env.GITHUB_TOKEN) return json({ error: "GITHUB_TOKEN is not configured in Cloudflare." }, 500);
  try {
    const body = await request.json();
    const content = body.content;
    if (!content || !Array.isArray(content.products) || !Array.isArray(content.projects) || !Array.isArray(content.testimonials))
      return json({ error: "Content format is incomplete." }, 400);
    const uploads = Array.isArray(body.uploads) ? body.uploads : [];
    if (uploads.length > 10) return json({ error: "Maximum 10 images per publish." }, 400);
    const files = [{ path: "data/site-content.json", content: JSON.stringify(content, null, 2) }];
    if (body.news && Array.isArray(body.news.articles)) files.push({ path: "data/news.json", content: JSON.stringify(body.news, null, 2) });
    for (const item of uploads) {
      if (!item || !/^assets\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(item.path) || typeof item.base64 !== "string" || item.base64.length > 8 * 1024 * 1024)
        return json({ error: "An image upload is invalid or too large." }, 400);
      files.push({ path: item.path, base64: item.base64 });
    }
    const branch = env.GITHUB_BRANCH || "main";
    const results = [];
    for (const file of files) {
      let sha;
      try {
        const old = await github(env, file.path + "?ref=" + encodeURIComponent(branch));
        sha = old.sha;
      } catch (error) {
        if (!String(error.message).includes("Not Found")) throw error;
      }
      const payload = { message: "Update website content via owner admin", branch, content: file.base64 || toBase64(file.content) };
      if (sha) payload.sha = sha;
      const saved = await github(env, file.path, { method: "PUT", body: JSON.stringify(payload) });
      results.push({ path: file.path, commit: saved.commit && saved.commit.sha });
    }
    return json({ ok: true, files: results, message: "Saved to GitHub. Cloudflare will deploy the update automatically." });
  } catch (error) {
    return json({ error: error.message || "Publishing failed." }, 500);
  }
}
