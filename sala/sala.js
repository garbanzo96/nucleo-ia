const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = s => { try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
let db, usuario='', candidatos=[], historias=[], temaActual=null, papers=[], prompts=[], config=[], posts=[], inscritos=[], post, current=0, candidateId=null;
// Fotos del borrador abierto: ruta privada → {url, vertical, file pendiente de subir}. La general va en post.imagen_privada; la propia, en lamina.imagen.
const fotos=new Map();
let imageSelection=0, imageValidation=false;
let dirty=true, busy=false, avisoWeb=''; // avisoWeb: avance o error de la publicación, junto al botón
const blankSlide = () => ({tipo:'contexto',titulo:'', cuerpo:'', fuente:'', alt:''});
// Cada tipo de lámina tiene su rótulo y su diseño (ver sala.css, .slide[data-tipo]).
const ROTULOS={gancho:'NÚCLEO IA',hecho:'QUÉ PASÓ',contexto:'CONTEXTO',dato:'EL DATO',cita:'LA CITA',implicancias:'QUÉ IMPLICA',reflexion:'PARA PENSAR',limites:'LO QUE NO SABEMOS',pregunta:'TU OPINIÓN'};
// La primera cifra del título, sin confundir un año con el dato.
const CIFRA=/(^|[\s(¿¡])((?!(?:19|20)\d\d(?!\d|[.,]\d))\$?\d+(?:[.,]\d+)*(?:\s?%|\s(?:mil millones|millones|mil)(?=[\s.,;:?!)]|$))?)/;
const blankNota = () => ({titulo:'',bajada:'',cuerpo:'',fuentes:[],foto:false,foto_alt:'',revisor:'',correccion:''});
const blankPost = () => ({nota:blankNota(),laminas:[blankSlide()],descripcion:'',formato:'noticia explicada',tipo_gancho:'hallazgo contraintuitivo',credito_imagen:'',imagen_privada:null,encuadre:50,oscurecimiento:20,checklist:{},estado:'borrador'});
post=blankPost();
// Cada operación cierra solo su propio indicador. Si coincide con el radar,
// al terminar vuelve a verse la tarea que seguía en segundo plano.
const tareas = new Set();
let reloj, tareaEditor;
function mostrarProgreso() {
  const tarea = [...tareas].at(-1);
  $('progreso').hidden = !tarea;
  clearInterval(reloj);
  if (!tarea) return;
  const barra = $('progreso').querySelector('progress');
  if ($('tarea').textContent !== tarea.texto) $('tarea').textContent = tarea.texto;
  if (tarea.total) {
    barra.max = tarea.total;
    barra.value = tarea.hechas;
  } else barra.removeAttribute('value');
  const contar = () => {
    const s = Math.floor((Date.now() - tarea.inicio) / 1000);
    $('tiempo').textContent = Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  };
  contar();
  reloj = setInterval(contar,1000);
}
function iniciarTarea(texto, inicio=Date.now()) {
  const tarea = {
    inicio, texto,
    paso(texto, hechas, total) {
      Object.assign(tarea,{texto, hechas, total});
      mostrarProgreso();
    },
    terminar() { tareas.delete(tarea); mostrarProgreso() }
  };
  tareas.add(tarea);
  mostrarProgreso();
  return tarea;
}
async function conProgreso(texto, ejecutar) {
  const tarea = iniciarTarea(texto);
  try { return await ejecutar() }
  finally { tarea.terminar() }
}
let avisoTemporal;
function notify(text, temporal=false) {
  clearTimeout(avisoTemporal);
  avisoTemporal=null;
  $('notice').textContent=text;
  if(temporal)avisoTemporal=setTimeout(()=>notify(''),3200);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')notify('')});
$('notice').onclick=()=>notify('');
// El almacenamiento del navegador puede estar bloqueado o dañado: nunca debe impedir que la sala abra.
const guardado={leer(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}},poner(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}}};
function tab(name){
 document.querySelectorAll('.page').forEach(e=>e.hidden=e.id!==name);
 for(const b of document.querySelectorAll('nav button')){
  const activa=b.dataset.tab===name;
  b.classList.toggle('active',activa);
  b.setAttribute('aria-current',activa?'page':'false');
 }
 window.scrollTo(0,0);
 if(name==='editor'){updatePreview();marcarPaso()}
}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.tab)));
const pasos = [...document.querySelectorAll('.pasos a')];
function marcarPaso(){
  if($('editor').hidden)return;
  const limite = Math.max(215,window.innerHeight*.35);
  const final = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const actual = final ? pasos.at(-1) : pasos.filter(a=>$(a.hash.slice(1)).getBoundingClientRect().top<=limite).at(-1)||pasos[0];
  for(const a of pasos){
    if(a===actual)a.setAttribute('aria-current','step');
    else a.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll',marcarPaso,{passive:true});
const form=$('login-form'), stored=guardado.leer('nucleo-sala-conexion')||{};
// conexion.js trae la URL, la clave pública y el correo de la sala: así los miembros solo escriben la contraseña.
const fijo=window.SALA_CONEXION||{};
for(const k of ['url','anon','email']) form.elements[k].value=fijo[k]||stored[k]||'';
if(fijo.url&&fijo.anon&&fijo.email) form.querySelector('details').hidden=true; else if(!stored.url) form.querySelector('details').open=true;
async function conectar(values){const u=new URL(values.url); if(u.protocol!=='https:' || !u.hostname.endsWith('.supabase.co') || u.username || u.password || u.port || u.pathname !== '/') throw Error('Usa la URL HTTPS del proyecto en supabase.co, sin ruta.');
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm'); db=createClient(values.url,values.anon);}
async function abrirSala(){usuario=stored.nombre||'Equipo Núcleo IA';$('usuario').textContent=stored.nombre||'';$('entrando').hidden=$('login').hidden=true;$('app').hidden=false;await conProgreso('Cargando la sala…',async()=>{await refresh();await recuperarBorrador()})}
form.addEventListener('submit',async e=>{e.preventDefault(); $('login-error').textContent=''; const values=Object.fromEntries(new FormData(form));
 try{await conectar(values); const {error}=await db.auth.signInWithPassword({email:values.email,password:values.password}); if(error) throw error;
 guardado.poner('nucleo-sala-conexion',{...stored,url:values.url,anon:values.anon,email:values.email}); form.elements.password.value='';
 }catch(err){$('login-error').textContent='No se pudo entrar: '+(/invalid login/i.test(err.message)?'la contraseña no es correcta':/fetch|network|import/i.test(err.message)?'no hay conexión con la sala':err.message)+'.';return}
 await abrirSala();
});
// Quien ya pasó la contraseña de /sala/ entra directo con la sesión que entrega server.mjs. Si no se puede, queda el formulario.
async function entrarDirecto(){
 try{const r=await fetch('_sesion',{method:'POST'});if(!r.ok)throw Error();const sesion=await r.json();await conectar(fijo);const {error}=await db.auth.setSession(sesion);if(error)throw error}
 catch{$('entrando').hidden=true;$('login').hidden=false;return}
 await abrirSala()}
// scope local: el usuario es compartido y cerrar todas las sesiones sacaría al resto del equipo.
$('salir').onclick=async()=>{if(db) await db.auth.signOut({scope:'local'}); await fetch('_salir',{method:'POST'}).catch(()=>{}); location.reload();};
// Solo las columnas que se muestran: los vectores de búsqueda pesan ~9 KB por fila y hacían caer la carga completa.
// La base entrega hasta 1.000 filas: primero lo guardado y luego lo más nuevo. El total real viene aparte (count).
const totales={},miles=n=>n.toLocaleString('es-CL',{useGrouping:'always'});
const RADAR=['candidatos','historias','trabajos'],COLUMNAS={
 candidatos:q=>q.select('id,titulo,titulo_es,resumen,resumen_es,url,fuente_id,fuente_primaria,historia_id,puntaje,estado,creado_en',{count:'exact'}).in('estado',['nuevo','guardado']).order('estado').order('creado_en',{ascending:false}),
 historias:q=>q.select('*',{count:'exact'}).in('estado',['nuevo','guardado']).order('estado').order('creado_en',{ascending:false}),
 papers:q=>q.select('id,doi,titulo,autores,venue,anio,abstract,url_abierta,url,pregunta,metodo,n,hallazgo,limites,citas,texto_fuente,ficha_basada_en_abstract,creado_en').order('creado_en',{ascending:false}),
 posts:q=>q.select('id,candidato_id,nota,formato,tipo_gancho,laminas,descripcion,sugerencia_imagen,credito_imagen,checklist,estado,aprobado_por,aprobado_en,url_web,fuente_primaria,revision,aprobacion,imagenes_aprobadas,imagen_privada,encuadre,oscurecimiento,ganchos,creado_en,publicado_en').order('creado_en',{ascending:false}),
 inscripciones:q=>q.select('id,email,idioma,creado_en,confirmado_en',{count:'exact'}).order('creado_en',{ascending:false}),
 trabajos:q=>q.select('*').order('creado_en',{ascending:false}).limit(10)};
async function query(table){const {data,error,count}=await (COLUMNAS[table]||(q=>q.select('*')))(db.from(table)); if(error) throw error; totales[table]=count; return data||[];}
// Cada tabla se carga por separado: si una falla, el resto de la sala sigue funcionando.
async function cargar(tablas){const r=await Promise.allSettled(tablas.map(query)),fallas=tablas.filter((_,k)=>r[k].status==='rejected');
 if(fallas.length)notify(`No se pudo cargar: ${fallas.join(', ')}. ${fallas.length===tablas.length?'Revisa tu conexión o entra de nuevo.':'El resto de la sala funciona.'}`);
 return Object.fromEntries(tablas.map((t,k)=>[t,r[k].status==='fulfilled'?r[k].value:null]));}
function usarRadar(d){
 if(!$('lanzar').disabled){
  const reciente=d.trabajos?.find(j=>j.id && ['pendiente','en_curso'].includes(j.estado) &&
    Date.now()-Date.parse(j.creado_en)<40*60000);
  if(reciente){
   $('lanzar').disabled=true;
   const inicio=Math.min(Date.now(),Date.parse(reciente.creado_en));
   const tarea=iniciarTarea('Investigando fuentes…',inicio);
   avanceRadar(tarea,reciente);
   seguirTrabajo(reciente.id,tarea);
  }
 }
 if(d.candidatos)candidatos=d.candidatos;if(d.historias)historias=d.historias;renderRadar(d.trabajos);renderLibrary()}
async function refreshRadar(){usarRadar(await cargar(RADAR))}
async function refresh(){const d=await cargar([...RADAR,'papers','prompts','config','fuentes','posts','inscripciones']);
 if(d.papers)papers=d.papers;if(d.prompts)prompts=d.prompts;if(d.config)config=d.config;if(d.posts)posts=d.posts;if(d.inscripciones)inscritos=d.inscripciones;renderWebinars();renderConfig(d.fuentes||[]);usarRadar(d);renderPosts();syncControls();}
// El radar tiene dos vistas: todas las notas recolectadas (todo lo que circula) e historias (notas del mismo
// hecho agrupadas por la mesa de edición, con ficha en español). Nada se esconde: se filtra.
const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch{return ''}};
let vistaRadar='notas',mostrarNotas=150,medios={};
const NOMBRES_CATEGORIA={regulacion:'Regulación',etica:'Ética y sociedad',evidencia:'Evidencia y uso',seguridad:'Seguridad y riesgos',filosofia:'Filosofía',educacion:'Educación',trabajo:'Trabajo',chile_latam:'Chile y América Latina',curiosidad:'Curiosidades',tecnica:'Técnica'};
function botones(atr,id,estado){return `<div class="actions"><button data-accion="usar" ${atr}="${esc(id)}" class="primary">Hacer borrador</button>${estado==='guardado'?`<button data-accion="quitar" ${atr}="${esc(id)}">Quitar de la biblioteca</button>`:`<button data-accion="guardar" ${atr}="${esc(id)}">Guardar</button>`}<button data-accion="descartar" ${atr}="${esc(id)}" class="quiet">Descartar</button></div>`}
// Radar compacto: una línea por nota (título y medio); al apretarla se despliegan reseña, enlaces y botones.
function cardHistoria(h){const url=safeUrl(h.fuente_url),notas=Array.isArray(h.notas)?h.notas:[],cat=NOMBRES_CATEGORIA[h.categoria]||h.categoria||'';return `<details class="fila" data-fila="${esc(h.id)}"><summary><span class="fila-titulo">${esc(h.titulo)}${h.estado==='guardado'?' <span class="etiqueta">Guardada</span>':''}</span><span class="fila-meta">${h.puntaje!=null?`<b>${esc(h.puntaje)}</b> · `:''}${esc(h.cobertura||1)} ${h.cobertura>1?'medios':'medio'}${cat?' · '+esc(cat):''}</span></summary><div class="fila-cuerpo">
${h.resumen?`<p>${esc(h.resumen)}</p>`:''}${h.por_que?`<p class="angulo"><strong>Por qué importa:</strong> ${esc(h.por_que)}</p>`:''}${h.angulo?`<p class="angulo"><strong>Ángulo:</strong> ${esc(h.angulo)}</p>`:''}${h.gancho?`<p class="angulo"><strong>Gancho:</strong> ${esc(h.gancho)}</p>`:''}
<p>${url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${h.fuente_primaria?'Fuente primaria':'Fuente: '+esc(host(url))} ↗</a>`:''}</p>${notas.length>1?`<details><summary>Las ${notas.length} notas</summary><ul>${notas.map(n=>`<li><a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${esc(n.medio||host(n.url))}: ${esc(n.titulo)}</a></li>`).join('')}</ul></details>`:''}${botones('data-h',h.id,h.estado)}</div></details>`}
function cardNota(c){const url=safeUrl(c.url),primaria=safeUrl(c.fuente_primaria),titulo=c.titulo_es||c.titulo,resumen=c.resumen_es||c.resumen;return `<details class="fila" data-fila="${esc(c.id)}"><summary><span class="fila-titulo">${esc(titulo)}${c.estado==='guardado'?' <span class="etiqueta">Guardada</span>':''}</span><span class="fila-meta">${esc(medios[c.fuente_id]||host(c.url))} · ${esc(String(c.creado_en||'').slice(5,10).split('-').reverse().join('/'))}</span></summary><div class="fila-cuerpo">
${c.titulo_es&&c.titulo_es!==c.titulo?`<p class="original">${esc(c.titulo)}</p>`:''}${resumen?`<p>${esc(resumen)}</p>`:'<p class="original">Sin resumen en el feed: abre la nota.</p>'}
<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Ver nota ↗</a>${primaria?` · <a href="${esc(primaria)}" target="_blank" rel="noopener noreferrer">Fuente primaria ↗</a>`:''}</p>${botones('data-c',c.id,c.estado)}</div></details>`}
const ordenHistorias=(a,b)=>(b.puntaje??-1)-(a.puntaje??-1)||(b.cobertura||1)-(a.cobertura||1)||String(b.creado_en).localeCompare(String(a.creado_en));
const coincide=(t,...xs)=>!t||xs.some(x=>String(x||'').toLowerCase().includes(t));
function renderRadar(jobs){
 if(jobs)$('trabajos').innerHTML=jobs.sort((a,b)=>String(b.creado_en).localeCompare(String(a.creado_en))).slice(0,10).map(j=>`<div class="item"><strong>${esc(({noticias:'Noticias',academico:'Académico',ambos:'Noticias y académico'})[j.tipo]||j.tipo)}</strong><p>${esc(({pendiente:'En cola',en_curso:'En curso',completado:'Completado',error:'Error'})[j.estado]||j.estado)}${j.detalle?' · '+esc(j.detalle):''}</p><small>${esc(j.solicitado_por||'Programado')}</small></div>`).join('')||'<p class="empty">Aún no hay investigaciones registradas.</p>';
 const t=$('radar-buscar').value.trim().toLowerCase(),cat=$('radar-categoria').value;
 const hs=historias.filter(h=>['nuevo','guardado'].includes(h.estado)&&(!cat||h.categoria===cat)&&coincide(t,h.titulo,h.resumen,h.angulo,h.por_que)).sort(ordenHistorias);
 const ns=candidatos.filter(c=>['nuevo','guardado'].includes(c.estado)&&coincide(t,c.titulo,c.titulo_es,c.resumen,c.resumen_es,medios[c.fuente_id])).sort((a,b)=>String(b.creado_en).localeCompare(String(a.creado_en)));
 // Sin filtro, el total de la base; con filtro, lo encontrado entre lo cargado.
 const cuenta=(lista,tabla,filtro)=>miles(!filtro&&totales[tabla]||lista.length);
 $('ver-notas').textContent=`Todas las notas (${cuenta(ns,'candidatos',t)})`;$('ver-historias').textContent=`Historias (${cuenta(hs,'historias',t||cat)})`;
 const [tabla,cargadas]=vistaRadar==='historias'?['historias',historias]:['candidatos',candidatos],recorte=(totales[tabla]||0)>cargadas.length;$('radar-recorte').hidden=!recorte;$('radar-recorte').textContent=recorte?`Aquí ves las ${miles(cargadas.length)} más recientes de ${miles(totales[tabla])}. La búsqueda revisa solo esas.`:'';
 for(const b of document.querySelectorAll('[data-vista]'))b.classList.toggle('activa',b.dataset.vista===vistaRadar);
 $('radar-categoria').hidden=vistaRadar!=='historias';
 const abiertas=new Set([...$('candidatos').querySelectorAll('.fila[open]')].map(e=>e.dataset.fila));
 $('candidatos').innerHTML=vistaRadar==='historias'?(hs.map(cardHistoria).join('')||'<p class="empty">No hay historias con ese filtro. Aprieta Investigar.</p>')
  :(ns.slice(0,mostrarNotas).map(cardNota).join('')+(ns.length>mostrarNotas?`<button id="mas-notas" class="quiet">Ver ${Math.min(150,ns.length-mostrarNotas)} más</button>`:'')||'<p class="empty">No hay notas con ese filtro.</p>');
 for(const e of $('candidatos').querySelectorAll('.fila'))e.open=abiertas.has(e.dataset.fila);
}
for(const b of document.querySelectorAll('[data-vista]'))b.onclick=()=>{vistaRadar=b.dataset.vista;renderRadar()};
$('radar-buscar').oninput=()=>{mostrarNotas=150;renderRadar()};$('radar-categoria').onchange=()=>renderRadar();
$('radar-categoria').innerHTML='<option value="">Todos los temas</option>'+Object.entries(NOMBRES_CATEGORIA).map(([k,v])=>`<option value="${k}">${esc(v)}</option>`).join('');
// Radar y biblioteca comparten acciones: hacer borrador, guardar, quitar o descartar.
// Otras notas del mismo hecho: la sala las prueba si el sitio principal bloquea la lectura automática.
let alternas={base:'',urls:[]};
function hacerBorrador(fuente,h,otras=[]){if(busy){notify('Hay un borrador en proceso. Espera a que termine.');return}if(dirty&&conTexto()&&!confirm('Hay cambios sin guardar. ¿Hacer un borrador nuevo?'))return;candidateId=null;clearImage();post=blankPost();dirty=true;post.fuente_primaria=fuente||'';alternas={base:post.fuente_primaria,urls:otras.filter(Boolean)};
 const formatos=config.find(c=>c.clave==='formatos')?.valor||[];if(h?.formato&&formatos.includes(h.formato))post.formato=h.formato;if(h?.tipo_gancho&&[...$('gancho').options].some(o=>o.value===h.tipo_gancho))post.tipo_gancho=h.tipo_gancho;
 temaActual=h?{resumen:h.resumen||'',angulo:h.angulo||'',gancho:h.gancho||''}:null;current=0;renderHooks();fillEditor();syncControls();tab('editor');scrollTo(0,0);
 if(fuente)$('redactar').onclick();else notify('Pega el enlace de la fuente y aprieta Generar nota o Generar carrusel.')}
async function accionTema(e){if(e.target.id==='mas-notas'){mostrarNotas+=150;renderRadar();return}
 const b=e.target.closest('button[data-accion]');if(!b)return;
 if(b.dataset.accion==='paper'){const p=papers.find(x=>String(x.id)===b.dataset.id);if(p)hacerBorrador(p.doi?'https://doi.org/'+p.doi:(p.url_abierta||p.url),null);return}
 const tabla=b.dataset.h?'historias':'candidatos',item=(b.dataset.h?historias:candidatos).find(x=>x.id===(b.dataset.h||b.dataset.c));if(!item)return;
 if(b.dataset.accion==='usar'){hacerBorrador(tabla==='historias'?item.fuente_url:(item.fuente_primaria||item.url),tabla==='historias'?item:{resumen:item.resumen_es||item.resumen},tabla==='historias'?(item.notas||[]).map(n=>n.url):[item.url]);return}
 const estado=b.dataset.accion==='guardar'?'guardado':b.dataset.accion==='quitar'?'nuevo':'descartado';
 const {error}=await db.from(tabla).update({estado,decidido_por:usuario}).eq('id',item.id);
 if(error)notify('No se pudo actualizar: '+error.message);else{notify({guardado:'Guardada en la biblioteca.',nuevo:'Quitada de la biblioteca; sigue en el radar.',descartado:'Descartada.'}[estado]);await refreshRadar()}}
$('candidatos').onclick=accionTema;$('resultados-biblioteca').addEventListener('click',accionTema);
// El radar sigue trabajando aunque cambiemos de sección. Se consulta como
// máximo durante 40 minutos y se distingue el fin del seguimiento del del trabajo.
function avanceRadar(tarea,datos){
 const paso=/^Paso (\d+) de (\d+) · (.+)$/.exec(datos.detalle);
 if(paso){
  const [,actual,total,nombre]=paso;
  tarea.paso(`${nombre} · ${actual} de ${total}`,Number(actual)-1,Number(total));
 }else tarea.paso(datos.estado==='pendiente'?'Investigación en cola…':'Investigando fuentes…');
}
async function seguirTrabajo(id,tarea) {
 try {
  for(let vuelta=0;vuelta<120;vuelta++){
   await new Promise(resolve=>setTimeout(resolve,20000));
   const {data,error}=await db.from('trabajos').select('estado,detalle').eq('id',id).single();
   if(error||!data)throw Error();
   await refreshRadar();
   if(data.estado==='completado'||data.estado==='error'){
    notify(data.estado==='completado'?'Investigación lista: '+(data.detalle||'revisa los temas nuevos.'):'La investigación falló: '+(data.detalle||''));
    return;
   }
   avanceRadar(tarea,data);
  }
  notify('Terminó el seguimiento. Revisa la actividad del radar.');
 }catch{notify('Se perdió la conexión con el radar. Recarga para comprobar la investigación.')}
 finally{tarea.terminar();$('lanzar').disabled=false}
}
$('lanzar').onclick=async()=>{
 const b=$('lanzar'), tarea=iniciarTarea('Iniciando investigación…');
 b.disabled=true;
 try{
  const data=await invoke('lanzar',{tipo:$('radar-tipo').value,nombre:usuario});
  if(!data?.id)throw Error('No se recibió el identificador del trabajo.');
  tarea.paso('Investigación en cola…');
  notify('Investigar suele tardar entre 5 y 15 minutos. Puedes seguir trabajando.',true);
  await refreshRadar();
  seguirTrabajo(data.id,tarea);
 }catch(err){tarea.terminar();b.disabled=false;notify(`No se pudo lanzar la investigación: ${err.message}`)}
};
function renderLibrary(){const term=$('buscar-texto').value.trim().toLowerCase();const cs=historias.filter(h=>h.estado==='guardado'&&`${h.titulo} ${h.resumen}`.toLowerCase().includes(term));const nsg=candidatos.filter(c=>c.estado==='guardado'&&`${c.titulo} ${c.titulo_es} ${c.resumen} ${c.resumen_es}`.toLowerCase().includes(term));const ps=papers.filter(p=>`${p.titulo} ${p.abstract}`.toLowerCase().includes(term));$('resultados-biblioteca').innerHTML=[...cs.map(cardHistoria),...nsg.map(cardNota),...ps.map(p=>`<article class="item"><h3>${esc(p.titulo)}</h3><p>${esc((p.hallazgo&&p.hallazgo!=='no consta'?p.hallazgo:'')||p.abstract||'Ficha pendiente')}</p>${p.citas&&Object.keys(p.citas).length?`<details><summary>Ficha con citas</summary><dl>${[['pregunta','Pregunta'],['metodo','Método'],['n','Muestra'],['hallazgo','Hallazgo'],['limites','Límites']].map(([k,t])=>`<dt>${t}</dt><dd>${esc(p[k]||'no consta')}${p.citas[k]&&p.citas[k]!==p[k]?`<br><q>${esc(p.citas[k])}</q>`:''}</dd>`).join('')}</dl></details>`:''}<small>${p.texto_fuente?'Ficha desde '+esc(p.texto_fuente):p.ficha_basada_en_abstract?'Ficha basada en el resumen':'Ficha basada en texto completo'}${p.doi?' · DOI '+esc(p.doi):''}</small>${safeUrl(p.url_abierta||p.url)?`<p><a href="${esc(safeUrl(p.url_abierta||p.url))}" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a></p>`:''}<div class="actions"><button type="button" data-accion="paper" data-id="${esc(p.id)}" class="primary">Hacer borrador</button></div>${p.doi?`<button type="button" data-expandir="${esc(p.id)}">Expandir citas y referencias</button><div class="expansion" aria-live="polite"></div>`:''}</article>`)].join('')||'<p class="empty">No hay resultados para esta búsqueda.</p>';}
$('resultados-biblioteca').onclick=async e=>{const button=e.target.closest('button[data-expandir]');if(!button)return;const paper=papers.find(p=>String(p.id)===button.dataset.expandir),box=button.closest('article').querySelector('.expansion');if(!paper?.doi)return;button.disabled=true;box.textContent='Consultando citas y referencias…';try{const data=await conProgreso('Consultando referencias…',()=>invoke('expandir',{identificador:paper.doi}));const list=(title,items)=>`<h4>${esc(title)}</h4>`+(Array.isArray(items)&&items.length?`<ul>${items.slice(0,20).map(x=>`<li>${esc(x.titulo)}${x.anio?' · '+esc(x.anio):''}${x.autores?.length?' · '+esc(x.autores.join(', ')):''}${x.doi?' · DOI '+esc(x.doi):''} · ${esc(x.citas??0)} citas</li>`).join('')}</ul>`:'<p>Sin resultados.</p>');box.innerHTML=list('Referencias',data.referencias)+list('Trabajos que lo citan',data.citas)}catch(err){box.textContent='No se pudo expandir: '+err.message}finally{button.disabled=false}};
$('buscar-texto').oninput=renderLibrary;
$('buscar-semantica').onclick=async()=>{const q=$('buscar-texto').value.trim();if(!q){notify('Escribe una búsqueda.');return;}try{const {data,error}=await conProgreso('Buscando en la biblioteca…',()=>db.functions.invoke('buscar',{body:{consulta:q}}));if(error)throw error;$('resultados-biblioteca').innerHTML=(data.resultados||[]).map(r=>`<article class="item"><h3>${esc(r.titulo)}</h3><small>${esc(r.tipo)} · similitud ${Math.round((r.similitud||0)*100)} %</small>${safeUrl(r.url)?`<p><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a></p>`:''}</article>`).join('')||'<p class="empty">No se encontraron temas parecidos.</p>';}catch(err){notify('La búsqueda semántica no está disponible: '+err.message)}};
// Fuentes y crédito de la foto: una sola línea chica en la última lámina.
function creditos(){const f=[...new Set(post.laminas.map(l=>(l.fuente||'').trim()).filter(Boolean))],c=(post.credito_imagen||'').trim();return [f.length?'Fuente: '+f.join(' · '):'',c?'Foto: '+c:''].filter(Boolean).join(' — ')}
// Cada lámina usa su foto propia o la general (post.imagen_privada), salvo que se la hayan quitado.
const rutaDe=i=>{const l=post.laminas[i];return l.sin_foto?null:l.imagen||post.imagen_privada||null};
const fotoDe=i=>fotos.get(rutaDe(i));
const ajustesFoto=()=>post.laminas[current].imagen?post.laminas[current]:post;
// Las panorámicas se reparten de a dos, también al final del carrusel.
function composicion(i){
 const foto=fotoDe(i);
 const igual=k=>k>=0 && k<post.laminas.length && rutaDe(k)===rutaDe(i);
 let inicio=i;
 while(igual(inicio-1))inicio--;
 const pos=i-inicio,par=i-pos%2;
 const mitad=foto && !foto.vertical && igual(par+1) ? (pos%2?'der':'izq') : '';
 let antes=pos;
 if(!post.laminas[i].imagen){
  antes=0;
  for(let k=0;k<(mitad?par:i);k++)if(igual(k))antes++;
 }
 return {foto,mitad,vez:Math.floor((antes+(mitad?0:1))/2),tipoFoto:i===0?'portada':foto?'interior':''};
}
const DETALLES=[['1','50% 50%'],['1.4','30% 45%'],['1.25','75% 40%'],['1.5','55% 60%']];
// Una lámina puede usar el fondo general y tener su propio recorte.
// x e y indican el porcentaje del excedente que queda a la izquierda y arriba.
const limitar = v => Math.max(0, Math.min(100, v));
const lienzo = $('preview-wrap');
function dimensiones(foto, zoom) {
  const proporcion = foto?.ancho && foto.alto ? foto.ancho / foto.alto : 1;
  const alto = Math.max(1350, 1080 / proporcion) * zoom / 100;
  return {ancho: alto * proporcion, alto};
}
// Traducir la panorámica y el detalle automáticos al marco 4:5. Así, al
// empezar un arrastre desde media foto, la imagen sigue debajo del puntero.
function recorteDe(i) {
  const l = post.laminas[i];
  if (l.recorte) return l.recorte;
  const {foto, mitad, vez, tipoFoto} = composicion(i);
  const ajustes = l.imagen ? l : post, p = ajustes.encuadre ?? 50;
  const [escala, origen] = tipoFoto === 'interior' ? DETALLES[vez % DETALLES.length] : DETALLES[0];
  const [ox,oy] = origen.split(' ').map(parseFloat);
  const base = dimensiones(foto,100), anchoMarco = mitad ? 2160 : 1080;
  const zoom = Math.round(100 * Math.max(1, anchoMarco / base.ancho) * Number(escala));
  const d = dimensiones(foto,zoom);
  const posicion = (tam, marco, visible, o, inicio) => tam <= visible + .001 ? p :
    limitar(((tam - marco * escala) * p + marco * (escala - 1) * o + inicio * 100) / (tam - visible));
  return {zoom, x:posicion(d.ancho,anchoMarco,1080,ox,mitad==='der'?1080:0),
    y:posicion(d.alto,1350,1350,oy,0), sombra:ajustes.oscurecimiento ?? 20};
}
function fondoRecortado(foto, r) {
  const d = dimensiones(foto,r.zoom);
  return {backgroundSize:d.ancho/1080*100+'% auto',backgroundPosition:r.x+'% '+r.y+'%'};
}
function panel(id) {
  for (const b of document.querySelectorAll('.inspector [aria-controls]')) {
    const activo = b.getAttribute('aria-controls') === id;
    b.classList.toggle('activa',activo);
    b.setAttribute('aria-pressed',activo);
    $(b.getAttribute('aria-controls')).hidden = !activo;
  }
}
for (const b of document.querySelectorAll('.inspector [aria-controls]'))
  b.onclick = () => panel(b.getAttribute('aria-controls'));

// El último encuadre guardado sigue a la lámina al reordenar. Durante la
// edición se puede volver al de cada foto sin mezclar láminas que la comparten.
const encuadresGuardados = new WeakMap();
function recordarEncuadre(i) {
  const lamina = post.laminas[i], ruta = rutaDe(i);
  if (!ruta) return;
  if (!encuadresGuardados.has(lamina)) encuadresGuardados.set(lamina,new Map());
  const porFoto = encuadresGuardados.get(lamina);
  if (lamina.recorte) porFoto.set(ruta,{...lamina.recorte});
  else porFoto.delete(ruta);
}
const encuadreGuardado = () => encuadresGuardados.get(post.laminas[current])?.get(rutaDe(current));
const controlesFoto = {zoom:'zoom',encuadre:'x',vertical:'y',oscurecer:'sombra'};
function mostrarAjustes() {
  const foto = fotoDe(current), manual = !!post.laminas[current].recorte;
  $('zoom-movil').hidden = $('ajustes-foto').hidden = !foto;
  lienzo.classList.toggle('con-foto',!!foto && !busy);
  lienzo.tabIndex = foto && !busy ? 0 : -1;
  if (!foto) {
    $('guia-foto').textContent = 'Suelta una foto aquí o elige «Foto y recorte».';
    return;
  }
  const r = recorteDe(current);
  const d = dimensiones(foto,r.zoom);
  $('encuadre').disabled = busy || d.ancho < 1080.01;
  $('vertical').disabled = busy || d.alto < 1350.01;
  $('guia-foto').textContent = r.zoom===100
    ? 'Arrastra la foto. Aumenta el zoom para moverla en ambos ejes.'
    : 'Arrastra la foto o usa las flechas para encuadrar esta lámina.';
  $('zoom-rapido').value = r.zoom;
  $('valor-rapido').textContent = r.zoom+'%';
  $('automatico').hidden = !manual;
  const anterior = encuadreGuardado();
  $('recuperar-encuadre').hidden = !anterior || (manual && Object.values(controlesFoto).every(k=>anterior[k]===r[k]));
  for (const [id,k] of Object.entries(controlesFoto)) {
    $(id).value = Math.round(r[k]);
    $('valor-'+id).textContent = $(id).value+'%';
  }
}
function ajustarFoto(recorte) {
  if (busy || !fotoDe(current)) return;
  const l = post.laminas[current];
  if (recorte) l.recorte = recorte;
  else delete l.recorte;
  marcarCambio();
  updatePreview();
}
for (const [id,k] of Object.entries(controlesFoto)) {
  $(id).oninput = () => {
    const r = recorteDe(current), valor = Number($(id).value);
    if (k !== 'zoom') return ajustarFoto({...r,[k]:valor});
    // Mantener el centro del encuadre al acercar la foto.
    const d = dimensiones(fotoDe(current),r.zoom);
    const razon = valor/r.zoom;
    const centrar = (v,tam,marco) => tam*razon - marco < .01 ? 50 :
      limitar((((tam-marco)*v + marco*50)*razon - marco*50)/(tam*razon-marco));
    ajustarFoto({...r,zoom:valor,x:centrar(r.x,d.ancho,1080),y:centrar(r.y,d.alto,1350)});
  };
}
$('zoom-rapido').oninput = () => {
  $('zoom').value = $('zoom-rapido').value;
  $('zoom').oninput();
};
$('recuperar-encuadre').onclick = () => {
  const anterior = encuadreGuardado();
  if (anterior) ajustarFoto({...anterior});
};
$('restablecer').onclick = () => ajustarFoto({zoom:100,x:50,y:50,sombra:20});
$('automatico').onclick = () => ajustarFoto(null);
function desplazar(r, dx, dy) {
  const {ancho,alto} = dimensiones(fotoDe(current),r.zoom);
  const mover = (p,delta,margen) => margen < .01 ? p : limitar(p - delta*100/margen);
  return {...r,x:mover(r.x,dx,ancho-1080),y:mover(r.y,dy,alto-1350)};
}
let arrastre;
lienzo.onpointerdown = e => {
  if (busy || !fotoDe(current) || e.button !== 0 || arrastre) return;
  lienzo.setPointerCapture(e.pointerId);
  arrastre = {id:e.pointerId, x:e.clientX, y:e.clientY, inicial:recorteDe(current), lamina:post.laminas[current]};
  lienzo.classList.add('arrastrando');
};
lienzo.onpointermove = e => {
  if (!arrastre || e.pointerId !== arrastre.id || busy || arrastre.lamina !== post.laminas[current]) return;
  const k = 1080 / lienzo.getBoundingClientRect().width;
  const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
  if (!arrastre.movido && Math.hypot(dx,dy)<2) return;
  if (!arrastre.movido) {
    panel('panel-foto');
    if(avisoTemporal)notify('');
  }
  arrastre.movido = true;
  const r = desplazar(arrastre.inicial,dx*k,dy*k);
  // Al arrastrar solo cambia el fondo. El respaldo se escribe al soltar.
  arrastre.lamina.recorte = r;
  pintarFoto();
  mostrarAjustes();
};
lienzo.onlostpointercapture = () => {
  lienzo.classList.remove('arrastrando');
  if (arrastre?.movido && post.laminas.includes(arrastre.lamina)) {
    marcarCambio();
    updatePreview();
  }
  arrastre = null;
};
lienzo.onkeydown = e => {
  const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if (!delta || busy || !fotoDe(current)) return;
  e.preventDefault();
  e.stopPropagation();
  const paso = e.shiftKey ? 60 : 10;
  ajustarFoto(desplazar(recorteDe(current),delta[0]*paso,delta[1]*paso));
};
function pintarFoto() {
  const preview = $('preview'), r = post.laminas[current].recorte;
  const {foto,tipoFoto:tipo,mitad,vez} = composicion(current);
  if (tipo) preview.dataset.foto = tipo;
  else delete preview.dataset.foto;
  if (mitad && !r) preview.dataset.mitad = mitad;
  else delete preview.dataset.mitad;
  const [zoom,centro] = tipo==='interior' && !r ? DETALLES[vez%DETALLES.length] : DETALLES[0];
  const p = ajustesFoto().encuadre ?? 50;
  Object.assign(preview.querySelector('.slide-photo').style,{
    backgroundImage:foto ? `url("${foto.url}")` : '',scale:zoom,transformOrigin:centro,
    ...(r ? fondoRecortado(foto,r) : {backgroundPosition:`${p}% ${p}%`,backgroundSize:'cover'})
  });
  preview.querySelector('.slide-veil').style.background=`rgba(0,0,0,${(r?.sombra??ajustesFoto().oscurecimiento??20)/100})`;
  return tipo;
}
// Diseño editorial: cabecera, avance y la cifra del dato en grande. El resto lo resuelve sala.css.
function pintarDiseno(slide,tipo,n){
 const titulo=$('vista-titulo');titulo.textContent=slide.titulo;
 if(!slide.diseno){delete $('preview').dataset.diseno;return}
 $('preview').dataset.diseno=slide.diseno;
 // La portada siempre se marca con foto; sin una, aquí va el ojo.
 if(!fotoDe(current))delete $('preview').dataset.foto;
 const fecha=new Date(post.creado_en||Date.now()),mes=fecha.toLocaleDateString('es-CL',{month:'short'}).slice(0,3);
 $('vista-cabecera').textContent=`${post.formato} / ${mes} ${fecha.getFullYear()}`;
 $('vista-avance').replaceChildren(...Array.from({length:n},(_,i)=>{const punto=document.createElement('i');punto.classList.toggle('actual',i===current);return punto}));
 const m=tipo==='dato'&&slide.titulo.match(CIFRA);if(!m)return;
 const cifra=document.createElement('span'),inicio=m.index+m[1].length;cifra.className='cifra';cifra.textContent=m[2];
 cifra.style.fontSize=Math.min(250,Math.floor(1450/m[2].length))+'px';
 titulo.replaceChildren(slide.titulo.slice(0,inicio),cifra,slide.titulo.slice(inicio+m[2].length));
}
function updatePreview(){const slide=post.laminas[current],n=post.laminas.length; const tipo=ROTULOS[slide.tipo]?slide.tipo:(current===0?'gancho':'contexto');$('preview').dataset.tipo=tipo;
 const tipoFoto=pintarFoto();mostrarAjustes();
 $('preview').classList.toggle('sin-titulo',!slide.titulo.trim());$('preview').classList.toggle('largo',(slide.titulo+' '+slide.cuerpo).split(/\s+/).length>45);$('vista-rotulo').textContent=tipo==='gancho'?'':ROTULOS[tipo];pintarDiseno(slide,tipo,n);$('vista-cuerpo').textContent=slide.cuerpo;$('vista-fuente').textContent=current===n-1?creditos():slide.diseno?slide.fuente:'';$('vista-numero').textContent=`${String(current+1).padStart(2,'0')} / ${String(post.laminas.length).padStart(2,'0')}`;$('contador').textContent=`${current+1} / ${post.laminas.length}`;
 syncNavegacion();renderFotos(); const w=$('preview-wrap').clientWidth; $('preview-wrap').style.height=`${w*1.25}px`;$('preview').style.transform=`scale(${w/1080})`;ajustarTexto();
 // La sombra parte 300 px sobre el texto: con poco texto se ve más foto y con mucho se sigue leyendo.
 const sombra=$('preview').querySelector('.slide-bottom'),y=(partes()[0].getBoundingClientRect().top-$('preview').getBoundingClientRect().top)*1080/w;sombra.style.top=tipoFoto==='interior'&&w?Math.max(0,Math.round(y-300))+'px':'';}
// Achica el texto lo justo para que no choque con el pie; si aun así no cabe, se avisa al preparar.
function partes(){const p=$('preview');return [p.querySelector('.slide-content > div:nth-child(2)'),p.querySelector('footer'),p.querySelector('.slide-label')]}
function cabe(){const [c,f,r]=partes(),b=c.getBoundingClientRect(),pie=f.getBoundingClientRect();return b.bottom<=pie.top&&pie.bottom<=f.parentElement.getBoundingClientRect().bottom+1&&b.top>=r.getBoundingClientRect().bottom-1&&c.scrollWidth<=c.clientWidth+1}
function ajustarTexto(){
 const [c]=partes();
 $('desborde').hidden=true;
 for(const k of [1,.92,.84,.77,.7,.64]){c.style.zoom=k;if(cabe())return}
 $('desborde').hidden=false;
}
new ResizeObserver(updatePreview).observe($('preview-wrap'));
// La serifa del diseño editorial carga recién al usarla: se vuelve a medir el texto.
document.fonts?.addEventListener('loadingdone',updatePreview);
function fillEditor(){ const formatos=[...$('formato').options].map(o=>o.value);if(formatos.length&&!formatos.includes(post.formato))post.formato=formatos[0];const idea=post.sugerencia_imagen||{};for(const k of ['mostrar','busqueda','prompt_ia'])$('idea-'+k).value=idea[k]||'';enlaceGoogle(); $('fuente-primaria').value=post.fuente_primaria||'';$('credito').value=post.credito_imagen||'';const s=post.laminas[current];$('diseno').value=s.diseno||'';$('tipo-lamina').value=ROTULOS[s.tipo]?s.tipo:(current===0?'gancho':'contexto');for(const id of ['titulo','cuerpo','fuente','alt'])$(id).value=s[id]||'';for(const id of ['formato','gancho','descripcion'])$(id).value=post[({gancho:'tipo_gancho'}[id]||id)]||'';updatePreview();renderNota();}
// Nota para la web. El servidor arma la página; aquí solo se edita su texto.
const CAMPOS_NOTA=['titulo','bajada','cuerpo','foto_alt','revisor','correccion'];
function medirNota(){const n=post.nota,palabras=n.cuerpo.trim()?n.cuerpo.trim().split(/\s+/).length:0;$('nota-medidas').textContent=`Título: ${n.titulo.length} de 90 caracteres. Bajada: ${n.bajada.length} de 220. Texto: ${palabras} palabras, entre 250 y 450.`}
function renderNota(){for(const k of CAMPOS_NOTA)$('nota-'+k).value=post.nota[k];$('nota-foto').checked=post.nota.foto;medirNota();
 $('nota-fuentes').innerHTML=post.nota.fuentes.map((f,i)=>`<div role="group" aria-label="Fuente ${i+1}" data-i="${i}"><label>Título<input data-k="titulo" maxlength="400" value="${esc(f.titulo)}" placeholder="Ley 21.855, que modifica la Ley 21.719"></label><label>Autor o medio, y fecha<input data-k="detalle" maxlength="300" value="${esc(f.detalle)}" placeholder="Diario Oficial, 23 de noviembre de 2026"></label><label>Enlace<input data-k="url" type="url" maxlength="500" value="${esc(f.url)}" placeholder="https://…"></label><button type="button" class="quiet">Quitar esta fuente</button></div>`).join('')}
for(const k of CAMPOS_NOTA)$('nota-'+k).addEventListener('input',()=>{post.nota[k]=$('nota-'+k).value;medirNota();marcarCambio()});
$('nota-foto').onchange=()=>{post.nota.foto=$('nota-foto').checked;marcarCambio()};
$('nota-agregar-fuente').onclick=()=>{if(post.nota.fuentes.length>7){notify('La nota admite hasta 8 fuentes.');return}post.nota.fuentes.push({titulo:'',detalle:'',url:post.nota.fuentes.length?'':post.fuente_primaria||''});marcarCambio();renderNota();$('nota-fuentes').lastElementChild.querySelector('input').focus()};
$('nota-fuentes').addEventListener('input',e=>{const {k}=e.target.dataset;post.nota.fuentes[e.target.closest('[data-i]').dataset.i][k]=k==='url'?enlace(e.target.value):e.target.value;marcarCambio()});
$('nota-fuentes').addEventListener('click',e=>{if(e.target.tagName!=='BUTTON')return;post.nota.fuentes.splice(e.target.closest('[data-i]').dataset.i,1);marcarCambio();renderNota();$('nota-agregar-fuente').focus()});
for(const id of ['titulo','cuerpo','fuente','alt'])$(id).addEventListener('input',()=>{post.laminas[current][id]=$(id).value;marcarCambio();updatePreview();});
$('tipo-lamina').innerHTML=Object.entries(ROTULOS).map(([k,v])=>`<option value="${k}">${k==='gancho'?'Gancho':v.charAt(0)+v.slice(1).toLowerCase()}</option>`).join('');
$('tipo-lamina').onchange=()=>{post.laminas[current].tipo=$('tipo-lamina').value;marcarCambio();updatePreview()};
$('credito').oninput=()=>{post.credito_imagen=$('credito').value;marcarCambio();updatePreview()};
for(const id of ['formato','gancho','descripcion'])$(id).addEventListener('input',()=>{post[({gancho:'tipo_gancho'}[id]||id)]=$(id).value;marcarCambio();});
// Acepta enlaces pegados con espacios, sin https:// o con http://.
const enlace=s=>{s=s.trim();return !s||s.startsWith('https://')?s:'https://'+s.replace(/^http:\/\//i,'')};
$('fuente-primaria').oninput=()=>{post.fuente_primaria=enlace($('fuente-primaria').value);marcarCambio()};
for(const k of ['mostrar','busqueda','prompt_ia'])$('idea-'+k).oninput=()=>{const idea=Object.fromEntries(['mostrar','busqueda','prompt_ia'].map(x=>[x,$('idea-'+x).value]));post.sugerencia_imagen=Object.values(idea).some(x=>x.trim())?idea:null;enlaceGoogle();marcarCambio()};
function enlaceGoogle(){const q=$('idea-busqueda').value.trim();$('buscar-google').href=q?'https://www.google.com/search?tbm=isch&q='+encodeURIComponent(q):'https://www.google.com/imghp'}
$('copiar-prompt').onclick=async()=>{try{await navigator.clipboard.writeText($('idea-prompt_ia').value);notify('Prompt copiado.')}catch{notify('No se pudo copiar; selecciónalo y cópialo a mano.')}};
async function imagenValida(file){
 const tipos={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'},ext=tipos[file.type];
 if(!ext||file.size<12||file.size>8*1024*1024)throw Error('Usa una imagen JPEG, PNG o WebP de hasta 8 MB.');
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const ok=ext==='jpg'?b[0]===255&&b[1]===216&&b[2]===255:ext==='png'?[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n):String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 if(!ok)throw Error('El contenido no corresponde al formato de imagen indicado.');
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();return {url,ext,ancho:img.naturalWidth,alto:img.naturalHeight}}catch{URL.revokeObjectURL(url);throw Error('La imagen no se pudo abrir.')}
}
$('imagen').onchange=()=>usarImagenes([...$('imagen').files]);
// Una carga cambia solo la lámina de destino. Las demás fotos quedan disponibles
// en la bandeja para asignarlas sin reemplazar las láminas vecinas.
async function usarImagenes(archivos){
 if(!archivos.length)return;
 if(busy){notify('Espera a que termine la tarea en curso.');return}
 const selection=++imageSelection, destino=post.laminas[current];
 const nuevas=new Map();
 imageValidation=true;
 syncControls();
 try{
  for(const file of archivos){
   const {url,ext,ancho,alto}=await imagenValida(file);
   if(selection!==imageSelection){URL.revokeObjectURL(url);return}
   const ruta=`fondos/${crypto.randomUUID()}.${ext}`;
   nuevas.set(ruta,{url,vertical:ancho/alto<1.2,ancho,alto,file});
  }
  for(const [ruta,foto] of nuevas)fotos.set(ruta,foto);
  const [ruta,primera]=nuevas.entries().next().value;
  ponerFoto(ruta,[destino]);
  if(nuevas.size>1)notify('Se aplicó la primera foto. Puedes elegir las demás en la bandeja.',true);
  else if(primera.ancho&&primera.ancho<1200)notify(`La foto mide ${primera.ancho} px de ancho y se puede ver borrosa. Si puedes, usa una de 1.600 px o más.`,true);
 }catch(err){if(selection===imageSelection)notify(err.message)}
 finally{
  for(const [ruta,foto] of nuevas)if(!fotos.has(ruta))URL.revokeObjectURL(foto.url);
  if(selection===imageSelection){$('imagen').value='';imageValidation=false;syncControls()}
 }
}
const imagenDe=items=>[...(items||[])].map(x=>x.kind==='file'?x.getAsFile():x).find(f=>f&&/^image\/(jpeg|png|webp)$/.test(f.type));
document.addEventListener('paste',e=>{if($('editor').hidden||['INPUT','TEXTAREA'].includes(e.target.tagName)&&!['range','file','checkbox'].includes(e.target.type))return;const f=imagenDe(e.clipboardData?.items);if(f){e.preventDefault();notify('Imagen pegada.');usarImagenes([f])}});
$('zona-imagen').onclick = () => $('imagen').click();
function moverLamina(desde,hasta) {
  if (busy || imageValidation || desde===hasta || !post.laminas[desde] || !post.laminas[hasta]) return;
  const [l] = post.laminas.splice(desde,1);
  post.laminas.splice(hasta,0,l);
  cerrarDestinos();
  current=hasta;
  marcarCambio();
  fillEditor();
}
// Los identificadores internos no se aceptan desde otras ventanas ni como URL.
let arrastrado;
function origen(b,datos) {
  b.draggable=true;
  b.ondragstart=e=>{
    if(busy){e.preventDefault();return}
    arrastrado=datos;
    e.dataTransfer.effectAllowed=datos.ruta?'copy':'move';
    e.dataTransfer.setData('text/plain',b.getAttribute('aria-label'));
  };
  b.ondragend=()=>{arrastrado=null};
}
function receptor(z,indice) {
  z.ondragover=e=>{
    e.preventDefault();
    if(arrastrado?.lamina!==undefined && indice===undefined)return;
    z.classList.add('soltar');
  };
  z.ondragleave=()=>z.classList.remove('soltar');
  z.ondrop=e=>{
    e.preventDefault();
    z.classList.remove('soltar');
    const datos=arrastrado;
    arrastrado=null;
    if(busy)return;
    if(datos?.lamina!==undefined){
      if(indice!==undefined)moverLamina(datos.lamina,indice);
      return;
    }
    // Soltar sobre una miniatura o el lienzo siempre apunta a esa lámina.
    if(indice!==undefined)irA(indice);
    if(datos?.ruta && fotos.has(datos.ruta))ponerFoto(datos.ruta,[post.laminas[current]]);
    else {
      const archivos=[...(e.dataTransfer?.files||[])];
      if(archivos.length)usarImagenes(archivos);
      else notify('Suelta una imagen JPG, PNG o WebP.');
    }
  };
}
receptor(lienzo);
receptor($('zona-imagen'));
// ruta null quita la foto. Puesta en todas pasa a ser la general: también la reciben las láminas que se agreguen después.
function ponerFoto(ruta,laminas){const todas=laminas.length>1&&laminas.length===post.laminas.length,numeros=laminas.map(l=>post.laminas.indexOf(l)+1),anteriores=post.laminas.map((_,i)=>rutaDe(i));
 if(todas){
  if(ruta!==post.imagen_privada){post.encuadre=50;post.oscurecimiento=20}
  post.imagen_privada=ruta;
 }
 for(const l of laminas){
  const misma=ruta && anteriores[post.laminas.indexOf(l)]===ruta;
  if(!misma){
   const anterior=encuadresGuardados.get(l)?.get(ruta);
   if(anterior)l.recorte={...anterior};
   else delete l.recorte;
  }
  if(misma&&!todas)continue;
  for(const k of ['imagen','encuadre','oscurecimiento','sin_foto'])delete l[k];
  if(todas)continue;
  if(!ruta){if(post.imagen_privada)l.sin_foto=true}
  else if(ruta!==post.imagen_privada)l.imagen=ruta;
 }
 panel('panel-foto');
 cerrarDestinos();imageSelection++;imageValidation=false;$('imagen').value='';marcarCambio();fillEditor();
 notify(`${ruta?'Foto puesta en':'Foto quitada de'} ${todas&&numeros.length>1?'todas las láminas':numeros.length===1?'la lámina '+numeros[0]:'las láminas '+numeros.slice(0,-1).join(', ')+' y '+numeros.at(-1)}.`,true)}
function renderFotos(){
 const fondo=r=>fotos.has(r)?`url("${fotos.get(r).url}")`:'';
 const lista=(caja,n)=>{while(caja.children.length>n)caja.lastChild.remove();while(caja.children.length<n){const b=document.createElement('button');b.type='button';b.disabled=busy;caja.append(b)}return [...caja.children]};
 lista($('tira'),post.laminas.length).forEach((b,i)=>{
  const l=post.laminas[i], foto=fotoDe(i);
  b.textContent=i+1;
  b.title=l.titulo||l.cuerpo||'Lámina '+(i+1);
  b.setAttribute('aria-label',`Ir a la lámina ${i+1}. ${b.title}`);
  b.setAttribute('aria-pressed',i===current);
  Object.assign(b.style,{backgroundImage:fondo(rutaDe(i)),...(foto?fondoRecortado(foto,recorteDe(i)):{backgroundSize:'',backgroundPosition:''})});
  b.onclick=()=>irA(i);
  origen(b,{lamina:i});
  receptor(b,i);
 });
 const tira=$('tira'),activa=tira.children[current];
 if(activa.offsetLeft<tira.scrollLeft)tira.scrollLeft=activa.offsetLeft;
 else if(activa.offsetLeft+activa.offsetWidth>tira.scrollLeft+tira.clientWidth)tira.scrollLeft=activa.offsetLeft+activa.offsetWidth-tira.clientWidth;
 const rutas=[...fotos.keys()];
 $('foto-actual').textContent='Foto de la lámina '+(current+1);
 $('quitar-imagen').hidden=!rutaDe(current);
 $('ayuda-fotos').textContent=rutas.length
  ?'Elige una foto para esta lámina o arrástrala a otra miniatura.'
  :'Sube, pega o arrastra fotos JPG, PNG o WebP de hasta 8 MB cada una.';
 lista($('foto-usadas'),rutas.length).forEach((b,i)=>{
  const ruta=rutas[i],foto=fotos.get(ruta);
  b.style.backgroundImage=fondo(ruta);
  origen(b,{ruta});
  b.setAttribute('aria-pressed',ruta===rutaDe(current));
  b.title=foto.file?.name||'Foto '+(i+1);
  b.setAttribute('aria-label',`Usar foto ${i+1} en la lámina ${current+1}`);
  b.onclick=()=>{if(ruta!==rutaDe(current))ponerFoto(ruta,[post.laminas[current]])};
 });
 $('varias-fotos').hidden=post.laminas.length<2;
 actualizarDestinos();
}
$('quitar-imagen').onclick=()=>ponerFoto(null,[post.laminas[current]]);
function cerrarDestinos(){
 $('varias-fotos').open=false;
 $('destinos-foto').replaceChildren();
}
function marcarDestinos(inicio){
 const caja=$('destinos-foto');
 caja.replaceChildren();
 post.laminas.forEach((_,i)=>{
  const label=document.createElement('label'), check=document.createElement('input');
  check.type='checkbox';check.value=i;check.checked=i>=inicio;check.disabled=busy;
  label.append(check,String(i+1));caja.append(label);
 });
 actualizarDestinos();
}
const destinos=()=>[...$('destinos-foto').querySelectorAll(':checked')].map(c=>post.laminas[Number(c.value)]);
function actualizarDestinos(){
 const seleccion=destinos();
 $('aplicar-foto').disabled=busy||!fotoDe(current)||!seleccion.length;
 $('quitar-varias').disabled=busy||!seleccion.some(l=>!l.sin_foto&&(l.imagen||post.imagen_privada));
}
$('varias-fotos').ontoggle=()=>{
 if($('varias-fotos').open)marcarDestinos(post.laminas.length);
};
$('destinos-foto').onchange=actualizarDestinos;
$('marcar-todas').onclick=()=>marcarDestinos(0);
$('marcar-adelante').onclick=()=>marcarDestinos(current);
$('aplicar-foto').onclick=()=>ponerFoto(rutaDe(current),destinos());
$('quitar-varias').onclick=()=>ponerFoto(null,destinos());
const llena=()=>{if(post.laminas.length<10)return false;notify('Instagram y la sala usan hasta 10 láminas.');return true};
const irA=n=>{cerrarDestinos();current=Math.min(post.laminas.length-1,Math.max(0,n));fillEditor()};
// Todas las flechas de navegación cambian la selección, sin alterar el orden.
const navegacion=[
  {ids:['anterior','foto-anterior','mover-izq'],delta:-1},
  {ids:['siguiente','foto-siguiente','mover-der'],delta:1}
];
for(const {ids,delta} of navegacion){
  for(const id of ids)$(id).onclick=()=>irA(current+delta);
}
function syncNavegacion(){
  const n=post.laminas.length;
  for(const {ids,delta} of navegacion){
    const extremo=current+delta<0||current+delta>=n;
    for(const id of ids)$(id).disabled=busy||extremo;
    $(ids[0]).hidden=extremo;
  }
  $('foto-contador').textContent=$('contador').textContent;
  const posicion=$('posicion-lamina');
  if(posicion.options.length!==n){
    posicion.replaceChildren(...post.laminas.map((_,i)=>new Option(String(i+1),String(i))));
  }
  posicion.value=String(current);
  posicion.disabled=busy||imageValidation||n===1;
}
$('posicion-lamina').onchange=()=>moverLamina(current,Number($('posicion-lamina').value));
document.addEventListener('keydown',e=>{if(busy||arrastre||$('app').hidden||$('editor').hidden||e.metaKey||e.ctrlKey||e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key)||e.target.closest?.('input,textarea,select'))return;e.preventDefault();irA(current+(e.key==='ArrowLeft'?-1:1))});
$('diseno').onchange=()=>{for(const l of post.laminas)l.diseno=$('diseno').value||undefined;marcarCambio();updatePreview()};
$('duplicar').onclick=()=>{if(llena())return;cerrarDestinos();post.laminas.splice(current+1,0,structuredClone(post.laminas[current]));current++;marcarCambio();fillEditor()};$('agregar').onclick=()=>{if(llena())return;cerrarDestinos();post.laminas.splice(current+1,0,{...blankSlide(),diseno:post.laminas[current].diseno});current++;marcarCambio();fillEditor()};$('eliminar').onclick=()=>{if(post.laminas.length<2){notify('Debe quedar al menos una lámina.');return;}cerrarDestinos();post.laminas.splice(current,1);current=Math.min(current,post.laminas.length-1);marcarCambio();fillEditor()};
$('nuevo-post').onclick=()=>{if(dirty&&!confirm('Hay cambios sin guardar. ¿Crear un borrador nuevo?'))return;post=blankPost();candidateId=null;temaActual=null;alternas={base:'',urls:[]};respaldar(null);current=0;clearImage();dirty=true;renderHooks();fillEditor();syncControls();notify('Nuevo borrador local.');};
function clearImage(){panel('panel-texto');avisoWeb='';cerrarDestinos();imageSelection++;imageValidation=false;for(const f of fotos.values())URL.revokeObjectURL(f.url);fotos.clear();$('imagen').value=''}
// Respaldo en este navegador: si se cierra la pestaña o se cae la sesión, el borrador vuelve al entrar.
const RESPALDO='nucleo-sala-respaldo';
// Las fotos sin subir no caben en el respaldo: se guarda el borrador sin su referencia.
const conTexto=(p=post)=>!!(p.nota?.titulo||p.nota?.bajada||p.nota?.cuerpo)||p.laminas.some(l=>l.titulo||l.cuerpo);
function respaldar(p){if(demo)return;const subida=r=>r&&!fotos.get(r)?.file?r:undefined;guardado.poner(RESPALDO,p&&conTexto(p)?{post:{...p,imagen_privada:subida(p.imagen_privada)??null,laminas:p.laminas.map(l=>({...l,imagen:subida(l.imagen)}))}}:null)}
const rutasFotos=()=>[...new Set([post.imagen_privada,...post.laminas.map(l=>l.imagen)].filter(Boolean))];
function normalizarPost(p){return {...blankPost(),...p,nota:{...blankNota(),...p.nota},checklist:p.checklist||{},laminas:(Array.isArray(p.laminas)&&p.laminas.length?p.laminas:[blankSlide()]).map(l=>({...l,titulo:l?.titulo||'',cuerpo:l?.cuerpo||'',fuente:l?.fuente||'',alt:l?.alt||''}))}}
async function recuperarBorrador(){const r=guardado.leer(RESPALDO)?.post;if(!r||conTexto())return;post=normalizarPost(r);current=0;dirty=true;renderHooks();fillEditor();syncControls();notify('Recuperé el borrador que quedó sin guardar. Está en el Editor; si tenía fotos nuevas, cárgalas otra vez.');await cargarFotos().catch(err=>notify('Recuperé el borrador que quedó sin guardar, pero '+err.message))}
async function cargarFotos(){const fallas=[];await Promise.all(rutasFotos().filter(r=>!fotos.has(r)).map(async ruta=>{try{if(!/^fondos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i.test(ruta))throw Error();const {data,error}=await db.storage.from('imagenes-privadas').download(ruta);if(error||!data)throw Error();const url=URL.createObjectURL(data),img=new Image();img.src=url;await img.decode().catch(()=>{});fotos.set(ruta,{url,vertical:img.naturalWidth/img.naturalHeight<1.2,ancho:img.naturalWidth,alto:img.naturalHeight})}catch{fallas.push(ruta)}}));fillEditor();if(fallas.length)throw Error(`no se pudo cargar ${fallas.length===1?'una foto':fallas.length+' fotos'}; ábrelo de nuevo o vuelve a subirla.`)}
function marcarCambio(){dirty=true;avisoWeb='';respaldar(post);post.estado='borrador';$('vista-nota').hidden=true;syncControls()}
// Lo mínimo para armar la nota, dicho con el paso donde se arregla.
function faltantes(){const f=[],n=post.nota;if(!post.fuente_primaria)f.push('pega el enlace de la fuente (paso 1)');
 const texto=[['titulo','el título'],['bajada','la bajada'],['cuerpo','el texto'],['revisor','quién revisó']].filter(([k])=>!n[k].trim()).map(x=>x[1]);if(texto.length)f.push(`completa en la nota ${texto.join(', ')} (paso 2)`);
 if(!n.fuentes.length||n.fuentes.some(x=>!x.titulo.trim()||!/^https:\/\/\S+$/.test(x.url)))f.push('pon título y enlace https:// en cada fuente (paso 2)');
 if(n.foto){if(!rutaDe(0))f.push('sube la foto de la lámina 1 (paso 3) o quítala de la nota');if(!n.foto_alt.trim())f.push('describe la foto de la nota (paso 2)');if(!post.credito_imagen?.trim())f.push('escribe el crédito de la foto (paso 3)')}
 return f}
function syncControls(){
  const falta=faltantes(),publicada=post.estado==='publicado',enCurso=post.estado==='publicando',ocupado=busy||imageValidation;
  $('guardar-post').disabled=ocupado||publicada||enCurso;$('publicar-web').disabled=ocupado||publicada||enCurso||!!falta.length;$('ver-nota').disabled=ocupado||publicada||enCurso||!!falta.length;$('descargar').disabled=ocupado;
  $('guardar-encuadre').disabled=$('guardar-post').disabled;
  $('faltantes').textContent=publicada?'Esta nota ya está publicada. Si cambias algo, podrás publicar la corrección.':enCurso?'':falta.length?'Para publicar falta: '+falta.join('; ')+'.':'Todo listo para publicar.';$('faltantes').classList.toggle('listo',!falta.length);
  $('nota-foto-caja').hidden=!post.nota.foto;$('nota-correccion-caja').hidden=!post.publicado_en;$('redactar-nota').disabled=$('redactar').disabled=ocupado;
  syncNavegacion();
  for(const id of ['duplicar','agregar','eliminar','reescribir-lamina','reescribir-gancho'])$(id).disabled=ocupado;
  $('publicar-web').textContent=post.publicado_en&&!publicada?'Publicar la corrección':'Publicar en la web';$('comprobar-web').hidden=!['publicado','publicando'].includes(post.estado);
  if(!publicada)$('estado-web').textContent=avisoWeb||(post.estado==='publicando'?'La publicación quedó a medias. Comprueba en el sitio para cerrarla; mientras tanto no se puede publicar otra nota.':post.publicado_en?'La nota sigue en el sitio como estaba. Los cambios se verán cuando publiques la corrección.':'');
  $('estado-post').textContent=(post.publicado_en&&post.estado!=='publicado'?'Corrección de una nota publicada · ':'')+(dirty?'Cambios sin guardar':post.estado==='publicado'?'Publicada':post.estado==='publicando'?'Publicación en curso o a medias':'Borrador guardado');
}
function setBusy(value,texto){
 if(value){tareaEditor=iniciarTarea(texto);notify('')}
 else{tareaEditor?.terminar();tareaEditor=null}
 $('editor').setAttribute('aria-busy',value);
 busy=value;for(const e of document.querySelectorAll('#editor button, #editor input, #editor textarea, #editor select'))e.disabled=value;mostrarAjustes();actualizarDestinos();syncControls()}
// La clave de IA del miembro vive solo en este navegador y viaja solo a las funciones que usan IA.
const CLAVE='nucleo-sala-clave-ia', CON_IA=['redactar','reescribir','evaluar'];
const claveIA=()=>{try{return sessionStorage.getItem(CLAVE)||localStorage.getItem(CLAVE)||''}catch{return ''}};
function proveedorIA(k){return /^sk-ant-/.test(k)?'Claude':/^(AIza|AQ\.)/.test(k)?'Gemini':/^sk-/.test(k)?'ChatGPT':''}
function mostrarClave(){const k=claveIA();$('estado-clave').textContent=k?`Conectada tu cuenta de ${proveedorIA(k)||'IA'} (…${k.slice(-4)}). Tus borradores usan tu IA.`:'Usando la IA del Núcleo (Gemini).'}
$('form-clave').addEventListener('submit',e=>{e.preventDefault();const k=$('clave-ia').value.trim();if(!proveedorIA(k)){$('estado-clave').textContent='Esa clave no parece de Claude (sk-ant-…), ChatGPT (sk-…) ni Gemini (AIza… o AQ.…).';return}
 try{localStorage.removeItem(CLAVE);sessionStorage.removeItem(CLAVE);($('recordar-clave').checked?localStorage:sessionStorage).setItem(CLAVE,k)}catch{$('estado-clave').textContent='Este navegador no permite guardar la clave.';return}
 $('clave-ia').value='';mostrarClave()});
$('borrar-clave').onclick=()=>{try{localStorage.removeItem(CLAVE);sessionStorage.removeItem(CLAVE)}catch{}mostrarClave()};
mostrarClave();
async function invoke(name,body){
  const headers={},k=claveIA();if(CON_IA.includes(name)&&k)headers['x-ia-clave']=k;
  const {data,error}=await db.functions.invoke(name,{body,headers});
  if(error){const estado=error.context?.status;let message=[504,546,408].includes(estado)?'el servidor tardó demasiado. Intenta de nuevo.':estado>=500?`el servidor tuvo un problema (HTTP ${estado}). Intenta de nuevo en un momento.`:'no hay conexión con el servidor. Revisa tu internet e intenta de nuevo.';try{const details=await error.context?.clone().json();if(typeof details?.error==='string')message=details.error}catch{}
  if(estado===401||estado===403&&/^Sin (acceso|sesión)/.test(message))message='tu sesión terminó. Aprieta Salir y entra de nuevo; tu borrador queda respaldado en este navegador.';throw Error(message)}
  if(data?.error)throw Error(data.error);return data;
}
// Webinars: la lista llega de la base y solo la función `webinars` escribe en ella.
const enSantiago=(f,o)=>new Date(f).toLocaleString('es-CL',{timeZone:'America/Santiago',...o});
function renderWebinars(){
 const total=totales.inscripciones??inscritos.length;$('inscritos-total').textContent=miles(total);$('inscritos-vacio').hidden=!!inscritos.length;$('inscritos-descargar').disabled=!inscritos.length;
 $('inscritos').innerHTML=inscritos.map(i=>`<tr><td>${esc(i.email)}</td><td>${i.idioma==='en'?'Inglés':'Español'}</td><td>${esc(enSantiago(i.creado_en,{dateStyle:'medium'}))}</td><td>${i.confirmado_en?'Enviada':'No salió'}</td><td><button class="quiet" data-quitar="${esc(i.id)}" aria-label="Quitar ${esc(i.email)}">Quitar</button></td></tr>`).join('');
 const p=config.find(c=>c.clave==='webinar')?.valor;$('webinar-quitar').hidden=!p;
 $('webinar-fecha').value=p?new Date(p.fecha).toLocaleString('sv-SE',{timeZone:'America/Santiago'}).replace(' ','T').slice(0,16):'';$('webinar-fecha').defaultValue=$('webinar-fecha').value;$('webinar-enlace').value=p?.enlace||'';renderPiezas();
 $('webinar-estado').textContent=p?`Programado para el ${enSantiago(p.fecha,{dateStyle:'full',timeStyle:'short',hourCycle:'h23'})} (Santiago).`:'Sin fecha todavía.';
}
// Un correo puede empezar con = + - @, que las planillas leen como fórmula: el apóstrofo lo deja como texto.
const csv=filas=>'\ufeff'+filas.map(f=>f.map(v=>{const t=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(t)?"'":'')+t.replace(/"/g,'""')+'"'}).join(',')).join('\r\n');
// Posts del encuentro. Al cambiar de webinar, edita WEBINAR y los textos de `piezasWebinar`.
const WEBINAR={titulo:'IA y datos personales en Chile',bajada:'Qué puedes exigir cuando un sistema automatizado decide sobre ti',ponente:'Rodrigo Jara',cargo:'Abogado',foto:'../assets/equipo/rodrigo-jara-480.jpg'};
function piezasWebinar(local){
 // El campo ya está en hora de Santiago: se lee como UTC solo para escribirlo, sin mover la hora.
 const f=local?new Date(local+':00Z'):null,ok=f&&!isNaN(f),hora=ok?local.slice(11,16):'[hora]';
 const dia=ok?f.toLocaleDateString('es-CL',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}):'[día] de [mes] de 2027';
 const w=WEBINAR,perfil='Inscríbete en el enlace del perfil',cuando=`${dia}, ${hora}, hora de Santiago.`;
 const recordatorio=c=>({id:'recordatorio-'+(c==='Hoy'?'hoy':'manana'),nombre:`Recordatorio: ${c.toLowerCase()}`,cuando:c,accion:perfil,texto:`${c} a las ${hora}, hora de Santiago, conversamos con Rodrigo Jara sobre IA y datos personales. Si ya te inscribiste, el enlace está en tu correo. Si no, todavía puedes hacerlo en nucleo-ia.cl (enlace en el perfil).`});
 return {ok,lista:[
  {id:'convocatoria-instagram',nombre:'Convocatoria para Instagram',accion:perfil,texto:`Si un banco rechaza tu crédito o una empresa descarta tu postulación con un sistema automatizado, desde el 15 de octubre de 2027 podrás pedir una explicación, que intervenga una persona y que revisen la decisión. Lo establece la Ley 21.719, de datos personales.

El abogado Rodrigo Jara explica qué cambia y responde preguntas.

${cuando} En línea, una hora, gratis. Inscríbete en nucleo-ia.cl (enlace en el perfil).

Fuente: Ley 21.719, artículo 8 bis.
#DatosPersonales #InteligenciaArtificial #Ley21719 #Chile`},
  {id:'convocatoria-linkedin',nombre:'Convocatoria para LinkedIn',accion:'Inscríbete en nucleo-ia.cl',texto:`El 15 de octubre de 2027 empieza a regir la Ley 21.719. Las organizaciones que usen IA para decidir sobre personas tendrán que informarlo, explicar la lógica que aplican y, cuando el riesgo sea alto, evaluar el impacto antes de empezar.

El abogado Rodrigo Jara revisa estas obligaciones y responde preguntas en un webinar gratuito de Núcleo IA.

${cuando} En línea, una hora. Inscripción: nucleo-ia.cl/#webinars

Fuente: Ley 21.719, artículos 8 bis, 14 ter y 15 ter.`},
  recordatorio('Mañana'),recordatorio('Hoy')].map(p=>({...p,
   alt:`${p.cuando?`Recordatorio: ${p.cuando.toLowerCase()}. `:'Webinar: '}${w.titulo}. ${p.cuando?`Con ${w.ponente}`:`${w.bajada}. Con ${w.ponente}, ${w.cargo.toLowerCase()}`}. ${dia}, ${hora}, hora de Santiago, en línea, una hora. Gratis, con inscripción.`,
   html:`<div class="slide slide-webinar${p.cuando?' w-recordatorio':''}"><div class="slide-dots"></div><div class="w-marco"></div><div class="w-acento"></div><div class="w-rotulo">${p.cuando?'RECORDATORIO':'WEBINAR'}</div>${p.cuando?`<div class="w-cuando">${p.cuando}</div>`:''}<div class="w-titulo">${esc(w.titulo)}</div>${p.cuando?`<div class="w-con">Con ${esc(w.ponente)}</div>`:`<div class="w-bajada">${esc(w.bajada)}</div><img class="w-foto" src="${w.foto}" alt=""><div class="w-nombre">${esc(w.ponente)}</div><div class="w-cargo">${esc(w.cargo)}</div>`}<div class="w-linea"></div><div class="w-fecha">${esc(dia)}  ·  ${esc(hora)}</div><div class="w-datos">Hora de Santiago · En línea · 1 hora</div><div class="w-acceso">Gratis, con inscripción</div><div class="w-accion">${p.accion}</div><img class="w-logo" src="../assets/logotipo.png" alt=""><div class="w-cuenta">@nucleo.ia_</div></div>`}))};
}
function renderPiezas(){
 const {ok,lista}=piezasWebinar($('webinar-fecha').value),guardada=config.find(c=>c.clave==='webinar')&&$('webinar-fecha').value===$('webinar-fecha').defaultValue;
 $('posts-estado').textContent=!ok?'Pon el día y la hora arriba para completar los posts.':guardada?'Publícalos cuando el formulario de nucleo-ia.cl esté abierto.':'Vista previa con una fecha sin guardar. Guárdala antes de publicar.';
 $('piezas').innerHTML=lista.map(p=>`<article class="pieza" data-pieza="${p.id}"><h3>${p.nombre}</h3><div class="pieza-marco" role="img" aria-label="${esc(p.alt)}">${p.html}</div><label>Texto<textarea rows="7" readonly>${esc(p.texto)}</textarea></label><div class="actions"><button data-hacer="imagen"${ok?'':' disabled'}>Descargar imagen</button><button data-hacer="texto"${ok?'':' disabled'}>Copiar texto</button><button class="quiet" data-hacer="alt"${ok?'':' disabled'}>Copiar texto alternativo</button></div></article>`).join('');
}
$('webinar-fecha').addEventListener('input',renderPiezas);
$('piezas').onclick=async e=>{
 const boton=e.target.closest('[data-hacer]'),caja=boton?.closest('[data-pieza]'),p=caja&&piezasWebinar($('webinar-fecha').value).lista.find(x=>x.id===caja.dataset.pieza);if(!p)return;
 if(boton.dataset.hacer!=='imagen'){try{await navigator.clipboard.writeText(p[boton.dataset.hacer]);notify('Texto copiado.')}catch{notify('No se pudo copiar; selecciona el texto a mano.')}return}
 boton.disabled=true;notify('Armando la imagen…');
 try{const a=document.createElement('a');a.href=await conProgreso('Exportando imagen…',async()=>aJpeg(await cargarExportador(),caja.querySelector('.slide')));a.download=`webinar-${p.id}.jpg`;a.click();notify('Imagen descargada.')}
 catch(err){notify('No se pudo descargar: '+(err?.message||'una imagen no cargó'))}finally{boton.disabled=false}
};
async function accionWebinar(body,listo){document.querySelectorAll('#webinars button').forEach(b=>b.disabled=true);notify('Un momento…');
 try{const d=await conProgreso('Actualizando el webinar…',()=>invoke('webinars',body));await refresh();notify(listo(d))}catch(err){notify('No se pudo completar: '+err.message)}finally{document.querySelectorAll('#webinars button').forEach(b=>b.disabled=false);$('inscritos-descargar').disabled=!inscritos.length;renderPiezas()}}
