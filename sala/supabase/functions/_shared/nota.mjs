// Nota periodística de la web: su forma, sus reglas y su texto. El carrusel queda para Instagram.
import {validarTexto,evidenciaDe} from './editorial.mjs';
export const LIMITES={titulo:90,bajada:220,minimo:250,maximo:450,subtitulos:3};
const contar=s=>s.trim().split(/\s+/).filter(Boolean).length;
// Cuerpo: párrafos separados por una línea en blanco; una línea que empieza con «##» es un subtítulo.
export function bloques(cuerpo){
  const lista=[];let abierto=false;
  for(const linea of cuerpo.split('\n').map(l=>l.trim())){
    if(!linea){abierto=false;continue}
    const sub=linea.match(/^#+\s*(.+)$/);
    if(sub){lista.push({tipo:'h2',texto:sub[1]});abierto=false}
    else if(abierto)lista.at(-1).texto+=' '+linea;
    else{lista.push({tipo:'p',texto:linea});abierto=true}
  }
  return lista;
}
// Al guardar solo se valida la forma: un borrador puede estar incompleto.
export function limpiarNota(raw){
  if(raw==null)return null;
  if(typeof raw!=='object'||Array.isArray(raw))throw Error('La nota no es válida');
  const texto=(o,k,n)=>{const x=o[k]??'';if(typeof x!=='string'||x.length>n)throw Error('Un texto de la nota no es válido o es demasiado largo');return x.trim()};
  const lista=raw.fuentes??[];
  if(!Array.isArray(lista)||lista.length>8)throw Error('La nota admite hasta 8 fuentes');
  const fuentes=lista.map(f=>{
    if(!f||typeof f!=='object')throw Error('Una fuente de la nota no es válida');
    const url=texto(f,'url',500);if(url&&!/^https:\/\/[^\s]+$/.test(url))throw Error('Los enlaces de las fuentes deben empezar con https://');
    return {titulo:texto(f,'titulo',400),detalle:texto(f,'detalle',300),url};
  });
  return {titulo:texto(raw,'titulo',300),bajada:texto(raw,'bajada',600),cuerpo:texto(raw,'cuerpo',12000),fuentes,foto:raw.foto===true,foto_alt:texto(raw,'foto_alt',500),revisor:texto(raw,'revisor',100),correccion:texto(raw,'correccion',1000)};
}
// Lo que impide armar la página. Lo editorial va en avisosNota y decide quien publica.
export function exigirNota(post){
  const n=post.nota;
  for(const [k,nombre] of [['titulo','el título'],['bajada','la bajada'],['cuerpo','el texto'],['revisor','el nombre de quien revisó']])if(!n?.[k]?.trim())throw Error(`Falta ${nombre} de la nota`);
  if(!n.fuentes?.length||n.fuentes.some(f=>!f.titulo||!f.url))throw Error('Cada fuente de la nota necesita título y enlace');
  if(n.foto&&(!n.foto_alt||!post.credito_imagen?.trim()))throw Error('La foto de la nota necesita descripción y crédito');
  return n;
}
// Reglas que el modelo debe corregir y que también se avisan al publicar.
export function problemasNota(n,evidencia,url,prohibidas=[]){
  const p=[],largo=contar(n.cuerpo),subtitulos=bloques(n.cuerpo).filter(b=>b.tipo==='h2').length;
  if(!n.titulo||!n.bajada||!n.cuerpo)p.push('Falta el título, la bajada o el texto');
  if(n.titulo.length>LIMITES.titulo)p.push(`El título tiene ${n.titulo.length} caracteres y el máximo es ${LIMITES.titulo}`);
  if(n.bajada.length>LIMITES.bajada)p.push(`La bajada tiene ${n.bajada.length} caracteres y el máximo es ${LIMITES.bajada}`);
  if(largo>LIMITES.maximo)p.push(`El texto tiene ${largo} palabras y el máximo es ${LIMITES.maximo}`);
  if(subtitulos>LIMITES.subtitulos)p.push(`Hay ${subtitulos} subtítulos y el máximo es ${LIMITES.subtitulos}`);
  for(const [donde,k] of [['Título: ','titulo'],['Bajada: ','bajada'],['Texto: ','cuerpo']])try{validarTexto(n[k],evidencia??n[k],url,prohibidas)}catch(e){p.push(donde+e.message)}
  return p;
}
const leida=f=>!!f.resumen?.trim()&&!f.requiere_lectura_humana;
export function avisosNota(post,fuentes,prohibidas=[]){
  const n=exigirNota(post),sinLeer=fuentes.filter(f=>!leida(f)),largo=contar(n.cuerpo);
  // Con una fuente sin leer no se sabe qué cifras respalda: se avisa eso y no se inventan alarmas.
  const p=problemasNota(n,sinLeer.length?null:fuentes.map(evidenciaDe).join(' '),post.fuente_primaria,prohibidas);
  if(largo<LIMITES.minimo)p.push(`El texto tiene ${largo} palabras; lo habitual es desde ${LIMITES.minimo}`);
  for(const f of sinLeer)p.push(`No se pudo leer automáticamente «${n.fuentes.find(x=>x.url===f.url)?.titulo||f.url}»: revisa tú las cifras`);
  if(n.fuentes[0].url!==post.fuente_primaria)p.push('La fuente primaria no es la primera de la lista');
  if([n.revisor,n.correccion,n.foto_alt,...n.fuentes.flatMap(f=>[f.titulo,f.detalle])].some(x=>/\[[^\]]+\]/.test(x)))p.push('Queda un texto entre corchetes en la revisión, la foto, la corrección o las fuentes');
  if(post.publicado_en&&!n.correccion)p.push('La corrección no dice qué cambió');
  return p;
}
export function fechaLarga(f){return new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeZone:'UTC'}).format(new Date(f))}
// Primera fuente de la lista, armada con los datos de la página y no por el modelo.
export function fuenteDeNota(f){
  const autores=(f.autores||[]).filter(a=>a!==f.origen),firma=autores.length>3?autores[0]+' y otros':autores.join(', ');
  // Crossref solo entrega el año: con DOI no se muestra un día que nadie informó.
  const fecha=/^\d{4}-\d\d-\d\d/.test(f.fecha||'')?(f.doi?f.fecha.slice(0,4):fechaLarga(f.fecha.slice(0,10))):'';
  return {titulo:f.titulo.slice(0,400),detalle:[firma,[f.origen||'arXiv',fecha].filter(Boolean).join(', ')].filter(Boolean).join('. ').slice(0,300),url:f.url};
}
