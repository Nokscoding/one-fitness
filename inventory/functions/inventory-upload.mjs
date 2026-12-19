export default async function handler(request) {
  const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  if(request.method!=="POST")return reply(405,{error:"Méthode non autorisée"});
  const url=process.env.VITE_SUPABASE_URL,key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY,cloud=process.env.INVENTORY_CLOUDINARY_CLOUD_NAME,preset=process.env.INVENTORY_CLOUDINARY_UPLOAD_PRESET;
  if(!url||!key||!cloud||!preset)return reply(503,{error:"Configuration des photos indisponible"});
  const token=request.headers.get("Authorization");
  if(!token?.startsWith("Bearer "))return reply(401,{error:"Connexion requise"});
  const headers={apikey:key,Authorization:token};
  try {
    const auth=await fetch(url+"/auth/v1/user",{headers});
    if(!auth.ok)return reply(401,{error:"Session expirée"});
    const data=await request.json(),itemId=data.item_id,image=data.image;
    if(!/^[0-9a-f-]{36}$/i.test(itemId)||typeof image!=="string"||!/^data:image\/(jpeg|png|webp);base64,/.test(image)||image.length>2400000)return reply(400,{error:"Image invalide ou trop volumineuse"});
    const check=await fetch(url+"/rest/v1/nks_saisie_inventory?select=id&id=eq."+encodeURIComponent(itemId)+"&archived=eq.false",{headers});
    if(!check.ok||(await check.json()).length!==1)return reply(403,{error:"Article inaccessible"});
    const form=new FormData();form.append("file",image);form.append("upload_preset",preset);form.append("tags","nks-inventaire");
    const upload=await fetch("https://api.cloudinary.com/v1_1/"+encodeURIComponent(cloud)+"/image/upload",{method:"POST",body:form});
    const result=await upload.json();if(!upload.ok||!result.secure_url)return reply(502,{error:"Cloudinary n’a pas accepté la photo"});
    return reply(200,{url:result.secure_url});
  } catch {return reply(500,{error:"Impossible d’envoyer la photo, réessayez."})}
}