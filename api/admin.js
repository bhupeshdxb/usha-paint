const {issue,cookie,valid}=require("./_auth");
module.exports=async function(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method==="GET"){ return res.status(200).json({authenticated:valid(req)}); }
  if(req.method!=="POST") return res.status(405).json({error:"Method not allowed"});
  const action=req.body&&req.body.action;
  if(action==="logout"){ res.setHeader("Set-Cookie",cookie("",0)); return res.status(200).json({ok:true}); }
  if(action!=="login") return res.status(400).json({error:"Unknown action"});
  const expected=process.env.ADMIN_PASSWORD, supplied=String(req.body.password||"");
  if(!expected || supplied.length!==expected.length || !require("crypto").timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))
    return res.status(401).json({error:"Incorrect password or admin password is not configured."});
  if(!process.env.ADMIN_SESSION_SECRET) return res.status(500).json({error:"ADMIN_SESSION_SECRET is not configured."});
  res.setHeader("Set-Cookie",cookie(issue(),28800));
  return res.status(200).json({ok:true});
};
