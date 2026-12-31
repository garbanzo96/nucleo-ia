const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');

// Solo las hebras ejecutoras cargan JSDOM; cuando se reparte entre workers, el hilo principal evita el costo de importarlo.
let sharedDom=null,spineTemplates=null,runSala=null,domDirty=false;
const trackedListeners=[],activeTimeouts=new Set(),activeIntervals=new Set();
let origSetTimeout=null,origClearTimeout=null,origSetInterval=null,origClearInterval=null;

function trackTarget(t){
 const add=t.addEventListener.bind(t),rem=t.removeEventListener.bind(t);
 t.addEventListener=(type,fn,opts)=>{trackedListeners.push([rem,type,fn,opts]);return add(type,fn,opts)};
}

function restoreAttrs(el,attrs,attrMap){
 for(const a of [...el.attributes])if(!attrMap.has(a.name))el.removeAttribute(a.name);
 for(const [k,v] of attrs)if(el.getAttribute(k)!==v)el.setAttribute(k,v);
}

// Mantiene montado el <iframe> real (#vista-nota) y su cadena de 6 contenedores estáticos para evitar
// que JSDOM cree y destruya 29 contextos Window/VM anidados al reinsertar el iframe en cada prueba;
// todos los demás subárboles hermanos se clonan limpios desde plantillas antes de cada prueba.
function buildSpineReset(d){
 const iframe=d.getElementById('vista-nota');
 const spine=new Set();
 for(let n=iframe;n&&n!==d.documentElement;n=n.parentElement){spine.add(n);trackTarget(n)}
 const niveles=[];
 for(let anc=d.body;anc&&anc!==iframe;){
  let next=null;
  const before=[],after=[];
  for(const child of anc.childNodes){
   if(spine.has(child)){next=child;continue}
   (next?after:before).push(child.cloneNode(true));
  }
  const attrs=[...anc.attributes].map(a=>[a.name,a.value]);
  niveles.push({el:anc,keep:next,before,after,attrs,attrMap:new Map(attrs)});
  anc=next;
 }
 const iframeAttrs=[...iframe.attributes].map(a=>[a.name,a.value]);
 const iframeAttrMap=new Map(iframeAttrs);
 return ()=>{
  for(const {el,keep,before,after,attrs,attrMap} of niveles){
   while(el.firstChild&&el.firstChild!==keep)el.firstChild.remove();
   while(el.lastChild&&el.lastChild!==keep)el.lastChild.remove();
   for(const n of before)el.insertBefore(n.cloneNode(true),keep);
   for(const n of after)el.appendChild(n.cloneNode(true));
   restoreAttrs(el,attrs,attrMap);
  }
  restoreAttrs(iframe,iframeAttrs,iframeAttrMap);
 };
}

function ensureDom(){
 if(sharedDom)return sharedDom;
 const {JSDOM}=require('jsdom');
 const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),source=fs.readFileSync(path.join(root,'sala.js'),'utf8');
 const dom=new JSDOM(html,{url:'https://test.local/sala/',runScripts:'outside-only'}),w=dom.window,d=w.document;
 w.structuredClone=structuredClone;
 Object.defineProperty(w,'crypto',{value:webcrypto,configurable:true});
 spineTemplates=buildSpineReset(d);
 trackTarget(d);
 trackTarget(w);
 origSetTimeout=w.setTimeout.bind(w);origClearTimeout=w.clearTimeout.bind(w);
 origSetInterval=w.setInterval.bind(w);origClearInterval=w.clearInterval.bind(w);
 w.setTimeout=(fn,ms,...a)=>{const id=origSetTimeout(()=>{activeTimeouts.delete(id);fn(...a)},ms);activeTimeouts.add(id);return id};
 w.clearTimeout=id=>{activeTimeouts.delete(id);return origClearTimeout(id)};
 w.setInterval=(fn,ms,...a)=>{const id=origSetInterval(fn,ms,...a);activeIntervals.add(id);return id};
 w.clearInterval=id=>{activeIntervals.delete(id);return origClearInterval(id)};
 runSala=vm.runInContext(
  '(function(){\n'+source+'\nwindow.__test={setDb(x){db=x;usuario="Ana";config=[{clave:"formatos",valor:["paper en simple"]}];renderConfig([])},setPost(x){post=x;dirty=true;current=0;fillEditor();syncControls()},getPost(){return post},load:refresh,recuperar:recuperarBorrador,entrar:entrarDirecto,setConectar(f){conectar=f}};fotoNota=async()=>post.nota.foto?"ZmFrZQ==":undefined;\n})',
  dom.getInternalVMContext(),
  {filename:'sala.js'}
 );
 sharedDom=dom;
 domDirty=false;
 return dom;
}

function resetDom(){
 if(!sharedDom)return;
 for(const id of activeTimeouts)origClearTimeout(id);activeTimeouts.clear();
 for(const id of activeIntervals)origClearInterval(id);activeIntervals.clear();
 while(trackedListeners.length){const [rem,t,l,o]=trackedListeners.pop();rem(t,l,o)}
}

function closeDom(){
 if(!sharedDom)return;
 resetDom();
 sharedDom.window.close();
 sharedDom=null;
 domDirty=false;
}

