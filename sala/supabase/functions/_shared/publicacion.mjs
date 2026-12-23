import {validarTexto,tiposGancho,PALABRAS_LAMINA,evidenciaDe} from './editorial.mjs';
export function validarPost(post,fuente,prohibidas=[]){
  if(!post||typeof post!=='object'||typeof post.formato!=='string'||!tiposGancho.includes(post.tipo_gancho))throw Error('Formato o gancho inválido');
  if(!Array.isArray(post.laminas)||post.laminas.length<6||post.laminas.length>10)throw Error('Se requieren de 6 a 10 láminas');
  if(typeof post.descripcion!=='string'||!post.descripcion.trim()||post.descripcion.length>12000)throw Error('La descripción está vacía o excede el límite');
  const evidence=evidenciaDe(fuente),problemas=[],intentar=(donde,f)=>{try{f()}catch(e){problemas.push(donde+e.message)}};
  for(const [index,l] of post.laminas.entries())intentar(`Lámina ${index+1}: `,()=>{
    if(!l||!['titulo','cuerpo','fuente','alt'].every(k=>typeof l[k]==='string'&&l[k].length<=4000)||!(l.titulo.trim()||l.cuerpo.trim())||!l.alt.trim()||(index===0&&!l.titulo.trim()))throw Error('falta texto, texto alternativo o, en la 1, el gancho como título');
    const count=s=>s.trim().split(/\s+/).filter(Boolean).length;
    if(count(l.titulo+' '+l.cuerpo)>PALABRAS_LAMINA || (index===0&&count(l.titulo)>12))throw Error(`supera el límite de ${PALABRAS_LAMINA} palabras, o de 12 en el gancho`);
    validarTexto([l.titulo,l.cuerpo,l.fuente,l.alt].join(' '),evidence,fuente.url,prohibidas);
  });
  intentar('Descripción: ',()=>validarTexto(post.descripcion,evidence,fuente.url,prohibidas));
  if(typeof post.credito_imagen!=='string'||post.credito_imagen.length>500)throw Error('Crédito de imagen inválido');
  intentar('Crédito de la foto: ',()=>validarTexto(post.credito_imagen,evidence+' '+post.credito_imagen,fuente.url,prohibidas));
  if(problemas.length)throw Error(problemas.slice(0,6).join(' · '));
  return true;
}
export function validarCuenta(cuenta){if(typeof cuenta!=='string'||!/^@[a-z0-9._]{1,30}$/i.test(cuenta))throw Error('Falta configurar la cuenta de Instagram');return cuenta}
export function validarChecklist(post,nombre){
  if(typeof nombre!=='string'||!nombre.trim()||nombre.length>100)throw Error('Falta el nombre de quien aprueba');
  if(!post.checklist||!['fuente_leida','cifras_verificadas','sin_marcadores'].every(k=>post.checklist[k]===true))throw Error('Falta completar el checklist');
}
export function leerJpeg(base64){
  if(typeof base64!=='string'||base64.length>2_800_000||!/^[a-zA-Z0-9+/]*={0,2}$/.test(base64))throw Error('JPEG inválido o demasiado grande');
  let raw;try{raw=atob(base64)}catch{throw Error('JPEG inválido')}
  const b=Uint8Array.from(raw,c=>c.charCodeAt(0));
  if(b.length<10||b.length>2_000_000||b[0]!==0xff||b[1]!==0xd8||b[b.length-2]!==0xff||b[b.length-1]!==0xd9)throw Error('El archivo no es JPEG');
  for(let i=2;i+8<b.length;){
    if(b[i]!==0xff)throw Error('JPEG inválido');while(i<b.length&&b[i]===0xff)i++;
    const m=b[i++];if(m===0xda||m===0xd9)break;if(m===0x01||(m>=0xd0&&m<=0xd7))continue;
    if(i+1>=b.length)break;const len=(b[i]<<8)|b[i+1];if(len<2||i+len>b.length)throw Error('JPEG truncado');
    if((m>=0xc0&&m<=0xcf)&&![0xc4,0xc8,0xcc].includes(m)){
      if(len<8)throw Error('JPEG inválido');const h=(b[i+3]<<8)|b[i+4],w=(b[i+5]<<8)|b[i+6];
      if(w!==1080||h!==1350)throw Error('Cada imagen debe medir 1080 × 1350');return b;
    }
    i+=len;
  }
  throw Error('No se encontró el tamaño del JPEG');
}
export async function sha256(data){const hash=await crypto.subtle.digest('SHA-256',data);return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')}
export async function huellaPost(p){return sha256(new TextEncoder().encode(JSON.stringify({formato:p.formato,tipo_gancho:p.tipo_gancho,laminas:p.laminas,descripcion:p.descripcion,credito_imagen:p.credito_imagen,checklist:p.checklist,fuente_primaria:p.fuente_primaria,imagen_privada:p.imagen_privada,encuadre:p.encuadre,oscurecimiento:p.oscurecimiento})))}
export async function huellaFuente(f){return sha256(new TextEncoder().encode(JSON.stringify(f.tipo==='prensa'?{url:f.url,titulo:f.titulo}:f)))}
export function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Cabecera, pie y estilos de las notas: los mismos de la portada (index.html). Al subir la versión del CSS allá, súbela aquí.
const VERSION=6;
function pagina({titulo,descripcion,raiz,actual,cuerpo}){
  return `<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · Núcleo IA</title>
<meta name="description" content="${esc(descripcion.slice(0,160))}">
<meta name="theme-color" content="#000000">
<link rel="icon" type="image/png" href="${raiz}assets/icono-48.png">
<link rel="stylesheet" href="${raiz}base.css?v=${VERSION}">
<link rel="stylesheet" href="${raiz}styles.css?v=${VERSION}">
<script src="${raiz}app.js?v=${VERSION}" defer></script>
</head>
<body>
<a class="salto" href="#contenido">Saltar al contenido</a>
<header class="barra">
  <div class="contenedor fila">
    <a class="marca" href="${raiz}"><img src="${raiz}assets/logo.svg" alt="Núcleo IA" width="879" height="166"></a>
    <nav id="menu" aria-label="Principal">
      <a href="${raiz}notas/" aria-current="${actual}">Notas</a>
      <a href="${raiz}#proyecto">Pruebas</a>
      <a href="${raiz}#metodo">Método</a>
      <a href="${raiz}#avances">Avances</a>
      <a href="${raiz}#equipo">Equipo</a>
      <a class="mobile-contact" href="${raiz}#contacto">Contacto</a>
    </nav>
    <div class="idiomas"><span aria-current="page">ES</span><a href="${raiz}en/" hreflang="en" lang="en" aria-label="English">EN</a></div>
    <a class="contacto" href="${raiz}#contacto">Contacto</a>
    <button type="button" class="menu-btn" aria-controls="menu" aria-expanded="false" hidden>Menú</button>
  </div>
</header>
<main id="contenido">
${cuerpo}
</main>
<footer class="contenedor">
  <a class="marca" href="${raiz}"><img src="${raiz}assets/logo.svg" alt="Núcleo IA" width="879" height="166" loading="lazy"></a>
  <p>© 2026 Núcleo IA · Santiago, Chile</p>
  <a href="https://www.grupoenigma.cl/es/">ENIGMA <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 16 16 4M5 4h11v11"/></svg></a>
  <a href="${raiz}en/" hreflang="en" lang="en">English</a>
</footer>
</body>
</html>
`;
}
export function paginaNota(post,fuente,slug){
  // Una página oficial o de prensa puede no declarar fecha; se cita como «s. f.» en vez de inventarla.
  if(!fuente.autores?.length||(!/^\d{4}-\d\d-\d\d/.test(fuente.fecha||'')&&!['oficial','prensa'].includes(fuente.tipo)))throw Error('Faltan autores o fecha de la fuente');
  const referencia=`${fuente.autores.join(', ')}. ${fuente.titulo}. ${fuente.fecha?fuente.fecha.slice(0,4):'s. f.'}. ${fuente.origen||'arXiv'}. ${fuente.doi?'DOI: '+fuente.doi+'. ':''}${fuente.url}`;
  const titulo=post.laminas[0].titulo;
  const imagenes=post.laminas.map((l,i)=>`<img src="./lamina-${String(i+1).padStart(2,'0')}.jpg?v=${post.revision||1}" alt="${esc(l.alt)}" width="1080" height="1350"${i>2?' loading="lazy"':''}>`).join('\n    ');
  const textos=post.laminas.map(l=>[l.titulo&&`<h3>${esc(l.titulo)}</h3>`,l.cuerpo&&`<p>${esc(l.cuerpo)}</p>`,l.fuente&&`<small>${esc(l.fuente)}</small>`].filter(Boolean).join('')).join('\n        ');
  return pagina({titulo,descripcion:post.descripcion,raiz:'../../',actual:'true',cuerpo:`<article>
  <header class="contenedor nota-titulo"><h1>${esc(titulo)}</h1></header>
  <div class="laminas" role="region" aria-label="Láminas de la nota" tabindex="0">
    ${imagenes}
  </div>
  <div class="contenedor nota-cuerpo">
    <div class="nota-texto">
      <p>${esc(post.descripcion)}</p>
      <details><summary>Leer el texto de las láminas</summary>
        ${textos}
      </details>
    </div>
    <aside class="fuente">
      <h2>Fuente primaria</h2>
      <p>${esc(referencia)}</p>
      <a class="boton" href="${esc(fuente.url)}">Leer la fuente</a>
      ${post.credito_imagen?.trim()?`<p>Crédito de imagen: ${esc(post.credito_imagen)}</p>`:''}
    </aside>
  </div>
</article>`});
}
// Hasta 220 caracteres contando «…», sin partir palabras.
const resumir=s=>{const t=s.replace(/\s+/g,' ').trim();return t.length<=220?t:t.slice(0,220).replace(/\s+\S*$/,'').slice(0,219)+'…'};
// Una corrección reemplaza su entrada sin moverla; una nota nueva entra primera. Una nota nueva con un id que ya existe es un error.
export function entradaIndice(index,post){
  const fecha=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago'}).format(post.publicado_en?new Date(post.publicado_en):new Date());
  const nota={slug:post.id,titulo:post.laminas[0].titulo,fecha,resumen:resumir(post.descripcion)},i=index.findIndex(n=>n.slug===post.id);
  if(i<0)return [nota,...index];
  if(!post.publicado_en)throw Error('Ya existe una nota con este identificador');
  return index.with(i,nota);
}
export function indiceNotas(items){
  const fecha=f=>new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeZone:'UTC'}).format(new Date(f));
  const rows=items.map(n=>`<li><a href="./${esc(n.slug)}/"><img src="./${esc(n.slug)}/lamina-01.jpg" alt="" width="1080" height="1350" loading="lazy"><h2>${esc(n.titulo)}</h2><div>${n.resumen?`<p>${esc(n.resumen)}</p>`:''}${n.fecha?`<time datetime="${esc(n.fecha)}">${fecha(n.fecha)}</time>`:''}</div></a></li>`).join('\n    ');
  const descripcion='Noticias y artículos académicos sobre IA, explicados a partir de su fuente. Una persona del equipo revisa y aprueba cada publicación.';
  return pagina({titulo:'Notas',descripcion,raiz:'../',actual:'page',cuerpo:`<div class="contenedor indice">
  <header class="nota-titulo"><h1>Notas</h1><p>${descripcion}</p></header>
  ${rows?`<ul class="titulares">
    ${rows}
  </ul>`:`<div class="vacio"><p>Aún no hay notas publicadas. Mientras tanto, puedes probar los casos con que evaluamos los permisos de un agente de IA.</p><a class="boton" href="../#proyecto">Probar un caso</a></div>`}
</div>`});
}

// Decodificación estricta: una cabecera válida no demuestra que el JPEG esté completo.
export function leerJpegCompleto(base64, decode){
  const bytes=leerJpeg(base64);
  if(typeof decode!=='function')throw Error('Falta el decodificador JPEG');
  let imagen;
  try{imagen=decode(bytes,{useTArray:true,tolerantDecoding:false,maxResolutionInMP:2,maxMemoryUsageInMB:64})}
  catch{throw Error('JPEG dañado o incompleto')}
  if(imagen.width!==1080||imagen.height!==1350||!imagen.data||imagen.data.length!==1080*1350*4)throw Error('JPEG inválido');
  return bytes;
}