$('form-webinar').addEventListener('submit',e=>{e.preventDefault();const n=totales.inscripciones??inscritos.length;
 if(!confirm(`Se enviará un correo con la fecha y el enlace a ${n===1?'1 inscrito':miles(n)+' inscritos'}. ¿Continuar?`))return;
 accionWebinar({op:'programar',fecha:$('webinar-fecha').value,enlace:$('webinar-enlace').value.trim()},d=>`Fecha guardada. Correos enviados: ${d.enviados}.${d.incompleto?' Quedaron pendientes porque el servicio de correo no aceptó más; se reintenta solo cada hora.':''}`)});
$('webinar-quitar').onclick=()=>{if(confirm('Se quitará la fecha y no saldrá el recordatorio. A quienes ya recibieron el aviso no se les escribe. ¿Continuar?'))accionWebinar({op:'programar',fecha:null},()=>'Fecha quitada.')};
$('inscritos').onclick=e=>{const i=inscritos.find(x=>x.id===e.target.dataset.quitar);if(i&&confirm(`Se borrará ${i.email} de la lista. No se puede deshacer. ¿Continuar?`))accionWebinar({op:'baja',id:i.id},()=>'Inscripción borrada.')};
$('inscritos-descargar').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv([['correo','idioma','inscripcion'],...inscritos.map(i=>[i.email,i.idioma,i.creado_en])])],{type:'text/csv;charset=utf-8'}));a.download='inscritos-webinars.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 // shortcut: la base entrega hasta 1.000 filas por consulta; paginar si la lista pasa de ahí.
 if((totales.inscripciones??0)>inscritos.length)notify(`El archivo trae los ${miles(inscritos.length)} inscritos más recientes de ${miles(totales.inscripciones)}.`)};
