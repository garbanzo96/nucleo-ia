// Ejecuta publicar_web entera, con Supabase y GitHub simulados: lo que importa es cuándo suelta el bloqueo.
import assert from 'node:assert/strict';
import { arxivFuente } from '../_shared/editorial.mjs';
import { huellaPost, sha256 } from '../_shared/publicacion.mjs';

// JPEG baseline válido de 1080×1350 (escala de grises, 1 componente, bloques DCT en cero):
// cumple ISO/IEC 10918-1 y pasa leerJpegCompleto(..., jpeg.decode) con tolerantDecoding:false sin codificar 5,8 MB RGBA en JS puro.
function jpegGrisValido(w: number, h: number) {
  const bytes: number[] = [
    0xff, 0xd8, // SOI
    0xff, 0xdb, 0x00, 67, 0x00, ...Array(64).fill(1), // DQT tabla 0
    0xff, 0xc0, 0x00, 11, 8, (h >> 8) & 0xff, h & 0xff, (w >> 8) & 0xff, w & 0xff, 1, 1, 0x11, 0, // SOF0
    0xff, 0xc4, 0x00, 20, 0x00, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x00, // DHT DC 0
    0xff, 0xc4, 0x00, 20, 0x10, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x00, // DHT AC 0 (EOB)
    0xff, 0xda, 0x00, 8, 1, 1, 0x00, 0, 63, 0, // SOS
  ];
  const bloques = Math.ceil(w / 8) * Math.ceil(h / 8);
  const scanLen = Math.ceil((bloques * 2) / 8);
  const out = new Uint8Array(bytes.length + scanLen + 2);
  out.set(bytes);
  out[out.length - 2] = 0xff;
  out[out.length - 1] = 0xd9; // EOI
  return out;
}

const id = '11111111-1111-4111-8111-111111111111', arxiv = 'https://arxiv.org/abs/2401.12345', sha = (c: string) => c.repeat(40);
const xml = `<feed><entry><id>http://arxiv.org/abs/2401.12345v1</id><published>2024-01-01T00:00:00Z</published><title>Estudio</title><summary>${'Un resumen suficientemente largo. '.repeat(3)}</summary><author><name>Autora</name></author></entry></feed>`;
const foto = jpegGrisValido(1080, 1350);
const imagenes = Array(2).fill({ path: `aprobaciones/${id}/n/01.jpg`, sha256: await sha256(foto) });
const base: any = { id, revision: 2, formato: 'historia', tipo_gancho: 'cifra concreta', laminas: Array(2).fill({ titulo: 'Título', cuerpo: 'Texto', fuente: 'arXiv', alt: 'Texto' }), descripcion: 'Texto', credito_imagen: '', checklist: { fuente_leida: true, cifras_verificadas: true, sin_marcadores: true }, fuente_primaria: arxiv, imagen_privada: null, encuadre: 50, oscurecimiento: 20, publicado_en: null, aprobado_por: 'Ana', imagenes_aprobadas: imagenes };
base.aprobacion = { revision: 2, usuario: 'Ana', fuente: arxiv, fuente_datos: arxivFuente(xml, '2401.12345'), contenido_sha256: await huellaPost(base), imagenes };

