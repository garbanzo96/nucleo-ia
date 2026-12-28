import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.resolve(process.env.ROOT_DIR || '/srv');
const SALA_PASSWORD = process.env.SALA_PASSWORD || '';
const COOKIE_NAME = 'sala_gate';
const COOKIE_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

const EXPECTED_HASH = SALA_PASSWORD
  ? crypto.createHash('sha256').update(SALA_PASSWORD).digest()
  : null;
const COOKIE_SECRET = SALA_PASSWORD
  ? crypto.createHmac('sha256', SALA_PASSWORD).update('nucleo-ia:sala-gate:v1').digest()
  : null;

// Direcciones que redirigen al dominio canónico, con la misma ruta.
const ALIAS = new Set(['www.nucleo-ia.cl', 'web-production-fa22a038.up.railway.app']);
// Dirección propia del radar: abre la sala y nada más del sitio.
const HOST_RADAR = 'radar.nucleo-ia.cl';

// Datos públicos de Supabase que la sala ya entrega al navegador (sala/conexion.js).
const CONEXION = (() => {
  try {
    const js = fs.readFileSync(path.join(ROOT, 'sala/conexion.js'), 'utf8');
    return Object.fromEntries(['url', 'anon', 'email'].map((k) => [k, js.match(new RegExp(`^\\s*${k}:\\s*'([^']+)'`, 'm'))[1]]));
  } catch {
    return null;
  }
})();

const attempts = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const COMPRESSIBLE = new Set([
  '.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.xml', '.py', '.md',
]);

function baseHeaders(isSala) {
  const h = {
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  if (isSala) {
    h['X-Robots-Tag'] = 'noindex, nofollow';
    h['Cache-Control'] = 'no-store';
  }
  return h;
}

function getClientIp(req) {
  // La pone el borde de Railway. X-Forwarded-For puede traer valores inventados por el cliente.
  return req.headers['x-real-ip'] || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip, attempts) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry) return false;
  if (now > entry.resetAt) {
    attempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordAttempt(ip, attempts) {
  const now = Date.now();
  if (attempts.size > 1000) {
    for (const [k, v] of attempts) {
      if (now > v.resetAt) attempts.delete(k);
    }
    if (attempts.size > 1000) attempts.clear();
  }
  const entry = attempts.get(ip);
  if (!entry || now > entry.resetAt) {
    attempts.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function signCookie(exp) {
  const payload = String(exp);
  const sig = crypto.createHmac('sha256', COOKIE_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = v;
  }
  return out;
}

function hasValidGateCookie(req) {
  if (!COOKIE_SECRET) return false;
  const raw = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!raw) return false;
  const dot = raw.indexOf('.');
  if (dot === -1) return false;
  const expStr = raw.slice(0, dot);
  const sigHex = raw.slice(dot + 1);
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!/^[0-9a-f]{64}$/.test(sigHex)) return false;
  const expectedHex = crypto.createHmac('sha256', COOKIE_SECRET).update(expStr).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(sigHex, 'hex'), Buffer.from(expectedHex, 'hex'));
}

function sanitizeNext(next) {
  if (typeof next !== 'string') return '/sala/';
  if (!next.startsWith('/sala/') || next.startsWith('//') || /[\r\n]/.test(next)) {
    return '/sala/';
  }
  return next;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function renderGatePage({ next = '/sala/', error = '' } = {}) {
  const safeNext = escapeHtml(sanitizeNext(next));
  const errHtml = error ? `<p role="alert">${escapeHtml(error)}</p>` : '';
  return `<!doctype html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Acceso · Sala · Núcleo IA</title>
<link rel="icon" type="image/png" href="/assets/icono-48.png">
<link rel="stylesheet" href="/base.css?v=9">
</head>
<body class="acceso">
<main class="acceso-caja">
  <a href="https://nucleo-ia.cl/"><img class="logo" src="/assets/logo.svg" alt="Volver al sitio de Núcleo IA"></a>
  <h1>Sala de redacción</h1>
  <p>Escribe la contraseña compartida para entrar.</p>
  <form method="post" action="/sala/_acceso">
    <input type="hidden" name="next" value="${safeNext}">
    <label for="pw">Contraseña</label>
    <input id="pw" name="password" type="password" required autofocus autocomplete="current-password">
    <button type="submit" class="primary">Entrar</button>
    ${errHtml}
  </form>
</main>
</body>
</html>`;
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendStatic(req, res, filePath, isSala) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';
  const headers = {
    ...baseHeaders(isSala),
    'Content-Type': contentType,
  };

  if (!isSala) {
    const rel = '/' + path.relative(ROOT, filePath).split(path.sep).join('/');
    if (rel.startsWith('/assets/')) {
      headers['Cache-Control'] = 'public, max-age=86400';
    } else {
      // Incluye CSS y JS: una versión nueva se ve en minutos aunque nadie cambie el `?v=`.
      headers['Cache-Control'] = 'public, max-age=300';
    }
  }

  const stat = fs.statSync(filePath);
  headers['Last-Modified'] = stat.mtime.toUTCString();
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  headers['ETag'] = etag;

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  const acceptEnc = String(req.headers['accept-encoding'] || '');
  const useGzip = COMPRESSIBLE.has(ext) && /\bgzip\b/i.test(acceptEnc) && stat.size > 256;

  if (req.method === 'HEAD') {
    if (!useGzip) headers['Content-Length'] = String(stat.size);
    else headers['Vary'] = 'Accept-Encoding';
    res.writeHead(200, headers);
    res.end();
    return;
  }

  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(zlib.createGzip()).pipe(res);
  } else {
    headers['Content-Length'] = String(stat.size);
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  }
}