function renderPosts(){const selected=$('post-lista').value;$('post-lista').innerHTML='<option value="">Selecciona un borrador</option>'+posts.map(p=>`<option value="${esc(p.id)}">${esc(p.nota?.titulo||p.laminas?.[0]?.titulo||'Sin título')} · ${p.publicado_en&&p.estado!=='publicado'?'corrección, ':''}${esc(p.estado==='aprobado'?'borrador':p.estado)}</option>`).join('');$('post-lista').value=selected}
$('abrir-post').onclick=async()=>{const p=posts.find(x=>x.id===$('post-lista').value);if(!p){notify('Selecciona un borrador.');return}if(dirty&&conTexto()&&!confirm('Hay cambios sin guardar. ¿Abrir el borrador seleccionado?'))return;setBusy(true,'Abriendo el borrador…');try{post=normalizarPost(structuredClone(p));post.laminas.forEach((_,i)=>recordarEncuadre(i));candidateId=post.candidato_id;temaActual=null;alternas={base:'',urls:[]};respaldar(null);current=0;clearImage();dirty=false;renderHooks();fillEditor();if(post.estado==='publicado')comprobarSitio(post.id);await cargarFotos();notify(post.estado==='publicado'?'Nota publicada abierta. Si cambias algo y guardas, empieza una corrección: el sitio no cambia hasta que la publiques.':'Borrador abierto.')}catch(err){notify('Borrador abierto, pero '+err.message)}finally{setBusy(false)}};
async function guardar(){
 const pendientes=rutasFotos().filter(r=>fotos.get(r)?.file);
 for(const [i,ruta] of pendientes.entries()){
  tareaEditor.paso(`Subiendo foto ${i+1} de ${pendientes.length}`,i,pendientes.length);
  const f=fotos.get(ruta);
  const {error}=await db.storage.from('imagenes-privadas').upload(ruta,f.file,{contentType:f.file.type,upsert:false});
  if(error&&!/exist|duplicate/i.test(error.message))throw Error('una foto no se pudo subir. Intenta de nuevo o quítala.');
  delete f.file;
 }
 tareaEditor.paso('Guardando el borrador…');
 const data=await invoke('guardar_post',post);
 post.id=data.id;post.revision=data.revision;post.estado=data.estado;
 await refresh();
 // Una versión anterior de guardar_post acepta el borrador pero omite recorte y diseno.
 // Conservar el respaldo y avisar si al releer esta revisión falta algún ajuste.
 const leido=posts.find(p=>p.id===post.id && p.revision===post.revision);
 if(leido && post.laminas.some((l,i)=>['recorte','diseno'].some(k=>l[k] && !leido.laminas[i]?.[k]))){
  dirty=true;
  respaldar(post);
  throw Error('El servidor guardó el texto y las fotos, pero omitió los recortes o el diseño. Mantén la pestaña abierta y vuelve a guardar cuando se actualice la sala.');
 }
 post.laminas.forEach((_,i)=>recordarEncuadre(i));
 dirty=false;
 respaldar(null);
}
async function guardarBorrador(fijarEncuadre=false){
 if(!db||busy)return;
 if(imageValidation){notify('Espera a que termine la validación de la imagen.');return}
 if(fijarEncuadre){
  if(!fotoDe(current)||$('guardar-encuadre').disabled)return;
  // Fijar también una panorámica automática antes de que cambie el orden.
  ajustarFoto({...recorteDe(current)});
  if(demo){
   recordarEncuadre(current);
   guardarEncuadreDemo();
   mostrarAjustes();
   return;
  }
 }
 setBusy(true,'Guardando el borrador…');
 try{
  await guardar();
  notify(fijarEncuadre?`Encuadre de la lámina ${current+1} y borrador guardados.`:'Borrador guardado.',true);
 }catch(err){notify('No se pudo guardar: '+err.message)}
 finally{setBusy(false)}
}
$('guardar-post').onclick=()=>guardarBorrador();
$('guardar-encuadre').onclick=()=>guardarBorrador(true);
$('redactar').onclick=async()=>{if(busy)return;if(!post.fuente_primaria){notify('Pega primero el enlace de la fuente.');$('fuente-primaria').focus();return}if(post.laminas.some(l=>l.titulo||l.cuerpo||l.imagen||l.recorte)&&!confirm(`Esto reemplazará las láminas actuales${post.laminas.some(l=>l.imagen||l.recorte)?' y sus fotos y recortes propios':''}. ¿Continuar?`))return;setBusy(true,'Generando el carrusel…');notify('Suele tardar entre 1 y 2 minutos. Mantén abierta la pestaña.',true);try{const data=await invoke('redactar',{alternativas:post.fuente_primaria===alternas.base?alternas.urls:[],fuente_primaria:post.fuente_primaria,formato:post.formato,tipo_gancho:post.tipo_gancho,tema:temaActual});if(!Array.isArray(data?.borrador?.laminas))throw Error('El servidor no entregó láminas.');cerrarDestinos();const {diseno}=post.laminas[0];post.laminas=normalizarPost(data.borrador).laminas.map(l=>({...l,diseno}));post.descripcion=data.borrador.descripcion||'';post.sugerencia_imagen=data.borrador.sugerencia_imagen;post.ganchos=data.borrador.ganchos||[];if(data.formato)post.formato=data.formato;if(data.tipo_gancho)post.tipo_gancho=data.tipo_gancho;usarFuente(data);current=0;marcarCambio();renderHooks();fillEditor();panel('panel-texto');$('paso-laminas').scrollIntoView?.();notify([data.advertencia||'Revisa cada afirmación y cifra en la fuente.',...(data.alertas||[])].join(' · '))}catch(err){notify('No se pudo redactar: '+err.message)}finally{setBusy(false)}};
// Si el medio bloquea la lectura, el servidor usa otra nota del mismo hecho: se cambia el enlace y se dice.
function usarFuente(data){if(!data.fuente_primaria||data.fuente_primaria===post.fuente_primaria)return;post.fuente_primaria=alternas.base=data.fuente_primaria;data.alertas=[...(data.alertas||[]),'La fuente principal bloquea la lectura automática: se usó '+host(data.fuente_primaria)]}
$('redactar-nota').onclick=async()=>{if(busy)return;if(!post.fuente_primaria){notify('Pega primero el enlace de la fuente.');$('fuente-primaria').focus();return}
 const n=post.nota;if((n.titulo||n.bajada||n.cuerpo)&&!confirm('Esto reemplazará el título, la bajada y el texto de la nota. ¿Continuar?'))return;
 setBusy(true,'Generando la nota…');notify('Suele tardar entre 1 y 2 minutos. Mantén abierta la pestaña.',true);
 try{const data=await invoke('redactar',{pieza:'nota',alternativas:post.fuente_primaria===alternas.base?alternas.urls:[],fuente_primaria:post.fuente_primaria,formato:post.formato,tipo_gancho:post.tipo_gancho,tema:temaActual});if(!data?.nota?.cuerpo)throw Error('El servidor no entregó la nota.');
  // Las fuentes que alguien ya agregó se conservan detrás de la primaria.
  const {fuentes,...texto}=data.nota,otras=n.fuentes.filter(f=>f.url&&f.url!==fuentes[0].url&&f.url!==post.fuente_primaria);usarFuente(data);Object.assign(n,texto,{fuentes:[...fuentes,...otras].slice(0,8)});marcarCambio();fillEditor();$('paso-nota').scrollIntoView?.();
  notify([data.advertencia||'Revisa cada afirmación y cifra en la fuente.',...(data.alertas||[])].join(' · '))}catch(err){notify('No se pudo redactar la nota: '+err.message)}finally{setBusy(false)}};
