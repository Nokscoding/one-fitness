"use strict";
const $=s=>document.getElementById(s), cfg=window.INVENTORY_CONFIG;
let rows=[],filter="Tous",editing=null,pending=new Map(),working=new Set(),errors=new Set(),toastTimer,loading=false;
const iconEdit='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20l4-.9L20 7l-3-3L5 16zM14 7l3 3"/></svg>';
const html=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const normalize=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function toast(message){$("toast").textContent=message;$("toast").hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,2600)}
async function request(path,opts={}){
  const method=opts.method||"GET";
  const action=method==="GET"?"list":method==="POST"?"create":"patch";
  const payload=opts.body?JSON.parse(opts.body):{};
  if(action==="patch")payload.id=decodeURIComponent(path.split("?id=eq.")[1]||"");
  const headers={apikey:cfg.key,"Content-Type":"application/json"};
  if(cfg.key.startsWith("ey"))headers.Authorization="Bearer "+cfg.key;
  const r=await fetch(cfg.url+"/rest/v1/rpc/nks_saisie_direct",{method:"POST",headers,body:JSON.stringify({p_token:null,p_action:action,p_payload:payload})});
  let data;try{data=await r.json()}catch{}
  if(!r.ok)throw Error(data?.message||"Connexion ou sauvegarde impossible");
  return data;
}
const resource="/rest/v1/nks_saisie_inventory";
function countActive(){return rows.filter(x=>!x.archived)}
function updateStatus(){const n=new Set([...pending.keys(),...working]).size;
 $("sync").textContent=loading?"Chargement…":errors.size?"Sauvegarde à réessayer":n?"Enregistrement…":"Enregistré sur NKS";
 if(errors.size){$("notice").hidden=false;$("notice").innerHTML='Certaines modifications ne sont pas encore enregistrées.<button class="ghost" id="retry" type="button">Réessayer</button>';$("retry").onclick=()=>{errors.clear();for(const id of pending.keys())flush(id);updateStatus()}}
 else if(!loading){$("notice").hidden=true}
}
async function enter(){loading=true;render();try{rows=await request(resource+"?select=*&archived=eq.false&order=position.asc,created_at.asc");loading=false;render()}catch(e){loading=false;$("list").innerHTML='<div class="empty">Impossible de charger l’inventaire.<br><button class="ghost wide" id="reloadInventory">Réessayer</button></div>';$("sync").textContent="Connexion indisponible";$("reloadInventory").onclick=enter}}
$("search").oninput=render;
document.querySelector(".tabs").addEventListener("click",e=>{const el=e.target.closest("[data-filter]");if(!el)return;filter=el.dataset.filter;document.querySelectorAll("[data-filter]").forEach(b=>b.classList.toggle("active",b===el));render()});
function render(){const active=countActive();$("total").textContent=active.reduce((s,x)=>s+(x.quantity??0),0).toLocaleString("fr-FR");$("lines").textContent=active.length;$("missing").textContent=active.filter(x=>x.quantity===null).length;updateStatus();
 const q=normalize($("search").value);let shown=active.filter(x=>(filter==="Tous"||(filter==="À compter"?x.quantity===null:x.category===filter))&&(!q||normalize(x.name+" "+x.notes).includes(q)));
 if(loading){$("list").innerHTML='<div class="empty">Chargement de votre inventaire…</div>';return}
 if(!shown.length){$("list").innerHTML='<div class="empty">Aucun article'+(q?' correspondant.':'.')+'</div>';return}
 $("list").innerHTML=["Articles","Utilitaires","Autres"].map(cat=>{const group=shown.filter(x=>x.category===cat);if(!group.length)return "";return '<section><div class="group-head"><span>'+cat+'</span><span>'+group.reduce((s,x)=>s+(x.quantity??0),0).toLocaleString("fr-FR")+' pièces</span></div>'+group.map(x=>'<article class="item" data-id="'+html(x.id)+'"><div class="item-info">'+(x.photo_url&&/^https:\/\/res\.cloudinary\.com\//.test(x.photo_url)?'<img class="thumb" alt="" src="'+html(x.photo_url)+'" loading="lazy">':'')+'<div class="item-text"><div class="item-title">'+html(x.name)+'</div>'+(x.quantity===null?'<div class="item-note unknown">À compter</div>':x.notes?'<div class="item-note">'+html(x.notes)+'</div>':'')+'</div><button type="button" class="edit" data-action="edit" aria-label="Modifier '+html(x.name)+'">'+iconEdit+'</button></div><div class="item-actions"><button type="button" class="bulk-plus" data-action="bulk" title="Ajouter plusieurs unités" aria-label="Ajouter plusieurs unités de '+html(x.name)+'"><span>+</span><span>Lot</span></button><div class="counter"><button type="button" data-action="minus" aria-label="Retirer une unité de '+html(x.name)+'" '+((x.quantity===null||x.quantity<=0)?"disabled":"")+'>−</button><button type="button" class="number '+(x.quantity===null?'pending':'')+'" data-action="quantity" aria-label="Saisir la quantité de '+html(x.name)+'">'+(x.quantity===null?'—':x.quantity)+'</button><button type="button" class="plus" data-action="plus" aria-label="Ajouter une unité de '+html(x.name)+'">+</button></div></div></article>').join("")+'</section>'}).join("")
}
$("list").addEventListener("click",e=>{const b=e.target.closest("[data-action]"),item=b&&b.closest("[data-id]");if(!item)return;const row=rows.find(x=>x.id===item.dataset.id);if(!row)return;switch(b.dataset.action){case "plus":change(row,{quantity:Math.min((row.quantity??0)+1,1000000)});break;case "minus":change(row,{quantity:Math.max((row.quantity??0)-1,0)});break;case "bulk":openBulk(row);break;case "edit":openEditor(row);break;case "quantity":openEditor(row,true);break}});
function change(row,patch){Object.assign(row,patch);pending.set(row.id,{...(pending.get(row.id)||{}),...patch,updated_at:new Date().toISOString()});errors.delete(row.id);render();flush(row.id)}
async function flush(id){if(working.has(id))return;const patch=pending.get(id);if(!patch)return;working.add(id);pending.delete(id);updateStatus();try{await request(resource+"?id=eq."+encodeURIComponent(id),{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify(patch)});errors.delete(id)}catch(e){pending.set(id,{...patch,...(pending.get(id)||{})});errors.add(id)}finally{working.delete(id);updateStatus();if(pending.has(id)&&!errors.has(id))flush(id)}}

let bulkId=null;
function openBulk(row){
  bulkId=row.id;
  $("bulkName").textContent=row.name;
  $("bulkCurrent").textContent=row.quantity===null?"Quantité actuelle : non comptée":"Quantité actuelle : "+row.quantity.toLocaleString("fr-FR");
  $("bulkAmount").value="";
  $("bulkAmount").max=String(1000000-(row.quantity??0));
  $("bulkError").textContent="";
  updateBulkPreview();
  $("bulkDialog").showModal();
  $("bulkAmount").focus();
}
function updateBulkPreview(){
  const row=rows.find(x=>x.id===bulkId&&!x.archived), amount=Number($("bulkAmount").value);
  const valid=!!row&&$("bulkAmount").value!==""&&Number.isInteger(amount)&&amount>0&&(row.quantity??0)+amount<=1000000;
  $("bulkTotal").textContent=valid?((row.quantity??0)+amount).toLocaleString("fr-FR"):"—";
  $("bulkSubmit").disabled=!valid;
  $("bulkSubmit").textContent=valid?"Ajouter "+amount.toLocaleString("fr-FR"):"Ajouter";
  return valid;
}
$("bulkAmount").addEventListener("input",updateBulkPreview);
$("closeBulk").onclick=()=>$("bulkDialog").close();
$("bulkForm").addEventListener("submit",e=>{
  e.preventDefault();
  if(!updateBulkPreview()){$("bulkError").textContent="Saisissez un nombre entier positif valide.";return}
  const row=rows.find(x=>x.id===bulkId&&!x.archived);
  const amount=Number($("bulkAmount").value);
  change(row,{quantity:(row.quantity??0)+amount});
  $("bulkDialog").close();
  toast("+"+amount.toLocaleString("fr-FR")+" • "+row.name);
});
$("add").onclick=()=>openEditor(null);
function openEditor(row,qty=false){editing=row?row.id:null;$("dialogTitle").textContent=row?"Modifier l’article":"Nouvel article";$("name").value=row?.name||"";$("category").value=row?.category||(["Articles","Utilitaires","Autres"].includes(filter)?filter:"Articles");$("quantity").value=row?.quantity??"";$("notes").value=row?.notes||"";$("photo").value="";$("photoBox").hidden=false;$("preview").hidden=!row?.photo_url;if(row?.photo_url)$("preview").src=row.photo_url;else $("preview").removeAttribute("src");$("archive").hidden=!row;$("editError").textContent="";$("save").disabled=false;$("save").textContent="Enregistrer";$("editor").showModal();if(qty){$("quantity").focus();$("quantity").select()}else if(!row)$("name").focus()}
document.querySelector("[data-close]").onclick=()=>$("editor").close();
$("archive").onclick=()=>{const row=rows.find(x=>x.id===editing);if(row&&confirm("Retirer "+row.name+" de l’inventaire ?")){change(row,{archived:true});$("editor").close();toast("Article retiré")}};
function fileImage(file){return new Promise((resolve,reject)=>{const obj=URL.createObjectURL(file),img=new Image();img.onload=()=>{try{const scale=Math.min(1,1400/Math.max(img.width,img.height)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));c.getContext("2d").drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL("image/jpeg",.78))}catch(e){reject(e)}finally{URL.revokeObjectURL(obj)}};img.onerror=()=>{URL.revokeObjectURL(obj);reject(Error("Format de photo non pris en charge"))};img.src=obj})}
async function upload(file,id){const image=await fileImage(file);if(image.length>2200000)throw Error("Photo trop volumineuse");const res=await fetch("/.netlify/functions/inventory-upload",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({item_id:id,image})});const data=await res.json();if(!res.ok)throw Error(data.error||"Échec de l’envoi de la photo");return data.url}
$("itemForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("name").value.trim(),quantity=$("quantity").value===""?null:Number($("quantity").value),category=$("category").value,notes=$("notes").value.trim(),file=$("photo").files[0];if(!name||quantity!==null&&(!Number.isInteger(quantity)||quantity<0||quantity>1000000)){$("editError").textContent="Vérifiez le nom et la quantité.";return}$("save").disabled=true;$("save").textContent="Enregistrement…";$("editError").textContent="";
 try{let row=rows.find(x=>x.id===editing);const patch={name,category,quantity,notes,updated_at:new Date().toISOString()};if(!row){const inserted=await request(resource,{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({...patch,position:Math.max(0,...rows.map(x=>x.position))+10})});row=inserted[0];rows.push(row);editing=row.id;$("archive").hidden=false}else{change(row,patch)}
 if(file){$("save").textContent="Envoi de la photo…";const url=await upload(file,row.id);change(row,{photo_url:url})}render();$("editor").close();toast("Article mis à jour")
 }catch(err){$("editError").textContent=err.message||"Impossible d’enregistrer. Réessayez."}finally{$("save").disabled=false;$("save").textContent="Enregistrer"}});