// Sesión del usuario compartido de la sala en Supabase.
async function iniciarSesion() {
  const r = await fetch(`${CONEXION.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: CONEXION.anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: CONEXION.email, password: SALA_PASSWORD }),
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error(`Supabase respondió HTTP ${r.status}`);
  const { access_token, refresh_token } = await r.json();
  return { access_token, refresh_token };
}

// Las inscripciones viven en Supabase. Este servidor es el único paso público: valida, limita y llama a la
// función `webinars` con la sesión de la sala, así la lista nunca queda expuesta.
const CON_WEBINARS = !!(SALA_PASSWORD && CONEXION);
let tokenSala = null; // { token, hasta }
async function llamarWebinars(cuerpo) {
  for (let intento = 0; intento < 2; intento++) {
    if (!tokenSala || Date.now() > tokenSala.hasta) {
      tokenSala = { token: (await iniciarSesion()).access_token, hasta: Date.now() + 50 * 60 * 1000 };
    }
    const r = await fetch(`${CONEXION.url}/functions/v1/webinars`, {
      method: 'POST',
      headers: { apikey: CONEXION.anon, Authorization: `Bearer ${tokenSala.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(cuerpo.op === 'pendientes' ? 140000 : 15000),
    });
    if (r.ok) return r.json();
    if (r.status !== 401 && r.status !== 403) throw new Error(`función webinars: HTTP ${r.status}`);
    tokenSala = null; // Sesión vencida o revocada: se abre otra una sola vez.
  }
  throw new Error('función webinars: sin acceso');
}

// Avisos de fecha y recordatorios. La base impide repetirlos, aunque haya dos servidores durante un despliegue.
if (CON_WEBINARS) {
  setInterval(() => llamarWebinars({ op: 'pendientes' }).catch((err) => console.error('Recordatorios:', err.message)), 60 * 60 * 1000).unref();
}

let disponibilidad = { valor: false, hasta: 0 };
async function webinarsDisponibles() {
  if (CON_WEBINARS && Date.now() > disponibilidad.hasta) {
    const valor = await llamarWebinars({ op: 'estado' }).then((d) => d.disponible === true, (err) => {
      console.error('Inscripciones:', err.message);
      return false;
    });
    disponibilidad = { valor, hasta: Date.now() + 60 * 1000 };
  }
  return disponibilidad.valor;
}

const envios = new Map();
async function webinars(req, res) {
  function responder(status, datos = {}) {
    const headers = { ...baseHeaders(false), 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
    if (status === 405) headers.Allow = 'GET, POST';
    res.writeHead(status, headers);
    res.end(JSON.stringify(datos));
  }
  if (req.method === 'GET') return responder(200, { disponible: await webinarsDisponibles() });
  if (req.method !== 'POST') return responder(405);
  if (!CON_WEBINARS) return responder(503);
  if (req.headers['sec-fetch-site'] === 'cross-site') return responder(403);
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return responder(415);

  // Contador independiente de la puerta de la sala.
  const ip = getClientIp(req);
  if (isRateLimited(ip, envios)) return responder(429);
  recordAttempt(ip, envios);
  if (Number(req.headers['content-length']) > 2048) return responder(413);
  let data;
  try {
    data = JSON.parse(await readBody(req, 2048));
  } catch {
    return responder(400);
  }
  const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (data?.consentimiento !== true || !['es', 'en'].includes(data.idioma) ||
      email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email) ||
      email.startsWith('.') || email.includes('..') || email.includes('.@')) return responder(400);
  try {
    const { inscrito, correo } = await llamarWebinars({ op: 'inscribir', email, idioma: data.idioma });
    responder(inscrito === true ? 200 : 503, { inscrito, correo });
    // Si ya hay fecha, el enlace sale enseguida: quien se inscribe a última hora no alcanza el envío de cada hora.
    if (inscrito === true) llamarWebinars({ op: 'pendientes' }).catch((err) => console.error('Recordatorios:', err.message));
    return;
  } catch (err) {
    console.error('Inscripción:', err.message);
    return responder(503);
  }
}