function renderHooks(){ $('ganchos').innerHTML='<option value="">Elige un gancho</option>'+(post.ganchos||[]).map((h,i)=>`<option value="${i}">${esc(h.tipo)}: ${esc(h.texto)}</option>`).join('') }
$('ganchos').onchange=()=>{if($('ganchos').value==='')return;const h=post.ganchos?.[Number($('ganchos').value)];if(!h)return;post.tipo_gancho=h.tipo;post.laminas[0].titulo=h.texto;marcarCambio();fillEditor()};
async function reescribir(tipo){const contenido=tipo==='gancho'?{texto:post.laminas[0].titulo}:Object.fromEntries(['tipo','titulo','cuerpo','fuente','alt'].map(k=>[k,post.laminas[current][k]]));if(!post.fuente_primaria){notify('Pega primero el enlace de la fuente.');return}setBusy(true,'Reescribiendo…');try{const data=await invoke('reescribir',{fuente_primaria:post.fuente_primaria,formato:post.formato,tipo_gancho:post.tipo_gancho,tipo,instrucciones:$('instrucciones').value,contenido});if(!data?.contenido)throw Error('El servidor no entregó texto.');if(tipo==='gancho')post.laminas[0].titulo=data.contenido.texto;else post.laminas[current]={...post.laminas[current],...data.contenido};marcarCambio();fillEditor();notify(data.advertencia||'Revisa el texto con la fuente.')}catch(err){notify('No se pudo reescribir: '+err.message)}finally{setBusy(false)}}
$('reescribir-lamina').onclick=()=>reescribir('lamina');$('reescribir-gancho').onclick=()=>reescribir('gancho');
const OPCIONES={width:1080,height:1350,pixelRatio:1,quality:.92,style:{transform:'none'}},SAFARI=/^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
async function cargarExportador(){
 const {toJpeg}=await import('https://cdn.jsdelivr.net/npm/html-to-image@1.11.13/+esm');await Promise.all(['400 56px "IBM Plex Serif"','400 24px "IBM Plex Mono"'].map(f=>document.fonts.load(f)));await document.fonts.ready;
 if(!document.fonts.check('700 80px Inter')||!document.fonts.check('400 38px Inter')||!document.fonts.check('400 56px "IBM Plex Serif"'))throw Error('No cargaron las tipografías. Revisa la conexión y vuelve a intentar.');
 return toJpeg;
}
// Safari entrega las primeras copias sin imágenes: se repite antes de usar la buena.
async function aJpeg(toJpeg,nodo){if(SAFARI)for(let k=0;k<2;k++)await toJpeg(nodo,OPCIONES);return toJpeg(nodo,OPCIONES)}
async function prepararImagenes(){
 if(imageValidation)throw Error('Espera a que termine la validación de la imagen.');
 if(rutasFotos().some(r=>!fotos.has(r)))throw Error('Una foto del borrador no cargó. Ábrelo de nuevo o vuelve a subirla.');
 const toJpeg=await cargarExportador();
 const before=current, imgs=[];
 try{for(let n=0;n<post.laminas.length;n++){tareaEditor.paso(`Exportando lámina ${n+1} de ${post.laminas.length}`,n,post.laminas.length);
  current=n;updatePreview();const preview=$('preview');
  if(!cabe())throw Error(`El texto de la lámina ${n+1} no cabe. Acórtalo un poco.`);
  if(SAFARI)for(let k=0;k<2;k++)await toJpeg(preview,OPCIONES);
  // Diez láminas con foto tienen que caber juntas en el envío (9 MB): si una pesa más de su parte, baja la calidad.
  let url;for(const quality of [.92,.84,.76,.68]){url=await toJpeg(preview,{...OPCIONES,quality});if(url.length<1_150_000)break}if(!url.startsWith('data:image/jpeg;base64,'))throw Error('La imagen no se exportó como JPEG.');
  const base64=url.split(',')[1];if(base64.length>2666668)throw Error('Una lámina supera el tamaño permitido.');imgs.push(base64)}
  if(imgs.reduce((n,s)=>n+s.length,0)>11_800_000)throw Error('El conjunto de imágenes supera el tamaño permitido.');return imgs;
 }finally{current=before;fillEditor()}
}
$('descargar').onclick=async()=>{
 setBusy(true,'Preparando las láminas…');
 try{
  const {default:JSZip}=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
  const images=await prepararImagenes(), zip=new JSZip();
  images.forEach((data,i)=>zip.file(`lamina-${String(i+1).padStart(2,'0')}.jpg`,data,{base64:true}));
  const avance=({percent})=>tareaEditor.paso('Comprimiendo las láminas…',percent,100);
  const blob=await zip.generateAsync({type:'blob'},avance);
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='carrusel-nucleo-ia.zip';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  notify('Láminas descargadas.',true);
 }catch(err){notify('No se pudo descargar: '+err.message)}
 finally{setBusy(false)}
};
$('copiar').onclick=async()=>{try{await navigator.clipboard.writeText(post.descripcion);notify('Descripción copiada.')}catch{notify('No se pudo copiar; selecciona la descripción en el editor.')}};
// Un solo botón: guarda, arma las láminas, muestra los avisos, aprueba y publica.
// La foto de la nota sale de la lámina 1, recortada a 1500 × 1000 con su mismo encuadre. Sin foto devuelve undefined.
async function fotoNota(){if(!post.nota.foto)return;const img=new Image();img.src=fotoDe(0)?.url||'';await img.decode().catch(()=>{throw Error('La foto de la lámina 1 no cargó. Ábrela de nuevo o vuelve a subirla.')});
 const [w,h]=[1500,1000], l=post.laminas[0], p=(l.imagen?l:post).encuadre??50;
 const c=Object.assign(document.createElement('canvas'),{width:w,height:h});
 if(l.recorte){
  // La foto web muestra la franja central del recorte 4:5 de la portada.
  const r=l.recorte,d=dimensiones(fotoDe(0),r.zoom),k=w/1080;
  c.getContext('2d').drawImage(img,(1080-d.ancho)*r.x/100*k,((1350-d.alto)*r.y/100-315)*k,d.ancho*k,d.alto*k);
 }else{
  const k=Math.max(w/img.naturalWidth,h/img.naturalHeight);
  c.getContext('2d').drawImage(img,(w-img.naturalWidth*k)*p/100,(h-img.naturalHeight*k)*p/100,img.naturalWidth*k,img.naturalHeight*k);
 }
 return c.toDataURL('image/jpeg',.86).split(',')[1]
}
$('publicar-web').onclick=async()=>{if(busy||faltantes().length)return;setBusy(true,'Preparando la publicación…');const paso=t=>{tareaEditor.paso(t);$('estado-web').textContent=avisoWeb=t};
 try{if(dirty||!post.id){paso('Guardando el borrador…');await guardar()}
  paso('Revisando la nota contra la fuente…');const {avisos=[]}=await invoke('aprobar_post',{id:post.id,revision:post.revision,solo_vista:true});
  if(!confirm((avisos.length?'Antes de publicar, mira esto:\n\n'+avisos.map(a=>'• '+a).join('\n')+'\n\n¿Publicar igual':'¿Publicar')+(post.publicado_en?' esta corrección? Reemplaza la nota que está en el sitio.':' esta nota en nucleo-ia.cl?'))){paso('No se publicó. El borrador quedó guardado.');return}
  const foto=await fotoNota();
  paso('Publicando…');await invoke('aprobar_post',{id:post.id,revision:post.revision,nombre:usuario,foto});
  const data=await invoke('publicar_web',{id:post.id,revision:post.revision});avisoWeb='';post.estado=data.estado;post.url_web=data.url;post.publicado_en=post.publicado_en||new Date().toISOString();dirty=false;notify('Nota publicada. Puede tardar unos minutos en verse en nucleo-ia.cl.');comprobarSitio(post.id,30);await refresh()
 }catch(err){avisoWeb='';await traerEstado();if(post.estado!=='publicando')paso('No se pudo publicar: '+err.message);notify('No se pudo publicar: '+err.message)}finally{setBusy(false)}};
