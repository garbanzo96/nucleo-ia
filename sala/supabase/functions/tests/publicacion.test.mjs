import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {validarPost,leerJpeg,leerJpegCompleto,sha256,huellaPost,paginaNota,indiceNotas} from '../_shared/publicacion.mjs';
const fuente={titulo:'Análisis de un modelo',resumen:'El estudio incluye 20 personas y reconoce límites.',url:'https://arxiv.org/abs/2401.12345',autores:['Autora A'],fecha:'2026-01-01',doi:null};
const slide={titulo:'Un resultado',cuerpo:'El estudio incluye 20 personas.',fuente:'arXiv',alt:'Un resultado sobre 20 personas'};
function post(){return {formato:'paper en simple',tipo_gancho:'hallazgo contraintuitivo',laminas:Array.from({length:6},()=>({...slide})),descripcion:'El estudio incluye 20 personas.',credito_imagen:'Imagen: autora',checklist:{fuente_leida:true,cifras_verificadas:true,permiso_imagen:true,credito_imagen:true,sin_marcadores:true}}}
const jpeg=Uint8Array.from([0xff,0xd8,0xff,0xc0,0,11,8,0x05,0x46,0x04,0x38,1,1,0x11,0,0xff,0xd9]);
const encoded=b=>btoa(String.fromCharCode(...b));
test('lo editorial avisa sin bloquear; lo que impide armar la nota sí bloquea',()=>{
 const p=post(),avisos=(cambio,f=fuente)=>validarPost({...p,...cambio},f,['frase vetada']).join(' · ');
 assert.equal(avisos({}),'');assert.equal(avisos({laminas:p.laminas.slice(4)}),'');
 assert.match(avisos({descripcion:'El estudio incluye 50 personas.'}),/Descripción: .*50/);assert.match(avisos({descripcion:'https://sitio-ejemplo.cl/'}),/enlace/);assert.match(avisos({descripcion:'Una frase vetada'}),/lista negra/);
 const sinLeer=avisos({descripcion:'Fueron 50. https://sitio-ejemplo.cl/'},{...fuente,resumen:''});assert.match(sinLeer,/No se pudo leer/);assert.doesNotMatch(sinLeer,/cifra que/);assert.match(sinLeer,/enlace/);
 assert.throws(()=>avisos({laminas:[]}));assert.throws(()=>avisos({descripcion:' '}));assert.throws(()=>avisos({laminas:[{...slide,titulo:''}]}),/título/);assert.throws(()=>avisos({laminas:[slide,{...slide,titulo:'',cuerpo:''}]}),/lámina 2/);
});
test('tamaño JPEG válido y hash para detectar cambios',async()=>{
 assert.equal(leerJpeg(encoded(jpeg)).length,jpeg.length);const wrong=jpeg.slice();wrong[10]=0x39;assert.throws(()=>leerJpeg(encoded(wrong)));
 assert.throws(()=>leerJpeg(encoded(jpeg.slice(0,-2))));assert.notEqual(await sha256(jpeg),await sha256(wrong));
});
test('las notas indexables escapan texto y mantienen referencia',()=>{
 const p=post();p.laminas[0].titulo='<script>alert(1)</script>';const html=paginaNota(p,fuente,'123');
 assert(!html.includes('<script>'));assert(html.includes('&lt;script&gt;'));assert(html.includes('Autora A'));assert(html.includes('https://arxiv.org/abs/2401.12345'));
 assert(indiceNotas([{slug:'123',titulo:'<img>'}]).includes('&lt;img&gt;'));
 const sinDatos=paginaNota(p,{...fuente,autores:[],fecha:''},'123');assert(sinDatos.includes('<p>Análisis de un modelo. s. f.'));
 p.laminas[1].alt='';assert(paginaNota(p,fuente,'123').includes('alt="Un resultado. El estudio incluye 20 personas."'));
 assert(!paginaNota({...p,credito_imagen:''},fuente,'123').includes('Crédito'));
});

test('cualquier edición de contenido cambia la huella aprobada',async()=>{
 const p={...post(),fuente_primaria:fuente.url};
 assert.notEqual(await huellaPost(p),await huellaPost({...p,descripcion:'Cambio'}));
 assert.notEqual(await huellaPost(p),await huellaPost({...p,checklist:{...p.checklist,sin_marcadores:false}}));
});

test('el JPEG debe poder decodificarse por completo',()=>{
 assert.throws(()=>leerJpegCompleto(encoded(jpeg),()=>{throw Error('datos truncados')}));
 assert.throws(()=>leerJpegCompleto(encoded(jpeg),()=>({width:1080,height:1350,data:new Uint8Array(2)})));
 let opciones;const decoder=(_,o)=>{opciones=o;return {width:1080,height:1350,data:new Uint8Array(1080*1350*4)}};
 assert.equal(leerJpegCompleto(encoded(jpeg),decoder).length,jpeg.length);
 assert.equal(opciones.tolerantDecoding,false);
});

test('el crédito puede incluir versión de licencia sin atribuir una cifra al estudio',()=>{
 const p=post();p.credito_imagen='Fotografía: Ana Pérez, CC BY 4.0';
 assert.deepEqual(validarPost(p,fuente,[]),[]);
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
 const nota=enlaces(paginaNota(post(),fuente,'123'));
 for(const f of ['index.html','en/index.html','notas/index.html'])assert.equal(enlaces(await leer(f)),nota,f);
 for(const f of ['sala/index.html','server.mjs'])assert((await leer(f)).includes(nota.split(',')[0]),f);
});

test('una lámina sin título ni fuente no deja etiquetas vacías',()=>{
 const p=post();p.laminas[1]={...slide,titulo:'',fuente:''};p.credito_imagen='';const html=paginaNota(p,fuente,'123');
 assert(!/<(h3|p|small)><\//.test(html));assert(!html.includes('Crédito de imagen'));
});

test('una corrección conserva su lugar en el índice; una nota nueva no pisa a otra',async()=>{
 const {entradaIndice}=await import('../_shared/publicacion.mjs'),index=[{slug:'b',titulo:'B'},{slug:'a',titulo:'A'}],con=(id,titulo,publicado_en)=>({id,publicado_en,descripcion:'Un\n resumen',laminas:[{titulo}]});
 assert.deepEqual(entradaIndice(index,con('c','C')).map(n=>n.slug),['c','b','a']);
 assert.deepEqual(entradaIndice(index,con('a','A corregida','2026-12-01T01:00:00Z')),[{slug:'b',titulo:'B'},{slug:'a',titulo:'A corregida',fecha:'2026-11-30',resumen:'Un resumen'}]);
 assert.throws(()=>entradaIndice(index,con('a','Otra')),/Ya existe/);
 const resumen=descripcion=>entradaIndice([],{...con('c','C'),descripcion})[0].resumen;
 assert.equal(resumen('x'.repeat(220)),'x'.repeat(220));assert.equal(resumen('palabra '.repeat(40)),'palabra '.repeat(27).trim()+'…');assert.equal(resumen('x'.repeat(300)).length,220);
 assert.match(paginaNota({...post(),revision:4},fuente,'a'),/lamina-01\.jpg\?v=4/);
});
