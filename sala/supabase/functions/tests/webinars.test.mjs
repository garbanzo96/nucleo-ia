import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atender, correo, desdeSantiago, tipoPendiente } from '../_shared/webinars.mjs';
import { baseMemoria } from './base_memoria.mjs';
const id = '11111111-1111-4111-8111-111111111111', persona = { id, email: 'a@x.cl', idioma: 'es' };
const programa = { fecha: '2027-01-12T22:00:00.000Z', enlace: 'https://meet.example/a?b=1&c=2', version: 'v1' };

test('los textos aprobados salen tal cual, con baja en cada correo', () => {
  const c = correo('confirmacion', persona);
  assert.equal(c.subject, 'Tu inscripción a los webinars de Núcleo IA');
  assert.equal(c.text, `Hola: recibimos tu inscripción. El primer encuentro es "IA y datos personales en Chile", con el abogado Rodrigo Jara. Te escribiremos con la fecha y el enlace en cuanto estén confirmados.\n\nSi no quieres recibir más correos, puedes darte de baja aquí (https://nucleo-ia.cl/api/webinars/baja?id=${id}).`);
  const r = correo('recordatorio', persona, programa, new Date('2027-01-11T13:00:00Z'));
  assert.equal(r.subject, 'Mañana: IA y datos personales en Chile');
  assert.match(r.text, /^Hola: mañana martes 12 de enero a las 19:00, hora de Santiago, conversamos con Rodrigo Jara sobre IA y datos personales\. Entra por este enlace: https:\/\/meet\.example\/a\?b=1&c=2\. Habrá tiempo para preguntas\./);
  assert.match(r.html, /href="https:\/\/meet\.example\/a\?b=1&amp;c=2"/);
  assert.match(correo('recordatorio', persona, programa, new Date('2027-01-12T13:00:00Z')).subject, /^Hoy: /);
  assert.match(correo('aviso', { ...persona, idioma: 'en' }, programa).text, /on Tuesday, January 12 at 7:00 PM, Santiago time/);
});
test('la hora de Santiago respeta el horario de verano', () => {
  assert.equal(desdeSantiago('2027-01-12T19:00').toISOString(), '2027-01-12T22:00:00.000Z');
  assert.equal(desdeSantiago('2027-06-15T19:00').toISOString(), '2027-06-15T23:00:00.000Z');
  for (const malo of ['', '2027-13-40T99:99', null]) assert.throws(() => desdeSantiago(malo));
});
test('avisa al fijar la fecha y recuerda desde las 9:00 del día anterior hasta que empieza', () => {
  const en = iso => tipoPendiente(programa, new Date(iso));
  assert.equal(en('2027-01-05T12:00:00Z'), 'aviso');
  assert.equal(en('2027-01-11T11:59:00Z'), 'aviso');
  assert.equal(en('2027-01-11T12:00:00Z'), 'recordatorio');
  assert.equal(en('2027-01-12T21:59:00Z'), 'recordatorio');
  assert.equal(en('2027-01-12T22:00:00Z'), null);
  assert.equal(tipoPendiente(null, new Date()), null);
});
test('sin cupo se detiene, y al reintentar completa sin repetir', async () => {
  const db = baseMemoria(), salidas = []; let cupo = 50;
  const enviar = async l => { if (l.length > cupo) return false; cupo -= l.length; salidas.push(...l.map(c => c.subject.split(':')[0] + ' ' + c.to[0])); return true; };
  for (let i = 0; i < 45; i++) await db.inscribir(`p${i}@x.cl`, 'es');
  const op = (b, ahora) => atender(b, { db, enviar, ahora: new Date(ahora) });
  const programar = { op: 'programar', fecha: '2027-01-12T19:00', enlace: 'https://meet.example/a' };
  assert.equal((await op(programar, '2027-01-05T12:00:00Z')).enviados, 45);
  assert.equal((await op(programar, '2027-01-05T13:00:00Z')).enviados, 0, 'guardar lo mismo no reenvía');
  cupo = 25;
  assert.deepEqual(await op({ op: 'pendientes' }, '2027-01-11T13:00:00Z'), { tipo: 'recordatorio', enviados: 20, incompleto: true });
  cupo = 100;
  assert.equal((await op({ op: 'pendientes' }, '2027-01-11T14:00:00Z')).enviados, 25);
  assert.equal((await op({ op: 'pendientes' }, '2027-01-11T15:00:00Z')).enviados, 0);
  assert.equal(new Set(salidas).size, 90); assert.equal(salidas.length, 90);
  await assert.rejects(op({ ...programar, enlace: 'javascript:alert(1)' }, '2027-01-05T12:00:00Z'), /https/);
  await assert.rejects(op({ ...programar, fecha: '2027-01-01T19:00' }, '2027-01-05T12:00:00Z'), /pasó/);
  await op({ op: 'programar', fecha: null }, '2027-01-05T12:00:00Z');
  assert.equal((await op({ op: 'pendientes' }, '2027-01-11T15:00:00Z')).tipo, null);
});