function setup(){
 const dom=ensureDom(),w=dom.window;
 resetDom();
 if(domDirty)spineTemplates();
 domDirty=true;
 w.localStorage.clear();w.sessionStorage.clear();
 delete w.fetch;delete w.SALA_CONEXION;delete w.__test;
 w.ResizeObserver=class{observe(){}};w.scrollTo=()=>{};w.confirm=()=>true;w.URL.createObjectURL=()=>'blob:test';w.URL.revokeObjectURL=()=>{};w.HTMLImageElement.prototype.decode=async()=>{};w.sessionStorage.setItem('nucleo-sala-clave-ia','sk-ant-api03-'+'x'.repeat(40));
 const calls=[],uploads=[],files=new Map(),rows={candidatos:[],papers:[],trabajos:[],prompts:[{id:1,agente:'redactar',version:1,activa:true,contenido:'Original'}],config:[{clave:'cuenta_instagram',valor:'@nucleo'},{clave:'formatos',valor:['paper en simple']}],fuentes:[],posts:[]};
 const db={functions:{async invoke(name,{body,headers}){calls.push({name,body,headers});if(name==='guardar_post'){serverPost={...body,id:'11111111-1111-4111-8111-111111111111',revision:body.id?body.revision+1:1,estado:'borrador',aprobacion:null,imagenes_aprobadas:null};rows.posts=[serverPost];return {data:{id:serverPost.id,revision:serverPost.revision,estado:'borrador'}}}if(name==='aprobar_post'&&body.solo_vista)return {data:{html:'<link href="../../styles.css"><img src="./foto.jpg?v=1">',avisos:['Lámina 3: Hay una cifra que no aparece en la fuente (300)']}};if(name==='aprobar_post'){serverPost={...serverPost,estado:'aprobado',aprobacion:{cuenta_instagram:'@nucleo'},imagenes_aprobadas:[body.foto].filter(Boolean).map((_,i)=>({path:`aprobaciones/${serverPost.id}/${i}.jpg`,sha256:'0'.repeat(64)}))};rows.posts=[serverPost];return {data:{id:serverPost.id,revision:1,estado:'aprobado'}}}if(name==='redactar'&&body.pieza==='nota')return {data:{nota:{titulo:'Título nuevo',bajada:'Bajada',cuerpo:'Texto',fuentes:[{titulo:'Estudio',detalle:'arXiv',url:body.fuente_primaria}]},alertas:['Revisar 300']}};if(name==='redactar')return {data:{borrador:{laminas:[{titulo:'Nuevo',cuerpo:'texto',fuente:'arXiv',alt:'Descripción'}],descripcion:'Texto',ganchos:[{tipo:'hallazgo contraintuitivo',texto:'Una idea inesperada'},{tipo:'pregunta filosófica directa',texto:'Una pregunta'}],sugerencia_imagen:{mostrar:'Una persona leyendo',busqueda:'lectura',prompt_ia:'Openverse'}},advertencia:'Revisa la fuente.'}};if(name==='reescribir')return {data:{contenido:{titulo:'Reescrito',cuerpo:'texto',fuente:'arXiv',alt:'Descripción'},advertencia:'Revisa la fuente.'}};if(name==='expandir')return {data:{referencias:[{titulo:'<script>Referencia</script>',anio:2025,autores:['Investigadora'],doi:'10.1234/test',citas:3}],citas:[{titulo:'Trabajo posterior',anio:2026,autores:[],doi:null,citas:1}]}};if(name==='publicar_web')return {error:{context:{clone:()=>({json:async()=>({error:'La publicación web está desactivada'})})}}};return {data:{}}}},
 from(table){return {select(){return this},eq(){return this},in(){return this},order(){return this},limit(){return this},single:async()=>({data:table==='config'?rows.config[0]:serverPost,error:null}),then(ok,fail){return Promise.resolve({data:rows[table],error:null}).then(ok,fail)}}},rpc:async(name,body)=>{calls.push({name,body});return {data:2,error:null}},storage:{from(){return {upload:async(path,file)=>{uploads.push(path);files.set(path,file);return {error:null}},download:async(path)=>({data:files.get(path)||{arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer},error:null})}}}};
 let serverPost=null;
 runSala();w.__test.setDb(db);
 const slide={titulo:'Una idea',cuerpo:'Texto',fuente:'arXiv',alt:'Una idea'};const nota={titulo:'Título',bajada:'Bajada',cuerpo:'Texto',fuentes:[{titulo:'Estudio',detalle:'arXiv',url:'https://arxiv.org/abs/2401.12345'}],foto:true,foto_alt:'Una sala',revisor:'Ana Pérez',correccion:''};const post={nota,imagen_privada:'fondos/11111111-1111-4111-8111-111111111111.png',laminas:Array.from({length:6},()=>({...slide})),descripcion:'Descripción',formato:'paper en simple',tipo_gancho:'hallazgo contraintuitivo',credito_imagen:'Autora',fuente_primaria:'https://arxiv.org/abs/2401.12345',estado:'borrador'};w.__test.setPost(post);return {w,db,calls,rows,uploads,setServer(x){serverPost={...serverPost,...x}}};
}

const publicaBien=(w,db,calls,enLinea=()=>true)=>{const inv=db.functions.invoke;db.functions.invoke=async(n,o)=>{if(n!=='publicar_web')return inv(n,o);calls.push({name:n,body:o.body});return {data:o.body.comprobar?{estado:'publicado',en_linea:enLinea(),url:'https://nucleo-ia.cl/notas/x/'}:{estado:'publicado',url:'https://nucleo-ia.cl/notas/x/'}}}};

