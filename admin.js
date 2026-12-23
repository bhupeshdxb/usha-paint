(() => {
const $=s=>document.querySelector(s), state={content:null,tab:"products",uploads:[],news:[],library:[]};
const labels={products:["Products","Manage product names, descriptions, categories and photographs."],projects:["Projects","Manage project titles, categories and photographs."],testimonials:["Testimonials","Manage customer comments and attribution."],news:["Industry news","Manage the English and Gujarati summaries and original publisher links."]};
const fields={products:[["name","Product name","text"],["category","Category","text"],["description","Description","textarea"],["alt","Image description","text"]],projects:[["name","Project title","text"],["category","Category","text"],["alt","Image description","text"]],testimonials:[["quote","Customer comment","textarea"],["name","Customer name","text"],["location","City (optional)","text"],["topic","Topic (optional)","text"]],news:[["date","Publication date (YYYY-MM-DD)","text"],["category","Topic","text"],["publisher","Publisher","text"],["url","Original article URL (https://)","text"],["title_en","Title — English","text"],["title_gu","Title — Gujarati","text"],["summary_en","Summary — English","textarea"],["summary_gu","Summary — Gujarati","textarea"]]};
async function api(url,options={}){const r=await fetch(url,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d}
function newsFrom(nd){return(nd.articles||[]).map(a=>({date:a.date||"",category:a.category||"",publisher:a.publisher||"",url:a.url||"",title_en:a.title?.en||"",title_gu:a.title?.gu||"",summary_en:a.summary?.en||"",summary_gu:a.summary?.gu||""}))}
async function loadContent(){state.content=await(await fetch("/data/site-content.json",{cache:"no-store"})).json();const nd=await(await fetch("/data/news.json",{cache:"no-store"})).json();state.news=newsFrom(nd)}
function showDashboard(){$("#login").hidden=true;$("#dashboard").hidden=false;render()}
function imageManager(item,section){
 const box=document.createElement("div");box.className="image-manager";
 const title=document.createElement("div");title.className="image-manager-title";title.textContent=section==="products"?"Product photograph":"Project photograph";box.append(title);
 const img=document.createElement("img");img.className="image-preview";img.alt=item.alt||item.name||"Current image";img.src=item.image?"/"+item.image:"";img.hidden=!item.image;box.append(img);
 const path=document.createElement("small");path.className="image-path";path.textContent=item.image||"No image selected";box.append(path);
 const hint=document.createElement("p");hint.className="image-help";hint.textContent="Reuse a photograph already on the website, or upload a new one from your computer.";box.append(hint);
 const actions=document.createElement("div");actions.className="image-actions";
 const choose=document.createElement("button");choose.type="button";choose.className="quiet";choose.textContent="Browse existing photos";choose.setAttribute("aria-label","Browse existing website photographs");
 choose.onclick=async()=>{try{const d=await api("/api/images");state.library=d.images||[];openLibrary(item,section)}catch(e){alert(e.message)}};
 const upload=document.createElement("label");upload.className="upload-button";upload.textContent="Upload new image";
 const file=document.createElement("input");file.type="file";file.accept="image/jpeg,image/png,image/webp";file.hidden=true;
 file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>5*1024*1024){alert("Please choose an image under 5 MB.");file.value="";return}
 const ext=f.type==="image/png"?"png":f.type==="image/webp"?"webp":"jpg";const safe=(item.name||"image").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,35)||"image";const path="assets/"+(section==="products"?"product":section==="projects"?"project":"image")+"-"+safe+"."+ext;
 try{const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(f)});state.uploads=state.uploads.filter(x=>x.path!==path);state.uploads.push({path,base64});item.image=path;render()}catch(e){alert("Could not read this image.")}};
 upload.append(file);
 actions.append(choose,upload);
 if(item.originalImage){const restore=document.createElement("button");restore.type="button";restore.className="restore-image";restore.textContent="Restore original image";restore.disabled=item.image===item.originalImage;restore.onclick=()=>{item.image=item.originalImage;render()};actions.append(restore)}
 box.append(actions);return box;
}
function openLibrary(item,section){
 let modal=$("#image-library-modal");if(!modal){modal=document.createElement("div");modal.id="image-library-modal";modal.className="image-modal";modal.innerHTML='<div class="image-modal-panel" role="dialog" aria-modal="true" aria-labelledby="image-library-title"><div class="image-modal-head"><div><h3 id="image-library-title">Choose a photograph</h3><p>Select an existing image for this item.</p></div><button type="button" class="quiet" data-close>Close</button></div><div class="image-library-grid"></div></div>';document.body.append(modal);modal.querySelector("[data-close]").onclick=()=>modal.remove()}
 const panel=modal.querySelector(".image-modal-panel");
 let tools=panel.querySelector(".image-library-tools");
 if(!tools){tools=document.createElement("div");tools.className="image-library-tools";const search=document.createElement("input");search.type="search";search.placeholder="Search photographs by file name…";search.setAttribute("aria-label","Search photographs");const category=document.createElement("select");category.setAttribute("aria-label","Filter photographs by category");category.innerHTML='<option value="all">All photographs</option><option value="products">Products</option><option value="projects">Projects</option><option value="colour">Colour & interiors</option><option value="other">Other photos</option>';tools.append(search,category);panel.insertBefore(tools,panel.querySelector(".image-library-grid"));search.addEventListener("input",draw);category.addEventListener("change",draw)}
 const grid=modal.querySelector(".image-library-grid");
 function draw(){grid.innerHTML="";const term=tools.querySelector("input").value.trim().toLowerCase(),kind=tools.querySelector("select").value;
 const matches=state.library.filter(entry=>{const name=entry.name.toLowerCase(),p=entry.path.toLowerCase();const group=/^(product-|product)/.test(name)?"products":/^(project-|project)/.test(name)?"projects":/^(colour-|color-|hero-)/.test(name)?"colour":"other";return(!term||name.includes(term)||p.includes(term))&&(kind==="all"||group===kind)});
 if(!matches.length){const empty=document.createElement("p");empty.className="image-library-empty";empty.textContent="No photographs match this search or category.";grid.append(empty);return}
 matches.forEach(entry=>{const button=document.createElement("button");button.type="button";button.className="image-choice";const image=document.createElement("img");image.src="/"+entry.path;image.alt=entry.name;const caption=document.createElement("span");caption.textContent=entry.name;button.append(image,caption);button.onclick=()=>{item.image=entry.path;modal.remove();render()};grid.append(button)})}
 tools.querySelector("input").value="";tools.querySelector("select").value="all";draw();
 modal.hidden=false;
}
function render(){
 const tab=state.tab;$("#section-title").textContent=labels[tab][0];$("#section-help").textContent=labels[tab][1];$("#editor").innerHTML="";
 (tab==="news"?state.news:state.content[tab]).forEach((item,i)=>{
 const card=document.createElement("article");card.className="item";
 const head=document.createElement("div");head.className="item-head";head.innerHTML="<strong>Item "+(i+1)+"</strong><button class='remove' type='button'>Remove</button>";head.querySelector("button").onclick=()=>{(tab==="news"?state.news:state.content[tab]).splice(i,1);render()};card.append(head);
 fields[tab].forEach(([key,label,type])=>{const wrap=document.createElement("label");wrap.textContent=label;let input=document.createElement(type==="textarea"?"textarea":"input");if(type!=="textarea")input.type="text";input.value=item[key]||"";input.addEventListener("input",()=>item[key]=input.value);wrap.append(input);card.append(wrap)});
 if(tab==="products"||tab==="projects")card.append(imageManager(item,tab));
 $("#editor").append(card);
 });
}
$("#login-form").addEventListener("submit",async e=>{e.preventDefault();$("#login-error").textContent="";try{await api("/api/admin",{method:"POST",body:JSON.stringify({action:"login",password:$("#password").value})});const d=await api("/api/admin");if(!d.authenticated)throw Error("Sign in could not be verified.");await loadContent();showDashboard()}catch(err){$("#login-error").textContent=err.message}});
$("#logout").onclick=async()=>{await api("/api/admin",{method:"POST",body:JSON.stringify({action:"logout"})});location.reload()};
$("#tabs").addEventListener("click",e=>{const b=e.target.closest("button[data-tab]");if(!b)return;state.tab=b.dataset.tab;$("#tabs").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));render()});
$("#add").onclick=()=>{const item={};fields[state.tab].forEach(([k])=>item[k]="");if(state.tab==="products"||state.tab==="projects"){item.image="";item.originalImage=""}(state.tab==="news"?state.news:state.content[state.tab]).push(item);render()};
$("#publish").onclick=async()=>{const b=$("#publish");b.disabled=true;$("#status").textContent="Publishing…";try{const d=await api("/api/publish",{method:"POST",body:JSON.stringify({content:state.content,news:{updatedAt:new Date().toISOString().slice(0,10),articles:state.news.map(a=>({date:a.date,category:a.category,publisher:a.publisher,url:a.url,title:{en:a.title_en,gu:a.title_gu},summary:{en:a.summary_en,gu:a.summary_gu}}))},uploads:state.uploads})});state.uploads=[];$("#status").textContent=d.message;alert("Published successfully. Vercel deployment will start automatically.")}catch(e){$("#status").textContent=e.message;alert(e.message)}finally{b.disabled=false}};
api("/api/admin").then(async d=>{if(d.authenticated){await loadContent();showDashboard()}}).catch(()=>{});
})();