// El commit en GitHub no garantiza que la nota esté en línea: se pregunta al sitio, cada 10 s, hasta ver esta revisión.
let comprobacion=0;
async function traerEstado(){await refresh();const p=posts.find(x=>x.id===post.id);if(p&&!dirty){post.estado=p.estado;post.publicado_en=p.publicado_en;post.url_web=p.url_web;syncControls()}}
async function comprobarSitio(id,vueltas=1){const turno=++comprobacion,vigente=()=>turno===comprobacion&&post.id===id&&['publicado','publicando'].includes(post.estado),decir=(t,url)=>{$('estado-web').innerHTML=esc(t)+(safeUrl(url)?` <a href="${esc(safeUrl(url))}?v=${esc(post.revision)}" target="_blank" rel="noopener noreferrer">Ver la nota ↗</a>`:'')};
 decir('Comprobando si la nota está en el sitio…');
 for(;vigente();vueltas--){let d;try{d=await invoke('publicar_web',{id,comprobar:true})}catch(err){if(vigente())decir('No se pudo comprobar el sitio: '+err.message);return}
  if(!vigente())return;if(d.estado!=='publicado'){notify('La publicación no alcanzó a llegar a GitHub. Puedes publicarla otra vez.');return traerEstado()}if(post.estado!==d.estado)await traerEstado();if(d.en_linea){decir('Esta versión ya está visible en nucleo-ia.cl.',d.url);return}
  if(vueltas<=1){decir('Guardada en GitHub, pero nucleo-ia.cl todavía no muestra esta versión: falta desplegar el sitio en Railway.');return}
  decir('Guardada en GitHub. Todavía no se ve en nucleo-ia.cl; sigo comprobando…');await new Promise(r=>setTimeout(r,10000))}}
