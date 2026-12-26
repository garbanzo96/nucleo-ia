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
    message('Consultando disponibilidad…', 'Checking availability…');
    fetch(form.action, { signal: AbortSignal.timeout(8000) })
      .then(r => r.ok && r.json())
      .then(data => {
        if (data?.disponible !== true) return unavailable();
        fields.disabled = false;
        status.textContent = '';
      }).catch(unavailable);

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
          signal: AbortSignal.timeout(10000),
        });
        if (response.ok && (await response.json()).inscrito === true) {
          form.reset();
          fields.hidden = true;
          message('Tu correo quedó inscrito en el ciclo de webinars.', 'Your email is registered for the webinar series.');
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
      const img = document.createElement('img'), h3 = document.createElement('h3');
      a.href = indice + encodeURIComponent(n.slug) + '/';
      img.src = a.href + 'lamina-01.jpg';
      img.alt = '';
      img.loading = 'lazy';
      h3.textContent = n.titulo;
      a.append(img, h3);
      li.append(a);
      notas.querySelector('ul').append(li);
    }
    notas.hidden = !items.length;
  }).catch(() => {}); // Sin índice, la portada queda como estaba.

  // Las pautas y los tres casos también se leen sin JavaScript.
  const selector = document.querySelector('.selector');
  const cases = [...document.querySelectorAll('.pruebas article')];
  let index = 0;
  function showCase(i) {
    index = (i + cases.length) % cases.length;
    cases.forEach((item, j) => { item.hidden = j !== index; });
    selector.querySelector('span').textContent = en
      ? 'Case ' + (index + 1) + ' of ' + cases.length
      : 'Caso ' + (index + 1) + ' de ' + cases.length;
  }
  cases.forEach(item => {
    item.querySelectorAll('[hidden]').forEach(el => { el.hidden = false; });
    const options = item.querySelectorAll('button');
    options.forEach(button => button.addEventListener('click', () => {
      options.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      item.querySelector('[role=status]').textContent = button.dataset.result;
      item.querySelector('details').open = true;
    }));
  });
  selector.hidden = false;
  selector.firstElementChild.onclick = () => showCase(index - 1);
  selector.lastElementChild.onclick = () => showCase(index + 1);
  showCase(0);

  // Cinta de puntos de la marca. La imagen estática queda como respaldo.
  const canvas = document.querySelector('.figura canvas');
  const g = canvas.getContext('2d');
  if (!g || !window.ResizeObserver || !window.IntersectionObserver) return;
  const pause = document.querySelector('.pausa');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  let visible = false, frame = 0, last = 0, time = 0;
  const tau = 2 * Math.PI;
  const palette = Array.from({length: 64}, (_, i) => {
    const a = i / 63;
    return 'rgb(' + Math.round(7 + 91 * a ** 6) + ',' + Math.round(64 + 160 * a) + ',255)';
  });
  function draw() {
    const w = canvas.width, h = canvas.height;
    const scale = Math.min(w, h) * .128;
    const tilt = -.3 + .25 * Math.sin(time * .24);
    const axis = .14 + .20 * Math.sin(time * .16);
    const ca = Math.cos(axis), sa = Math.sin(axis);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    // Nudo de trébol. La torsión deja ver ambos lados de la cinta.
    const count = w < 500 ? 212 : 300;
    for (let i = 0; i < count; i++) {
      const u = tau * i / count;
      const angle = 2 * u - Math.PI / 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      const radius = 1.94 + .82 * Math.cos(3 * u);
      const depth = Math.sin(3 * u);
      const twist = u * 3 - time * .32 + .48;
      const dx = Math.cos(twist), dz = Math.sin(twist);
      for (let j = -9; j <= 9; j++) {
        const offset = j * .066;
        const r = radius + offset * dx;
        const x = r * c, y = r * s, z = depth + offset * dz;
        const y1 = y * ct - z * st, z1 = y * st + z * ct;
        const f = 10 / (10 - z1);
        const d = Math.max(0, Math.min(1, .48 + z1 * .24 + offset * .17));
        g.globalAlpha = .37 + d * .52;
        g.fillStyle = palette[Math.floor(d * 63)];
        g.beginPath();
        g.arc(w / 2 + (x * ca - y1 * sa) * f * scale,
              h * .52 + (x * sa + y1 * ca) * f * scale,
              Math.max(.7, scale * (.009 + .024 * d) * f), 0, tau);
        g.fill();
      }
    }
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
    draw();
    canvas.parentElement.classList.add('activa');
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
