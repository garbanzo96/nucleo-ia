import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const raiz=fileURLToPath(new URL('../..',import.meta.url)),clave='clave-de-prueba';
let puerto,proceso;
before(async()=>{
 const libre=net.createServer().listen(0,'127.0.0.1');await once(libre,'listening');puerto=libre.address().port;libre.close();await once(libre,'close');
 proceso=spawn(process.execPath,[raiz+'server.mjs'],{env:{PORT:String(puerto),ROOT_DIR:raiz,SALA_PASSWORD:clave},stdio:['ignore','pipe','inherit']});
 await once(proceso.stdout,'data');
});
after(()=>proceso.kill());
// http.request envía la ruta tal cual; fetch la normalizaría antes.
function pedir(path,{method='GET',headers={},body}={}){return new Promise((ok,mal)=>{
 const r=http.request({host:'127.0.0.1',port:puerto,path,method,headers},res=>{let t='';res.setEncoding('utf8');res.on('data',d=>t+=d);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,texto:t}))});
 r.on('error',mal);r.end(body);
})}

test('sin cookie, ninguna escritura de la ruta abre la sala',async()=>{
 for(const ruta of ['/sala','/sala/','/sala/sala.js','/%73ala/sala.js','/sala%2Fsala.js','/%2fsala','/%2fsala/','/%2fsala/index.html','/%2fsala/sala.js','/%2F%2Fsala/','/%2Fsala%2Fcli/nucleo.py','/notas%2F..%2Fsala/sala.js','/x/../sala/sala.js']){
  const r=await pedir(ruta);
  assert.equal(r.status,401,ruta);assert.equal(r.headers['cache-control'],'no-store',ruta);assert.equal(r.headers['x-robots-tag'],'noindex, nofollow',ruta);
 }
 // `//sala/` se lee como host y ruta `/`: responde la portada, nunca la sala.
 assert.doesNotMatch((await pedir('//sala/')).texto,/Sala de redacción/);
});
test('con la contraseña la sala abre y sigue sin guardarse en caché',async()=>{
 const body='password='+clave,entrada=await pedir('/sala/_acceso',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Content-Length':body.length},body});
 assert.equal(entrada.status,303);const cookie=entrada.headers['set-cookie'][0].split(';')[0];
 for(const ruta of ['/sala/','/sala/sala.js','/%2fsala/sala.js']){
  const r=await pedir(ruta,{headers:{cookie}});assert.equal(r.status,200,ruta);assert.equal(r.headers['cache-control'],'no-store',ruta);
 }
 assert.equal((await pedir('/sala/',{headers:{cookie:cookie.slice(0,-1)+'x'}})).status,401);
});
test('el sitio público responde sin contraseña',async()=>{
 for(const ruta of ['/','/en/','/notas/','/styles.css'])assert.equal((await pedir(ruta)).status,200,ruta);
 for(const ruta of ['/no-existe','/.git/config','/%2e%2e/%2e%2e/etc/passwd'])assert.equal((await pedir(ruta)).status,404,ruta);
 assert.equal((await pedir('/%2Fnotas')).headers.location,'/notas/');
});
test('los alias redirigen al dominio canónico y conservan la ruta',async()=>{
 for(const host of ['www.nucleo-ia.cl','web-production-fa22a038.up.railway.app']){
  const r=await pedir('/notas/?a=1',{headers:{host}});assert.equal(r.status,301);assert.equal(r.headers.location,'https://nucleo-ia.cl/notas/?a=1');
 }
 // El healthcheck de Railway llega con este host y exige un 2xx.
 assert.equal((await pedir('/',{headers:{host:'healthcheck.railway.app'}})).status,200);
});
test('radar.nucleo-ia.cl abre la sala con contraseña y no duplica el sitio',async()=>{
 const headers={host:'radar.nucleo-ia.cl'},ir=ruta=>pedir(ruta,{headers});
 assert.equal((await ir('/')).headers.location,'/sala/');
 for(const ruta of ['/sala/','/%2Fsala/sala.js'])assert.equal((await ir(ruta)).status,401,ruta);
 assert.equal((await ir('/assets/logo.svg')).status,200);
 // Redirigida, el navegador bloquearía sus tipografías por venir de otro dominio.
 assert.equal((await ir('/base.css')).headers.location,undefined);
 const r=await ir('/notas/?a=1');assert.equal(r.status,302);assert.equal(r.headers.location,'https://nucleo-ia.cl/notas/?a=1');
});
test('CSS y JS se revalidan en minutos y con ETag',async()=>{
 for(const ruta of ['/styles.css?v=5','/app.js']){
  const r=await pedir(ruta);assert.equal(r.headers['cache-control'],'public, max-age=300',ruta);
  assert.equal((await pedir(ruta,{headers:{'if-none-match':r.headers.etag}})).status,304,ruta);
 }
});
test('cambiar X-Forwarded-For no evita el límite de intentos',async()=>{
 const intento=i=>pedir('/sala/_acceso',{method:'POST',headers:{'x-real-ip':'203.0.113.9','x-forwarded-for':'198.51.100.'+i},body:'password=mala'});
 for(let i=0;i<10;i++)assert.equal((await intento(i)).status,401);
 assert.equal((await intento(10)).status,429);
});
test('la puerta entrega la sesión de Supabase solo con cookie y nunca la contraseña',async()=>{
 let recibido,estado=200;
 const supabase=http.createServer((q,s)=>{let b='';q.on('data',x=>b+=x).on('end',()=>{recibido={url:q.url,...JSON.parse(b)};s.writeHead(estado).end(JSON.stringify({access_token:'a',refresh_token:'r',user:{id:'u'}}))})}).listen(0,'127.0.0.1');await once(supabase,'listening');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sala-'));fs.mkdirSync(dir+'/sala');fs.writeFileSync(dir+'/sala/conexion.js',fs.readFileSync(raiz+'sala/conexion.js','utf8').replace(/https:\/\/[a-z]+\.supabase\.co(?=')/,'http://127.0.0.1:'+supabase.address().port));
 const libre=net.createServer().listen(0,'127.0.0.1');await once(libre,'listening');const port=libre.address().port;libre.close();await once(libre,'close');
 const p=spawn(process.execPath,[raiz+'server.mjs'],{env:{PORT:String(port),ROOT_DIR:dir,SALA_PASSWORD:clave},stdio:['ignore','pipe','ignore']});await once(p.stdout,'data');
 try{
  const base=`http://127.0.0.1:${port}/sala/`,sesion=headers=>fetch(base+'_sesion',{method:'POST',headers});
  assert.equal((await sesion({})).status,401);assert.equal(recibido,undefined);
  const cookie=(await fetch(base+'_acceso',{method:'POST',redirect:'manual',body:new URLSearchParams({password:clave})})).headers.get('set-cookie').split(';')[0];
  const r=await sesion({cookie});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{access_token:'a',refresh_token:'r'});
  assert.deepEqual(recibido,{url:'/auth/v1/token?grant_type=password',email:'sala@nucleo-ia.cl',password:clave});
  estado=400;const mal=await sesion({cookie});assert.equal(mal.status,502);assert.deepEqual(await mal.json(),{});
 }finally{p.kill();supabase.close();fs.rmSync(dir,{recursive:true})}
});