$('comprobar-web').onclick=()=>comprobarSitio(post.id);
// La página la arma el servidor con el mismo código que publica; aquí solo se pone la foto recién recortada.
$('ver-nota').onclick=async()=>{setBusy(true,'Preparando la vista previa…');try{if(dirty||!post.id)await guardar();tareaEditor.paso('Preparando la vista previa…');const {html}=await invoke('aprobar_post',{id:post.id,revision:post.revision,solo_vista:true}),foto=await fotoNota();$('vista-nota').srcdoc=html.replaceAll('../../','../').replace(/\.\/foto\.jpg\?v=\d+/,()=>'data:image/jpeg;base64,'+foto);$('vista-nota').hidden=false;notify('Así se verá la nota en el sitio. Aún no está publicada.')}catch(err){notify('No se pudo armar la vista previa: '+err.message)}finally{setBusy(false)}};
const NOMBRES_AGENTE={radar_noticias:'Radar: investigación y orden de temas',radar_academico:'Radar académico: fichas de papers',nota:'Redacción de la nota web',redactar:'Redacción del carrusel',voz:'Voz y estilo del Núcleo',verificar:'Verificación contra la fuente'};
function renderConfig(fuentes){medios=Object.fromEntries(fuentes.map(f=>[f.id,f.nombre||f.id]));const agents=[...new Set(prompts.map(p=>p.agente))];$('prompt-agente').innerHTML=agents.map(a=>`<option value="${esc(a)}">${esc(NOMBRES_AGENTE[a]||a)}</option>`).join('');$('config-clave').innerHTML=config.map(c=>`<option>${esc(c.clave)}</option>`).join('');$('fuentes-total').textContent=fuentes.length;$('fuentes').innerHTML=fuentes.map(f=>`<li><strong>${esc(f.nombre)}</strong> <span>peso ${esc(f.peso)} · ${esc(f.aceptados)} aceptadas · ${esc(f.descartados)} descartadas</span></li>`).join('')||'<li>No hay fuentes cargadas.</li>';const formatos=config.find(c=>c.clave==='formatos')?.valor||[];$('formato').innerHTML=formatos.map(x=>`<option>${esc(x)}</option>`).join('');setVersions();setConfig();fillEditor()}
function setVersions(){const agente=$('prompt-agente').value;const ps=prompts.filter(p=>p.agente===agente).sort((a,b)=>b.version-a.version);$('prompt-version').innerHTML=ps.map(p=>`<option value="${p.id}">Versión ${p.version}${p.activa?' · activa':''}</option>`).join('');setPrompt()}
function setPrompt(){$('prompt-contenido').value=prompts.find(p=>String(p.id)===$('prompt-version').value)?.contenido||'';$('prompt-activo').textContent=prompts.find(p=>p.agente===$('prompt-agente').value&&p.activa)?.contenido||'No hay versión activa.'}
function setConfig(){$('config-valor').value=JSON.stringify(config.find(c=>c.clave===$('config-clave').value)?.valor??null,null,2)}
$('prompt-agente').onchange=setVersions;$('prompt-version').onchange=setPrompt;$('config-clave').onchange=setConfig;
async function guardarPrompt(texto){if(!texto.trim()){notify('El prompt no puede estar vacío.');return}try{const {error}=await conProgreso('Guardando la versión…',()=>db.rpc('nueva_version_prompt',{nombre_agente:$('prompt-agente').value,texto}));if(error)throw error;notify('Se creó una nueva versión del prompt.');await refresh()}catch(err){notify('No se pudo actualizar el prompt: '+err.message)}}
$('prompt-guardar').onclick=()=>guardarPrompt($('prompt-contenido').value);$('prompt-activar').onclick=()=>{const anterior=prompts.find(p=>String(p.id)===$('prompt-version').value);if(anterior&&confirm('Se creará una versión nueva con este contenido. ¿Continuar?'))guardarPrompt(anterior.contenido)};
$('config-guardar').onclick=async()=>{try{const valor=JSON.parse($('config-valor').value), clave=$('config-clave').value;const {error}=await conProgreso('Guardando el ajuste…',()=>db.from('config').update({valor}).eq('clave',clave));if(error)throw error;notify('Ajuste guardado.');await refresh()}catch(err){notify('No se pudo guardar el ajuste: '+err.message)}};
fillEditor();
syncControls();

