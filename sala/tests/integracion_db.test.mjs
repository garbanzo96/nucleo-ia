// Integración local de las migraciones con PGlite (Postgres en WASM con pgvector), sin cuentas ni red.
// Correr: PGLITE_DIR=/private/tmp/nucleo-pglite node --test sala/tests/integracion_db.test.mjs
// (PGLITE_DIR es una carpeta con `npm install @electric-sql/pglite`; no se agrega al repo.)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const dir = process.env.PGLITE_DIR;
const migraciones = new URL('../supabase/migrations/', import.meta.url);
const MIEMBRO = '11111111-1111-4111-8111-111111111111', AJENO = '22222222-2222-4222-8222-222222222222';
// Una fila válida por tabla: si el insert falla, es por permisos o RLS y no por restricciones.
const FILAS = {
  fuentes: `(id,nombre,url,tipo) values ('x','X','https://x.cl','n')`, candidatos: `(titulo,url) values ('X','https://x.cl/z')`,
  papers: `(titulo) values ('X')`, posts: `(formato,tipo_gancho) values ('historia','cifra concreta')`,
  prompts: `(agente,version,contenido) values ('x',1,'x')`, config: `values ('x','1')`, trabajos: `(tipo) values ('noticias')`, historias: `(titulo) values ('X')`,
  miembros_sala: `values ('${AJENO}')`, publicacion_lock: `(id) values (false)`, inscripciones: `(email,idioma) values ('x@x.cl','es')`,
};
const TABLAS = Object.keys(FILAS);

