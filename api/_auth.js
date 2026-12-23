const crypto = require("crypto");
const COOKIE = "usha_admin_session";
function secret(){ return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || ""; }
function sign(value){ return crypto.createHmac("sha256", secret()).update(value).digest("hex"); }
function issue(){ const payload = Buffer.from(JSON.stringify({exp:Date.now()+8*60*60*1000})).toString("base64url"); return payload+"."+sign(payload); }
function valid(req){
  const raw=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));
  if(!raw || !secret()) return false;
  const token=decodeURIComponent(raw.slice(COOKIE.length+1)), parts=token.split(".");
  if(parts.length!==2 || !crypto.timingSafeEqual(Buffer.from(parts[1]),Buffer.from(sign(parts[0])))) return false;
  try { return JSON.parse(Buffer.from(parts[0],"base64url").toString()).exp>Date.now(); } catch { return false; }
}
function cookie(value,maxAge){ return COOKIE+"="+value+"; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age="+maxAge; }
module.exports={valid,issue,cookie};