// La demo guarda solo las coordenadas y el identificador de una foto de
// ejemplo. Nunca escribe el archivo elegido por el usuario ni llama a Supabase.
const clavesDemo=new WeakMap();
function guardarEncuadreDemo(){
 const lamina=post.laminas[current],clave=clavesDemo.get(lamina),imagen=rutaDe(current);
 if(clave && imagen.startsWith('demo/')){
  try{
   window.localStorage.setItem(clave,JSON.stringify({imagen,recorte:lamina.recorte}));
   notify('Encuadre guardado en este navegador.',true);
   return;
  }catch{}
 }
 notify('Encuadre guardado solo en esta sesión de prueba.',true);
}
const demo=['localhost','127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('demo') === '1';
if (demo) {
  const noDisponible={message:'La demostración no guarda datos ni llama servicios.'};
  db={functions:{invoke:async()=>({error:noDisponible})},rpc:async()=>({error:noDisponible}),from:()=>({select:async()=>({data:[],error:noDisponible}),update:()=>({eq:async()=>({error:noDisponible})})}),auth:{signOut:async()=>{}}};
  usuario='Demostración local';candidatos=['Ejemplo ficticio: un estudio sobre IA y memoria en estudiantes secundarios','Ejemplo ficticio: el Senado discute un proyecto de ley de inteligencia artificial','Ejemplo ficticio: un chatbot inventa fallos judiciales en un juicio','Ejemplo ficticio: investigadores debaten si los modelos tienen agencia'].map((titulo,i)=>({id:'ejemplo'+i,titulo,resumen:'Este tema solo sirve para revisar la interfaz. Aquí iría la breve reseña de la nota que entrega el feed del medio.',url:'https://ejemplo.cl/nota'+i,estado:i===1?'guardado':'nuevo',creado_en:'2026-11-1'+i+'T10:00:00Z',puntaje:null}));historias=[{id:'h0',titulo:'Ejemplo ficticio: Chile firma acuerdo con una empresa de IA',resumen:'Reseña de ejemplo.',puntaje:8.4,cobertura:3,categoria:'chile_latam',estado:'nuevo',notas:[]}];
  config=[{clave:'formatos',valor:['noticia explicada','paper en simple']},{clave:'cuenta_instagram',valor:'@nucleo.ia_'},{clave:'webinar',valor:{fecha:'2027-03-18T22:00:00Z',enlace:'https://ejemplo.cl/reunion'}}];inscritos=['ana','bruno','carla'].map((n,i)=>({id:'i'+i,email:n+'@ejemplo.cl',idioma:i===2?'en':'es',creado_en:'2026-12-2'+i+'T15:00:00Z',confirmado_en:i===1?null:'2026-12-20T15:00:00Z'}));renderWebinars();prompts=[];posts=[];papers=[];
  post=blankPost();post.fuente_primaria='https://ejemplo.cl/estudio';post.nota={...blankNota(),titulo:'Ejemplo ficticio: un estudio mide cómo usan la IA los estudiantes',bajada:'La bajada dice qué pasó y a quién le importa. Este texto solo sirve para revisar el editor.',cuerpo:'El primer párrafo da la noticia completa.\n\n## Qué midió el estudio\n\nCada sección empieza con un subtítulo corto.',fuentes:[{titulo:'Estudio de ejemplo',detalle:'Medio de ejemplo, 2026',url:'https://ejemplo.cl/estudio'}]};
  // Una foto distinta por lámina para probar navegación y reemplazos en la demo.
  const equipoDemo=[
    ['gabriel-salas','Gabriel Salas','Dirección ejecutiva'],
    ['penelope-pereira','Penélope Pereira','Investigación en psicología'],
    ['thomas-wachter','Thomas Wachter','Investigación en seguridad de la IA'],
    ['annael-viveros','Annael Viveros','Investigación en metodología'],
    ['rodrigo-jara','Rodrigo Jara','Investigación en regulación y datos personales'],
    ['lucas-ramirez','Lucas Ramírez','Investigación en economía política']
  ];
  post.laminas=equipoDemo.map(([id,titulo,cuerpo])=>{
    const imagen='demo/'+id;
    fotos.set(imagen,{url:'../assets/equipo/'+id+'-480.jpg',ancho:480,alto:480,vertical:true});
    return {tipo:'gancho',titulo,cuerpo,fuente:'Núcleo IA',alt:titulo,imagen};
  });
  post.laminas.forEach((lamina,i)=>{
    const clave='nucleo-sala-demo-encuadre-'+lamina.imagen;
    clavesDemo.set(lamina,clave);
    try{
      const {imagen,recorte}=JSON.parse(window.localStorage.getItem(clave))||{};
      if(!fotos.has(imagen)||!recorte)return;
      const {x,y,zoom,sombra}=recorte;
      if(![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=100)||
         !Number.isInteger(zoom)||zoom<100||zoom>400||!Number.isInteger(sombra)||sombra<0||sombra>85)return;
      Object.assign(lamina,{imagen,recorte:{x,y,zoom,sombra}});
      recordarEncuadre(i);
    }catch{}
  });
  $('ayuda-encuadre').textContent='La demo guarda los encuadres de ejemplo en este navegador si el almacenamiento está disponible.';
  $('entrando').hidden=true;$('app').hidden=false;$('usuario').textContent=usuario;
  const banner=document.createElement('p');banner.textContent='Demostración local · solo guarda encuadres de ejemplo · no publica';banner.className='demo-banner';$('app').prepend(banner);
  renderRadar([]);renderLibrary();renderConfig(Array.from({length:30},(_,i)=>({id:'f'+i,nombre:'Fuente de ejemplo '+(i+1),peso:1,aceptados:0,descartados:0})));renderPosts();fillEditor();syncControls();
} else entrarDirecto();