// Lo que Supabase da por hecho: roles, auth.uid() desde el JWT, storage y los permisos por defecto del esquema public.
const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema extensions; create schema auth; create schema storage;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets(id text primary key, name text not null, public boolean default false, allowed_mime_types text[], file_size_limit bigint);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
-- Como en los proyectos nuevos de Supabase: sin grants de tabla por defecto; los da la migración 010.
alter default privileges in schema extensions grant all on functions to anon, authenticated, service_role;
`;

function esTarValido(buf) {
  if (!buf || buf.length < 1024 || buf.length % 512 !== 0) return false;
  let off = 0;
  while (off + 512 <= buf.length) {
    if (buf.subarray(off, off + 512).every(b => b === 0)) return off > 0;
    if (buf.subarray(off + 257, off + 262).toString('ascii') !== 'ustar') return false;
    const size = parseInt(buf.subarray(off + 124, off + 136).toString('ascii').replace(/\0.*$/, '').trim(), 8) || 0;
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return false;
}

function rutaCache(pkgRoot) {
  if (process.env.PGLITE_CACHE) return process.env.PGLITE_CACHE;
  if (!dir) return null;
  let ver = 'unknown';
  try { ver = String(JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8')).version || ver).replace(/[^a-zA-Z0-9._-]/g, '_'); } catch {}
  return join(dir, `.pglite-empty-clean-${ver}.tar`);
}

async function abrir() {
  const pkgRoot = join(dir, 'node_modules/@electric-sql/pglite');
  const base = join(pkgRoot, 'dist');
  const cacheFile = rutaCache(pkgRoot);
  // Cargar módulos de PGlite en paralelo con la lectura asíncrona del tar vacío en el threadpool de libuv.
  const [{PGlite}, {vector}, raw] = await Promise.all([
    import(pathToFileURL(join(base, 'index.js'))),
    import(pathToFileURL(join(base, 'vector/index.js'))),
    cacheFile ? readFile(cacheFile).catch(() => null) : Promise.resolve(null),
  ]);
  const leerMigraciones = () => readdirSync(migraciones).filter(f => f.endsWith('.sql')).sort().map(f => [f, readFileSync(new URL(f, migraciones), 'utf8')]);
  let db = null;
  let migracionSqls = null;
  if (esTarValido(raw)) {
    try {
      db = new PGlite({extensions: {vector}, loadDataDir: new Blob([raw], {type: 'application/x-tar'}), relaxedDurability: true});
      // Leer los 22 archivos SQL mientras WASM compila e inicializa en segundo plano.
      migracionSqls = leerMigraciones();
      await db.waitReady;
    } catch { db = null; }
  }
  if (!db) {
    const seed = new PGlite({extensions: {vector}, relaxedDurability: true});
    if (!migracionSqls) migracionSqls = leerMigraciones();
    await seed.waitReady;
    if (cacheFile) {
      const tmp = `${cacheFile}.${process.pid}.${Date.now()}.tmp`;
      try {
        // Volcar tras cierre limpio para que pg_control tenga shutdown=true y los siguientes arranques omitan recuperación WAL.
        let tar;
        try {
          await seed.close();
          tar = await seed.fs.dumpTar('pgdata', 'none');
        } catch {
          tar = null;
        }
        if (tar) {
          const buf = Buffer.from(await tar.arrayBuffer());
          if (esTarValido(buf)) {
            writeFileSync(tmp, buf);
            renameSync(tmp, cacheFile);
            db = new PGlite({extensions: {vector}, loadDataDir: new Blob([buf], {type: 'application/x-tar'}), relaxedDurability: true});
            await db.waitReady;
          }
        }
      } catch {
        try { unlinkSync(tmp); } catch {}
      }
    }
    if (!db) {
      if (seed.closed) {
        db = new PGlite({extensions: {vector}, relaxedDurability: true});
        await db.waitReady;
      } else {
        db = seed;
      }
    }
  }
  // Una sola transacción aplica STUB + todas las migraciones + datos semilla sin 24 commits/WAL separados.
  await db.exec('set synchronous_commit = off; begin;');
  try {
    await db.exec(STUB);
    for (const [f, sql] of migracionSqls) {
      await db.exec(sql).catch(e => { throw Error(`${f}: ${e.message}`); });
    }
    await db.exec(`insert into auth.users values ('${MIEMBRO}'), ('${AJENO}'); insert into public.miembros_sala values ('${MIEMBRO}');
      insert into public.fuentes(id,nombre,url,tipo) values ('f1','Fuente','https://ejemplo.cl','noticias');
      insert into public.candidatos(titulo,url,fuente_id,estado,embedding) values ('Gobernanza de IA','https://ejemplo.cl/a','f1','guardado', array_fill(0.1::real, array[768])::extensions.vector);
      insert into public.papers(doi,titulo,embedding) values ('10.1/x','Paper cercano', array_fill(0.1::real, array[768])::extensions.vector), ('10.1/y','Paper lejano', (array[1::real] || array_fill(0::real, array[767]))::extensions.vector);`);
    await db.exec('commit;');
  } catch (e) {
    await db.exec('rollback;').catch(() => {});
    throw e;
  }
  return db;
}

// Ejecuta como un rol con el JWT simulado; siempre vuelve a superusuario.
async function conRol(db, rol, uid, fn) {
  await db.exec(`set role ${rol}; select set_config('request.jwt.claim.sub', '${uid || ''}', false);`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
async function como(db, rol, uid, sql, params) {
  return conRol(db, rol, uid, () => db.query(sql, params));
}
const falla = (p, re) => assert.rejects(p, re);

test('migraciones y políticas de la sala', {skip: !dir && 'Falta PGLITE_DIR'}, async t => {
  const db = await abrir();

  await t.test('el usuario compartido queda como miembro al crearlo; otro correo no', async () => {
    const sala = '33333333-3333-4333-8333-333333333333', otro = '44444444-4444-4444-8444-444444444444';
    await db.exec(`insert into auth.users values ('${sala}', 'Sala@Nucleo-IA.cl'), ('${otro}', 'alguien@ejemplo.cl')`);
    const ids = (await db.query('select usuario from public.miembros_sala')).rows.map(r => r.usuario);
    assert.ok(ids.includes(sala)); assert.ok(!ids.includes(otro));
    await db.exec(`delete from public.miembros_sala where usuario = '${sala}'; delete from auth.users where id in ('${sala}', '${otro}')`);
  });

  await t.test('anon no lee ni escribe ninguna tabla', async () => {
    await conRol(db, 'anon', null, async () => {
      for (const tabla of TABLAS) {
        const {rows} = await db.query(`select count(*)::int n from public.${tabla}`).catch(() => ({rows: [{n: 0}]}));
        assert.equal(rows[0].n, 0, tabla);
        await falla(db.query(`insert into public.${tabla} ${FILAS[tabla]}`), /row-level security|permission denied/);
        assert.equal((await db.query(`delete from public.${tabla} returning 1`).catch(() => ({rows: []}))).rows.length, 0, tabla);
      }
      assert.equal((await db.query('select public.es_miembro_sala() m')).rows[0].m, false);
      await falla(db.query(`select public.nueva_version_prompt('redactar','x')`), /Acceso denegado/);
      await falla(db.query(`select count(*)::int n from public.buscar_similares(array_fill(0.1::real, array[768])::extensions.vector)`), /permission denied/);
    });
  });

  await t.test('autenticado sin membresía no ve ni escribe', async () => {
    await conRol(db, 'authenticated', AJENO, async () => {
      for (const tabla of TABLAS) assert.equal((await db.query(`select count(*)::int n from public.${tabla}`).catch(() => ({rows: [{n: 0}]}))).rows[0].n, 0, tabla);
      for (const tabla of TABLAS) await falla(db.query(`insert into public.${tabla} ${FILAS[tabla]}`), /row-level security|permission denied/);
      await falla(db.query(`select public.nueva_version_prompt('redactar','x')`), /Acceso denegado/);
      await falla(db.query(`insert into storage.objects(bucket_id,name) values ('imagenes-privadas','fondos/a.jpg')`), /row-level security/);
    });
  });

  await t.test('miembro opera según las políticas', async () => {
    await conRol(db, 'authenticated', MIEMBRO, async () => {
      assert.equal((await db.query('select count(*)::int n from public.candidatos')).rows[0].n, 1);
      await db.query(`insert into public.trabajos(tipo, solicitado_por) values ('academico','Ana')`);
      await db.query(`update public.candidatos set estado = 'descartado', decidido_por = 'Ana'`);
    });
    const fuente = (await db.query(`select aceptados, descartados, peso::float from public.fuentes where id = 'f1'`)).rows[0];
    assert.deepEqual(fuente, {aceptados: 0, descartados: 1, peso: 0.6666666666666666});
    const antes = (await db.query(`select max(version)::int v from public.prompts where agente = 'redactar'`)).rows[0].v;
    // posts y prompts solo cambian por el servidor o la RPC versionada.
    await conRol(db, 'authenticated', MIEMBRO, async () => {
      await falla(db.query(`insert into public.posts(formato,tipo_gancho) values ('historia','cifra concreta')`), /permission denied/);
      await falla(db.query(`update public.prompts set activa = false`), /permission denied/);
      await db.query(`select public.nueva_version_prompt('redactar','Versión nueva')`);
    });
    const activos = (await db.query(`select version from public.prompts where agente = 'redactar' and activa`)).rows;
    assert.deepEqual(activos, [{version: antes + 1}]);
    // La mesa de edición deja historias que el miembro puede guardar o descartar.
    await db.query(`insert into public.historias(titulo) values ('Historia de prueba')`);
    await como(db, 'authenticated', MIEMBRO, `update public.historias set estado = 'guardado', decidido_por = 'Ana'`);
    assert.equal((await db.query(`select estado from public.historias`)).rows[0].estado, 'guardado');
    await falla(db.query(`update public.prompts set contenido = 'otro' where agente = 'redactar' and version = 1`), /inmutables/);
    // Storage: el miembro sube al bucket privado, nunca al público.
    await conRol(db, 'authenticated', MIEMBRO, async () => {
      await db.query(`insert into storage.objects(bucket_id,name) values ('imagenes-privadas','fondos/a.jpg')`);
      await falla(db.query(`insert into storage.objects(bucket_id,name) values ('laminas-publicadas','x.jpg')`), /row-level security/);
      await falla(db.query('select public.tomar_publicacion(gen_random_uuid(), 1)'), /permission denied/);
    });
  });

  await t.test('el bucket público solo acepta JPEG', async () => {
    const {rows} = await db.query(`select public, allowed_mime_types, file_size_limit::int from storage.buckets where id = 'laminas-publicadas'`);
    assert.deepEqual(rows[0], {public: true, allowed_mime_types: ['image/jpeg'], file_size_limit: 2000000});
  });

  await t.test('inscripciones: la sala solo lee; el servidor confirma una vez al día y reparte sin repetir', async () => {
    const uno = (sql, p) => db.query(sql, p).then(r => r.rows);
    await conRol(db, 'service_role', null, async () => {
      const inscribir = e => uno('select public.inscribir_webinar($1, $2) id', [e, 'es']).then(r => r[0].id);
      const id = await inscribir('a@x.cl');
      assert.ok(id); assert.equal(await inscribir('a@x.cl'), null, 'repetir no vuelve a confirmar');
      await uno(`update public.inscripciones set confirmado_en = null where id = $1`, [id]);
      assert.equal(await inscribir('a@x.cl'), id, 'si el correo no salió, se reintenta');
      await inscribir('b@x.cl'); await inscribir('c@x.cl');
      await falla(inscribir('Mayuscula@x.cl'), /check constraint/);
      const reclamar = (tipo, v, n) => uno('select * from public.reclamar_webinar($1, $2, $3)', [tipo, v, n]).then(r => r.length);
      const v1 = '2027-01-01T00:00:00Z', v2 = '2027-01-02T00:00:00Z';
      assert.deepEqual([await reclamar('aviso', v1, 2), await reclamar('aviso', v1, 2), await reclamar('aviso', v1, 2)], [2, 1, 0]);
      assert.deepEqual([await reclamar('recordatorio', v1, 9), await reclamar('recordatorio', v1, 9)], [3, 0]);
      assert.deepEqual([await reclamar('recordatorio', v2, 9), await reclamar('aviso', v2, 9)], [3, 0], 'el recordatorio reemplaza al aviso');
    });
    await conRol(db, 'authenticated', MIEMBRO, async () => {
      assert.equal((await uno('select id from public.inscripciones')).length, 3);
      await falla(db.query('delete from public.inscripciones'), /permission denied/);
      await falla(db.query(`select public.inscribir_webinar('d@x.cl','es')`), /permission denied/);
    });
    for (const [rol, uid] of [['anon', null], ['authenticated', AJENO]]) {
      const filas = await como(db, rol, uid, 'select id from public.inscripciones').then(r => r.rows.length, () => 0);
      assert.equal(filas, 0, rol);
      await falla(como(db, rol, uid, `select * from public.reclamar_webinar('aviso', now(), 1)`), /permission denied/);
    }
  });

  await t.test('búsqueda vectorial', async () => {
    const vec = 'array_fill(0.1::real, array[768])::extensions.vector';
    const {rows} = await como(db, 'authenticated', MIEMBRO, `select tipo, titulo, round(similitud::numeric, 3)::float s from public.buscar_similares(${vec})`);
    // El candidato quedó descartado en la prueba anterior: solo vuelven los papers, el cercano primero.
    assert.deepEqual(rows.map(r => r.titulo), ['Paper cercano', 'Paper lejano']);
    assert.equal(rows[0].s, 1);
  });

  await t.test('publicaciones protegidas', async () => {
    const id = (await db.query(`insert into public.posts(formato,tipo_gancho,estado,revision) values ('historia','cifra concreta','aprobado',3) returning id`)).rows[0].id;
    const otro = (await db.query(`insert into public.posts(formato,tipo_gancho,estado) values ('historia','cifra concreta','aprobado') returning id`)).rows[0].id;
    const rpc = (sql, p) => como(db, 'service_role', null, sql, p).then(r => Object.values(r.rows[0])[0]);
    await conRol(db, 'service_role', null, async () => {
      const call = (sql, p) => db.query(sql, p).then(r => Object.values(r.rows[0])[0]);
      assert.equal(await call('select public.tomar_publicacion($1, 2)', [id]), false, 'revisión vieja');
      assert.equal(await call('select public.tomar_publicacion($1, 3)', [id]), true);
      assert.equal(await call('select public.tomar_publicacion($1, 1)', [otro]), false, 'bloqueo tomado');
      assert.equal(await call('select public.soltar_publicacion($1, true, $2)', [otro, null]), false, 'no es dueño del bloqueo');
      assert.equal(await call(`select public.soltar_publicacion($1, true, 'https://garbanzo96.github.io/nucleo-ia/notas/x/')`, [id]), true);
    });
    const post = (await db.query('select estado, url_web, publicado_en is not null fecha from public.posts where id = $1', [id])).rows[0];
    assert.deepEqual(post, {estado: 'publicado', url_web: 'https://garbanzo96.github.io/nucleo-ia/notas/x/', fecha: true});
    assert.equal(await rpc('select public.tomar_publicacion($1, 1)', [otro]), true, 'el bloqueo quedó libre');
    assert.equal((await db.query('select tomado_en is not null t from public.publicacion_lock')).rows[0].t, true);
    // Una corrección publicada conserva la fecha original.
    assert.equal(await rpc('select public.soltar_publicacion($1, false)', [otro]), true);
    await db.query(`update public.posts set estado = 'aprobado', revision = 4, publicado_en = '2026-01-02' where id = $1`, [id]);
    await conRol(db, 'service_role', null, async () => {
      const call = (sql, p) => db.query(sql, p).then(r => Object.values(r.rows[0])[0]);
      assert.equal(await call('select public.tomar_publicacion($1, 4)', [id]), true);
      assert.equal(await call('select public.soltar_publicacion($1, true, $2)', [id, 'https://nucleo-ia.cl/notas/x/']), true);
    });
    assert.equal((await db.query(`select publicado_en::date::text f from public.posts where id = $1`, [id])).rows[0].f, '2026-01-02');
    await falla(db.query(`update public.posts set estado = 'otro' where id = $1`, [otro]), /posts_estado_check/);
  });
  await db.close();
});
