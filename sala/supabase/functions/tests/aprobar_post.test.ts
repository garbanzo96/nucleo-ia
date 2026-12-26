// Ejecuta aprobar_post entera, con Supabase y las fuentes simuladas.
import assert from 'node:assert/strict';
import { huellaPost } from '../_shared/publicacion.mjs';

const id = '11111111-1111-4111-8111-111111111111', url = 'https://arxiv.org/abs/2401.12345';
const xml = `<feed><entry><id>http://arxiv.org/abs/2401.12345v1</id><published>2024-01-01T00:00:00Z</published><title>Estudio</title><summary>${'El estudio incluye 20 personas. '.repeat(3)}</summary><author><name>Autora</name></author></entry></feed>`;
const post = (n = {}) => ({ id, revision: 2, estado: 'borrador', formato: 'historia', tipo_gancho: 'cifra concreta', laminas: [{ titulo: '', cuerpo: '', fuente: '', alt: '' }], descripcion: '', credito_imagen: '', checklist: {}, fuente_primaria: url, publicado_en: null,
  nota: { titulo: 'Un estudio', bajada: 'Una bajada', cuerpo: 'Participaron 50 personas.', fuentes: [{ titulo: 'Estudio', detalle: '', url }], foto: false, foto_alt: '', revisor: 'Ana', correccion: '', ...n } });

for (const k of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) Deno.env.set(k, k === 'SUPABASE_URL' ? 'http://sala.test' : 'x');
let funcion!: (r: Request) => Promise<Response>;
const servir = Deno.serve; (Deno as any).serve = (f: typeof funcion) => { funcion = f; };
await import('../aprobar_post/index.ts'); (Deno as any).serve = servir;

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'Content-Type': 'application/json' } });
async function llamar(p: any, cuerpo: object) {
  const real = globalThis.fetch; let guardado: any = null;
  globalThis.fetch = (async (u: string | URL, o: any = {}) => {
    const { pathname: r, hostname } = new URL(u);
    if (r === '/auth/v1/user') return json({ id: 'u' });
    if (r.endsWith('/es_miembro_sala')) return json(true);
    if (r.endsWith('/config')) return json([{ valor: [] }]);
    if (r.endsWith('/posts')) { if (o.method === 'PATCH') guardado = JSON.parse(o.body); return json([p]); }
    if (hostname.endsWith('arxiv.org')) return new Response(xml, { headers: { 'Content-Type': 'application/atom+xml' } });
    throw Error('Petición inesperada: ' + u);
  }) as typeof fetch;
  try {
    const r = await funcion(new Request('http://f.test', { method: 'POST', headers: { Authorization: 'Bearer x' }, body: JSON.stringify({ id, revision: 2, ...cuerpo }) }));
    return { status: r.status, cuerpo: await r.json(), guardado };
  } finally { globalThis.fetch = real; }
}
const prueba = (nombre: string, fn: () => Promise<void>) => Deno.test({ name: nombre, fn, sanitizeOps: false, sanitizeResources: false });

prueba('la vista previa contrasta la nota con su fuente y no exige carrusel ni guarda nada', async () => {
  const r = await llamar(post(), { solo_vista: true });
  assert.equal(r.status, 200, r.cuerpo.error); assert.match(r.cuerpo.html, /Revisión: Ana/); assert.equal(r.guardado, null);
  assert.match(r.cuerpo.avisos.join(' · '), /Texto: .*50/); assert.doesNotMatch(r.cuerpo.avisos.join(), /Carrusel|No se pudo leer/);
});
prueba('sin foto se aprueba sin imágenes, con la huella de la nota', async () => {
  const r = await llamar(post(), { nombre: 'Ana' });
  assert.equal(r.status, 200, r.cuerpo.error); assert.equal(r.guardado.estado, 'aprobado');
  assert.deepEqual(r.guardado.imagenes_aprobadas, []); assert.equal(r.guardado.aprobacion.contenido_sha256, await huellaPost(post()));
});
prueba('sin nota, o con foto anunciada que no llega, no se aprueba', async () => {
  const sin = await llamar({ ...post(), nota: null }, { nombre: 'Ana' }); assert.equal(sin.status, 422); assert.match(sin.cuerpo.error, /Falta el título de la nota/);
  const foto = await llamar({ ...post({ foto: true, foto_alt: 'Sala' }), credito_imagen: 'Ana' }, { nombre: 'Ana' });
  assert.equal(foto.status, 422); assert.match(foto.cuerpo.error, /Falta la foto/); assert.equal(foto.guardado, null);
});
