import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
import { TIPOS_LAMINA, tiposGancho } from './editorial.mjs';
import { fondoLamina, validarFondo } from './fondo.mjs';
import { limpiarNota } from './nota.mjs';
export function adminClient(){
  const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!key)throw Error('Falta configurar el servidor');
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
export async function leerBody(req:Request,max=12_000_000){
  if(Number(req.headers.get('content-length')||0)>max||!req.body)throw Error('Solicitud demasiado grande');
  const reader=req.body.getReader();const parts:Uint8Array[]=[];let n=0;
  while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error('Solicitud demasiado grande')}parts.push(value)}
  const all=new Uint8Array(n);let i=0;for(const p of parts){all.set(p,i);i+=p.length}return JSON.parse(new TextDecoder().decode(all));
}
// Guardar nunca bloquea por reglas editoriales ni por la fuente: es un borrador. Aquí solo se valida la forma;
// cifras, enlaces, lista negra y largo se avisan al publicar (avisosNota).
export function postEntrada(raw:any){
  const texto=(x:any,n:number)=>typeof x==='string'&&x.length<=n;
  if(!raw||typeof raw!=='object'||!texto(raw.formato,80)||!raw.formato||!tiposGancho.includes(raw.tipo_gancho))throw Error('Elige el formato y el tipo de gancho antes de guardar');
  if(!Array.isArray(raw.laminas)||raw.laminas.length<1||raw.laminas.length>10)throw Error('El borrador debe tener entre 1 y 10 láminas');
  if(raw.laminas.some((l:any)=>!l||!['titulo','cuerpo','fuente','alt'].every(k=>texto(l[k],4000))))throw Error('Hay una lámina incompleta o demasiado larga');
  if(!texto(raw.descripcion,12000))throw Error('La descripción es demasiado larga');
  if(!texto(raw.credito_imagen??'',500))throw Error('El crédito de la foto es demasiado largo');
  const fuente=typeof raw.fuente_primaria==='string'?raw.fuente_primaria.trim():'';
  if(fuente&&(fuente.length>500||!/^https:\/\/[^\s]+$/.test(fuente)))throw Error('El enlace de la fuente debe empezar con https:// y tener hasta 500 caracteres');
  const ganchos=(Array.isArray(raw.ganchos)?raw.ganchos:[]).filter((h:any)=>h&&tiposGancho.includes(h.tipo)&&texto(h.texto,1000)).slice(0,9).map((h:any)=>({tipo:h.tipo,texto:h.texto}));
  const idea=raw.sugerencia_imagen,claves=['mostrar','busqueda','prompt_ia'];
  const sugerencia_imagen=idea&&typeof idea==='object'&&claves.every(k=>texto(idea[k]??'',1500))?Object.fromEntries(claves.map(k=>[k,idea[k]??''])):null;
  const checks=raw.checklist||{};
  return {nota:limpiarNota(raw.nota),ganchos,sugerencia_imagen,...validarFondo(raw),formato:raw.formato,tipo_gancho:raw.tipo_gancho,laminas:raw.laminas.map((l:any)=>({...(TIPOS_LAMINA.includes(l.tipo)?{tipo:l.tipo}:{}),...(l.diseno==='editorial'?{diseno:l.diseno}:{}),titulo:l.titulo,cuerpo:l.cuerpo,fuente:l.fuente,alt:l.alt,...fondoLamina(l)})),descripcion:raw.descripcion,credito_imagen:raw.credito_imagen??'',checklist:Object.fromEntries(['fuente_leida','cifras_verificadas','permiso_imagen','credito_imagen','sin_marcadores'].map(k=>[k,checks[k]===true])),fuente_primaria:fuente||null};
}
export async function datosPost(db:any,id:string){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||''))throw Error('Post inválido');
  const {data,error}=await db.from('posts').select('*').eq('id',id).maybeSingle();if(error||!data)throw Error('No se encontró el borrador');return data;
}
