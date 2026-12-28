const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = s => { try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
let db, usuario='', candidatos=[], historias=[], temaActual=null, papers=[], prompts=[], config=[], posts=[], inscritos=[], post, current=0, candidateId=null;
// Fotos del borrador abierto: ruta privada → {url, vertical, file pendiente de subir}. La general va en post.imagen_privada; la propia, en lamina.imagen.
const fotos=new Map();let modoFoto='',marcadas=new Set();
let imageSelection=0, imageValidation=false;
let dirty=true, busy=false, avisoWeb=''; // avisoWeb: avance o error de la publicación, junto al botón
const blankSlide = () => ({tipo:'contexto',titulo:'', cuerpo:'', fuente:'', alt:''});
// Cada tipo de lámina tiene su rótulo y su diseño (ver sala.css, .slide[data-tipo]).
const ROTULOS={gancho:'NÚCLEO IA',hecho:'QUÉ PASÓ',contexto:'CONTEXTO',dato:'EL DATO',cita:'LA CITA',implicancias:'QUÉ IMPLICA',reflexion:'PARA PENSAR',limites:'LO QUE NO SABEMOS',pregunta:'TU OPINIÓN'};
const blankNota = () => ({titulo:'',bajada:'',cuerpo:'',fuentes:[],foto:false,foto_alt:'',revisor:'',correccion:''});
const blankPost = () => ({nota:blankNota(),laminas:[blankSlide()],descripcion:'',formato:'noticia explicada',tipo_gancho:'hallazgo contraintuitivo',credito_imagen:'',imagen_privada:null,encuadre:50,oscurecimiento:20,checklist:{},estado:'borrador'});
post=blankPost();
function notify(text){ $('notice').textContent=text; }
$('notice').onclick=()=>notify('');
// El almacenamiento del navegador puede estar bloqueado o dañado: nunca debe impedir que la sala abra.
const guardado={leer(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}},poner(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}}};
function tab(name){ document.querySelectorAll('.page').forEach(e=>e.hidden=e.id!==name); document.querySelectorAll('nav button').forEach(e=>e.classList.toggle('active',e.dataset.tab===name)); if(name==='editor') updatePreview(); }
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.tab)));
const form=$('login-form'), stored=guardado.leer('nucleo-sala-conexion')||{};
// conexion.js trae la URL, la clave pública y el correo de la sala: así los miembros solo escriben la contraseña.
const fijo=window.SALA_CONEXION||{};
for(const k of ['url','anon','email']) form.elements[k].value=fijo[k]||stored[k]||'';
if(fijo.url&&fijo.anon&&fijo.email) form.querySelector('details').hidden=true; else if(!stored.url) form.querySelector('details').open=true;
async function conectar(values){const u=new URL(values.url); if(u.protocol!=='https:' || !u.hostname.endsWith('.supabase.co') || u.username || u.password || u.port || u.pathname !== '/') throw Error('Usa la URL HTTPS del proyecto en supabase.co, sin ruta.');
 const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm'); db=createClient(values.url,values.anon);}
async function abrirSala(){usuario=stored.nombre||'Equipo Núcleo IA';$('usuario').textContent=stored.nombre||'';$('entrando').hidden=$('login').hidden=true;$('app').hidden=false;await refresh();await recuperarBorrador()}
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
function usarRadar(d){if(d.candidatos)candidatos=d.candidatos;if(d.historias)historias=d.historias;renderRadar(d.trabajos);renderLibrary()}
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
 if(jobs)$('trabajos').innerHTML=jobs.sort((a,b)=>String(b.creado_en).localeCompare(String(a.creado_en))).slice(0,10).map(j=>`<div class="item"><strong>${esc(j.tipo)}</strong><p>${esc(j.estado)}${j.detalle?' · '+esc(j.detalle):''}</p><small>${esc(j.solicitado_por||'Programado')}</small></div>`).join('')||'<p class="empty">Aún no hay investigaciones registradas.</p>';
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
// Mientras la investigación corre, recarga cada 20 s hasta que termine (máximo 40 min).
function seguirTrabajo(id,vueltas=120){if(!id||!vueltas)return;setTimeout(async()=>{const {data}=await db.from('trabajos').select('estado,detalle').eq('id',id).single();await refreshRadar();
 if(busy){seguirTrabajo(id,vueltas-1);return}if(data&&['completado','error'].includes(data.estado))notify(data.estado==='completado'?'Investigación lista: '+(data.detalle||'revisa los temas nuevos.'):'La investigación falló: '+(data.detalle||''));else seguirTrabajo(id,vueltas-1)},20000)}
$('lanzar').onclick=async()=>{const b=$('lanzar');b.disabled=true;try{const data=await invoke('lanzar',{tipo:$('radar-tipo').value,nombre:usuario});notify('Investigando… suele tardar entre 5 y 15 minutos. Los temas aparecerán aquí solos.');await refreshRadar();seguirTrabajo(data?.id);}catch(err){notify(`No se pudo lanzar la investigación: ${err.message}`)}finally{b.disabled=false}};
function renderLibrary(){const term=$('buscar-texto').value.trim().toLowerCase();const cs=historias.filter(h=>h.estado==='guardado'&&`${h.titulo} ${h.resumen}`.toLowerCase().includes(term));const nsg=candidatos.filter(c=>c.estado==='guardado'&&`${c.titulo} ${c.titulo_es} ${c.resumen} ${c.resumen_es}`.toLowerCase().includes(term));const ps=papers.filter(p=>`${p.titulo} ${p.abstract}`.toLowerCase().includes(term));$('resultados-biblioteca').innerHTML=[...cs.map(cardHistoria),...nsg.map(cardNota),...ps.map(p=>`<article class="item"><h3>${esc(p.titulo)}</h3><p>${esc((p.hallazgo&&p.hallazgo!=='no consta'?p.hallazgo:'')||p.abstract||'Ficha pendiente')}</p>${p.citas&&Object.keys(p.citas).length?`<details><summary>Ficha con citas</summary><dl>${[['pregunta','Pregunta'],['metodo','Método'],['n','Muestra'],['hallazgo','Hallazgo'],['limites','Límites']].map(([k,t])=>`<dt>${t}</dt><dd>${esc(p[k]||'no consta')}${p.citas[k]&&p.citas[k]!==p[k]?`<br><q>${esc(p.citas[k])}</q>`:''}</dd>`).join('')}</dl></details>`:''}<small>${p.texto_fuente?'Ficha desde '+esc(p.texto_fuente):p.ficha_basada_en_abstract?'Ficha basada en el resumen':'Ficha basada en texto completo'}${p.doi?' · DOI '+esc(p.doi):''}</small>${safeUrl(p.url_abierta||p.url)?`<p><a href="${esc(safeUrl(p.url_abierta||p.url))}" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a></p>`:''}<div class="actions"><button type="button" data-accion="paper" data-id="${esc(p.id)}" class="primary">Hacer borrador</button></div>${p.doi?`<button type="button" data-expandir="${esc(p.id)}">Expandir citas y referencias</button><div class="expansion" aria-live="polite"></div>`:''}</article>`)].join('')||'<p class="empty">No hay resultados para esta búsqueda.</p>';}
$('resultados-biblioteca').onclick=async e=>{const button=e.target.closest('button[data-expandir]');if(!button)return;const paper=papers.find(p=>String(p.id)===button.dataset.expandir),box=button.closest('article').querySelector('.expansion');if(!paper?.doi)return;button.disabled=true;box.textContent='Consultando citas y referencias…';try{const data=await invoke('expandir',{identificador:paper.doi});const list=(title,items)=>`<h4>${esc(title)}</h4>`+(Array.isArray(items)&&items.length?`<ul>${items.slice(0,20).map(x=>`<li>${esc(x.titulo)}${x.anio?' · '+esc(x.anio):''}${x.autores?.length?' · '+esc(x.autores.join(', ')):''}${x.doi?' · DOI '+esc(x.doi):''} · ${esc(x.citas??0)} citas</li>`).join('')}</ul>`:'<p>Sin resultados.</p>');box.innerHTML=list('Referencias',data.referencias)+list('Trabajos que lo citan',data.citas)}catch(err){box.textContent='No se pudo expandir: '+err.message}finally{button.disabled=false}};
$('buscar-texto').oninput=renderLibrary;
$('buscar-semantica').onclick=async()=>{const q=$('buscar-texto').value.trim();if(!q){notify('Escribe una búsqueda.');return;}try{const {data,error}=await db.functions.invoke('buscar',{body:{consulta:q}});if(error)throw error;$('resultados-biblioteca').innerHTML=(data.resultados||[]).map(r=>`<article class="item"><h3>${esc(r.titulo)}</h3><small>${esc(r.tipo)} · similitud ${Math.round((r.similitud||0)*100)} %</small>${safeUrl(r.url)?`<p><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a></p>`:''}</article>`).join('')||'<p class="empty">No se encontraron temas parecidos.</p>';}catch(err){notify('La búsqueda semántica no está disponible: '+err.message)}};
// Fuentes y crédito de la foto: una sola línea chica en la última lámina.
function creditos(){const f=[...new Set(post.laminas.map(l=>(l.fuente||'').trim()).filter(Boolean))],c=(post.credito_imagen||'').trim();return [f.length?'Fuente: '+f.join(' · '):'',c?'Foto: '+c:''].filter(Boolean).join(' — ')}
// Cada lámina usa su foto propia o la general (post.imagen_privada), salvo que se la hayan quitado.
const rutaDe=i=>{const l=post.laminas[i];return l.sin_foto?null:l.imagen||post.imagen_privada||null};
const fotoDe=i=>fotos.get(rutaDe(i));
const ajustesFoto=()=>post.laminas[current].imagen?post.laminas[current]:post;
// Las láminas seguidas con la misma foto se la reparten de a dos, mitad y mitad, con un encuadre distinto por par. La general vuelve desenfocada al cierre.
function composicion(i){const n=post.laminas.length,foto=fotoDe(i),cierre=k=>k>0&&k===n-1&&!post.laminas[k].imagen,igual=k=>k>=0&&k<n&&!cierre(k)&&rutaDe(k)===rutaDe(i);
 let inicio=i;while(!cierre(i)&&igual(inicio-1))inicio--;const pos=i-inicio,par=i-pos%2,mitad=foto&&!foto.vertical&&!cierre(i)&&igual(par)&&igual(par+1)?(pos%2?'der':'izq'):'';
 let antes=pos;if(!post.laminas[i].imagen){antes=0;for(let k=0;k<(mitad?par:i);k++)if(igual(k))antes++}
 return {foto,mitad,vez:Math.floor((antes+(mitad?0:1))/2),tipoFoto:i===0?'portada':!foto?'':cierre(i)?'cierre':'interior'}}
const DETALLES=[['1','50% 50%'],['1.4','30% 45%'],['1.25','75% 40%'],['1.5','55% 60%']];
function updatePreview(){const slide=post.laminas[current],n=post.laminas.length; const tipo=ROTULOS[slide.tipo]?slide.tipo:(current===0?'gancho':'contexto');$('preview').dataset.tipo=tipo;
 const {foto,tipoFoto,mitad,vez}=composicion(current),ajustes=ajustesFoto();for(const [k,v] of [['foto',tipoFoto],['mitad',mitad]])if(v)$('preview').dataset[k]=v;else delete $('preview').dataset[k];$('preview').classList.toggle('sin-titulo',!slide.titulo.trim());$('preview').classList.toggle('largo',(slide.titulo+' '+slide.cuerpo).split(/\s+/).length>45);$('vista-rotulo').textContent=tipo==='gancho'?'':ROTULOS[tipo];$('vista-titulo').textContent=slide.titulo;$('vista-cuerpo').textContent=slide.cuerpo;$('vista-fuente').textContent=current===n-1?creditos():'';$('vista-numero').textContent=`${String(current+1).padStart(2,'0')} / ${String(post.laminas.length).padStart(2,'0')}`;$('contador').textContent=`${current+1} / ${post.laminas.length}`;$('preview').querySelector('.slide-photo').style.backgroundImage=foto?`url("${foto.url}")`:'';const [zoom,centro]=tipoFoto==='interior'?DETALLES[vez%DETALLES.length]:DETALLES[0];Object.assign($('preview').querySelector('.slide-photo').style,{backgroundPosition:`${ajustes.encuadre??50}% ${ajustes.encuadre??50}%`,scale:zoom,transformOrigin:centro});$('preview').querySelector('.slide-veil').style.background=`rgba(0,0,0,${(ajustes.oscurecimiento??20)/100})`;$('anterior').hidden=current===0;$('siguiente').hidden=current===n-1;$('foto-contador').textContent=$('contador').textContent;renderFotos(); const w=$('preview-wrap').clientWidth; $('preview-wrap').style.height=`${w*1.25}px`;$('preview').style.transform=`scale(${w/1080})`;ajustarTexto();
 // La sombra parte 300 px sobre el texto: con poco texto se ve más foto y con mucho se sigue leyendo.
 const sombra=$('preview').querySelector('.slide-bottom'),y=(partes()[0].getBoundingClientRect().top-$('preview').getBoundingClientRect().top)*1080/w;sombra.style.top=tipoFoto==='interior'&&w?Math.max(0,Math.round(y-300))+'px':'';}
// Achica el texto lo justo para que no choque con el pie; si aun así no cabe, se avisa al preparar.
function partes(){const p=$('preview');return [p.querySelector('.slide-content > div:nth-child(2)'),p.querySelector('footer'),p.querySelector('.slide-label')]}
function cabe(){const [c,f,r]=partes(),b=c.getBoundingClientRect();return b.bottom<=f.getBoundingClientRect().top&&b.top>=r.getBoundingClientRect().bottom-1&&c.scrollWidth<=c.clientWidth+1}
function ajustarTexto(){const [c]=partes();for(const k of [1,.92,.84,.77,.7,.64]){c.style.zoom=k;if(cabe())return}}
new ResizeObserver(updatePreview).observe($('preview-wrap'));
function fillEditor(){ const formatos=[...$('formato').options].map(o=>o.value);if(formatos.length&&!formatos.includes(post.formato))post.formato=formatos[0];$('encuadre').value=String(ajustesFoto().encuadre??50);$('oscurecer').value=String(ajustesFoto().oscurecimiento??20);const idea=post.sugerencia_imagen||{};for(const k of ['mostrar','busqueda','prompt_ia'])$('idea-'+k).value=idea[k]||'';enlaceGoogle(); $('fuente-primaria').value=post.fuente_primaria||'';$('credito').value=post.credito_imagen||'';const s=post.laminas[current];$('tipo-lamina').value=ROTULOS[s.tipo]?s.tipo:(current===0?'gancho':'contexto');for(const id of ['titulo','cuerpo','fuente','alt'])$(id).value=s[id]||'';for(const id of ['formato','gancho','descripcion'])$(id).value=post[({gancho:'tipo_gancho'}[id]||id)]||'';updatePreview();renderNota();}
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
for(const id of ['encuadre','oscurecer'])$(id).oninput=()=>{const ruta=post.laminas[current].imagen;for(const x of ruta?post.laminas.filter(l=>l.imagen===ruta):[post])x[id==='encuadre'?'encuadre':'oscurecimiento']=Number($(id).value);marcarCambio();updatePreview()};
async function imagenValida(file){
 const tipos={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'},ext=tipos[file.type];
 if(!ext||file.size<12||file.size>8*1024*1024)throw Error('Usa una imagen JPEG, PNG o WebP de hasta 8 MB.');
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const ok=ext==='jpg'?b[0]===255&&b[1]===216&&b[2]===255:ext==='png'?[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n):String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 if(!ok)throw Error('El contenido no corresponde al formato de imagen indicado.');
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();return {url,ext,ancho:img.naturalWidth,alto:img.naturalHeight}}catch{URL.revokeObjectURL(url);throw Error('La imagen no se pudo abrir.')}
}
$('imagen').onchange=()=>usarImagen($('imagen').files[0]);
// Imagen desde el archivo, pegada (Cmd+V con una imagen copiada, por ejemplo desde Google Imágenes) o arrastrada al editor.
async function usarImagen(file){if(!file)return;if(busy){notify('Espera a que termine lo que está en curso y pega la foto de nuevo.');return}const selection=++imageSelection,destino=elegidas().map(i=>post.laminas[i]);if(!destino.length){notify('Marca al menos una lámina para la foto.');$('imagen').value='';return}imageValidation=true;marcarCambio();try{const {url,ext,ancho,alto}=await imagenValida(file);if(selection!==imageSelection){URL.revokeObjectURL(url);return}const ruta=`fondos/${crypto.randomUUID()}.${ext}`;fotos.set(ruta,{url,vertical:ancho/alto<1.2,file});$('imagen').value='';ponerFoto(ruta,destino);if(ancho&&ancho<1200)notify(`La foto mide ${ancho} px de ancho y se puede ver borrosa. Si puedes, usa una de 1.600 px o más.`)}catch(err){if(selection===imageSelection){$('imagen').value='';notify(err.message)}}finally{if(selection===imageSelection){imageValidation=false;syncControls()}}}
const imagenDe=items=>[...(items||[])].map(x=>x.kind==='file'?x.getAsFile():x).find(f=>f&&/^image\/(jpeg|png|webp)$/.test(f.type));
document.addEventListener('paste',e=>{if($('editor').hidden||['INPUT','TEXTAREA'].includes(e.target.tagName)&&!['range','file','checkbox'].includes(e.target.type))return;const f=imagenDe(e.clipboardData?.items);if(f){e.preventDefault();notify('Imagen pegada.');usarImagen(f)}});
for(const z of [$('preview-wrap'),$('zona-imagen')]){z.addEventListener('dragover',e=>{e.preventDefault();z.classList.add('soltar')});z.addEventListener('dragleave',()=>z.classList.remove('soltar'));z.addEventListener('drop',e=>{e.preventDefault();z.classList.remove('soltar');const f=imagenDe(e.dataTransfer?.files);if(f)usarImagen(f);else notify('Suelta una imagen JPG, PNG o WebP.')})}
// Láminas que reciben la foto. Sin elección a mano: la primera foto va a todas y las siguientes solo a la lámina que se ve.
const modoActual=()=>modoFoto||(!rutasFotos().length||current===0&&!post.laminas.some(l=>l.imagen||l.sin_foto)?'todas':'esta');
function elegidas(){const m=modoActual();return post.laminas.map((_,i)=>i).filter(i=>m==='todas'||(m==='esta'?i===current:m==='adelante'?i>=current:marcadas.has(i)))}
// ruta null quita la foto. Puesta en todas pasa a ser la general: también la reciben las láminas que se agreguen después.
function ponerFoto(ruta,laminas){const todas=laminas.length===post.laminas.length,numeros=laminas.map(l=>post.laminas.indexOf(l)+1),previa=post.laminas.find(l=>l.imagen===ruta)||{},ajustes={encuadre:previa.encuadre??50,oscurecimiento:previa.oscurecimiento??20};
 if(todas){if(ruta&&ruta!==post.imagen_privada){post.encuadre=ajustes.encuadre;if(previa.imagen)post.oscurecimiento=ajustes.oscurecimiento}post.imagen_privada=ruta}
 for(const l of laminas){for(const k of ['imagen','encuadre','oscurecimiento','sin_foto'])delete l[k];if(todas)continue;if(!ruta){if(post.imagen_privada)l.sin_foto=true}else if(ruta!==post.imagen_privada)Object.assign(l,{imagen:ruta,...ajustes})}
 modoFoto='';imageSelection++;imageValidation=false;marcarCambio();fillEditor();
 notify(`${ruta?'Foto puesta en':'Foto quitada de'} ${todas&&numeros.length>1?'todas las láminas':numeros.length===1?'la lámina '+numeros[0]:'las láminas '+numeros.slice(0,-1).join(', ')+' y '+numeros.at(-1)}.`)}
function renderFotos(){const sel=new Set(elegidas()),fondo=r=>fotos.has(r)?`url("${fotos.get(r).url}")`:'';$('imagen-destino').value=modoActual();
 const lista=(caja,n)=>{while(caja.children.length>n)caja.lastChild.remove();while(caja.children.length<n){const b=document.createElement('button');b.type='button';b.disabled=busy;caja.append(b)}return [...caja.children]};
 lista($('foto-laminas'),post.laminas.length).forEach((b,i)=>{b.textContent=i+1;b.style.backgroundImage=fondo(rutaDe(i));b.setAttribute('aria-pressed',sel.has(i));b.classList.toggle('viendo',i===current);b.setAttribute('aria-label',`Lámina ${i+1}${i===current?', la que estás viendo':''}${fotoDe(i)?', con foto':', sin foto'}`);b.onclick=()=>{marcadas=new Set(elegidas());marcadas.has(i)?marcadas.delete(i):marcadas.add(i);modoFoto='elegir';renderFotos()}});
 $('foto-usadas-caja').hidden=!fotos.size;const rutas=[...fotos.keys()];
 lista($('foto-usadas'),rutas.length).forEach((b,i)=>{b.style.backgroundImage=fondo(rutas[i]);b.setAttribute('aria-label',`Poner la foto ${i+1} en las láminas marcadas`);b.onclick=()=>{const d=elegidas();if(d.length)ponerFoto(rutas[i],d.map(k=>post.laminas[k]));else notify('Marca al menos una lámina para la foto.')}})}
$('imagen-destino').onchange=()=>{if($('imagen-destino').value==='elegir')marcadas=new Set(elegidas());modoFoto=$('imagen-destino').value;renderFotos()};
$('quitar-imagen').onclick=()=>{const d=elegidas();if(d.length)ponerFoto(null,d.map(i=>post.laminas[i]));else notify('Marca al menos una lámina.')};
const llena=()=>{if(post.laminas.length<10)return false;notify('Instagram y la sala usan hasta 10 láminas.');return true};
const irA=n=>{current=Math.min(post.laminas.length-1,Math.max(0,n));fillEditor()};
for(const id of ['anterior','foto-anterior'])$(id).onclick=()=>irA(current-1);for(const id of ['siguiente','foto-siguiente'])$(id).onclick=()=>irA(current+1);
document.addEventListener('keydown',e=>{if(busy||$('app').hidden||$('editor').hidden||e.metaKey||e.ctrlKey||e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key)||e.target.closest?.('input,textarea,select'))return;e.preventDefault();irA(current+(e.key==='ArrowLeft'?-1:1))});
$('duplicar').onclick=()=>{if(llena())return;modoFoto='';post.laminas.splice(current+1,0,{...post.laminas[current]});current++;marcarCambio();fillEditor()};$('agregar').onclick=()=>{if(llena())return;modoFoto='';post.laminas.splice(current+1,0,blankSlide());current++;marcarCambio();fillEditor()};$('eliminar').onclick=()=>{if(post.laminas.length<2){notify('Debe quedar al menos una lámina.');return;}modoFoto='';post.laminas.splice(current,1);current=Math.min(current,post.laminas.length-1);marcarCambio();fillEditor()};
for(const [id,delta] of [['mover-izq',-1],['mover-der',1]])$(id).onclick=()=>{const n=current+delta;if(n<0||n>=post.laminas.length)return;modoFoto='';[post.laminas[current],post.laminas[n]]=[post.laminas[n],post.laminas[current]];current=n;marcarCambio();fillEditor()};
$('nuevo-post').onclick=()=>{if(dirty&&!confirm('Hay cambios sin guardar. ¿Crear un borrador nuevo?'))return;post=blankPost();candidateId=null;temaActual=null;alternas={base:'',urls:[]};respaldar(null);current=0;clearImage();dirty=true;renderHooks();fillEditor();syncControls();notify('Nuevo borrador local.');};
function clearImage(){avisoWeb='';modoFoto='';imageSelection++;imageValidation=false;for(const f of fotos.values())URL.revokeObjectURL(f.url);fotos.clear();$('imagen').value=''}
// Respaldo en este navegador: si se cierra la pestaña o se cae la sesión, el borrador vuelve al entrar.
const RESPALDO='nucleo-sala-respaldo';
// Las fotos sin subir no caben en el respaldo: se guarda el borrador sin su referencia.
const conTexto=(p=post)=>!!(p.nota?.titulo||p.nota?.bajada||p.nota?.cuerpo)||p.laminas.some(l=>l.titulo||l.cuerpo);
function respaldar(p){const subida=r=>r&&!fotos.get(r)?.file?r:undefined;guardado.poner(RESPALDO,p&&conTexto(p)?{post:{...p,imagen_privada:subida(p.imagen_privada)??null,laminas:p.laminas.map(l=>({...l,imagen:subida(l.imagen)}))}}:null)}
const rutasFotos=()=>[...new Set([post.imagen_privada,...post.laminas.map(l=>l.imagen)].filter(Boolean))];
function normalizarPost(p){return {...blankPost(),...p,nota:{...blankNota(),...p.nota},checklist:p.checklist||{},laminas:(Array.isArray(p.laminas)&&p.laminas.length?p.laminas:[blankSlide()]).map(l=>({...l,titulo:l?.titulo||'',cuerpo:l?.cuerpo||'',fuente:l?.fuente||'',alt:l?.alt||''}))}}
async function recuperarBorrador(){const r=guardado.leer(RESPALDO)?.post;if(!r||conTexto())return;post=normalizarPost(r);current=0;dirty=true;renderHooks();fillEditor();syncControls();notify('Recuperé el borrador que quedó sin guardar. Está en el Editor; si tenía fotos nuevas, cárgalas otra vez.');await cargarFotos().catch(err=>notify('Recuperé el borrador que quedó sin guardar, pero '+err.message))}
async function cargarFotos(){const fallas=[];await Promise.all(rutasFotos().filter(r=>!fotos.has(r)).map(async ruta=>{try{if(!/^fondos\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i.test(ruta))throw Error();const {data,error}=await db.storage.from('imagenes-privadas').download(ruta);if(error||!data)throw Error();const url=URL.createObjectURL(data),img=new Image();img.src=url;await img.decode().catch(()=>{});fotos.set(ruta,{url,vertical:img.naturalWidth/img.naturalHeight<1.2})}catch{fallas.push(ruta)}}));fillEditor();if(fallas.length)throw Error(`no se pudo cargar ${fallas.length===1?'una foto':fallas.length+' fotos'}; ábrelo de nuevo o vuelve a subirla.`)}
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
  $('faltantes').textContent=publicada?'Esta nota ya está publicada. Si cambias algo, podrás publicar la corrección.':enCurso?'':falta.length?'Para publicar falta: '+falta.join('; ')+'.':'Todo listo para publicar.';$('faltantes').classList.toggle('listo',!falta.length);
  $('nota-foto-caja').hidden=!post.nota.foto;$('nota-correccion-caja').hidden=!post.publicado_en;$('redactar-nota').disabled=ocupado;
  $('publicar-web').textContent=post.publicado_en&&!publicada?'Publicar la corrección':'Publicar en la web';$('comprobar-web').hidden=!['publicado','publicando'].includes(post.estado);
  if(!publicada)$('estado-web').textContent=avisoWeb||(post.estado==='publicando'?'La publicación quedó a medias. Comprueba en el sitio para cerrarla; mientras tanto no se puede publicar otra nota.':post.publicado_en?'La nota sigue en el sitio como estaba. Los cambios se verán cuando publiques la corrección.':'');
  $('estado-post').textContent=(post.publicado_en&&post.estado!=='publicado'?'Corrección de una nota publicada · ':'')+(dirty?'Cambios sin guardar':post.estado==='publicado'?'Publicada':post.estado==='publicando'?'Publicación en curso o a medias':'Borrador guardado');
}
function setBusy(value){busy=value;for(const e of document.querySelectorAll('#editor button, #editor input, #editor textarea, #editor select'))e.disabled=value;syncControls()}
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
 try{const a=document.createElement('a');a.href=await aJpeg(await cargarExportador(),caja.querySelector('.slide'));a.download=`webinar-${p.id}.jpg`;a.click();notify('Imagen descargada.')}
 catch(err){notify('No se pudo descargar: '+(err?.message||'una imagen no cargó'))}finally{boton.disabled=false}
};
async function accionWebinar(body,listo){document.querySelectorAll('#webinars button').forEach(b=>b.disabled=true);notify('Un momento…');
 try{const d=await invoke('webinars',body);await refresh();notify(listo(d))}catch(err){notify('No se pudo completar: '+err.message)}finally{document.querySelectorAll('#webinars button').forEach(b=>b.disabled=false);$('inscritos-descargar').disabled=!inscritos.length;renderPiezas()}}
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
$('abrir-post').onclick=async()=>{const p=posts.find(x=>x.id===$('post-lista').value);if(!p){notify('Selecciona un borrador.');return}if(dirty&&conTexto()&&!confirm('Hay cambios sin guardar. ¿Abrir el borrador seleccionado?'))return;setBusy(true);try{post=normalizarPost(structuredClone(p));candidateId=post.candidato_id;temaActual=null;alternas={base:'',urls:[]};respaldar(null);current=0;clearImage();dirty=false;renderHooks();fillEditor();if(post.estado==='publicado')comprobarSitio(post.id);await cargarFotos();notify(post.estado==='publicado'?'Nota publicada abierta. Si cambias algo y guardas, empieza una corrección: el sitio no cambia hasta que la publiques.':'Borrador abierto.')}catch(err){notify('Borrador abierto, pero '+err.message)}finally{setBusy(false)}};
async function guardar(){for(const ruta of rutasFotos()){const f=fotos.get(ruta);if(!f?.file)continue;const {error}=await db.storage.from('imagenes-privadas').upload(ruta,f.file,{contentType:f.file.type,upsert:false});if(error&&!/exist|duplicate/i.test(error.message))throw Error('una foto no se pudo subir. Intenta de nuevo o quítala.');delete f.file}const data=await invoke('guardar_post',post);post.id=data.id;post.revision=data.revision;post.estado=data.estado;dirty=false;respaldar(null);await refresh()}
$('guardar-post').onclick=async()=>{if(!db)return;if(imageValidation){notify('Espera a que termine la validación de la imagen.');return}setBusy(true);try{await guardar();notify('Borrador guardado.')}catch(err){notify('No se pudo guardar: '+err.message)}finally{setBusy(false)}};
$('redactar').onclick=async()=>{if(busy)return;if(!post.fuente_primaria){notify('Pega primero el enlace de la fuente.');$('fuente-primaria').focus();return}if(post.laminas.some(l=>l.titulo||l.cuerpo)&&!confirm(`Esto reemplazará las láminas actuales${post.laminas.some(l=>l.imagen)?' y sus fotos propias':''}. ¿Continuar?`))return;setBusy(true);notify('Escribiendo el borrador: leo la fuente, redacto y verifico. Tarda entre 1 y 2 minutos; no cierres esta pestaña.');try{const data=await invoke('redactar',{alternativas:post.fuente_primaria===alternas.base?alternas.urls:[],fuente_primaria:post.fuente_primaria,formato:post.formato,tipo_gancho:post.tipo_gancho,tema:temaActual});if(!Array.isArray(data?.borrador?.laminas))throw Error('El servidor no entregó láminas.');modoFoto='';post.laminas=normalizarPost(data.borrador).laminas;post.descripcion=data.borrador.descripcion||'';post.sugerencia_imagen=data.borrador.sugerencia_imagen;post.ganchos=data.borrador.ganchos||[];if(data.formato)post.formato=data.formato;if(data.tipo_gancho)post.tipo_gancho=data.tipo_gancho;usarFuente(data);current=0;marcarCambio();renderHooks();fillEditor();notify([data.advertencia||'Revisa cada afirmación y cifra en la fuente.',...(data.alertas||[])].join(' · '))}catch(err){notify('No se pudo redactar: '+err.message)}finally{setBusy(false)}};
// Si el medio bloquea la lectura, el servidor usa otra nota del mismo hecho: se cambia el enlace y se dice.
function usarFuente(data){if(!data.fuente_primaria||data.fuente_primaria===post.fuente_primaria)return;post.fuente_primaria=alternas.base=data.fuente_primaria;data.alertas=[...(data.alertas||[]),'La fuente principal bloquea la lectura automática: se usó '+host(data.fuente_primaria)]}
$('redactar-nota').onclick=async()=>{if(busy)return;if(!post.fuente_primaria){notify('Pega primero el enlace de la fuente.');$('fuente-primaria').focus();return}
 const n=post.nota;if((n.titulo||n.bajada||n.cuerpo)&&!confirm('Esto reemplazará el título, la bajada y el texto de la nota. ¿Continuar?'))return;
 setBusy(true);notify('Escribiendo la nota: leo la fuente, redacto y verifico. Tarda entre 1 y 2 minutos; no cierres esta pestaña.');
 try{const data=await invoke('redactar',{pieza:'nota',alternativas:post.fuente_primaria===alternas.base?alternas.urls:[],fuente_primaria:post.fuente_primaria,formato:post.formato,tipo_gancho:post.tipo_gancho,tema:temaActual});if(!data?.nota?.cuerpo)throw Error('El servidor no entregó la nota.');
  // Las fuentes que alguien ya agregó se conservan detrás de la primaria.
  const {fuentes,...texto}=data.nota,otras=n.fuentes.filter(f=>f.url&&f.url!==fuentes[0].url&&f.url!==post.fuente_primaria);usarFuente(data);Object.assign(n,texto,{fuentes:[...fuentes,...otras].slice(0,8)});marcarCambio();fillEditor();
  notify([data.advertencia||'Revisa cada afirmación y cifra en la fuente.',...(data.alertas||[])].join(' · '))}catch(err){notify('No se pudo redactar la nota: '+err.message)}finally{setBusy(false)}};