// Enlace de baja de los correos. Abrirlo no borra nada (los antivirus abren los enlaces): borra el botón, o el
// «Cancelar suscripción» del propio correo, que envía un POST a la misma dirección (RFC 8058).
async function baja(req, res, params) {
  const en = params.get('lang') === 'en';
  const id = params.get('id') || '';
  const valido = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
  let status = valido ? 200 : 400;
  let texto = valido
    ? (en ? 'We will delete your email address from the webinar list.' : 'Borraremos tu correo de la lista de webinars.')
    : (en ? 'This link is incomplete. Open it again from the email.' : 'El enlace está incompleto. Ábrelo de nuevo desde el correo.');
  let boton = valido;
  if (!['GET', 'HEAD', 'POST'].includes(req.method)) {
    res.writeHead(405, { ...baseHeaders(true), Allow: 'GET, POST' });
    res.end();
    return;
  }
  if (req.method === 'POST' && valido) {
    boton = false;
    try {
      if (!CON_WEBINARS) throw new Error('sin configurar');
      await llamarWebinars({ op: 'baja', id });
      texto = en ? 'Done. We deleted your email address and will not write to you again.' : 'Listo. Borramos tu correo y no volveremos a escribirte.';
    } catch (err) {
      console.error('Baja:', err.message);
      status = 503;
      texto = en ? 'We could not complete the request. Try again in a few minutes or write to gabriel.salas@uchile.cl.'
        : 'No pudimos completar la baja. Prueba de nuevo en unos minutos o escribe a gabriel.salas@uchile.cl.';
    }
  }
  const titulo = en ? 'Unsubscribe' : 'Darse de baja';
  res.writeHead(status, { ...baseHeaders(true), 'Referrer-Policy': 'no-referrer', 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="${en ? 'en' : 'es-CL'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo} · Núcleo IA</title>
<link rel="icon" type="image/png" href="/assets/icono-48.png">
<link rel="stylesheet" href="/base.css?v=9">
</head>
<body class="acceso">
<main class="acceso-caja">
  <a href="/${en ? 'en/' : ''}"><img class="logo" src="/assets/logo.svg" alt="${en ? 'Back to Núcleo IA' : 'Volver al sitio de Núcleo IA'}"></a>
  <h1>${titulo}</h1>
  <p>${texto}</p>
  ${boton ? `<form method="post"><button type="submit" class="primary">${titulo}</button></form>` : ''}
</main>
</body>
</html>`);
}

const server = http.createServer(async (req, res) => {
  try {
    const host = String(req.headers.host || '').split(':')[0].toLowerCase();
    if (ALIAS.has(host)) {
      res.writeHead(301, {
        ...baseHeaders(false),
        Location: `https://nucleo-ia.cl${req.url || '/'}`,
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://localhost');
    let pathname;
    try {
      // Normalizada, la ruta que decide la puerta es la misma que se sirve: `/%2Fsala/` equivale a `/sala/`.
      pathname = path.posix.normalize(decodeURIComponent(url.pathname));
    } catch {
      res.writeHead(400, baseHeaders(false));
      res.end('Bad Request');
      return;
    }
    if (pathname.includes('\0')) {
      res.writeHead(400, baseHeaders(false));
      res.end('Bad Request');
      return;
    }

    const isSala = pathname === '/sala' || pathname.startsWith('/sala/');

    // La sala usa /assets/ y /base.css, que pide tipografías del mismo dominio; el resto vive solo en el canónico.
    if (host === HOST_RADAR && !isSala && pathname !== '/base.css' && !pathname.startsWith('/assets/')) {
      res.writeHead(302, {
        ...baseHeaders(true),
        Location: pathname === '/' ? '/sala/' : `https://nucleo-ia.cl${req.url}`,
      });
      res.end();
      return;
    }

    if (isSala) {
      if (!EXPECTED_HASH) {
        res.writeHead(503, { ...baseHeaders(true), 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Acceso a la sala no configurado.');
        return;
      }

      if (pathname === '/sala/_salir' && req.method === 'POST') {
        const isHttps = req.headers['x-forwarded-proto'] === 'https';
        res.writeHead(303, {
          ...baseHeaders(true),
          'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/sala; Max-Age=0${isHttps ? '; Secure' : ''}`,
          Location: '/sala/',
        });
        res.end();
        return;
      }

      if (pathname === '/sala/_acceso' && req.method === 'POST') {
        const ip = getClientIp(req);
        if (isRateLimited(ip, attempts)) {
          res.writeHead(429, { ...baseHeaders(true), 'Content-Type': 'text/html; charset=utf-8' });
          res.end(renderGatePage({ error: 'Demasiados intentos. Espera unos minutos.' }));
          return;
        }
        const body = await readBody(req);
        const params = new URLSearchParams(body);
        const password = params.get('password') || '';
        const next = sanitizeNext(params.get('next') || '/sala/');
        const actualHash = crypto.createHash('sha256').update(password).digest();

        if (crypto.timingSafeEqual(actualHash, EXPECTED_HASH)) {
          attempts.delete(ip);
          const exp = Math.floor(Date.now() / 1000) + COOKIE_TTL_SEC;
          const token = signCookie(exp);
          const isHttps = req.headers['x-forwarded-proto'] === 'https';
          res.writeHead(303, {
            ...baseHeaders(true),
            'Set-Cookie': `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/sala; Max-Age=${COOKIE_TTL_SEC}${isHttps ? '; Secure' : ''}`,
            Location: next,
          });
          res.end();
          return;
        }

        recordAttempt(ip, attempts);
        res.writeHead(401, { ...baseHeaders(true), 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderGatePage({ next, error: 'Contraseña incorrecta.' }));
        return;
      }

      if (!hasValidGateCookie(req)) {
        const wantsHtml =
          pathname === '/sala' ||
          pathname === '/sala/' ||
          pathname === '/sala/index.html' ||
          String(req.headers.accept || '').includes('text/html');
        if (wantsHtml && (req.method === 'GET' || req.method === 'HEAD')) {
          const next = pathname === '/sala' ? '/sala/' : sanitizeNext(pathname + url.search);
          const html = renderGatePage({ next });
          res.writeHead(401, {
            ...baseHeaders(true),
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': String(Buffer.byteLength(html)),
          });
          res.end(req.method === 'HEAD' ? undefined : html);
          return;
        }
        res.writeHead(401, { ...baseHeaders(true), 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Acceso restringido');
        return;
      }

      // Una sola contraseña: quien pasó la puerta recibe la sesión de la sala.
      // Requiere que SALA_PASSWORD sea la misma del usuario compartido de Supabase; si no, la sala muestra su formulario.
      if (pathname === '/sala/_sesion' && req.method === 'POST') {
        let status = 502;
        let sesion = {};
        try {
          sesion = await iniciarSesion();
          status = 200;
        } catch (err) {
          console.error('Sesión de la sala:', err.message);
        }
        res.writeHead(status, { ...baseHeaders(true), 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(sesion));
        return;
      }
    }

    if (pathname === '/api/webinars') return await webinars(req, res);
    if (pathname === '/api/webinars/baja') return await baja(req, res, url.searchParams);

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, baseHeaders(isSala));
      res.end('Method Not Allowed');
      return;
    }

    const segments = pathname.split('/').filter(Boolean);
    if (segments.some((s) => s.startsWith('.'))) {
      res.writeHead(404, baseHeaders(isSala));
      res.end('Not Found');
      return;
    }

    const resolved = path.resolve(ROOT, '.' + pathname);
    if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) {
      res.writeHead(403, baseHeaders(isSala));
      res.end('Forbidden');
      return;
    }

    let target = resolved;
    let stat;
    try {
      stat = fs.statSync(target);
    } catch {
      res.writeHead(404, baseHeaders(isSala));
      res.end('Not Found');
      return;
    }

    if (stat.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, {
          ...baseHeaders(isSala),
          Location: `${pathname}/${url.search}`,
        });
        res.end();
        return;
      }
      target = path.join(target, 'index.html');
      try {
        stat = fs.statSync(target);
      } catch {
        res.writeHead(404, baseHeaders(isSala));
        res.end('Not Found');
        return;
      }
    }

    if (!stat.isFile()) {
      res.writeHead(404, baseHeaders(isSala));
      res.end('Not Found');
      return;
    }

    sendStatic(req, res, target, isSala);
  } catch (err) {
    console.error(err);
    res.writeHead(500, baseHeaders(false));
    res.end('Internal Server Error');
  }
});

server.listen(PORT, process.env.BIND_ADDRESS || '0.0.0.0', () => {
  console.log(`Listening on :${PORT} (sala gate: ${EXPECTED_HASH ? 'enabled' : 'disabled'})`);
});
