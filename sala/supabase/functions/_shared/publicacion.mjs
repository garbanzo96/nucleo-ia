import {validarTexto,PALABRAS_LAMINA,evidenciaDe} from './editorial.mjs';
import {bloques,fechaLarga} from './nota.mjs';
// Foto de la nota: la sala la recorta y exporta en esta medida.
export const FOTO={ancho:1500,alto:1000};
// Lo que no calza en el carrusel, si lo hay. No bloquea: la web publica la nota, no las láminas.
export function avisosCarrusel(post,fuente,prohibidas=[]){
  const avisos=[],count=s=>s.trim().split(/\s+/).filter(Boolean).length,leida=!!fuente.resumen?.trim()&&!fuente.requiere_lectura_humana,evidence=evidenciaDe(fuente);
  // Sin fuente leída, el propio texto hace de evidencia: se revisan enlaces y voz, no cifras.
  const revisar=(donde,texto)=>{try{validarTexto(texto,leida?evidence:texto,fuente.url,prohibidas)}catch(e){avisos.push(donde+e.message)}};
  for(const [i,l] of post.laminas.entries()){
    if(!(l.titulo+l.cuerpo).trim())continue;
    if(count(l.titulo+' '+l.cuerpo)>PALABRAS_LAMINA||(i===0&&count(l.titulo)>12))avisos.push(`Carrusel, lámina ${i+1}: supera las ${PALABRAS_LAMINA} palabras, o las 12 del gancho`);
    revisar(`Carrusel, lámina ${i+1}: `,[l.titulo,l.cuerpo,l.fuente,l.alt].join(' '));
  }
  if(post.descripcion.trim())revisar('Descripción de Instagram: ',post.descripcion);
  return avisos;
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
      if(w!==FOTO.ancho||h!==FOTO.alto)throw Error(`La foto debe medir ${FOTO.ancho} × ${FOTO.alto}`);return b;
    }
    i+=len;
  }
  throw Error('No se encontró el tamaño del JPEG');
}
export async function sha256(data){const hash=await crypto.subtle.digest('SHA-256',data);return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')}
export async function huellaPost(p){return sha256(new TextEncoder().encode(JSON.stringify({nota:p.nota,formato:p.formato,tipo_gancho:p.tipo_gancho,laminas:p.laminas,descripcion:p.descripcion,credito_imagen:p.credito_imagen,checklist:p.checklist,fuente_primaria:p.fuente_primaria,imagen_privada:p.imagen_privada,encuadre:p.encuadre,oscurecimiento:p.oscurecimiento})))}
export function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// Cabecera, pie y estilos de las notas: los mismos de la portada (index.html). Al subir la versión del CSS allá, súbela aquí.
const VERSION=9;
function pagina({titulo,descripcion,raiz,actual,cuerpo,ruta='',foto}){
  return `<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · Núcleo IA</title>
<meta name="description" content="${esc(descripcion.slice(0,160))}">
<meta name="theme-color" content="#000000">
<meta property="og:type" content="${ruta?'article':'website'}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:url" content="https://nucleo-ia.cl/notas/${ruta}">
<meta property="og:image" content="https://nucleo-ia.cl/${foto?`notas/${ruta}${foto}`:'assets/compartir.jpg'}">
<meta property="og:site_name" content="Núcleo IA">
<meta property="og:locale" content="es_CL">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="${raiz}assets/icono-48.png">
<link rel="stylesheet" href="${raiz}base.css?v=${VERSION}">
<link rel="stylesheet" href="${raiz}styles.css?v=${VERSION}">
<script src="${raiz}app.js?v=${VERSION}" defer></script>
</head>
<body>
<a class="salto" href="#contenido">Saltar al contenido</a>
<header class="barra">
  <div class="contenedor fila">
    <a class="marca" href="${raiz}"><img src="${raiz}assets/logotipo.png" alt="Núcleo IA" width="847" height="127"></a>
    <nav id="menu" aria-label="Principal">
      <a href="${raiz}#webinars">Webinars</a>
      <a href="${raiz}#nosotros">Nosotros</a>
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
  <a class="marca" href="${raiz}"><img src="${raiz}assets/logotipo.png" alt="Núcleo IA" width="847" height="127" loading="lazy"></a>
  <p>© 2026 Núcleo IA · Santiago, Chile</p>
  <a href="${raiz}notas/" aria-current="${actual}">Notas</a>
  <a href="https://www.grupoenigma.cl/es/">ENIGMA</a>
  <a href="https://www.instagram.com/nucleo.ia_/">Instagram</a>
  <a href="https://www.linkedin.com/company/nucleo-ia-cl/">LinkedIn</a>
</footer>
</body>
</html>
`;
}
const hoy=f=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago'}).format(f?new Date(f):new Date());
export function paginaNota(post){
  const n=post.nota,fecha=hoy(post.publicado_en),punto=s=>/[.!?…]$/.test(s)?s:s+'.';
  return pagina({titulo:n.titulo,descripcion:n.bajada,raiz:'../../',actual:'true',ruta:`${esc(post.id)}/`,foto:n.foto&&`foto.jpg?v=${post.revision||1}`,cuerpo:`<article class="contenedor nota">
  <header class="nota-titulo">
    <h1>${esc(n.titulo)}</h1>
    <p>${esc(n.bajada)}</p>
    <p class="nota-datos"><time datetime="${fecha}">${fechaLarga(fecha)}</time> · Revisión: ${esc(n.revisor)}</p>
  </header>
${n.foto?`  <figure>
    <img src="./foto.jpg?v=${post.revision||1}" alt="${esc(n.foto_alt)}" width="${FOTO.ancho}" height="${FOTO.alto}">
    <figcaption>Foto: ${esc(post.credito_imagen)}</figcaption>
  </figure>
`:''}  <div class="nota-texto">
    ${bloques(n.cuerpo).map(b=>`<${b.tipo}>${esc(b.texto)}</${b.tipo}>`).join('\n    ')}
  </div>
  <section class="fuentes" aria-labelledby="fuentes">
    <h2 id="fuentes">Fuentes</h2>
    <ul>
      ${n.fuentes.map(f=>`<li><a href="${esc(f.url)}">${esc(f.titulo)}</a>${f.detalle?`<span>${esc(punto(f.detalle))}</span>`:''}</li>`).join('\n      ')}
    </ul>
  </section>
${n.correccion?`  <section class="correccion" aria-labelledby="correccion">
    <h2 id="correccion">Corrección</h2>
    <p>${esc(n.correccion)}</p>
  </section>
`:''}</article>`});
}
// Una corrección reemplaza su entrada sin moverla; una nota nueva entra primera. Una nota nueva con un id que ya existe es un error.
export function entradaIndice(index,post){
  const nota={slug:post.id,titulo:post.nota.titulo,fecha:hoy(post.publicado_en),resumen:post.nota.bajada},i=index.findIndex(n=>n.slug===post.id);
  if(i<0)return [nota,...index];
  if(!post.publicado_en)throw Error('Ya existe una nota con este identificador');
  return index.with(i,nota);
}
export function indiceNotas(items){
  const rows=items.map(n=>`<li><a href="./${esc(n.slug)}/"><h2>${esc(n.titulo)}</h2>${n.resumen?`<p>${esc(n.resumen)}</p>`:''}${n.fecha?`<time datetime="${esc(n.fecha)}">${fechaLarga(n.fecha)}</time>`:''}</a></li>`).join('\n    ');
  const descripcion='Noticias y artículos académicos sobre IA, explicados a partir de su fuente. Una persona del equipo revisa y aprueba cada publicación.';
  return pagina({titulo:'Notas',descripcion,raiz:'../',actual:'page',cuerpo:`<div class="contenedor indice">
  <header class="nota-titulo"><h1>Notas</h1><p>${descripcion}</p></header>
  ${rows?`<ul class="titulares">
    ${rows}
  </ul>`:`<div class="vacio"><p>Aún no hay notas publicadas. Mientras tanto, puedes inscribirte en nuestro ciclo de webinars sobre gobernanza de IA.</p><a class="boton" href="../#webinars">Ver webinars</a></div>`}
</div>`});
}

// Decodificación estricta: una cabecera válida no demuestra que el JPEG esté completo.
export function leerJpegCompleto(base64, decode){
  const bytes=leerJpeg(base64);
  if(typeof decode!=='function')throw Error('Falta el decodificador JPEG');
  let imagen;
  try{imagen=decode(bytes,{useTArray:true,tolerantDecoding:false,maxResolutionInMP:2,maxMemoryUsageInMB:64})}
  catch{throw Error('JPEG dañado o incompleto')}
  if(imagen.width!==FOTO.ancho||imagen.height!==FOTO.alto||!imagen.data||imagen.data.length!==FOTO.ancho*FOTO.alto*4)throw Error('JPEG inválido');
  return bytes;
}
