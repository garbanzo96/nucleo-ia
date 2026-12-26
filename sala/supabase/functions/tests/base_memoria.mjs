// Doble en memoria de la base de webinars. Las consultas reales se prueban en sala/tests/integracion_db.test.mjs.
import { randomUUID } from 'node:crypto';
export function baseMemoria() {
  let filas = [], programa = null;
  return {
    get filas() { return filas; },
    async inscribir(email, idioma) {
      let f = filas.find(x => x.email === email);
      if (f?.confirmado) return null;
      if (!f) filas.push(f = { id: randomUUID(), email, idioma });
      f.confirmado = true;
      return f.id;
    },
    async sinConfirmar(id) { filas.find(x => x.id === id).confirmado = false; },
    async quitar(id) { filas = filas.filter(x => x.id !== id); },
    async reclamar(tipo, version, n) {
      const lista = filas.filter(x => (tipo === 'recordatorio' ? x.recordado : x.avisado) !== version).slice(0, n);
      for (const x of lista) { x.avisado = version; if (tipo === 'recordatorio') x.recordado = version; }
      return lista;
    },
    async soltar(ids) { for (const x of filas) if (ids.includes(x.id)) x.avisado = x.recordado = null; },
    async programa() { return programa; },
    async programar(v) { programa = v; },
  };
}
