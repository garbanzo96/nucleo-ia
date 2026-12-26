import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {avisosCarrusel,entradaIndice,leerJpeg,leerJpegCompleto,sha256,huellaPost,paginaNota,indiceNotas} from '../_shared/publicacion.mjs';
import {avisosNota,limpiarNota,fuenteDeNota} from '../_shared/nota.mjs';
const fuente={titulo:'Análisis de un modelo',resumen:'El estudio incluye 20 personas y reconoce límites.',url:'https://arxiv.org/abs/2401.12345',autores:['Autora A'],fecha:'2026-01-01',doi:null};
const slide={titulo:'Un resultado',cuerpo:'El estudio incluye 20 personas.',fuente:'arXiv',alt:'Un resultado sobre 20 personas'};
function post(){return {formato:'paper en simple',tipo_gancho:'hallazgo contraintuitivo',laminas:Array.from({length:6},()=>({...slide})),descripcion:'El estudio incluye 20 personas.',credito_imagen:'Imagen: autora',checklist:{fuente_leida:true,cifras_verificadas:true,permiso_imagen:true,credito_imagen:true,sin_marcadores:true}}}
const nota=()=>({titulo:'Un estudio mide el uso de IA en 20 personas',bajada:'El trabajo reconoce sus límites.',cuerpo:'El estudio incluye 20 personas.\n\n## Qué midió\n\nReconoce límites.',fuentes:[{titulo:'Análisis de un modelo',detalle:'Autora A. arXiv, 2026',url:fuente.url}],foto:false,foto_alt:'',revisor:'Ana Pérez',correccion:''});
const conNota=(n={},p={})=>({...post(),id:'123',revision:1,fuente_primaria:fuente.url,...p,nota:{...nota(),...n}});
const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xc0,0,11,8,0x03,0xe8,0x05,0xdc,1,1,0x11,0,0xff,0xd9]);
const encoded=b=>btoa(String.fromCharCode(...b));
test('el carrusel avisa con su lámina y nunca bloquea la nota',()=>{
 const p=post(),avisos=(cambio,f=fuente)=>avisosCarrusel({...p,...cambio},f,['frase vetada']).join(' · ');
 assert.equal(avisos({}),'');assert.equal(avisos({laminas:[{titulo:'',cuerpo:'',fuente:'',alt:''}],descripcion:''}),'');
 assert.match(avisos({descripcion:'El estudio incluye 50 personas.'}),/Descripción de Instagram: .*50/);assert.match(avisos({laminas:[slide,{...slide,cuerpo:'Una frase vetada'}]}),/Carrusel, lámina 2: .*lista negra/);
 assert.equal(avisos({descripcion:'Fueron 50.'},{...fuente,resumen:''}),'');
});
test('tamaño JPEG válido y hash para detectar cambios',async()=>{
 assert.equal(leerJpeg(encoded(jpeg)).length,jpeg.length);const wrong=jpeg.slice();wrong[10]=0xdd;assert.throws(()=>leerJpeg(encoded(wrong)));
 assert.throws(()=>leerJpeg(encoded(jpeg.slice(0,-2))));assert.notEqual(await sha256(jpeg),await sha256(wrong));
});
test('la nota escapa todo el texto y lleva sus partes en orden',()=>{
 const html=paginaNota(conNota({titulo:'<script>alert(1)</script>',cuerpo:'Uno <b>\nsigue\n\n## Dos\nTres'},{publicado_en:'2026-12-01T01:00:00Z'}));
 assert(!html.includes('<script>alert'));assert(html.includes('&lt;script&gt;'));assert(html.includes('<p>Uno &lt;b&gt; sigue</p>\n    <h2>Dos</h2>\n    <p>Tres</p>'));
 assert.match(html,/<time datetime="2026-11-30">30 de noviembre de 2026<\/time> · Revisión: Ana Pérez/);
 assert.match(html,/class="nota-texto"[^]*class="fuentes"[^]*<a href="https:\/\/arxiv\.org\/abs\/2401\.12345">Análisis de un modelo<\/a><span>Autora A\. arXiv, 2026\.<\/span>/);
 assert(!/foto\.jpg|<figure|Corrección|lamina/.test(html));
 const completa=paginaNota(conNota({foto:true,foto_alt:'Una "sala"',correccion:'3 de enero: se corrigió el plazo.'},{revision:4}));
 // Al compartir la nota se ve su foto; sin foto, la imagen general.
 const compartida=h=>h.match(/property="og:image" content="https:\/\/nucleo-ia\.cl\/([^"]*)"/)[1];
 assert.match(compartida(completa),/^notas\/[^/]+\/foto\.jpg\?v=4$/);assert.equal(compartida(html),'assets/compartir.jpg');
 assert.match(completa,/foto\.jpg\?v=4" alt="Una &quot;sala&quot;"[^]*Foto: Imagen: autora[^]*class="fuentes"[^]*3 de enero: se corrigió el plazo/);
 assert(indiceNotas([{slug:'123',titulo:'<img>'}]).includes('&lt;img&gt;'));
});

