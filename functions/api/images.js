import { validSession, json } from "./_auth.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  if (!(await validSession(request, env))) return json({ error: "Please sign in again." }, 401);
  if (!env.GITHUB_TOKEN) return json({ error: "GITHUB_TOKEN is not configured in Cloudflare." }, 500);
  const owner = env.GITHUB_OWNER || "bhupeshdxb";
  const repo = env.GITHUB_REPO || "usha-paint";
  const branch = env.GITHUB_BRANCH || "main";
  try {
    const response = await fetch("https://api.github.com/repos/" + owner + "/" + repo + "/contents/assets?ref=" + encodeURIComponent(branch), {
      headers: { Authorization: "Bearer " + env.GITHUB_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "USHA-PAINTS-Cloudflare" }
    });
    const data = await response.json();
    if (!response.ok) return json({ error: data.message || "Could not load the image library." }, response.status);
    const images = (Array.isArray(data) ? data : []).filter(x => x.type === "file" && /\.(jpe?g|png|webp)$/i.test(x.name)).map(x => ({ name: x.name, path: x.path }));
    return json({ images });
  } catch (error) { return json({ error: error.message || "Could not load the image library." }, 500); }
}