function renderHooks(){ $('ganchos').innerHTML='<option value="">Elige un gancho</option>'+(post.ganchos||[]).map((h,i)=>`<option value="${i}">${esc(h.tipo)}: ${esc(h.texto)}</option>`).join('') }
$('ganchos').onchange=()=>{if($('ganchos').value==='')return;const h=post.ganchos?.[Number($('ganchos').value)];if(!h)return;post.tipo_gancho=h.tipo;post.laminas[0].titulo=h.texto;marcarCambio();fillEditor()};
async function reescribir(tipo){const contenido=tipo==='gancho'?{texto:post.laminas[0].titulo}:Object.fromEntries(['tipo','titulo','cuerpo','fuente','alt'].map(k=>[k,post.laminas[current][k]]));if(!post.fuente_primaria){notify('Pega primero el enlace de la fuente.');return}setBusy(true);notify('Reescribiendo…');try{const data=await invoke('reescribir',{fuente_primaria:post.fuente_primaria,formato:post.formato,tipo_gancho:post.tipo_gancho,tipo,instrucciones:$('instrucciones').value,contenido});if(!data?.contenido)throw Error('El servidor no entregó texto.');if(tipo==='gancho')post.laminas[0].titulo=data.contenido.texto;else post.laminas[current]={...post.laminas[current],...data.contenido};marcarCambio();fillEditor();notify(data.advertencia||'Revisa el texto con la fuente.')}catch(err){notify('No se pudo reescribir: '+err.message)}finally{setBusy(false)}}
$('reescribir-lamina').onclick=()=>reescribir('lamina');$('reescribir-gancho').onclick=()=>reescribir('gancho');
const OPCIONES={width:1080,height:1350,pixelRatio:1,quality:.92,style:{transform:'none'}},SAFARI=/^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
async function cargarExportador(){
 const {toJpeg}=await import('https://cdn.jsdelivr.net/npm/html-to-image@1.11.13/+esm');await document.fonts.ready;
 if(!document.fonts.check('700 80px Inter')||!document.fonts.check('400 38px Inter'))throw Error('No cargaron las tipografías. Revisa la conexión y vuelve a intentar.');
 return toJpeg;
}
// Safari entrega las primeras copias sin imágenes: se repite antes de usar la buena.
async function aJpeg(toJpeg,nodo){if(SAFARI)for(let k=0;k<2;k++)await toJpeg(nodo,OPCIONES);return toJpeg(nodo,OPCIONES)}
async function prepararImagenes(){
 if(imageValidation)throw Error('Espera a que termine la validación de la imagen.');
 if(rutasFotos().some(r=>!fotos.has(r)))throw Error('Una foto del borrador no cargó. Ábrelo de nuevo o vuelve a subirla.');
 const toJpeg=await cargarExportador();
 const before=current, imgs=[];
 try{for(let n=0;n<post.laminas.length;n++){current=n;updatePreview();const preview=$('preview');
  if(!cabe())throw Error(`El texto de la lámina ${n+1} no cabe. Acórtalo un poco.`);
  if(SAFARI)for(let k=0;k<2;k++)await toJpeg(preview,OPCIONES);
  // Diez láminas con foto tienen que caber juntas en el envío (9 MB): si una pesa más de su parte, baja la calidad.
  let url;for(const quality of [.92,.84,.76,.68]){url=await toJpeg(preview,{...OPCIONES,quality});if(url.length<1_150_000)break}if(!url.startsWith('data:image/jpeg;base64,'))throw Error('La imagen no se exportó como JPEG.');
  const base64=url.split(',')[1];if(base64.length>2666668)throw Error('Una lámina supera el tamaño permitido.');imgs.push(base64)}
  if(imgs.reduce((n,s)=>n+s.length,0)>11_800_000)throw Error('El conjunto de imágenes supera el tamaño permitido.');return imgs;
 }finally{current=before;fillEditor()}
}
$('descargar').onclick=async()=>{setBusy(true);notify('Armando las láminas…');try{const [{default:JSZip},images]=await Promise.all([import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),prepararImagenes()]);const zip=new JSZip();images.forEach((data,i)=>zip.file(`lamina-${String(i+1).padStart(2,'0')}.jpg`,data,{base64:true}));const blob=await zip.generateAsync({type:'blob'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='carrusel-nucleo-ia.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);notify('Láminas descargadas.')}catch(err){notify('No se pudo descargar: '+err.message)}finally{setBusy(false)}};
$('copiar').onclick=async()=>{try{await navigator.clipboard.writeText(post.descripcion);notify('Descripción copiada.')}catch{notify('No se pudo copiar; selecciona la descripción en el editor.')}};
// Un solo botón: guarda, arma las láminas, muestra los avisos, aprueba y publica.
// La foto de la nota sale de la lámina 1, recortada a 1500 × 1000 con su mismo encuadre. Sin foto devuelve undefined.
async function fotoNota(){if(!post.nota.foto)return;const img=new Image();img.src=fotoDe(0)?.url||'';await img.decode().catch(()=>{throw Error('La foto de la lámina 1 no cargó. Ábrela de nuevo o vuelve a subirla.')});
 const [w,h]=[1500,1000],k=Math.max(w/img.naturalWidth,h/img.naturalHeight),p=(post.laminas[0].imagen?post.laminas[0]:post).encuadre??50,c=Object.assign(document.createElement('canvas'),{width:w,height:h});
 c.getContext('2d').drawImage(img,(w-img.naturalWidth*k)*p/100,(h-img.naturalHeight*k)*p/100,img.naturalWidth*k,img.naturalHeight*k);return c.toDataURL('image/jpeg',.86).split(',')[1]}
$('publicar-web').onclick=async()=>{if(busy||faltantes().length)return;setBusy(true);const paso=t=>{$('estado-web').textContent=avisoWeb=t};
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
$('ver-nota').onclick=async()=>{setBusy(true);notify('Armando la vista previa…');try{if(dirty||!post.id)await guardar();const {html}=await invoke('aprobar_post',{id:post.id,revision:post.revision,solo_vista:true}),foto=await fotoNota();$('vista-nota').srcdoc=html.replaceAll('../../','../').replace(/\.\/foto\.jpg\?v=\d+/,()=>'data:image/jpeg;base64,'+foto);$('vista-nota').hidden=false;notify('Así se verá la nota en el sitio. Aún no está publicada.')}catch(err){notify('No se pudo armar la vista previa: '+err.message)}finally{setBusy(false)}};
const NOMBRES_AGENTE={radar_noticias:'Radar: investigación y orden de temas',radar_academico:'Radar académico: fichas de papers',nota:'Redacción de la nota web',redactar:'Redacción del carrusel',voz:'Voz y estilo del Núcleo',verificar:'Verificación contra la fuente'};
function renderConfig(fuentes){medios=Object.fromEntries(fuentes.map(f=>[f.id,f.nombre||f.id]));const agents=[...new Set(prompts.map(p=>p.agente))];$('prompt-agente').innerHTML=agents.map(a=>`<option value="${esc(a)}">${esc(NOMBRES_AGENTE[a]||a)}</option>`).join('');$('config-clave').innerHTML=config.map(c=>`<option>${esc(c.clave)}</option>`).join('');$('fuentes-total').textContent=fuentes.length;$('fuentes').innerHTML=fuentes.map(f=>`<li><strong>${esc(f.nombre)}</strong> <span>peso ${esc(f.peso)} · ${esc(f.aceptados)} aceptadas · ${esc(f.descartados)} descartadas</span></li>`).join('')||'<li>No hay fuentes cargadas.</li>';const formatos=config.find(c=>c.clave==='formatos')?.valor||[];$('formato').innerHTML=formatos.map(x=>`<option>${esc(x)}</option>`).join('');setVersions();setConfig();fillEditor()}
function setVersions(){const agente=$('prompt-agente').value;const ps=prompts.filter(p=>p.agente===agente).sort((a,b)=>b.version-a.version);$('prompt-version').innerHTML=ps.map(p=>`<option value="${p.id}">Versión ${p.version}${p.activa?' · activa':''}</option>`).join('');setPrompt()}
function setPrompt(){$('prompt-contenido').value=prompts.find(p=>String(p.id)===$('prompt-version').value)?.contenido||'';$('prompt-activo').textContent=prompts.find(p=>p.agente===$('prompt-agente').value&&p.activa)?.contenido||'No hay versión activa.'}
function setConfig(){$('config-valor').value=JSON.stringify(config.find(c=>c.clave===$('config-clave').value)?.valor??null,null,2)}
$('prompt-agente').onchange=setVersions;$('prompt-version').onchange=setPrompt;$('config-clave').onchange=setConfig;
async function guardarPrompt(texto){if(!texto.trim()){notify('El prompt no puede estar vacío.');return}try{const {error}=await db.rpc('nueva_version_prompt',{nombre_agente:$('prompt-agente').value,texto});if(error)throw error;notify('Se creó una nueva versión del prompt.');await refresh()}catch(err){notify('No se pudo actualizar el prompt: '+err.message)}}
$('prompt-guardar').onclick=()=>guardarPrompt($('prompt-contenido').value);$('prompt-activar').onclick=()=>{const anterior=prompts.find(p=>String(p.id)===$('prompt-version').value);if(anterior&&confirm('Se creará una versión nueva con este contenido. ¿Continuar?'))guardarPrompt(anterior.contenido)};
$('config-guardar').onclick=async()=>{try{const valor=JSON.parse($('config-valor').value), clave=$('config-clave').value;const {error}=await db.from('config').update({valor}).eq('clave',clave);if(error)throw error;notify('Ajuste guardado.');await refresh()}catch(err){notify('No se pudo guardar el ajuste: '+err.message)}};
fillEditor();
syncControls();

// Vista local para revisar la interfaz sin cuentas, claves ni escrituras.
if (['localhost','127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('demo') === '1') {
  const noDisponible={message:'La demostración no guarda datos ni llama servicios.'};
  db={functions:{invoke:async()=>({error:noDisponible})},rpc:async()=>({error:noDisponible}),from:()=>({select:async()=>({data:[],error:noDisponible}),update:()=>({eq:async()=>({error:noDisponible})})}),auth:{signOut:async()=>{}}};
  usuario='Demostración local';candidatos=['Ejemplo ficticio: un estudio sobre IA y memoria en estudiantes secundarios','Ejemplo ficticio: el Senado discute un proyecto de ley de inteligencia artificial','Ejemplo ficticio: un chatbot inventa fallos judiciales en un juicio','Ejemplo ficticio: investigadores debaten si los modelos tienen agencia'].map((titulo,i)=>({id:'ejemplo'+i,titulo,resumen:'Este tema solo sirve para revisar la interfaz. Aquí iría la breve reseña de la nota que entrega el feed del medio.',url:'https://ejemplo.cl/nota'+i,estado:i===1?'guardado':'nuevo',creado_en:'2026-11-1'+i+'T10:00:00Z',puntaje:null}));historias=[{id:'h0',titulo:'Ejemplo ficticio: Chile firma acuerdo con una empresa de IA',resumen:'Reseña de ejemplo.',puntaje:8.4,cobertura:3,categoria:'chile_latam',estado:'nuevo',notas:[]}];
  config=[{clave:'formatos',valor:['noticia explicada','paper en simple']},{clave:'cuenta_instagram',valor:'@nucleo.ia_'},{clave:'webinar',valor:{fecha:'2027-03-18T22:00:00Z',enlace:'https://ejemplo.cl/reunion'}}];inscritos=['ana','bruno','carla'].map((n,i)=>({id:'i'+i,email:n+'@ejemplo.cl',idioma:i===2?'en':'es',creado_en:'2026-12-2'+i+'T15:00:00Z',confirmado_en:i===1?null:'2026-12-20T15:00:00Z'}));renderWebinars();prompts=[];posts=[];papers=[];
  post=blankPost();post.fuente_primaria='https://ejemplo.cl/estudio';post.nota={...blankNota(),titulo:'Ejemplo ficticio: un estudio mide cómo usan la IA los estudiantes',bajada:'La bajada dice qué pasó y a quién le importa. Este texto solo sirve para revisar el editor.',cuerpo:'El primer párrafo da la noticia completa.\n\n## Qué midió el estudio\n\nCada sección empieza con un subtítulo corto.',fuentes:[{titulo:'Estudio de ejemplo',detalle:'Medio de ejemplo, 2026',url:'https://ejemplo.cl/estudio'}]};post.laminas=['gancho','hecho','dato','contexto','reflexion','pregunta'].map((tipo,i)=>({tipo,titulo:['¿Qué significa que una IA tome decisiones?','','1 de cada 3','','Una idea por lámina','¿Debería prohibirse o enseñarse?'][i],cuerpo:i?'Contenido ficticio para revisar la presentación de cada tipo de lámina en el carrusel.':'',fuente:'Fuente de ejemplo',alt:'Lámina de ejemplo'}));
  $('entrando').hidden=true;$('app').hidden=false;$('usuario').textContent=usuario;
  const banner=document.createElement('p');banner.textContent='Demostración local · datos ficticios · no guarda ni publica';banner.className='demo-banner';$('app').prepend(banner);
  renderRadar([]);renderLibrary();renderConfig(Array.from({length:30},(_,i)=>({id:'f'+i,nombre:'Fuente de ejemplo '+(i+1),peso:1,aceptados:0,descartados:0})));renderPosts();fillEditor();syncControls();
} else entrarDirecto();