const CASOS=[
['Webinars: lista escapada, CSV sin fórmulas y aviso solo tras confirmar',async()=>{
 const {w,db,calls,rows}=setup(),d=w.document,$=id=>d.getElementById(id);let pregunta='',seguir=false,archivo;w.confirm=t=>{pregunta=t;return seguir};
 rows.inscripciones=[{id:'i1',email:'=1+1@x.cl',idioma:'es',creado_en:'2026-12-20T15:00:00Z',confirmado_en:null},{id:'i2',email:'<b>@x.cl',idioma:'en',creado_en:'2026-12-20T15:00:00Z',confirmado_en:'2026-12-20T15:00:00Z'}];
 rows.config=[...rows.config,{clave:'webinar',valor:{fecha:'2027-01-12T22:00:00.000Z',enlace:'https://meet.example/a'}}];
 const inv=db.functions.invoke;db.functions.invoke=async(n,o)=>{if(n!=='webinars')return inv(n,o);calls.push({name:n,body:o.body});return {data:{enviados:2,incompleto:false}}};
 await w.__test.load();
 assert.equal($('inscritos-total').textContent,'2');assert.equal($('inscritos').querySelector('b'),null);assert.match($('inscritos').textContent,/No salió/);
 assert.equal($('webinar-fecha').value,'2027-01-12T19:00');
 const pieza=id=>d.querySelector(`[data-pieza=${id}]`);assert.equal(d.querySelectorAll('.pieza').length,4);
 assert.match(pieza('convocatoria-instagram').querySelector('textarea').value,/12 de enero de 2027, 19:00, hora de Santiago\. En línea, una hora, gratis\./);
 assert.match(pieza('recordatorio-manana').querySelector('textarea').value,/^Mañana a las 19:00/);assert.match($('posts-estado').textContent,/^Publícalos/);
 $('webinar-fecha').value='';$('webinar-fecha').dispatchEvent(new w.Event('input'));assert(pieza('recordatorio-hoy').querySelector('button').disabled);
 $('webinar-fecha').value='2027-01-12T19:00';$('webinar-fecha').dispatchEvent(new w.Event('input'));
 w.Blob=class{constructor(p){archivo=p.join('')}};w.HTMLAnchorElement.prototype.click=()=>{};$('inscritos-descargar').onclick();
 assert.match(archivo,/"'=1\+1@x\.cl"/);
 const enviar=()=>{$('form-webinar').dispatchEvent(new w.Event('submit',{cancelable:true}));return new Promise(r=>setImmediate(()=>setImmediate(r)))};
 await enviar();assert.match(pregunta,/2 inscritos/);assert.equal(calls.filter(c=>c.name==='webinars').length,0);
 seguir=true;await enviar();assert.deepEqual({...calls.find(c=>c.name==='webinars').body},{op:'programar',fecha:'2027-01-12T19:00',enlace:'https://meet.example/a'});
}],
['un solo botón guarda, avisa, aprueba y publica',async()=>{
 const {w,db,calls}=setup(),d=w.document,$=id=>d.getElementById(id);let pregunta='';publicaBien(w,db,calls);w.confirm=t=>{pregunta=t;return true};
 assert(!$('publicar-web').disabled);assert.match($('faltantes').textContent,/Todo listo/);await $('publicar-web').onclick();
 assert.deepEqual(calls.filter(c=>!c.body.comprobar).map(c=>c.name),['guardar_post','aprobar_post','aprobar_post','publicar_web']);assert.match(pregunta,/cifra que no aparece en la fuente \(300\)[^]*Publicar igual/);
 const a=calls.filter(c=>c.name==='aprobar_post')[1].body;assert.equal(a.revision,1);assert.equal(a.nombre,'Ana');assert.equal(a.foto,'ZmFrZQ==');assert.equal(w.__test.getPost().estado,'publicado');
}],
['si al ver los avisos se cancela, nada se publica y el borrador queda guardado',async()=>{
 const {w,calls}=setup(),d=w.document;w.confirm=()=>false;await d.getElementById('publicar-web').onclick();
 assert.deepEqual(calls.map(c=>[c.name,c.body.solo_vista]),[['guardar_post',undefined],['aprobar_post',true]]);assert.match(d.getElementById('estado-web').textContent,/No se publicó/);assert(!d.getElementById('publicar-web').disabled);
}],
['lo que falta para publicar se dice con su paso',()=>{
 const {w}=setup(),d=w.document,$=id=>d.getElementById(id);for(const id of ['nota-bajada','nota-foto_alt','credito']){$(id).value='';$(id).dispatchEvent(new w.Event('input'))}$('nota-agregar-fuente').onclick();$('agregar').onclick();
 assert($('publicar-web').disabled);assert.match($('faltantes').textContent,/completa en la nota la bajada \(paso 2\).*cada fuente \(paso 2\).*describe la foto.*crédito de la foto \(paso 3\)/);assert.doesNotMatch($('faltantes').textContent,/lámina 2/);
}],
['la nota se genera aparte del carrusel y conserva las fuentes agregadas',async()=>{
 const {w,calls}=setup(),d=w.document,$=id=>d.getElementById(id);let pregunta='';w.confirm=t=>{pregunta=t;return true};
 $('nota-agregar-fuente').onclick();const otra=$('nota-fuentes').lastElementChild;for(const [k,v] of [['titulo','Ley'],['url','diariooficial.cl/ley.pdf']]){const e=otra.querySelector(`[data-k=${k}]`);e.value=v;e.dispatchEvent(new w.Event('input',{bubbles:true}))}
 await $('redactar-nota').onclick();assert.match(pregunta,/reemplazará/);assert.equal(calls.at(-1).body.pieza,'nota');
 const p=w.__test.getPost();assert.equal(p.nota.titulo,'Título nuevo');assert.equal(p.nota.revisor,'Ana Pérez');assert.equal(p.laminas[0].titulo,'Una idea');
 assert.deepEqual([...p.nota.fuentes].map(f=>f.url),['https://arxiv.org/abs/2401.12345','https://diariooficial.cl/ley.pdf']);assert.match($('notice').textContent,/Revisar 300/);assert.equal($('nota-titulo').value,'Título nuevo');
 $('nota-fuentes').querySelector('button').click();assert.equal(p.nota.fuentes.length,1);assert($('nota-correccion-caja').hidden);
}],
['con la contraseña de /sala/ se entra directo; si falla queda el formulario',async()=>{
 const {w,db}=setup(),d=w.document,$=id=>d.getElementById(id);let sesion;db.auth={setSession:async s=>{sesion=s;return {error:null}}};w.__test.setConectar(async()=>{});
 w.fetch=async()=>({ok:false});await w.__test.entrar();assert.equal($('login').hidden,false);assert.equal($('app').hidden,true);
 w.fetch=async(u,o)=>{assert.equal(u,'_sesion');assert.equal(o.method,'POST');return {ok:true,json:async()=>({access_token:'a',refresh_token:'r'})}};
 await w.__test.entrar();assert.equal(sesion.access_token,'a');assert.equal($('login').hidden,true);assert.equal($('app').hidden,false);
}],
['el radar muestra el total de la base y no el tope de 1.000 filas',async()=>{
 const {w,db}=setup(),d=w.document,from=db.from,filas=n=>Array.from({length:n},(_,i)=>({id:'c'+i,titulo:'Nota '+i,url:'https://a.cl/'+i,estado:'nuevo',creado_en:'2026-11-18'}));
 db.from=t=>{const q=from(t),n={candidatos:[1000,3412],historias:[1000,1207]}[t];if(n)q.then=(ok,no)=>Promise.resolve({data:filas(n[0]),count:n[1],error:null}).then(ok,no);return q};
 await w.__test.load();assert.match(d.getElementById('ver-notas').textContent,/\(3\.412\)/);assert.match(d.getElementById('ver-historias').textContent,/\(1\.207\)/);assert.match(d.getElementById('radar-recorte').textContent,/1\.000 más recientes de 3\.412/);
 d.getElementById('radar-buscar').value='nota 999';d.getElementById('radar-buscar').oninput();assert.match(d.getElementById('ver-notas').textContent,/\(1\)/);
}],
['redacción y reescritura llaman al contrato y dejan cambios pendientes',async()=>{
 const {w,calls}=setup(),d=w.document;await d.getElementById('redactar').onclick();assert.equal(calls[0].name,'redactar');assert.match(calls[0].headers['x-ia-clave'],/^sk-ant-/);assert.equal(w.__test.getPost().laminas[0].titulo,'Nuevo');
 await d.getElementById('reescribir-lamina').onclick();assert.equal(calls.at(-1).body.tipo,'lamina');assert.equal(w.__test.getPost().laminas[0].titulo,'Reescrito');
}],
['el servidor desactivado informa el error, sin marcar como publicado',async()=>{
 const {w}=setup(),d=w.document;await d.getElementById('publicar-web').onclick();assert.match(d.getElementById('notice').textContent,/desactivada/);assert.match(d.getElementById('estado-web').textContent,/desactivada/);assert.equal(w.__test.getPost().estado,'aprobado');assert(!d.getElementById('publicar-web').disabled);
}],
['restaurar prompt usa RPC y crea una versión, no sobrescribe',async()=>{const {w,calls}=setup();await w.__test.load();await w.document.getElementById('prompt-activar').onclick();const rpc=calls.find(x=>x.name==='nueva_version_prompt');assert.equal(rpc.body.texto,'Original');assert.equal(rpc.body.nombre_agente,'redactar');}],
['ganchos y sugerencia persisten al guardar y reabrir el borrador',async()=>{
 const {w,calls}=setup(),d=w.document;await d.getElementById('redactar').onclick();await d.getElementById('guardar-post').onclick();
 const payload=calls.find(x=>x.name==='guardar_post').body;assert.equal(payload.ganchos.length,2);assert.equal(payload.sugerencia_imagen.prompt_ia,'Openverse');
 d.getElementById('nuevo-post').onclick();d.getElementById('post-lista').value=payload.id||'11111111-1111-4111-8111-111111111111';d.getElementById('abrir-post').onclick();
 assert.equal(d.getElementById('ganchos').options.length,3);assert.equal(d.getElementById('idea-prompt_ia').value,'Openverse');
}],
['editar sugerencia y guardar aumenta revisión',async()=>{
 const {w}=setup(),d=w.document;await d.getElementById('redactar').onclick();await d.getElementById('guardar-post').onclick();
 d.getElementById('idea-busqueda').value='biblioteca';d.getElementById('idea-busqueda').dispatchEvent(new w.Event('input'));assert.match(d.getElementById('estado-post').textContent,/sin guardar/);
 await d.getElementById('guardar-post').onclick();assert.equal(w.__test.getPost().revision,2);assert.equal(w.__test.getPost().sugerencia_imagen.busqueda,'biblioteca');assert.match(d.getElementById('buscar-google').href,/tbm=isch&q=biblioteca/);
}],
['guardar y reabrir conserva imagen privada, encuadre y oscurecimiento',async()=>{
 const {File}=require('node:buffer'),{w,calls,uploads}=setup(),d=w.document;
 w.__test.setPost({...w.__test.getPost(),imagen_privada:null});
 const file=new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'fondo.png',{type:'image/png'});
 Object.defineProperty(d.getElementById('imagen'),'files',{value:[file],configurable:true});
 await d.getElementById('imagen').onchange();
 d.getElementById('encuadre').value='32';d.getElementById('encuadre').dispatchEvent(new w.Event('input'));
 d.getElementById('oscurecer').value='44';d.getElementById('oscurecer').dispatchEvent(new w.Event('input'));
 await d.getElementById('guardar-post').onclick();
 const saved=calls.find(x=>x.name==='guardar_post').body;
 assert.equal(uploads.length,1);assert.equal(saved.laminas[0].imagen,uploads[0]);assert.equal(saved.laminas[0].recorte.x,32);assert.equal(saved.laminas[0].recorte.sombra,44);
 assert.equal(saved.laminas[1].recorte,undefined);assert.notEqual(saved.encuadre,32);
 d.getElementById('nuevo-post').onclick();d.getElementById('post-lista').value=saved.id||'11111111-1111-4111-8111-111111111111';
 await d.getElementById('abrir-post').onclick();
 assert.equal(d.getElementById('encuadre').value,'32');assert.equal(d.getElementById('oscurecer').value,'44');
 assert.match(d.querySelector('.slide-photo').style.backgroundImage,/blob:test/);
}],
['el diseño editorial cubre todo el carrusel, destaca la cifra y se guarda',async()=>{
 const {w,calls}=setup(),d=w.document,$=id=>d.getElementById(id),post=w.__test.getPost(),prev=$('preview').dataset;
 const elegir=v=>{$('diseno').value=v;$('diseno').onchange()};
 post.imagen_privada=null;elegir('editorial');
 assert.equal(prev.diseno,'editorial');assert.equal(prev.foto,undefined);assert.equal($('vista-avance').querySelectorAll('i').length,post.laminas.length);
 $('agregar').click();assert.equal(w.__test.getPost().laminas[1].diseno,'editorial');
 const lamina=w.__test.getPost().laminas[1],cifra=t=>{Object.assign(lamina,{tipo:'dato',titulo:t});elegir('editorial');assert.equal($('vista-titulo').textContent,t);return $('vista-titulo').querySelector('.cifra')?.textContent};
 for(const [t,c] of [['Alcanzó a menos del 10 %','10 %'],['En 2026 hubo 1.200 millones de usuarios','1.200 millones'],['Costó $2026,5','$2026,5'],['Un 3,5% <b>más</b>','3,5%'],['GPT-4 en 2026',undefined],['Mide 10 milímetros','10']])assert.equal(cifra(t),c,t);
 $('guardar-post').click();await new Promise(r=>w.setTimeout(r,30));
 const enviado=calls.find(c=>c.name==='guardar_post').body;assert(enviado.laminas.every(l=>l.diseno==='editorial'));
 elegir('');assert.equal(prev.diseno,undefined);assert(w.__test.getPost().laminas.every(l=>!l.diseno));
}],
['guardar encuadre conserva la sexta lámina nítida y permite recuperar el recorte tras reabrir',async()=>{
 const {File}=require('node:buffer'),{w,calls,uploads}=setup(),d=w.document,$=id=>d.getElementById(id);
 w.__test.setPost({...w.__test.getPost(),imagen_privada:null});
 const fotos=['una','otra'].map(nombre=>new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],nombre+'.png',{type:'image/png'}));
 Object.defineProperty($('imagen'),'files',{value:fotos,configurable:true});
 await $('imagen').onchange();
 $('marcar-todas').click();$('aplicar-foto').click();
 $('tira').children[5].click();
 assert.equal($('preview').dataset.foto,'interior');
 assert.equal($('preview').dataset.mitad,'der');
 assert.match($('vista-fuente').textContent,/arXiv/);
 const cambiar=(id,v)=>{$(id).value=v;$(id).oninput()};
 cambiar('zoom',230);cambiar('encuadre',21);cambiar('vertical',42);cambiar('oscurecer',35);
 const recorte={zoom:230,x:21,y:42,sombra:35};
 await $('guardar-encuadre').onclick();
 const enviado=calls.find(x=>x.name==='guardar_post').body;
 assert.equal(uploads.length,1);assert.equal(enviado.imagen_privada,uploads[0]);
 assert.deepEqual({...enviado.laminas[5].recorte},recorte);
 assert.equal(enviado.laminas[4].recorte,undefined);
 assert.equal($('estado-post').textContent,'Borrador guardado');
 $('foto-usadas').children[1].click();assert.equal($('zoom').value,'100');
 $('foto-usadas').children[0].click();assert.equal($('zoom').value,'230');
 $('nuevo-post').click();$('post-lista').value=enviado.id;await $('abrir-post').onclick();
 $('tira').children[5].click();
 assert.deepEqual({...w.__test.getPost().laminas[5].recorte},recorte);
 assert.equal($('recuperar-encuadre').hidden,true);
 cambiar('zoom',300);assert.equal($('recuperar-encuadre').hidden,false);
 $('recuperar-encuadre').click();
 assert.deepEqual({...w.__test.getPost().laminas[5].recorte},recorte);
 assert.equal($('recuperar-encuadre').hidden,true);
 assert.equal($('preview').dataset.foto,'interior');
}],
['un archivo inválido no reemplaza la imagen ni se envía a Storage',async()=>{
 const {File}=require('node:buffer'),{w,uploads}=setup(),d=w.document;
 const file=new File([new Uint8Array(16)],'falso.png',{type:'image/png'});
 Object.defineProperty(d.getElementById('imagen'),'files',{value:[file],configurable:true});
 await d.getElementById('imagen').onchange();assert.match(d.getElementById('notice').textContent,/contenido no corresponde/);
 await d.getElementById('guardar-post').onclick();assert.equal(uploads.length,0);
}],
['expandir muestra referencias y citas de forma segura',async()=>{
 const {w,rows,calls}=setup(),d=w.document;rows.papers=[{id:'papera',titulo:'Paper',doi:'10.1234/test',abstract:'Resumen',ficha_basada_en_abstract:true,hallazgo:'no consta',pregunta:'¿Sirve?',citas:{pregunta:'¿Sirve?'},texto_fuente:'resumen'}];
 await w.__test.load();const box=d.getElementById('resultados-biblioteca'),button=box.querySelector('[data-expandir]');assert(button);
 assert.match(box.querySelector('details').textContent,/Pregunta¿Sirve\?/);assert.match(box.querySelector('details').textContent,/Hallazgono consta/);assert.match(box.textContent,/Ficha desde resumen/);
 await box.onclick({target:button});const call=calls.find(x=>x.name==='expandir');assert.equal(call.body.identificador,'10.1234/test');
 assert.match(box.textContent,/Referencia/);assert.match(box.textContent,/Trabajo posterior/);assert.equal(box.querySelector('script'),null);
}],
['no permite guardar ni publicar mientras valida una imagen nueva',async()=>{
 const {File}=require('node:buffer'),{w,calls}=setup(),d=w.document;let release;
 w.HTMLImageElement.prototype.decode=()=>new Promise(resolve=>{release=resolve});
 const file=new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'fondo.png',{type:'image/png'});
 Object.defineProperty(d.getElementById('imagen'),'files',{value:[file],configurable:true});
 const pending=d.getElementById('imagen').onchange();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(d.getElementById('guardar-post').disabled,true);await d.getElementById('guardar-post').onclick();
 assert.equal(calls.some(c=>c.name==='guardar_post'),false);assert(d.getElementById('publicar-web').disabled);
 release();await pending;assert.equal(d.getElementById('guardar-post').disabled,false);
}],
['sin clave propia se usa la IA de la sala; la clave solo viaja a funciones con IA',async()=>{
 const {w,calls}=setup(),d=w.document;await d.getElementById('guardar-post').onclick();assert.equal(calls.at(-1).headers?.['x-ia-clave'],undefined);
 d.getElementById('borrar-clave').onclick();assert.match(d.getElementById('estado-clave').textContent,/IA del Núcleo/);
 w.__test.setPost({...w.__test.getPost(),laminas:[{titulo:'',cuerpo:'',fuente:'',alt:''}]});await d.getElementById('redactar').onclick();
 const r=calls.filter(x=>x.name==='redactar').at(-1);assert.ok(r);assert.equal(r.headers['x-ia-clave'],undefined);
 assert.equal(d.getElementById('evaluar'),null);
}],
['las historias del radar muestran cobertura; guardadas siguen en el radar y desde la biblioteca se redactan con su contexto',async()=>{
 const {w,calls,rows}=setup(),d=w.document;
 rows.historias=[
  {id:'h1',titulo:'La UE multa a una empresa por su IA',resumen:'Según la UE…',angulo:'Qué cambia',gancho:'La primera multa',formato:'paper en simple',tipo_gancho:'cifra concreta',estado:'guardado',puntaje:8,cobertura:3,fuente_url:'https://prensa.cl/nota',fuente_primaria:null,notas:[{medio:'A',titulo:'t1',url:'https://a.cl/1'},{medio:'B',titulo:'t2',url:'https://b.cl/2'},{medio:'C',titulo:'t3',url:'https://c.cl/3'}]},
  {id:'h2',titulo:'Otra historia',estado:'nuevo',puntaje:5,cobertura:1,fuente_url:'https://x.cl',notas:[]},
  {id:'h3',titulo:'Descartada',estado:'descartado',puntaje:9,cobertura:1,fuente_url:'https://y.cl',notas:[]}];
 await w.__test.load();
 d.getElementById('ver-historias').click();
 const radar=d.getElementById('candidatos').textContent;
 assert.match(radar,/3 medios/);assert.match(radar,/Guardada/);assert.doesNotMatch(radar,/Descartada/);
 assert.ok(radar.indexOf('La UE multa')<radar.indexOf('Otra historia'));
 assert.match(d.getElementById('resultados-biblioteca').textContent,/La UE multa/);
 d.getElementById('resultados-biblioteca').querySelector('button[data-accion="usar"]').click();
 await new Promise(r=>setTimeout(r,0));
 const r=calls.filter(x=>x.name==='redactar').at(-1);
 assert.equal(r.body.fuente_primaria,'https://prensa.cl/nota');assert.equal(r.body.tema.angulo,'Qué cambia');assert.equal(r.body.tipo_gancho,'cifra concreta');
}],
['la vista de todas las notas muestra lo recolectado en español y las notas guardadas vuelven a la biblioteca',async()=>{
 const {w,calls,rows}=setup(),d=w.document;
 rows.candidatos=[{id:'c1',titulo:'AI models cost more in Spanish',titulo_es:'Los modelos de IA cuestan más en español',resumen:'r',url:'https://a.cl/1',estado:'guardado',creado_en:'2026-11-18'},{id:'c2',titulo:'Otra',url:'https://b.cl/2',estado:'nuevo',creado_en:'2026-11-17'},{id:'c3',titulo:'Descartada',url:'https://c.cl/3',estado:'descartado'}];
 await w.__test.load();
 const radar=d.getElementById('candidatos').textContent;
 assert.match(radar,/Los modelos de IA cuestan más en español/);assert.match(radar,/AI models cost more/);assert.doesNotMatch(radar,/Descartada/);
 assert.match(d.getElementById('ver-notas').textContent,/\(2\)/);
 d.getElementById('radar-buscar').value='otra';d.getElementById('radar-buscar').dispatchEvent(new w.Event('input'));
 assert.doesNotMatch(d.getElementById('candidatos').textContent,/cuestan/);
 assert.match(d.getElementById('resultados-biblioteca').textContent,/cuestan más en español/);
 d.getElementById('resultados-biblioteca').querySelector('button[data-c="c1"][data-accion="usar"]').click();
 await new Promise(r=>setTimeout(r,0));
 assert.equal(calls.filter(x=>x.name==='redactar').at(-1).body.fuente_primaria,'https://a.cl/1');
}],
['pegar una imagen en el editor la usa como fondo',async()=>{
 const {w}=setup(),d=w.document;d.getElementById('editor').hidden=false;
 const archivo=new w.File([new Uint8Array([0xff,0xd8,0xff])],'pegada.jpg',{type:'image/jpeg'});
 const ev=new w.Event('paste',{bubbles:true,cancelable:true});ev.clipboardData={items:[{kind:'file',getAsFile:()=>archivo}]};
 d.body.dispatchEvent(ev);
 assert.ok(ev.defaultPrevented);assert.match(d.getElementById('notice').textContent,/Imagen pegada/);
 const texto=new w.Event('paste',{bubbles:true,cancelable:true});texto.clipboardData={items:[{kind:'string',getAsFile:()=>null}]};
 d.body.dispatchEvent(texto);assert.ok(!texto.defaultPrevented);
}],
['si una tabla falla, el resto de la sala carga igual y se avisa cuál',async()=>{
 const {w,db,rows}=setup(),d=w.document,from=db.from;rows.historias=[];
 rows.candidatos=[{id:'c1',titulo:'Nota viva',url:'https://a.cl',estado:'nuevo',creado_en:'2026-11-18'}];
 db.from=t=>t==='papers'?{select(){return this},order(){return this},then(ok){return Promise.resolve({data:null,error:{message:'timeout'}}).then(ok)}}:from(t);
 await w.__test.load();assert.match(d.getElementById('candidatos').textContent,/Nota viva/);assert.match(d.getElementById('notice').textContent,/papers/);
}],
['al reabrir un borrador se carga su nota y guardarlo no la borra',async()=>{
 const {w,db,calls}=setup(),d=w.document,from=db.from;await d.getElementById('guardar-post').onclick();
 // Como la base real: solo entrega las columnas pedidas.
 db.from=t=>{const q=from(t);if(t!=='posts')return q;let cols;const orden=q.then.bind(q);return Object.assign(q,{select(c){cols=c.split(',');return this},then(ok,fail){return orden(r=>({...r,data:r.data.map(p=>Object.fromEntries(cols.filter(c=>c in p).map(c=>[c,p[c]])))})).then(ok,fail)}})};
 await w.__test.load();d.getElementById('post-lista').value='11111111-1111-4111-8111-111111111111';await d.getElementById('abrir-post').onclick();
 assert.equal(d.getElementById('nota-titulo').value,'Título');assert.equal(d.querySelectorAll('#nota-fuentes [data-i]').length,1);
 await d.getElementById('guardar-post').onclick();assert.equal(calls.filter(c=>c.name==='guardar_post').at(-1).body.nota.cuerpo,'Texto');
}],
['un borrador sin guardar vuelve al entrar y se limpia al guardar',async()=>{
 const {w}=setup(),d=w.document;d.getElementById('titulo').value='Texto a medias';d.getElementById('titulo').dispatchEvent(new w.Event('input'));
 assert.match(w.localStorage.getItem('nucleo-sala-respaldo'),/Texto a medias/);
 const respaldo=w.localStorage.getItem('nucleo-sala-respaldo');
 await d.getElementById('guardar-post').onclick();assert.equal(w.localStorage.getItem('nucleo-sala-respaldo'),null);
 d.getElementById('nuevo-post').onclick();w.localStorage.setItem('nucleo-sala-respaldo',respaldo);
 await w.__test.recuperar();assert.equal(w.__test.getPost().laminas[0].titulo,'Texto a medias');assert.match(d.getElementById('notice').textContent,/Recuperé/);
}],
['mientras se redacta no parte otro borrador y sin fuente no se llama al servidor',async()=>{
 const {w,db,calls,rows}=setup(),d=w.document;let soltar;const inv=db.functions.invoke;
 rows.candidatos=[{id:'c1',titulo:'Uno',url:'https://a.cl/1',estado:'nuevo',creado_en:'2026-11-18'}];rows.historias=[];await w.__test.load();
 w.__test.setPost({...w.__test.getPost(),laminas:[{titulo:'',cuerpo:'',fuente:'',alt:''}],fuente_primaria:''});
 await d.getElementById('redactar').onclick();assert.equal(calls.filter(c=>c.name==='redactar').length,0);assert.match(d.getElementById('notice').textContent,/enlace de la fuente/);
 db.functions.invoke=async(n,o)=>{if(n==='redactar')await new Promise(r=>{soltar=r});return inv(n,o)};
 const b=()=>d.querySelector('button[data-c="c1"][data-accion="usar"]').click();b();await new Promise(r=>setTimeout(r,0));b();await new Promise(r=>setTimeout(r,0));
 assert.match(d.getElementById('notice').textContent,/en proceso/);soltar();await new Promise(r=>setTimeout(r,5));assert.equal(calls.filter(c=>c.name==='redactar').length,1);
}],
['los errores del servidor se explican: sesión vencida, demora y causa propia',async()=>{
 const {w,db}=setup(),d=w.document,caso=async(status,body)=>{db.functions.invoke=async()=>({error:{context:{status,clone:()=>({json:async()=>body})}}});await d.getElementById('guardar-post').onclick();return d.getElementById('notice').textContent};
 assert.match(await caso(401,{}),/sesión terminó/);assert.match(await caso(403,{error:'Sin acceso'}),/sesión terminó/);assert.match(await caso(504,{}),/tardó demasiado/);assert.match(await caso(422,{error:'Otra persona guardó'}),/Otra persona guardó/);
}],
['recargar el radar no cierra las notas abiertas y el almacenamiento dañado no impide abrir',async()=>{
 const {w,rows}=setup(),d=w.document;rows.historias=[];rows.candidatos=[{id:'c1',titulo:'Uno',url:'https://a.cl/1',estado:'nuevo',creado_en:'2026-11-18'}];
 await w.__test.load();d.querySelector('[data-fila="c1"]').open=true;await w.__test.load();assert(d.querySelector('[data-fila="c1"]').open);
 w.localStorage.setItem('nucleo-sala-respaldo','{roto');await w.__test.recuperar();
}],
['reescribir conserva el tipo de lámina y no se pasa de 10 láminas',async()=>{
 const {w}=setup(),d=w.document;w.__test.getPost().laminas[0].tipo='dato';await d.getElementById('reescribir-lamina').onclick();assert.equal(w.__test.getPost().laminas[0].tipo,'dato');
 for(let i=0;i<8;i++)d.getElementById('agregar').onclick();assert.equal(w.__test.getPost().laminas.length,10);assert.match(d.getElementById('notice').textContent,/10 láminas/);
}],
['la foto general llega a todas las láminas y cada foto va a las láminas que se elijan',async()=>{
 const {File}=require('node:buffer'),{w,calls,uploads}=setup(),d=w.document,$=id=>d.getElementById(id);let n=0;w.URL.createObjectURL=()=>'blob:'+(++n);
 w.__test.setPost({...w.__test.getPost(),imagen_privada:null});
 const pegar=async(cantidad=1)=>{
  const files=Array.from({length:cantidad},()=>new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'f.png',{type:'image/png'}));
  Object.defineProperty($('imagen'),'files',{value:files,configurable:true});
  await $('imagen').onchange();
 };
 const ir=i=>$('tira').children[i].click();
 const mapa=()=>[...$('tira').children].map(b=>b.style.backgroundImage.match(/blob:(\d)/)?.[1]||'-').join('');
 const varias=()=>{$('varias-fotos').open=true;$('varias-fotos').ontoggle()};
 const prev=()=>$('preview').dataset;
 await pegar(2);
 assert.equal(mapa(),'1-----');
 assert.equal($('foto-usadas').children.length,2);
 ir(1);$('foto-usadas').children[1].click();
 assert.equal(mapa(),'12----');
 assert.match(d.querySelector('.slide-photo').style.backgroundImage,/blob:2/);
 ir(0);varias();$('marcar-todas').click();
 assert.equal(mapa(),'12----');
 $('aplicar-foto').click();assert.equal(mapa(),'111111');
 for(let i=0;i<6;i++){ir(i);assert.match(d.querySelector('.slide-photo').style.backgroundImage,/blob:1/);assert.ok(prev().foto)}
 assert.equal($('siguiente').hidden,true);assert.equal($('anterior').hidden,false);
 ir(3);$('foto-usadas').children[1].click();assert.equal(mapa(),'111211');
 $('encuadre').value='10';$('encuadre').dispatchEvent(new w.Event('input'));
 ir(2);assert.equal(prev().mitad,undefined);assert.equal(w.__test.getPost().laminas[2].recorte,undefined);assert.equal($('zoom').value,'140');ir(0);assert.equal(prev().mitad,'izq');
 await $('guardar-post').onclick();const saved=calls.find(x=>x.name==='guardar_post').body;
 assert.equal(uploads.length,2);assert.deepEqual([saved.imagen_privada,saved.laminas[3].imagen],uploads);assert.equal(saved.laminas[3].recorte.x,10);assert.equal(saved.laminas[2].imagen,undefined);
 await $('guardar-post').onclick();assert.equal(uploads.length,2);
 // De aquí en adelante: foto nueva desde la lámina 5; seguidas, se reparten mitad y mitad.
 ir(4);await pegar();assert.equal(mapa(),'111231');varias();$('marcar-adelante').click();$('aplicar-foto').click();assert.equal(mapa(),'111233');assert.equal(prev().mitad,'izq');ir(5);assert.equal(prev().mitad,'der');
 $('encuadre').value='80';$('encuadre').dispatchEvent(new w.Event('input'));assert.equal(w.__test.getPost().laminas[5].recorte.x,80);
 assert.equal(w.__test.getPost().laminas[4].recorte,undefined);assert.equal(prev().mitad,undefined);
 // Aplicar la foto de la lámina 4 a las láminas 2 y 5 no mueve la selección.
 ir(3);varias();assert.ok($('aplicar-foto').disabled);
 const opciones=$('destinos-foto').querySelectorAll('input');
 opciones[1].click();opciones[4].click();$('aplicar-foto').click();
 assert.equal($('contador').textContent,'4 / 6');assert.equal(mapa(),'121223');
 assert.equal(w.__test.getPost().laminas[1].recorte,undefined);
 assert.equal(w.__test.getPost().laminas[3].recorte.x,10);assert.match($('notice').textContent,/láminas 2 y 5/);
 // Quitar deja la lámina sin foto, y la general se puede volver a poner.
 ir(2);$('quitar-imagen').onclick();assert.equal(mapa(),'12-223');assert.equal(prev().foto,undefined);$('foto-usadas').children[0].onclick();assert.equal(mapa(),'121223');assert.equal(w.__test.getPost().laminas[2].imagen,undefined);
 varias();$('marcar-todas').click();ir(5);assert.equal($('varias-fotos').open,false);
 varias();$('marcar-todas').click();$('aplicar-foto').click();assert.equal(mapa(),'333333');assert.ok(w.__test.getPost().laminas.every(l=>!l.imagen));
}],
['cada recorte se mueve con su lámina y se puede restablecer sin tocar la copia',async()=>{
 const {File}=require('node:buffer'),{w}=setup(),d=w.document,$=id=>d.getElementById(id),laminas=()=>w.__test.getPost().laminas;
 w.__test.setPost({...w.__test.getPost(),imagen_privada:null});
 Object.defineProperty($('imagen'),'files',{value:[new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'f.png',{type:'image/png'})],configurable:true});
 await $('imagen').onchange();
 $('marcar-todas').click();$('aplicar-foto').click();
 for(const [k,v] of [['zoom',200],['encuadre',40],['vertical',25],['oscurecer',60]]){$(k).value=v;$(k).oninput()}
 const original={...laminas()[0].recorte};
 assert.deepEqual(original,{zoom:200,x:40,y:25,sombra:60});
 $('duplicar').click();
 const marco=$('preview-wrap');
 marco.setPointerCapture=()=>{};marco.getBoundingClientRect=()=>({width:270});
 marco.onpointerdown({button:0,pointerId:1,clientX:100,clientY:100});
 marco.onpointermove({pointerId:1,clientX:60,clientY:60});
 marco.onlostpointercapture();
 assert.ok(laminas()[1].recorte.x>40 && laminas()[1].recorte.y>25);
 assert.deepEqual({...laminas()[0].recorte},original);
 const copia={...laminas()[1].recorte};
 const ev={dataTransfer:{setData(){}},preventDefault(){}};
 $('tira').children[1].ondragstart(ev);$('tira').children[3].ondrop(ev);
 assert.deepEqual({...laminas()[3].recorte},copia);
 $('restablecer').click();assert.deepEqual({...laminas()[3].recorte},{zoom:100,x:50,y:50,sombra:20});
 $('automatico').click();assert.equal(laminas()[3].recorte,undefined);
 $('tira').children[0].click();assert.equal($('zoom').value,'200');
 assert.equal($('vertical').value,'25');
 $('quitar-imagen').click();assert.equal(laminas()[0].recorte,undefined);assert.equal(laminas()[0].sin_foto,true);
 $('foto-usadas').children[0].ondragstart(ev);$('tira').children[0].ondrop(ev);
 assert.equal(laminas()[0].sin_foto,undefined);
}],
['si una función antigua descarta los recortes sigue pendiente el guardado',async()=>{
 const {w,db,rows}=setup(),d=w.document,$=id=>d.getElementById(id);
 const recorte={x:35,y:25,zoom:180,sombra:10};
 w.__test.getPost().laminas[0].recorte=recorte;
 const inv=db.functions.invoke;
 db.functions.invoke=async(n,o)=>{
  const respuesta=await inv(n,o);
  if(n==='guardar_post'){
   rows.posts=structuredClone(rows.posts);
   delete rows.posts[0].laminas[0].recorte;
  }
  return respuesta;
 };
 await $('guardar-post').onclick();
 assert.match($('notice').textContent,/omitió los recortes/);
 assert.match($('estado-post').textContent,/sin guardar/);
 assert.deepEqual(JSON.parse(w.localStorage.getItem('nucleo-sala-respaldo')).post.laminas[0].recorte,recorte);
 db.functions.invoke=inv;
 await $('guardar-post').onclick();
 assert.equal($('estado-post').textContent,'Borrador guardado');
 assert.equal(w.localStorage.getItem('nucleo-sala-respaldo'),null);
}],
['el radar retoma el avance al cargar y vuelve a mostrarse tras una tarea del editor',async()=>{
 const {w,rows}=setup(),d=w.document,$=id=>d.getElementById(id);
 rows.trabajos=[{id:'radar',tipo:'noticias',estado:'en_curso',creado_en:new Date().toISOString(),detalle:'Paso 2 de 4 · Traduciendo notas'}];
 await w.__test.load();
 assert.equal($('lanzar').disabled,true);
 const barra=$('progreso').querySelector('progress');
 assert.equal(barra.max,4);assert.equal(barra.value,1);
 assert.match($('tarea').textContent,/Traduciendo notas/);
 const pendiente=$('guardar-post').onclick();
 assert.match($('tarea').textContent,/Guardando/);
 await pendiente;
 assert.match($('tarea').textContent,/Traduciendo notas/);
 assert.equal(barra.value,1);
}],
['el avance distingue una espera de IA de una subida y se cierra incluso si falla',async()=>{
 const {File}=require('node:buffer'),{w,db}=setup(),d=w.document,$=id=>d.getElementById(id);
 const barra=$('progreso').querySelector('progress');
 let liberar;
 db.functions.invoke=()=>new Promise(r=>{liberar=r});
 const espera=$('redactar').onclick();
 assert.equal($('progreso').hidden,false);assert.match($('tarea').textContent,/carrusel/);
 assert.equal(barra.hasAttribute('value'),false);
 liberar({error:{}});await espera;assert.equal($('progreso').hidden,true);
 Object.defineProperty($('imagen'),'files',{value:[new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'f.png',{type:'image/png'})],configurable:true});
 await $('imagen').onchange();
 db.storage.from=()=>({upload:()=>new Promise(r=>{liberar=r})});
 const subida=$('guardar-post').onclick();
 assert.equal(barra.hasAttribute('value'),true);assert.equal(barra.max,1);assert.match($('tarea').textContent,/1 de 1/);
 liberar({error:{message:'sin conexión'}});await subida;
 assert.equal($('progreso').hidden,true);assert.equal($('guardar-post').disabled,false);
}],
['las flechas del contador recorren láminas completas sin reordenar ni editar el borrador',async()=>{
 const {w}=setup(),d=w.document,$=id=>d.getElementById(id);
 const laminas=['gancho','dato','pregunta'].map((tipo,i)=>({
  tipo,titulo:'Título '+i,cuerpo:'Texto '+i,fuente:'Fuente '+i,alt:'Descripción '+i,
  recorte:{zoom:120+i*10,x:i*20,y:50,sombra:20}
 }));
 w.__test.setPost({...w.__test.getPost(),laminas});
 await $('guardar-post').onclick();
 const antes=JSON.stringify(w.__test.getPost());
 function comprobar(i){
  const l=laminas[i];
  assert.equal($('contador').textContent,(i+1)+' / 3');
  assert.equal($('vista-titulo').textContent,l.titulo);
  assert.equal($('vista-cuerpo').textContent,l.cuerpo);
  assert.equal($('preview').dataset.tipo,l.tipo);
  assert.equal(d.querySelector('.slide-photo').style.backgroundPosition,l.recorte.x+'% 50%');
  for(const k of ['titulo','cuerpo','fuente','alt'])assert.equal($(k).value,l[k]);
  assert.equal($('tira').children[i].getAttribute('aria-pressed'),'true');
  assert.equal($('mover-izq').disabled,i===0);
  assert.equal($('mover-der').disabled,i===2);
  assert.equal($('estado-post').textContent,'Borrador guardado');
  assert.equal(JSON.stringify(w.__test.getPost()),antes);
 }
 comprobar(0);
 $('mover-der').click();comprobar(1);
 $('mover-der').click();comprobar(2);
 $('mover-izq').click();comprobar(1);
 $('mover-izq').click();comprobar(0);
 $('posicion-lamina').value='2';$('posicion-lamina').onchange();
 assert.equal(w.__test.getPost().laminas[2].titulo,'Título 0');
 assert.equal($('contador').textContent,'3 / 3');
 assert.equal($('estado-post').textContent,'Cambios sin guardar');
}],
['las flechas del teclado cambian de lámina salvo al escribir',()=>{
 const {w}=setup(),d=w.document;d.getElementById('app').hidden=false;d.getElementById('editor').hidden=false;const tecla=(el,key)=>el.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
 tecla(d.body,'ArrowRight');assert.equal(d.getElementById('contador').textContent,'2 / 6');tecla(d.getElementById('titulo'),'ArrowRight');assert.equal(d.getElementById('contador').textContent,'2 / 6');tecla(d.body,'ArrowLeft');assert.equal(d.getElementById('contador').textContent,'1 / 6');
}],
['el respaldo local no guarda referencias a fotos que no se subieron',async()=>{
 const {File}=require('node:buffer'),{w}=setup(),d=w.document;
 w.__test.setPost({...w.__test.getPost(),imagen_privada:null});
 Object.defineProperty(d.getElementById('imagen'),'files',{value:[new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],'f.png',{type:'image/png'})],configurable:true});
 await d.getElementById('imagen').onchange();assert.ok(w.__test.getPost().laminas[0].imagen);
 const r=()=>JSON.parse(w.localStorage.getItem('nucleo-sala-respaldo')).post;assert.equal(r().laminas[0].imagen,undefined);
 await d.getElementById('guardar-post').onclick();d.getElementById('credito').oninput();assert.match(r().laminas[0].imagen,/^fondos/);
}],
['una nota publicada se corrige con el mismo botón y el sitio se comprueba',async()=>{
 const {w,db,calls}=setup(),d=w.document,$=id=>d.getElementById(id);let enLinea=true;publicaBien(w,db,calls,()=>enLinea);
 await $('ver-nota').onclick();assert.equal($('vista-nota').hidden,false);assert.match($('vista-nota').srcdoc,/"\.\.\/styles\.css".*data:image\/jpeg;base64,ZmFrZQ==/);assert.equal(w.__test.getPost().estado,'borrador');
 await $('publicar-web').onclick();await new Promise(r=>setTimeout(r,0));
 assert.match($('estado-web').textContent,/ya está visible/);assert.match($('estado-web').querySelector('a').href,/nucleo-ia\.cl\/notas\/x\/\?v=1$/);assert($('publicar-web').disabled);assert($('guardar-post').disabled);
 $('titulo').value='Título corregido';$('titulo').dispatchEvent(new w.Event('input'));
 assert($('vista-nota').hidden);assert.match($('estado-post').textContent,/Corrección/);assert.match($('estado-web').textContent,/sigue en el sitio/);assert(!$('publicar-web').disabled);assert.match($('publicar-web').textContent,/corrección/);
 await $('publicar-web').onclick();await new Promise(r=>setTimeout(r,0));assert.equal(w.__test.getPost().revision,2);assert.equal(w.__test.getPost().estado,'publicado');
 enLinea=false;await $('comprobar-web').onclick();assert.match($('estado-web').textContent,/todavía no muestra/);
}],
['una publicación a medias se ve en la lista y comprobar la cierra según lo que haya en GitHub',async()=>{
 const {w,db,rows,setServer}=setup(),d=w.document,$=id=>d.getElementById(id),inv=db.functions.invoke;let estado='aprobado';
 db.functions.invoke=async(n,o)=>{if(n!=='publicar_web')return inv(n,o);if(!o.body.comprobar){rows.posts=[{...rows.posts[0],estado:'publicando'}];return {error:{context:{status:503,clone:()=>({json:async()=>({error:'No se sabe'})})}}}}rows.posts=[{...rows.posts[0],estado}];return {data:{estado,en_linea:estado==='publicado',url:'https://nucleo-ia.cl/notas/x/'}}};
 await $('publicar-web').onclick();assert.match($('notice').textContent,/No se sabe/);assert.match($('post-lista').textContent,/publicando/);assert.match($('estado-web').textContent,/a medias/);assert($('publicar-web').disabled);assert($('guardar-post').disabled);
 await $('comprobar-web').onclick();assert.equal(w.__test.getPost().estado,'aprobado');assert(!$('publicar-web').disabled);
 await $('publicar-web').onclick();estado='publicado';await $('comprobar-web').onclick();assert.equal(w.__test.getPost().estado,'publicado');assert.match($('estado-web').textContent,/ya está visible/);
}],
];

