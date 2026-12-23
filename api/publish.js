const {valid}=require("./_auth");
const OWNER=process.env.GITHUB_OWNER||"bhupeshdxb";
const REPO=process.env.GITHUB_REPO||"usha-paint";
const BRANCH=process.env.GITHUB_BRANCH||"main";
async function gh(path,options={}){
  const r=await fetch("https://api.github.com/repos/"+OWNER+"/"+REPO+"/contents/"+path,{
    ...options,headers:{Authorization:"Bearer "+process.env.GITHUB_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json",...(options.headers||{})}
  });
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.message||("GitHub API error "+r.status));
  return data;
}
module.exports=async function(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST") return res.status(405).json({error:"Method not allowed"});
  if(!valid(req)) return res.status(401).json({error:"Please sign in again."});
  if(!process.env.GITHUB_TOKEN) return res.status(500).json({error:"GITHUB_TOKEN is not configured in Vercel."});
  try{
    const body=req.body||{};
    const content=body.content;
    if(!content || !Array.isArray(content.products)||!Array.isArray(content.projects)||!Array.isArray(content.testimonials))
      return res.status(400).json({error:"Content format is incomplete."});
    const uploads=Array.isArray(body.uploads)?body.uploads:[];
    if(uploads.length>10) return res.status(400).json({error:"Maximum 10 images per publish."});
    const safeUploads=[];
    for(const item of uploads){
      if(!item || !/^assets\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(item.path)||typeof item.base64!=="string"||item.base64.length>8*1024*1024)
        return res.status(400).json({error:"An image upload is invalid or too large."});
      safeUploads.push(item);
    }
    const files=[{path:"data/site-content.json",content:JSON.stringify(content,null,2)}];
    if(body.news && Array.isArray(body.news.articles)) files.push({path:"data/news.json",content:JSON.stringify(body.news,null,2)});
    for(const u of safeUploads) files.push({path:u.path,b64:u.base64});
    const results=[];
    for(const f of files){
      let sha;
      try{ const old=await gh(f.path+"?ref="+encodeURIComponent(BRANCH)); sha=old.sha; }catch(e){ if(!String(e.message).includes("Not Found")) throw e; }
      const payload={message:"Update website content via owner admin",branch:BRANCH,content:f.b64||Buffer.from(f.content,"utf8").toString("base64")};
      if(sha) payload.sha=sha;
      const saved=await gh(f.path,{method:"PUT",body:JSON.stringify(payload)});
      results.push({path:f.path,commit:saved.commit&&saved.commit.sha});
    }
    return res.status(200).json({ok:true,files:results,message:"Saved to GitHub. Vercel will deploy the update automatically."});
  }catch(error){ return res.status(500).json({error:error.message||"Publishing failed."}); }
};
