import jpeg from 'npm:jpeg-js@0.4.4';
import {cors,miembro,reply} from '../_shared/auth.ts';
import {fuenteParaPublicar} from '../_shared/servicio.ts';
import {mensajeVisible} from '../_shared/redaccion.ts';
import {adminClient,leerBody,datosPost} from '../_shared/posts.ts';
import {avisosCarrusel,leerJpegCompleto,sha256,paginaNota,huellaPost} from '../_shared/publicacion.mjs';
import {avisosNota,exigirNota} from '../_shared/nota.mjs';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});if(req.method!=='POST')return reply({error:'Método no permitido'},405);
 let client;try{client=await miembro(req)}catch{return reply({error:'Sin acceso'},403)}
 try{
  const b=await leerBody(req),db=adminClient(),post=await datosPost(db,b.id);
  if(!['borrador','aprobado'].includes(post.estado)||post.revision!==b.revision)throw Error('El borrador cambió. Ábrelo de nuevo desde la lista');
  if(!post.fuente_primaria)throw Error('Falta el enlace de la fuente');
  const nota=exigirNota(post);
  const lista=await client.from('config').select('valor').eq('clave','lista_negra').maybeSingle();if(lista.error)throw Error('No se pudo leer la configuración');
  const prohibidas=Array.isArray(lista.data?.valor)?lista.data.valor:[],urls=[...new Set([post.fuente_primaria,...nota.fuentes.map((f:any)=>f.url)])];
  const fuentes:any[]=await Promise.all(urls.map(fuenteParaPublicar)),avisos=[...avisosNota(post,fuentes,prohibidas),...avisosCarrusel(post,fuentes[0],prohibidas)];
  if(b.solo_vista===true)return reply({html:paginaNota(post),avisos});
  if(typeof b.nombre!=='string'||!b.nombre.trim()||b.nombre.length>100)throw Error('Falta el nombre de quien publica');
  if(nota.foto&&typeof b.foto!=='string')throw Error('Falta la foto de la nota');
  const images:Uint8Array[]=nota.foto?[leerJpegCompleto(b.foto,jpeg.decode)]:[];
  const nonce=crypto.randomUUID(),manifest=[];
  for(let i=0;i<images.length;i++){
    const hash=await sha256(images[i]);const path=`aprobaciones/${post.id}/${nonce}/${String(i+1).padStart(2,'0')}.jpg`;
    const {error}=await db.storage.from('imagenes-privadas').upload(path,images[i],{contentType:'image/jpeg',upsert:false});if(error)throw Error('No se pudo guardar la imagen');manifest.push({path,sha256:hash});
  }
  const approval={revision:post.revision,usuario:b.nombre.trim(),fecha:new Date().toISOString(),contenido_sha256:await huellaPost(post),imagenes:manifest};
  const {data,error}=await db.from('posts').update({estado:'aprobado',aprobado_por:b.nombre.trim(),aprobado_en:approval.fecha,aprobacion:approval,imagenes_aprobadas:manifest}).eq('id',post.id).eq('revision',post.revision).in('estado',['borrador','aprobado']).select('id,revision').maybeSingle();
  if(error||!data)throw Error('El borrador cambió durante la aprobación');return reply({id:post.id,revision:post.revision,estado:'aprobado'});
 }catch(err){return reply({error:mensajeVisible(err,'No se pudo preparar la nota. Intenta de nuevo en un momento.')},422)}
});
