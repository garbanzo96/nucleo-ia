// Correos y programación de los webinars. Sin red ni base: `atender` recibe ambas, para poder probarlo en Node.
// Al pasar al siguiente encuentro, cambia ENCUENTRO y la sección #webinars de index.html y en/index.html.
const ENCUENTRO = {
  es: { titulo: 'IA y datos personales en Chile', ponente: 'Rodrigo Jara', cargo: 'el abogado Rodrigo Jara', tema: 'IA y datos personales' },
  en: { titulo: 'AI and personal data in Chile', ponente: 'Rodrigo Jara', cargo: 'lawyer Rodrigo Jara', tema: 'AI and personal data' },
};
const SITIO = 'https://nucleo-ia.cl';
const ZONA = 'America/Santiago';
const LOTE = 20; // Lotes chicos: si se acaba el cupo diario, quedan pocos destinatarios sin aprovechar.

const partes = (fecha, idioma, opciones) => new Intl.DateTimeFormat(idioma === 'en' ? 'en-US' : 'es-CL', { timeZone: ZONA, ...opciones }).format(fecha).replace(/\u202f/g, ' ');
const dia = (f, idioma) => idioma === 'en' ? partes(f, 'en', { weekday: 'long', month: 'long', day: 'numeric' })
  : partes(f, 'es', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const hora = (f, idioma) => partes(f, idioma, idioma === 'en' ? { hour: 'numeric', minute: '2-digit', hour12: true } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const diaIso = f => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(f);

// «2027-01-12T19:00» en hora de Santiago → fecha UTC, con el horario de verano que corresponda.
export function desdeSantiago(local) {
  if (typeof local !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local)) throw Error('Indica el día y la hora');
  const comoUtc = new Date(local + ':00Z');
  if (isNaN(comoUtc)) throw Error('Indica el día y la hora');
  const reloj = z => new Date(comoUtc.toLocaleString('en-US', { timeZone: z }));
  return new Date(+comoUtc + (reloj('UTC') - reloj(ZONA)));
}

const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Cada párrafo es una lista de textos y enlaces {a, url}.
const html = p => p.map(x => typeof x === 'string' ? esc(x) : `<a href="${esc(x.url)}">${esc(x.a)}</a>`).join('');
const plano = p => p.map(x => typeof x === 'string' ? x : x.a === x.url ? x.url : `${x.a} (${x.url})`).join('');

export function correo(tipo, { id, email, idioma }, programa, ahora = new Date()) {
  const en = idioma === 'en', w = ENCUENTRO[en ? 'en' : 'es'], baja = `${SITIO}/api/webinars/baja?id=${id}${en ? '&lang=en' : ''}`;
  let subject, texto;
  if (tipo === 'confirmacion') {
    subject = en ? 'Your registration for the Núcleo IA webinars' : 'Tu inscripción a los webinars de Núcleo IA';
    texto = [en ? `Hello, we received your registration. The first session is "${w.titulo}", with ${w.cargo}. We will write to you with the date and the link as soon as they are confirmed.`
      : `Hola: recibimos tu inscripción. El primer encuentro es "${w.titulo}", con ${w.cargo}. Te escribiremos con la fecha y el enlace en cuanto estén confirmados.`];
  } else {
    const fecha = new Date(programa.fecha), enlace = { a: programa.enlace, url: programa.enlace }, cuando = [dia(fecha, idioma), hora(fecha, idioma)];
    const hoy = diaIso(fecha) === diaIso(ahora);
    if (tipo === 'aviso') {
      subject = (en ? 'Date confirmed: ' : 'Fecha confirmada: ') + w.titulo;
      texto = en ? [`Hello, the session with ${w.ponente} will be on ${cuando[0]} at ${cuando[1]}, Santiago time. Join here: `, enlace]
        : [`Hola: el encuentro con ${w.ponente} será el ${cuando[0]} a las ${cuando[1]}, hora de Santiago. Entra por este enlace: `, enlace];
    } else {
      subject = (en ? (hoy ? 'Today: ' : 'Tomorrow: ') : (hoy ? 'Hoy: ' : 'Mañana: ')) + w.titulo;
      texto = en ? [`Hello, ${hoy ? 'today' : 'tomorrow'}, ${cuando[0]}, at ${cuando[1]} Santiago time, we talk with ${w.ponente} about ${w.tema}. Join here: `, enlace, '. There will be time for questions.']
        : [`Hola: ${hoy ? 'hoy' : 'mañana'} ${cuando[0]} a las ${cuando[1]}, hora de Santiago, conversamos con ${w.ponente} sobre ${w.tema}. Entra por este enlace: `, enlace, '. Habrá tiempo para preguntas.'];
    }
  }
  const pie = en ? ['If you do not want to receive more emails, you can unsubscribe ', { a: 'here', url: baja }, '.']
    : ['Si no quieres recibir más correos, puedes darte de baja ', { a: 'aquí', url: baja }, '.'];
  return {
    from: 'Núcleo IA <webinars@nucleo-ia.cl>', to: [email], reply_to: 'gabriel.salas@uchile.cl', subject,
    text: [texto, pie].map(plano).join('\n\n'),
    html: `<div lang="${en ? 'en' : 'es'}" style="font:16px/1.6 Arial,sans-serif;color:#111;max-width:560px">${[texto, pie].map(p => `<p>${html(p)}</p>`).join('')}</div>`,
    headers: { 'List-Unsubscribe': `<${baja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// Qué toca enviar ahora: el recordatorio desde las 9:00 del día anterior y hasta que empiece; antes, el aviso de la fecha.
export function tipoPendiente(programa, ahora) {
  if (!programa?.fecha || new Date(programa.fecha) <= ahora) return null;
  const cita = diaIso(new Date(programa.fecha)), manana = diaIso(new Date(+ahora + 864e5));
  return cita === diaIso(ahora) || cita === manana && hora(ahora, 'es') >= '09:00' ? 'recordatorio' : 'aviso';
}

async function enviarPendientes({ db, enviar }, ahora) {
  const programa = await db.programa(), tipo = tipoPendiente(programa, ahora);
  let enviados = 0;
  while (tipo) {
    const lista = await db.reclamar(tipo, programa.version, LOTE);
    if (!lista.length) break;
    if (!await enviar(lista.map(x => correo(tipo, x, programa, ahora)))) {
      await db.soltar(lista.map(x => x.id));
      return { tipo, enviados, incompleto: true };
    }
    enviados += lista.length;
  }
  return { tipo, enviados, incompleto: false };
}

export async function atender(b, { db, enviar, ahora = new Date() }) {
  if (b?.op === 'estado') return { disponible: true };
  if (b?.op === 'baja') {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(b.id)) throw Error('Enlace de baja inválido');
    await db.quitar(b.id);
    return { baja: true };
  }
  if (b?.op === 'programar' && b.fecha === null) {
    await db.programar(null);
    return { programa: null };
  }
  if (b?.op === 'inscribir') {
    if (typeof b.email !== 'string' || !['es', 'en'].includes(b.idioma)) throw Error('Inscripción inválida');
    const id = await db.inscribir(b.email, b.idioma);
    if (!id) return { inscrito: true, correo: true }; // Ya recibió su confirmación en el último día.
    // Sin servicio de correo la lista igual recibe inscripciones: correo null indica que no hay confirmación que esperar.
    const enviado = enviar ? await enviar([correo('confirmacion', { ...b, id })]) : null;
    if (!enviado) await db.sinConfirmar(id);
    return { inscrito: true, correo: enviado };
  }
  if (!enviar && b?.op === 'pendientes') return { tipo: null, enviados: 0, incompleto: false };
  if (!enviar) throw Error('Falta configurar el envío de correos (ver SETUP.md, Webinars)');
  if (b?.op === 'pendientes') return enviarPendientes({ db, enviar }, ahora);
  if (b?.op === 'programar') {
    const fecha = desdeSantiago(b.fecha);
    if (fecha <= ahora) throw Error('La fecha ya pasó');
    let enlace;
    try { enlace = new URL(b.enlace); } catch { /* se rechaza abajo */ }
    if (enlace?.protocol !== 'https:' || enlace.href.length > 1000) throw Error('El enlace de la reunión debe empezar con https://');
    const nuevo = { fecha: fecha.toISOString(), enlace: enlace.href }, actual = await db.programa();
    // Guardar lo mismo dos veces no vuelve a escribirle a nadie.
    if (actual?.fecha !== nuevo.fecha || actual?.enlace !== nuevo.enlace) await db.programar({ ...nuevo, version: ahora.toISOString() });
    return { programa: nuevo, ...await enviarPendientes({ db, enviar }, ahora) };
  }
  throw Error('Operación desconocida');
}