test('cualquier edición de contenido cambia la huella aprobada',async()=>{
 const p={...post(),fuente_primaria:fuente.url};
 assert.notEqual(await huellaPost(p),await huellaPost({...p,descripcion:'Cambio'}));assert.notEqual(await huellaPost(p),await huellaPost({...p,nota:nota()}));
 assert.notEqual(await huellaPost(p),await huellaPost({...p,checklist:{...p.checklist,sin_marcadores:false}}));
});

test('el JPEG debe poder decodificarse por completo',()=>{
 assert.throws(()=>leerJpegCompleto(encoded(jpeg),()=>{throw Error('datos truncados')}));
 assert.throws(()=>leerJpegCompleto(encoded(jpeg),()=>({width:1500,height:1000,data:new Uint8Array(2)})));
 let opciones;const decoder=(_,o)=>{opciones=o;return {width:1500,height:1000,data:new Uint8Array(1500*1000*4)}};
 assert.equal(leerJpegCompleto(encoded(jpeg),decoder).length,jpeg.length);
 assert.equal(opciones.tolerantDecoding,false);
});

test('lo que impide armar la nota bloquea; lo editorial avisa',()=>{
 const avisos=(n,p,f=[fuente])=>avisosNota(conNota(n,p),f,['frase vetada']).join(' · ');
 assert.equal(avisos({cuerpo:'El estudio incluye 20 personas. '.repeat(55)}),'');
 for(const [n,error] of [[{titulo:''},/título/],[{cuerpo:' '},/texto/],[{revisor:''},/revisó/],[{fuentes:[]},/fuente/],[{fuentes:[{titulo:'A',detalle:'',url:''}]},/enlace/],[{foto:true},/descripción y crédito/]])assert.throws(()=>avisos(n),error);
 assert.match(avisos({titulo:'x'.repeat(91)}),/91 caracteres/);assert.match(avisos({}),/lo habitual es desde 250/);assert.match(avisos({cuerpo:'palabra '.repeat(451)}),/451 palabras/);
 assert.match(avisos({cuerpo:'## a\nb\n## c\nd\n## e\nf\n## g\nh'}),/4 subtítulos/);
 assert.match(avisos({cuerpo:'Fueron 50 personas.'}),/Texto: .*50/);assert.match(avisos({bajada:'Una frase vetada'}),/Bajada: .*lista negra/);
 const otra={url:'https://ejemplo.cl/informe.pdf',titulo:'Informe',resumen:''};
 const sinLeer=avisos({cuerpo:'Fueron 50 personas.'},{},[fuente,otra]);assert.match(sinLeer,/No se pudo leer automáticamente «https:\/\/ejemplo\.cl/);assert.doesNotMatch(sinLeer,/Texto: /);
 assert.doesNotMatch(avisos({cuerpo:'Fueron 50 personas.'},{},[fuente,{...otra,resumen:'Hubo 50 casos.'}]),/Texto: /);
 assert.match(avisos({},{fuente_primaria:'https://otra.cl/'}),/no es la primera/);assert.match(avisos({},{publicado_en:'2026-12-01'}),/no dice qué cambió/);assert.match(avisos({revisor:'[nombre]'}),/corchetes/);
});