for (const [k, v] of Object.entries({ SUPABASE_URL: 'http://sala.test', SUPABASE_ANON_KEY: 'x', SUPABASE_SERVICE_ROLE_KEY: 'x', GITHUB_PUBLICAR_TOKEN: 'x', ENABLE_WEB_PUBLICATION: 'true' })) Deno.env.set(k, v);
let funcion!: (r: Request) => Promise<Response>;
const servir = Deno.serve; (Deno as any).serve = (f: typeof funcion) => { funcion = f; };
await import('../publicar_web/index.ts'); (Deno as any).serve = servir;

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'Content-Range': '*/0' } });
type Caso = { estado: string; tomado_en?: string; enMain?: number | null; ref?: () => Response };
async function llamar(cuerpo: object, { estado, tomado_en, enMain = null, ref }: Caso) {
  const post = { ...base, estado }, bloqueo: any = { post_id: tomado_en ? id : null, tomado_en }, real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, o: any = {}) => {
    const url = new URL(u), p = url.pathname, args = typeof o.body === 'string' ? JSON.parse(o.body) : {};
    if (p === '/auth/v1/user') return json({ id: 'u' });
    if (p.endsWith('/es_miembro_sala')) return json(true);
    if (p.endsWith('/tomar_publicacion')) { post.estado = 'publicando'; bloqueo.post_id = id; return json(true); }
    if (p.endsWith('/soltar_publicacion')) { post.estado = args.p_publicado ? 'publicado' : 'aprobado'; bloqueo.post_id = null; return json(true); }
    if (p.endsWith('/publicacion_lock')) return json(bloqueo);
    if (p.endsWith('/posts')) return json(url.searchParams.has('id') ? [post] : []);
    if (p.startsWith('/storage/')) return new Response(foto);
    if (url.hostname === 'nucleo-ia.cl') return new Response('', { status: 404 });
    if (p.endsWith('/nota.json')) return enMain === null ? json({}, 404) : json({ revision: enMain });
    if (p.endsWith('/index.json')) return json({ encoding: 'base64', content: btoa('[]') });
    if (p.endsWith('/git/refs/heads/main')) return ref!();
    if (url.hostname === 'api.github.com') return json({ sha: sha('c'), object: { sha: sha('a') }, tree: { sha: sha('b') } });
    throw Error('Petición inesperada: ' + url);
  }) as typeof fetch;
  try {
    const r = await funcion(new Request('http://f.test', { method: 'POST', headers: { Authorization: 'Bearer x' }, body: JSON.stringify({ id, revision: 2, ...cuerpo }) }));
    return { status: r.status, cuerpo: await r.json(), estado: post.estado, libre: bloqueo.post_id === null };
  } finally { globalThis.fetch = real; }
}
const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const prueba = (nombre: string, fn: () => Promise<void>) => Deno.test({ name: nombre, fn, sanitizeOps: false, sanitizeResources: false });

prueba('comprobar no suelta un bloqueo reciente, aunque la nota ya esté en main', async () => {
  const r = await llamar({ comprobar: true }, { estado: 'publicando', tomado_en: hace(9), enMain: 2 });
  assert.equal(r.status, 422); assert.match(r.cuerpo.error, /puede seguir en curso/); assert.deepEqual([r.estado, r.libre], ['publicando', false]);
});
prueba('comprobar cierra un bloqueo viejo según la revisión que hay en main', async () => {
  for (const [enMain, estado] of [[2, 'publicado'], [1, 'aprobado'], [null, 'aprobado']] as const) {
    const r = await llamar({ comprobar: true }, { estado: 'publicando', tomado_en: hace(11), enMain });
    assert.equal(r.status, 200); assert.equal(r.cuerpo.estado, estado); assert.deepEqual([r.estado, r.libre], [estado, true]);
  }
});
prueba('publicar cierra como publicado cuando GitHub confirma', async () => {
  const r = await llamar({}, { estado: 'aprobado', ref: () => json({ object: { sha: sha('c') } }) });
  assert.equal(r.status, 200, r.cuerpo.error); assert.deepEqual([r.estado, r.libre], ['publicado', true]);
});
prueba('un rechazo de GitHub al mover main suelta el bloqueo; un resultado dudoso no', async () => {
  const rechazo = await llamar({}, { estado: 'aprobado', ref: () => json({}, 422) });
  assert.match(rechazo.cuerpo.error, /HTTP 422/); assert.deepEqual([rechazo.estado, rechazo.libre], ['aprobado', true]);
  for (const ref of [() => { throw new DOMException('', 'TimeoutError'); }, () => json({}, 502)]) {
    const r = await llamar({}, { estado: 'aprobado', ref });
    assert.equal(r.status, 503); assert.match(r.cuerpo.error, /No se sabe/); assert.deepEqual([r.estado, r.libre], ['publicando', false]);
  }
});
