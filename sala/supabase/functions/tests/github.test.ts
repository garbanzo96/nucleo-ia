import assert from 'node:assert/strict';
import { crearNota, enLinea, revisionEnMain } from '../_shared/github.ts';

const sha = (c: string) => c.repeat(40), id = '11111111-1111-4111-8111-111111111111';
const nota = { titulo: 'Título', bajada: 'Bajada', cuerpo: 'Texto', fuentes: [{ titulo: 'F', detalle: '', url: 'https://arxiv.org/abs/2401.12345' }], foto: false, foto_alt: '', revisor: 'Ana', correccion: '' };
const post = (extra = {}) => ({ id, revision: 5, nota, laminas: [], descripcion: '', credito_imagen: '', ...extra });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

// GitHub simulado: guarda lo que se le envía y responde con lo mínimo que usa crearNota.
async function conGithub(index: unknown[], previos: string[], ref: Response, f: (envios: Record<string, any>) => Promise<void>) {
  const real = globalThis.fetch, envios: Record<string, any> = {};
  Deno.env.set('GITHUB_PUBLICAR_TOKEN', 'x');
  globalThis.fetch = (async (u: string, o: any = {}) => {
    const ruta = String(u).split('/nucleo-ia')[1], metodo = o.method || 'GET';
    if (metodo !== 'GET') envios[ruta] = JSON.parse(o.body);
    if (ruta === '/git/ref/heads/main') return json({ object: { sha: sha('a') } });
    if (ruta === '/git/commits/' + sha('a')) return json({ tree: { sha: sha('b') } });
    if (ruta.startsWith('/contents/notas/index.json')) return json({ encoding: 'base64', content: btoa(JSON.stringify(index)) });
    if (ruta.startsWith('/contents/notas/' + id)) return previos.length ? json(previos.map(name => ({ name, path: `notas/${id}/${name}` }))) : json({}, 404);
    if (ruta === '/git/blobs' || ruta === '/git/trees') return json({ sha: sha('c') });
    if (ruta === '/git/commits') return json({ sha: sha('d') });
    return ref;
  }) as typeof fetch;
  try { await f(envios); } finally { globalThis.fetch = real; }
}
const ok = () => json({ object: { sha: sha('d') } });

Deno.test('corregir reemplaza la nota y borra la foto que ya no lleva', async () => {
  await conGithub([{ slug: id, titulo: 'Antes' }], ['index.html', 'nota.json', 'foto.jpg'], ok(), async envios => {
    const r = await crearNota(post({ publicado_en: '2026-12-01' }), null, () => {});
    assert.equal(r.url, `https://nucleo-ia.cl/notas/${id}/`);
    assert.deepEqual(envios['/git/trees'].tree.filter((t: any) => t.sha === null).map((t: any) => t.path), [`notas/${id}/foto.jpg`]);
    assert.match(envios['/git/commits'].message, /^Corregir nota/);
  });
});
Deno.test('la foto se publica junto a la nota y no se borra', async () => {
  await conGithub([{ slug: id, titulo: 'Antes' }], ['index.html', 'nota.json', 'foto.jpg'], ok(), async envios => {
    await crearNota(post({ publicado_en: '2026-12-01', nota: { ...nota, foto: true, foto_alt: 'a' } }), new Uint8Array(1), () => {});
    const arbol = envios['/git/trees'].tree; assert.ok(arbol.every((t: any) => t.sha !== null));
    assert.deepEqual(arbol.map((t: any) => t.path).sort(), ['notas/index.html', 'notas/index.json', `notas/${id}/foto.jpg`, `notas/${id}/index.html`, `notas/${id}/nota.json`].sort());
  });
});
Deno.test('una nota nueva no reemplaza otra con el mismo id ni llega a tocar main', async () => {
  await conGithub([{ slug: id, titulo: 'Antes' }], [], ok(), async envios => {
    await assert.rejects(() => crearNota(post(), null, () => {}), /Ya existe/);
    assert.deepEqual(envios, {});
  });
});
Deno.test('un rechazo de GitHub trae su código, para distinguirlo de una respuesta ambigua', async () => {
  await conGithub([], [], json({}, 422), async () => {
    await assert.rejects(() => crearNota(post(), null, () => {}), (e: any) => e.status === 422);
  });
});
Deno.test('en línea solo si el sitio sirve la página y esa misma revisión', async () => {
  const real = globalThis.fetch, sitio = (pagina: number, revision: number) => { globalThis.fetch = (async (u: string) => String(u).includes('nota.json') ? json({ revision }) : new Response('', { status: pagina })) as typeof fetch; };
  try {
    sitio(200, 5); assert.equal(await enLinea(id, 5), true);
    sitio(200, 4); assert.equal(await enLinea(id, 5), false);
    sitio(404, 5); assert.equal(await enLinea(id, 5), false);
    globalThis.fetch = () => Promise.reject(Error('red')); assert.equal(await enLinea(id, 5), false);
  } finally { globalThis.fetch = real; }
});
Deno.test('la revisión en main distingue nota ausente, nota y fallo de GitHub', async () => {
  const real = globalThis.fetch, con = (r: Response) => { globalThis.fetch = (async () => r) as typeof fetch; };
  try {
    con(json({}, 404)); assert.equal(await revisionEnMain(id), null);
    con(json({ revision: 5 })); assert.equal(await revisionEnMain(id), 5);
    con(json({}, 500)); await assert.rejects(() => revisionEnMain(id), /500/);
  } finally { globalThis.fetch = real; }
});
