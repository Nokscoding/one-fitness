import {mkdir,copyFile,writeFile} from "node:fs/promises";
const base=new URL("./",import.meta.url); const out=new URL("./dist/",base);
const url=process.env.VITE_SUPABASE_URL, key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url||!key) throw Error("Configuration Supabase manquante");
await mkdir(out,{recursive:true});
for (const file of ["index.html","style.css","app.js"]) await copyFile(new URL(file,base),new URL(file,out));
await writeFile(new URL("config.js",out),"window.INVENTORY_CONFIG="+JSON.stringify({url,key})+";");