test('sin almacenamiento configurado no se confirman inscripciones',async()=>{
 const r=await pedir('/api/webinars');
 assert.deepEqual(JSON.parse(r.texto),{disponible:false});
 assert.equal((await pedir('/api/webinars',{method:'POST'})).status,503);
});

test('webinars valida consentimiento, protege la lista y evita duplicados entre idiomas',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'webinars-'));
 const libre=net.createServer().listen(0,'127.0.0.1');
 await once(libre,'listening');
 const port=libre.address().port;
 libre.close();
 await once(libre,'close');
 const p=spawn(process.execPath,[raiz+'server.mjs'],{
  env:{PORT:String(port),ROOT_DIR:raiz,BIND_ADDRESS:'127.0.0.1',WEBINARS_DIR:dir},
  stdio:['ignore','pipe','inherit']
 });
 t.after(()=>{p.kill();fs.rmSync(dir,{recursive:true})});
 await once(p.stdout,'data');
 const url='http://127.0.0.1:'+port+'/api/webinars';
 const post=(campos={},headers={})=>fetch(url,{
  method:'POST',headers:{'content-type':'application/json',...headers},
  body:JSON.stringify({email:' Persona@example.org ',consentimiento:true,idioma:'es',...campos})
 });
 assert.deepEqual(await (await fetch(url)).json(),{disponible:true});
 assert.equal((await post({consentimiento:false})).status,400);
 assert.equal((await post({consentimiento:'true'})).status,400);
 assert.equal((await post({email:'sin-correo'})).status,400);
 assert.equal((await post({idioma:'otro'})).status,400);
 assert.equal((await post({}, {'content-type':'text/plain'})).status,415);
 assert.equal((await post({email:'x'.repeat(3000)})).status,413);
 for(const datos of [{},{email:'persona@example.org',idioma:'en'}]){
  const respuesta=await post(datos);
  assert.equal(respuesta.status,200);
  assert.equal(respuesta.headers.get('cache-control'),'no-store');
  assert.deepEqual(await respuesta.json(),{inscrito:true});
 }
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(path.join(dir,'webinars.sqlite'),{readOnly:true});
 const rows=db.prepare('SELECT * FROM inscripciones').all();
 db.close();
 assert.equal(rows.length,1);
 assert.equal(rows[0].email,'persona@example.org');
 assert.equal(rows[0].idioma,'es');
 assert.equal(rows[0].consentimiento,'webinars-v1');
 assert.ok(rows[0].registrado_utc);
 assert.deepEqual(await (await fetch(url)).json(),{disponible:true});
 assert.equal((await fetch(new URL('/webinars.sqlite',url))).status,404);
 for(let i=0;i<3;i++) await post();
 assert.equal((await post()).status,429);
});