$("export").onclick=()=>$("exportDialog").showModal();document.querySelector("[data-close-export]").onclick=()=>$("exportDialog").close();
function cell(value){let s=String(value??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
$("csv").onclick=()=>{const active=countActive(), data=[["Catégorie","Article","Quantité","Observations","Photo"],...active.map(x=>[x.category,x.name,x.quantity,x.notes,x.photo_url])].map(x=>x.map(cell).join(";")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+data],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="inventaire-saisie-"+new Date().toISOString().slice(0,10)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);$("exportDialog").close()};
$("print").onclick=()=>{const active=countActive();$("report").innerHTML="<h1>Inventaire de saisie</h1><p>"+html(new Date().toLocaleString("fr-FR",{timeZone:"Africa/Lubumbashi"}))+"</p><p>Total compté : <strong>"+active.reduce((s,x)=>s+(x.quantity??0),0)+" pièces</strong> · "+active.filter(x=>x.quantity===null).length+" lignes non comptées</p><table><thead><tr><th>Catégorie</th><th>Article</th><th>Quantité</th><th>Observations</th></tr></thead><tbody>"+active.map(x=>"<tr><td>"+html(x.category)+"</td><td>"+html(x.name)+"</td><td>"+(x.quantity===null?"À compter":x.quantity)+"</td><td>"+html(x.notes)+"</td></tr>").join("")+"</tbody></table>";$("exportDialog").close();window.print()};
window.addEventListener("beforeunload",e=>{if(pending.size||working.size){e.preventDefault();e.returnValue=""}});window.addEventListener("online",()=>{for(const id of pending.keys()){errors.delete(id);flush(id)}})
enter();