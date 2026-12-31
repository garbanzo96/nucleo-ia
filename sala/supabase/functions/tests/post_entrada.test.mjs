import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import module,{createRequire} from 'node:module';import * as editorial from '../_shared/editorial.mjs';import * as publicacion from '../_shared/publicacion.mjs';import * as fondo from '../_shared/fondo.mjs';import * as nota from '../_shared/nota.mjs';
const {registerHooks}=module; // Falta en Node anterior a 22.15; ahí se usa la otra rama.
let postsExports;
if(typeof registerHooks==='function'){
 const hooks=registerHooks({
  resolve(specifier,ctx,next){
   if(specifier==='npm:@supabase/supabase-js@2.49.8')return {url:'data:text/javascript,export function createClient(){}',shortCircuit:true};
   return next(specifier,ctx);
  },
 });
 try{postsExports=await import('../_shared/posts.ts')}finally{hooks.deregister()}
}else{
 const require=createRequire(import.meta.url),ts=require('typescript');
 const source=fs.readFileSync(new URL('../_shared/posts.ts',import.meta.url),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};new Function('require','exports','module',compiled)(name=>name==='npm:@supabase/supabase-js@2.49.8'?{createClient(){}}:name==='./editorial.mjs'?editorial:name==='./publicacion.mjs'?publicacion:name==='./fondo.mjs'?fondo:name==='./nota.mjs'?nota:require(name),m.exports,m);
 postsExports=m.exports;
}
const m={exports:postsExports};
const fuente={titulo:'Estudio',resumen:'Analizó 20 casos.',url:'https://arxiv.org/abs/2401.12345'};
const base={formato:'paper en simple',tipo_gancho:'cifra concreta',laminas:[{titulo:'Hallazgo',cuerpo:'Analizó 20 casos.',fuente:'arXiv',alt:'Hallazgo'}],descripcion:'Analizó 20 casos.',credito_imagen:'Una autora',checklist:{}};
const ganchos=[{tipo:'cifra concreta',texto:'Analizó 20 casos.'}],sugerencia_imagen={mostrar:'Una persona leyendo',busqueda:'person reading',prompt_ia:'Una persona leyendo, estilo editorial, 4:5'};
test('postEntrada conserva apoyos ya validados',()=>{const input={...base,ganchos,sugerencia_imagen};const stored=m.exports.postEntrada(input);assert.deepEqual(stored.ganchos,ganchos);assert.deepEqual(stored.sugerencia_imagen,sugerencia_imagen)});
test('guardar un borrador no exige fuente ni cifras respaldadas; publicar avisa',()=>{
 const libre={...base,fuente_primaria:'',laminas:[{titulo:'',cuerpo:'Afecta a 300 personas [revisar]',fuente:'Senado, 2026',alt:''}],sugerencia_imagen:{mostrar:'una sala'}};
 const s=m.exports.postEntrada(libre);assert.equal(s.fuente_primaria,null);assert.equal(s.laminas[0].cuerpo,'Afecta a 300 personas [revisar]');assert.equal(s.sugerencia_imagen.busqueda,'');
 const p={...base,laminas:Array.from({length:6},()=>({...base.laminas[0]}))},f={...fuente,fecha:'2026-01-01'};
 assert.deepEqual(publicacion.avisosCarrusel({...p,laminas:p.laminas.map(l=>({...l,fuente:'arXiv, 2026'}))},f,[]),[]);
 assert.match(publicacion.avisosCarrusel({...p,laminas:p.laminas.map((l,i)=>i===2?{...l,cuerpo:'Fueron 300'}:l)},f,[]).join(),/lámina 3: .*300/);
});
test('guardar rechaza con un mensaje claro lo que no tiene forma de borrador',()=>{
 for(const [cambio,msg] of [[{laminas:[]},/entre 1 y 10/],[{formato:''},/formato/],[{fuente_primaria:'javascript:alert(1)'},/https/],[{laminas:[{titulo:1}]},/incompleta/]])assert.throws(()=>m.exports.postEntrada({...base,...cambio}),msg);
});

test('postEntrada conserva la imagen privada y sus ajustes; rechaza rutas inválidas',()=>{
 const input={...base,imagen_privada:'fondos/11111111-1111-4111-8111-111111111111.png',encuadre:32,oscurecimiento:44};
 const stored=m.exports.postEntrada(input);assert.equal(stored.imagen_privada,input.imagen_privada);assert.equal(stored.encuadre,32);assert.equal(stored.oscurecimiento,44);
 assert.throws(()=>m.exports.postEntrada({...input,imagen_privada:'../publica.png'},fuente,[]));
});
test('postEntrada conserva la foto propia de una lámina y rechaza rutas inválidas',()=>{
 const l=base.laminas[0],imagen='fondos/11111111-1111-4111-8111-111111111111.png';
 const s=m.exports.postEntrada({...base,laminas:[{...l,imagen,encuadre:10},{...l,encuadre:10}]});
 assert.deepEqual(s.laminas[0],{...l,imagen,encuadre:10,oscurecimiento:20});assert.deepEqual(s.laminas[1],l);
 assert.deepEqual(m.exports.postEntrada({...base,laminas:[{...l,sin_foto:true,imagen}]}).laminas[0],{...l,sin_foto:true});
 assert.throws(()=>m.exports.postEntrada({...base,laminas:[{...l,imagen:'https://x.cl/a.png'}]}),/Imagen/);
});
test('el diseño editorial se guarda en la lámina y uno desconocido se descarta',()=>{
 const l=base.laminas[0],s=m.exports.postEntrada({...base,laminas:[{...l,diseno:'editorial'},{...l,diseno:'"><b>'},l]}).laminas;
 assert.deepEqual(s,[{...l,diseno:'editorial'},l,l]);
});
test('cada lámina conserva su recorte incluso si comparte la foto general',()=>{
 const l=base.laminas[0],imagen='fondos/11111111-1111-4111-8111-111111111111.png';
 const recorte={x:12.5,y:100,zoom:210,sombra:30};
 const entrada=laminas=>m.exports.postEntrada({...base,imagen_privada:imagen,laminas}).laminas;
 const guardadas=entrada([{...l,recorte:{...recorte,extra:true}},{...l,imagen,recorte:{...recorte,x:80}},l]);
 assert.deepEqual(guardadas[0],{...l,recorte});
 assert.deepEqual(guardadas[1].recorte,{...recorte,x:80});
 assert.deepEqual(guardadas[2],l);
 for(const cambio of [{x:-1},{y:101},{x:'50'},{x:NaN},{zoom:99},{zoom:401},{sombra:86},{sombra:null}]){
  assert.throws(()=>entrada([{...l,recorte:{...recorte,...cambio}}]),/Recorte/);
 }
});