if(!isMainThread){
 (async()=>{
  const {indices}=workerData;
  try{
   for(const i of indices){
    try{
     await CASOS[i][1]();
     parentPort.postMessage({i,ok:true});
    }catch(err){
     parentPort.postMessage({i,ok:false,name:err?.name,message:err?.message||String(err),stack:err?.stack,code:err?.code});
    }finally{
     resetDom();
    }
   }
  }finally{
   closeDom();
  }
 })();
}else{
 const reqWorkers=Number(process.env.INTERFAZ_WORKERS);
 const cpus=os.availableParallelism?.()||os.cpus().length;
 const defaultWorkers=cpus>=4?2:1;
 const numWorkers=Number.isInteger(reqWorkers)&&reqWorkers>=1?Math.min(reqWorkers,CASOS.length):defaultWorkers;

 if(numWorkers<=1){
  after(closeDom);
  for(const [nombre,fn] of CASOS){
   test(nombre,async()=>{try{await fn()}finally{resetDom()}});
  }
 }else{
  const shards=Array.from({length:numWorkers},()=>[]);
  // Reparto equilibrado (LPT): los dos casos con más DOM (radar de 1.000 filas y flujo completo de fotos) van a hebras distintas.
  const pesados=[24,4];
  const orden=[...pesados.filter(i=>i<CASOS.length),...CASOS.map((_,i)=>i).filter(i=>!pesados.includes(i))];
  orden.forEach((idx,pos)=>shards[pos%numWorkers].push(idx));
  const resolvers=new Array(CASOS.length);
  const resultados=CASOS.map((_,i)=>{const p=new Promise((ok,mal)=>{resolvers[i]={ok,mal}});p.catch(()=>{});return p});
  // El hilo principal ejecuta el shard 0 mientras los (numWorkers - 1) workers ejecutan los restantes en paralelo.
  const workers=shards.slice(1).map(indices=>{
   const wk=new Worker(__filename,{workerData:{indices}});
   const pendientes=new Set(indices);
   wk.on('message',msg=>{
    pendientes.delete(msg.i);
    if(msg.ok)resolvers[msg.i].ok();
    else{
     const e=new Error(msg.message);
     if(msg.name)e.name=msg.name;
     if(msg.code)e.code=msg.code;
     if(msg.stack)e.stack=msg.stack;
     resolvers[msg.i].mal(e);
    }
   });
   const fallarPendientes=err=>{for(const i of pendientes)resolvers[i].mal(err);pendientes.clear()};
   wk.on('error',fallarPendientes);
   wk.on('exit',code=>{if(pendientes.size)fallarPendientes(new Error(`Worker interfaz terminó inesperadamente (código ${code})`))});
   return wk;
  });
  setImmediate(async()=>{
   try{
    for(const i of shards[0]){
     try{
      await CASOS[i][1]();
      resolvers[i].ok();
     }catch(err){
      resolvers[i].mal(err);
     }finally{
      resetDom();
     }
    }
   }finally{
    closeDom();
   }
  });
  after(async()=>{closeDom();await Promise.all(workers.map(wk=>wk.terminate()))});
  for(let i=0;i<CASOS.length;i++){
   test(CASOS[i][0],{concurrency:true},()=>resultados[i]);
  }
 }
}