test('guardar la nota valida su forma y acepta borradores incompletos',()=>{
 assert.equal(limpiarNota(undefined),null);assert.deepEqual(limpiarNota({titulo:' A ',fuentes:[{}],extra:1}),{titulo:'A',bajada:'',cuerpo:'',fuentes:[{titulo:'',detalle:'',url:''}],foto:false,foto_alt:'',revisor:'',correccion:''});
 for(const n of ['x',[],{titulo:5},{cuerpo:'x'.repeat(12001)},{fuentes:'x'},{fuentes:Array(9).fill({})},{fuentes:[null]},{fuentes:[{url:'javascript:alert(1)'}]},{fuentes:[{url:'https://a.cl/ "x'}]}])assert.throws(()=>limpiarNota(n));
});

test('la primera fuente se arma con los datos de la página',()=>{
 assert.deepEqual(fuenteDeNota({...fuente,fecha:'2026-01-05'}),{titulo:fuente.titulo,detalle:'Autora A. arXiv, 5 de enero de 2026',url:fuente.url});
 assert.equal(fuenteDeNota({...fuente,fecha:'2026-01-01',doi:'10.1/x',origen:'Nature',autores:['A','B','C','D']}).detalle,'A y otros. Nature, 2026');
 assert.equal(fuenteDeNota({...fuente,fecha:'',origen:'senado.cl',autores:['senado.cl']}).detalle,'senado.cl');
});

test('la imagen de fondo solo apunta a un archivo privado válido y conserva ajustes',async()=>{
 const {validarFondo}=await import('../_shared/fondo.mjs');
 assert.deepEqual(validarFondo({imagen_privada:'fondos/11111111-1111-4111-8111-111111111111.jpg',encuadre:30,oscurecimiento:45}),{imagen_privada:'fondos/11111111-1111-4111-8111-111111111111.jpg',encuadre:30,oscurecimiento:45});
 assert.throws(()=>validarFondo({imagen_privada:'../publico/foto.jpg'}));
 assert.throws(()=>validarFondo({encuadre:101}));
 assert.throws(()=>validarFondo({oscurecimiento:-1}));
});

test('un cliente anterior conserva el fondo omitido y puede quitarlo explícitamente',async()=>{
 const {preservarFondo}=await import('../_shared/fondo.mjs');
 const actual={imagen_privada:'fondos/11111111-1111-4111-8111-111111111111.png',encuadre:32,oscurecimiento:44};
 assert.deepEqual(preservarFondo({},actual),actual);
 assert.equal(preservarFondo({imagen_privada:null},actual).imagen_privada,null);
});

test('el índice vacío del repositorio y la versión del CSS coinciden con lo que genera la publicación',async()=>{
 const leer=f=>readFile(new URL('../../../../'+f,import.meta.url),'utf8');
 assert.equal(await leer('notas/index.html'),indiceNotas(JSON.parse(await leer('notas/index.json'))));
 const enlaces=html=>html.match(/(?:base\.css|styles\.css|app\.js)\?v=\d+/g).join();
 const nota=enlaces(paginaNota(conNota()));
 for(const f of ['index.html','en/index.html','notas/index.html'])assert.equal(enlaces(await leer(f)),nota,f);
 for(const f of ['sala/index.html','server.mjs'])assert((await leer(f)).includes(nota.split(',')[0]),f);
});

test('una corrección conserva su lugar en el índice; una nota nueva no pisa a otra',()=>{
 const index=[{slug:'b',titulo:'B'},{slug:'a',titulo:'A'}],con=(id,titulo,publicado_en)=>({id,publicado_en,nota:{titulo,bajada:'Un resumen'}});
 assert.deepEqual(entradaIndice(index,con('c','C')).map(n=>n.slug),['c','b','a']);
 assert.deepEqual(entradaIndice(index,con('a','A corregida','2026-12-01T01:00:00Z')),[{slug:'b',titulo:'B'},{slug:'a',titulo:'A corregida',fecha:'2026-11-30',resumen:'Un resumen'}]);
 assert.throws(()=>entradaIndice(index,con('a','Otra')),/Ya existe/);
});
