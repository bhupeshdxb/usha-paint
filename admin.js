(() => {
const $=s=>document.querySelector(s), state={content:null,tab:"products",uploads:[]};
const labels={products:["Products","Manage product names, descriptions, categories and photographs."],projects:["Projects","Manage project titles, categories and photographs."],testimonials:["Testimonials","Manage customer comments and attribution."]};
const fields={products:[["name","Product name","text"],["category","Category","text"],["description","Description","textarea"],["image","Image path","text"],["alt","Image description","text"]],projects:[["name","Project title","text"],["category","Category","text"],["image","Image path","text"],["alt","Image description","text"]],testimonials:[["quote","Customer comment","textarea"],["name","Customer name","text"],["location","City (optional)","text"],["topic","Topic (optional)","text"]]};
async function api(url,options={}){const r=await fetch(url,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d}
function showDashboard(){ $("#login").hidden=true;$("#dashboard").hidden=false;render() }
function render(){
const tab=state.tab;$("#section-title").textContent=labels[tab][0];$("#section-help").textContent=labels[tab][1];$("#editor").innerHTML="";
state.content[tab].forEach((item,i)=>{
const card=document.createElement("article");card.className="item";
const head=document.createElement("div");head.className="item-head";head.innerHTML="<strong>Item "+(i+1)+"</strong><button class='remove' type='button'>Remove</button>";head.querySelector("button").onclick=()=>{state.content[tab].splice(i,1);render()};
card.append(head);
fields[tab].forEach(([key,label,type])=>{
const wrap=document.createElement("label");wrap.textContent=label;
let input=document.createElement(type==="textarea"?"textarea":"input");if(type!=="textarea")input.type="text";input.value=item[key]||"";input.addEventListener("input",()=>item[key]=input.value);wrap.append(input);card.append(wrap);
if(key==="image"){const upload=document.createElement("input");upload.type="file";upload.accept="image/jpeg,image/png,image/webp";upload.className="upload";upload.setAttribute("aria-label","Upload replacement image");upload.onchange=async()=>{const file=upload.files[0];if(!file)return;if(file.size>5*1024*1024){alert("Please choose an image under 5 MB.");return}const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";const safe=(item.name||"image").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,35)||"image";const path="assets/"+tab.slice(0,-1)+"-"+safe+"."+ext;const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file)});state.uploads=state.uploads.filter(x=>x.path!==path);state.uploads.push({path,base64});item.image=path;render()};const hint=document.createElement("small");hint.className="upload";hint.textContent="Upload new image (JPG, PNG or WebP; max 5 MB)";wrap.append(upload,hint)}
});
$("#editor").append(card);
});
}
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();$("#login-error").textContent="";try{await api("/api/admin",{method:"POST",body:JSON.stringify({action:"login",password:$("#password").value})});const d=await api("/api/admin");if(!d.authenticated)throw Error("Sign in could not be verified.");state.content=await (await fetch("/data/site-content.json",{cache:"no-store"})).json();showDashboard()}catch(err){$("#login-error").textContent=err.message}});
$("#logout").onclick=async()=>{await api("/api/admin",{method:"POST",body:JSON.stringify({action:"logout"})});location.reload()};
$("#tabs").addEventListener("click",e=>{const b=e.target.closest("button[data-tab]");if(!b)return;state.tab=b.dataset.tab;$("#tabs").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));render()});
$("#add").onclick=()=>{const item={};fields[state.tab].forEach(([k])=>item[k]="");state.content[state.tab].push(item);render()};
$("#publish").onclick=async()=>{const b=$("#publish");b.disabled=true;$("#status").textContent="Publishing…";try{const d=await api("/api/publish",{method:"POST",body:JSON.stringify({content:state.content,uploads:state.uploads})});state.uploads=[];$("#status").textContent=d.message;alert("Published successfully. Vercel deployment will start automatically.")}catch(e){$("#status").textContent=e.message;alert(e.message)}finally{b.disabled=false}};
api("/api/admin").then(async d=>{if(d.authenticated){state.content=await(await fetch("/data/site-content.json",{cache:"no-store"})).json();showDashboard()}}).catch(()=>{});
})();