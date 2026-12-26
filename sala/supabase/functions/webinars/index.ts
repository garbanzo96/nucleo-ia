import {cors,miembro,reply} from '../_shared/auth.ts';
import {mensajeVisible} from '../_shared/errores.ts';
import {adminClient,leerBody} from '../_shared/posts.ts';
import {atender} from '../_shared/webinars.mjs';
// Solo con sesión de la sala: el formulario público llega por server.mjs, que valida y limita los intentos por IP.
const ok=({data,error}:{data:any,error:any})=>{if(error)throw error;return data};
function base(){
 const s=adminClient(),t=()=>s.from('inscripciones');
 return {
  inscribir:async(p_email:string,p_idioma:string)=>ok(await s.rpc('inscribir_webinar',{p_email,p_idioma})),
  sinConfirmar:async(id:string)=>ok(await t().update({confirmado_en:null}).eq('id',id)),
  quitar:async(id:string)=>ok(await t().delete().eq('id',id)),
  reclamar:async(p_tipo:string,p_version:string,p_limite:number)=>ok(await s.rpc('reclamar_webinar',{p_tipo,p_version,p_limite})),
  soltar:async(ids:string[])=>ok(await t().update({avisado:null,recordado:null}).in('id',ids)),
  programa:async()=>ok(await s.from('config').select('valor').eq('clave','webinar').maybeSingle())?.valor??null,
  programar:async(valor:unknown)=>valor?ok(await s.from('config').upsert({clave:'webinar',valor})):ok(await s.from('config').delete().eq('clave','webinar')),
 };
}
const clave=Deno.env.get('RESEND_API_KEY');
async function enviar(correos:unknown[]){
 try{
  const r=await fetch('https://api.resend.com/emails/batch',{method:'POST',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Bearer '+clave,'Content-Type':'application/json','User-Agent':'nucleo-ia/1.0'},body:JSON.stringify(correos)});
  // Al registro va solo el motivo, nunca los destinatarios.
  if(!r.ok)console.error('Resend: HTTP',r.status,(await r.json().catch(()=>null))?.name);
  return r.ok;
 }catch(err){console.error('Resend:',(err as Error).name);return false}
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});if(req.method!=='POST')return reply({error:'Método no permitido'},405);
 try{await miembro(req)}catch{return reply({error:'Sin acceso'},403)}
 try{return reply(await atender(await leerBody(req,4096),{db:base(),enviar:clave?enviar:null}))}
 catch(err){return reply({error:mensajeVisible(err,'La sala no pudo procesar los webinars. Intenta de nuevo en un momento.')},422)}
});
