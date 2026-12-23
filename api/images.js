const {valid}=require("./_auth");
const OWNER=process.env.GITHUB_OWNER||"bhupeshdxb";
const REPO=process.env.GITHUB_REPO||"usha-paint";
const BRANCH=process.env.GITHUB_BRANCH||"main";
module.exports=async function(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="GET") return res.status(405).json({error:"Method not allowed"});
  if(!valid(req)) return res.status(401).json({error:"Please sign in again."});
  if(!process.env.GITHUB_TOKEN) return res.status(500).json({error:"GITHUB_TOKEN is not configured in Vercel."});
  try{
    const response=await fetch("https://api.github.com/repos/"+OWNER+"/"+REPO+"/contents/assets?ref="+encodeURIComponent(BRANCH),{
      headers:{Authorization:"Bearer "+process.env.GITHUB_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}
    });
    const data=await response.json();
    if(!response.ok) throw new Error(data.message||"Could not load the image library.");
    const images=(Array.isArray(data)?data:[]).filter(x=>x.type==="file"&&/\.(jpe?g|png|webp)$/i.test(x.name)).map(x=>({name:x.name,path:x.path}));
    return res.status(200).json({images});
  }catch(error){return res.status(500).json({error:error.message||"Could not load the image library."})}
};