(() => {
  'use strict';
  const en = document.documentElement.lang === 'en';
  const menu = document.querySelector('#menu');
  const toggle = document.querySelector('.menu-btn');
  const mobile = matchMedia('(max-width: 800px)');
  function openMenu(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? (en ? 'Close' : 'Cerrar') : (en ? 'Menu' : 'Menú');
    menu.hidden = mobile.matches && !open;
  }
  toggle.hidden = false;
  openMenu(false);
  mobile.addEventListener('change', () => openMenu(false));
  toggle.addEventListener('click', () => {
    openMenu(menu.hidden);
    if (!menu.hidden) menu.querySelector('a').focus();
  });
  document.addEventListener('click', e => {
    if (!toggle.contains(e.target)) openMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      openMenu(false);
      toggle.focus();
    }
  });
  document.querySelector('.barra').addEventListener('focusout', e => {
    // Safari no enfoca los enlaces al tocarlos: sin destino de foco, cerrar aquí anularía el toque.
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) openMenu(false);
  });
  function syncLinks() {
    const hash = location.hash;
    for (const a of document.querySelectorAll('[hreflang][lang]')) {
      if (a.protocol === 'file:' && a.pathname.endsWith('/')) a.pathname += 'index.html';
      a.hash = document.getElementById(hash.slice(1)) ? hash : '';
    }
    for (const link of menu.children) {
      if (!link.hash) continue;
      if (link.hash === hash) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  syncLinks();
  window.addEventListener('hashchange', syncLinks);

  const form = document.querySelector('#inscripcion');
  if (form) {
    const fields = form.querySelector('fieldset');
    const status = form.querySelector('[role=status]');
    const message = (es, english, error = false) => {
      status.classList.toggle('error', error);
      status.textContent = en ? english : es;
    };
    const unavailable = () => message(
      'La inscripción en línea no está disponible. Escríbenos para inscribirte.',
      'Online registration is unavailable. Email us to sign up.', true);
    // Si la lista no responde al abrir la página, queda el botón para inscribirse por correo.
    const porCorreo = () => { fields.hidden = true; form.querySelector('.por-correo').hidden = false; };
    fetch(form.action, { signal: AbortSignal.timeout(20000) })
      .then(r => r.ok && r.json())
      .then(data => {
        if (data?.disponible !== true) return porCorreo();
        fields.disabled = false;
      }).catch(porCorreo);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (fields.disabled) return;
      const email = form.elements.email.value.trim();
      fields.disabled = true;
      message('Guardando inscripción…', 'Saving registration…');
      try {
        const response = await fetch(form.action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, consentimiento: form.elements.consentimiento.checked, idioma: en ? 'en' : 'es' }),
          signal: AbortSignal.timeout(30000),
        });
        const data = response.ok && await response.json();
        if (data?.inscrito === true) {
          form.reset();
          fields.hidden = true;
          if (data.correo) message('Listo. Te enviamos un correo de confirmación.', 'Done. We sent you a confirmation email.');
          else if (data.correo === null) message('Listo. Quedaste en la lista.', 'Done. You are on the list.');
          else message('Quedaste en la lista, pero no pudimos enviar el correo de confirmación. Te escribiremos con la fecha.',
            'You are on the list, but we couldn’t send the confirmation email. We will write to you with the date.');
          status.tabIndex = -1;
          status.focus({ preventScroll: true });
          return;
        }
        if (response.status === 429) {
          message('Demasiados intentos. Vuelve a probar en 15 minutos.', 'Too many attempts. Try again in 15 minutes.', true);
        } else if (response.status === 400) {
          message('Revisa el correo y el consentimiento.', 'Check your email address and consent.', true);
        } else {
          unavailable();
        }
      } catch {
        message('No pudimos confirmar tu inscripción. Inténtalo de nuevo o escríbenos.',
          'We couldn’t confirm your registration. Try again or email us.', true);
      } finally {
        if (!fields.hidden) fields.disabled = false;
      }
    });
  }

  // La sala actualiza notas/index.json al publicar; la portada muestra las tres más recientes.
  const notas = document.querySelector('#notas');
  if (!notas) return;
  const indice = notas.querySelector('a').href;
  fetch(indice + 'index.json').then(r => r.ok ? r.json() : []).then(items => {
    for (const n of items.slice(0, 3)) {
      const li = document.createElement('li'), a = document.createElement('a');
      const h3 = document.createElement('h3'), p = document.createElement('p'), time = document.createElement('time');
      a.href = indice + encodeURIComponent(n.slug) + '/';
      h3.textContent = n.titulo;
      p.textContent = n.resumen;
      time.dateTime = n.fecha;
      time.textContent = new Date(n.fecha).toLocaleDateString('es-CL', {dateStyle: 'long', timeZone: 'UTC'});
      a.append(h3, p, time);
      li.append(a);
      notas.querySelector('ul').append(li);
    }
    notas.querySelector('ul').hidden = !items.length;
    notas.querySelector('.sin-notas').hidden = !!items.length;
  }).catch(() => {}); // Sin índice, la sección queda sin titulares.

  // Cinta de puntos de la marca. El isotipo original queda como respaldo y es lo que se ve con movimiento reducido.
  const canvas = document.querySelector('.figura canvas');
  const g = canvas.getContext('2d');
  if (!g || !window.ResizeObserver || !window.IntersectionObserver) return;
  const pause = document.querySelector('.pausa');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  let visible = false, frame = 0, last = 0, time = 0;
  // Forma trazada sobre el isotipo original (1254 px): cuatro lóbulos, cada uno con borde exterior e interior.
  // dot y luz: radio de los puntos y paso de azul a cian al inicio, al medio y al final. brillo: canto exterior e interior.
  const LOBULOS = [
    {fuera: [500,373, 535,360, 555,350, 580,338, 610,322, 640,306, 670,291, 700,277, 730,265, 760,254, 790,245, 820,239, 850,235, 880,235, 910,238, 940,245, 970,256, 1000,273, 1030,297, 1060,330, 1090,376, 1120,436, 1150,517, 1168,595, 1177,670, 1175,720],
     dentro: [500,375, 530,369, 560,363, 590,361, 620,362, 650,365, 710,378, 770,398, 830,423, 890,453, 950,487, 1010,525, 1070,571, 1100,599, 1130,640, 1150,667, 1167,700, 1175,720], dot: [1, 5, 9, 6], luz: [.8, .3, .9, 1], brillo: [2, 1.7], columnas: 21},
    {fuera: [1177,690, 1175,720, 1165,769, 1135,830, 1105,866, 1075,891, 1045,909, 1015,923, 985,932, 955,938, 925,940, 895,940, 865,937, 835,933, 805,927, 775,921, 745,919, 715,923, 695,930],
     dentro: [1146,618, 1130,644, 1100,683, 1070,714, 1040,738, 980,774, 920,805, 860,834, 800,864, 740,893, 710,905, 695,904], dot: [4, 6.4, 6, 1.6], luz: [.9, .75, .7, 1], brillo: [1, .6], columnas: 17},
    {fuera: [765,920, 745,919, 715,923, 685,934, 655,950, 625,968, 595,985, 565,998, 535,1008, 505,1014, 475,1014, 445,1008, 415,998, 385,982, 355,963, 325,939, 295,913, 265,884, 235,852, 205,818, 175,781, 145,739, 115,686, 107,650],
     dentro: [765,921, 735,913, 700,905, 670,898, 610,876, 550,850, 490,824, 430,799, 370,776, 310,755, 250,735, 190,713, 160,699, 130,680, 115,664, 107,650], dot: [1, 3.6, 6.4, 4], luz: [1, .2, .2, .9], brillo: [1.5, 1], columnas: 23},
    {fuera: [113,672, 107,650, 107,630, 115,603, 145,557, 175,525, 205,501, 235,479, 265,461, 295,445, 325,432, 355,420, 385,409, 415,400, 445,390, 475,381, 505,372, 535,360, 560,348],
     dentro: [160,724, 180,708, 230,672, 300,610, 340,575, 400,522, 440,481, 480,440, 510,410, 540,382, 560,368, 578,361], dot: [3.6, 3.8, 2.6, .8], luz: [.7, .15, .2, .9], brillo: [.9, .25], columnas: 18}
  ];
  const PASOS = 48, tau = 2 * Math.PI;
  // Reparte los puntos trazados a distancias iguales por una curva suave.
  function curva(p) {
    const n = p.length / 2, q = i => [p[2 * Math.max(0, Math.min(n - 1, i))], p[2 * Math.max(0, Math.min(n - 1, i)) + 1]], pts = [], largo = [0];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < 8; k++) {
      const t = k / 8, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
      pts.push([0, 1].map(e => .5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3)));
    }
    pts.push(q(n - 1));
    for (let i = 1; i < pts.length; i++) largo.push(largo[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    let j = 0;
    return Array.from({length: PASOS + 1}, (_, i) => {
      const s = largo.at(-1) * i / PASOS;
      while (j < pts.length - 2 && largo[j + 1] < s) j++;
      const f = (s - largo[j]) / (largo[j + 1] - largo[j]);
      return pts[j].map((v, e) => v + (pts[j + 1][e] - v) * f);
    });
  }
  const lobulos = LOBULOS.map(l => ({...l, fuera: curva(l.fuera), dentro: curva(l.dentro)}));
  const entre = (v, s) => { const x = Math.min(2.999, Math.max(0, s * 3)), i = Math.floor(x); return v[i] + (v[i + 1] - v[i]) * (x - i); };
  const color = (l, a = 1) => `rgba(0,${Math.round(45 + 205 * l)},255,${a})`;
  const CAJA = [84, 205, 1116, 837]; // recorte del logo original que ocupa la figura
  function draw() {
    const w = canvas.width, h = canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(w / CAJA[2], 0, 0, w / CAJA[2], -CAJA[0] * w / CAJA[2], -CAJA[1] * w / CAJA[2]);
    g.lineJoin = 'round';
    const vaiven = Math.min(1, time / 6); // parte exactamente en la silueta del logo
    for (const n of [1, 3, 0, 2]) { // las caras traseras primero
      const l = lobulos[n];
      // Ondulación de 12 s que recorre el anillo. En las uniones vale cero: la silueta sigue siendo la del logo.
      const F = [], D = [];
      for (let i = 0; i <= PASOS; i++) {
        const s = i / PASOS, giro = tau * ((n + s) / 2 - time / 12), abre = .07 * vaiven * Math.sin(Math.PI * s) * Math.sin(giro);
        const [a, b] = [l.fuera[i], l.dentro[i]], sube = 5 * vaiven * Math.sin(Math.PI * s) * Math.cos(giro);
        F.push([a[0] + (a[0] - b[0]) * abre, a[1] + (a[1] - b[1]) * abre + sube]);
        D.push([b[0] - (a[0] - b[0]) * abre, b[1] - (a[1] - b[1]) * abre + sube]);
      }
      const M = PASOS / 2, [forma, tapa, ...bordes] = [[...F, ...D.toReversed()], [...F.slice(M), ...D.slice(M).reverse()], F, D].map(e => { const p = new Path2D(); e.forEach(q => p.lineTo(...q)); return p; });
      const [canto, halo] = [1, .12].map(k => {
        const t = g.createLinearGradient(...F[0], ...F[PASOS]);
        for (let i = 0; i <= 6; i++) { const luz = entre(l.luz, i / 6); t.addColorStop(i / 6, color(luz * k, .4 + .6 * luz)); }
        return t;
      });
      g.globalAlpha = 1;
      g.fillStyle = '#000';
      if (l.brillo[0] > 1) g.fill(tapa);
      g.globalCompositeOperation = 'lighter';
      bordes.forEach((b, e) => {
        g.save();
        g.clip(forma);
        // El resplandor cae como en el original: fuerte en el canto y casi nada a 40 px.
        for (let d = 72, antes = 0; d > 1.5; d *= .78) {
          const nivel = 1.5 * (11 / (11 + d)) ** 1.6;
          g.strokeStyle = d > 12 ? halo : canto; g.lineWidth = 2 * d; g.globalAlpha = Math.min(1, l.brillo[e] * (nivel - antes)); g.stroke(b);
          antes = nivel;
        }
        g.restore();
        g.strokeStyle = canto; g.lineWidth = 1.6; g.globalAlpha = Math.min(1, l.brillo[e] * .8); g.stroke(b);
      });
      g.globalCompositeOperation = 'source-over';
      // Trama: siete hileras sobre una superficie curva; se juntan hacia los bordes como en el logo.
      for (let k = 1; k < 8; k++) {
        const fi = Math.PI * k / 8, v = (1 - Math.cos(fi)) / 2;
        for (let c = 0; c < l.columnas; c++) {
          const t = (c + 1.6 * v + time * .32) % l.columnas / l.columnas, s = t - .34 * Math.sin(tau * t) / tau;
          const x = s * PASOS, i = Math.min(PASOS - 1, Math.floor(x)), f = x - i;
          const [a, b] = [F, D].map(e => [e[i][0] + (e[i + 1][0] - e[i][0]) * f, e[i][1] + (e[i + 1][1] - e[i][1]) * f]);
          const r = Math.min(entre(l.dot, s) * (1.12 - .5 * v), Math.hypot(a[0] - b[0], a[1] - b[1]) * .06 + .5);
          g.globalAlpha = Math.min(1, s * 9, (1 - s) * 7) * Math.min(1, l.brillo[0]);
          g.fillStyle = color(Math.min(1, entre(l.luz, s) + .35 * (1 - Math.sin(fi))));
          g.beginPath();
          g.ellipse(a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, r, r * (.3 + .55 * Math.sin(fi)), Math.atan2(F[i + 1][1] - F[i][1], F[i + 1][0] - F[i][0]), 0, tau);
          g.fill();
        }
      }
    }
    canvas.parentElement.classList.add('activa');
  }
  function loop(now) {
    if (now - last >= 1000 / 30 - 1) {
      time += Math.min(.06, (now - last) / 1000);
      last = now;
      draw();
    }
    frame = requestAnimationFrame(loop);
  }
  function syncMotion() {
    cancelAnimationFrame(frame);
    if (visible && !paused && !document.hidden) frame = requestAnimationFrame(loop);
    pause.title = paused ? (en ? 'Resume motion' : 'Reanudar movimiento') : (en ? 'Pause motion' : 'Pausar movimiento');
    pause.setAttribute('aria-label', pause.title);
    pause.querySelector('path').setAttribute('d', paused ? 'M3 1v14l11-7z' : 'M3 2h3v12H3zm7 0h3v12h-3z');
  }
  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    if (!paused || time) draw();
    pause.hidden = false;
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(canvas);
  reduced.addEventListener('change', () => { paused = reduced.matches; syncMotion(); });
  document.addEventListener('visibilitychange', syncMotion);
  pause.addEventListener('click', () => { paused = !paused; syncMotion(); });
  syncMotion();
})();
