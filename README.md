# Web de Núcleo IA

Sitio estático de una página: `index.html`, `styles.css`, `app.js` y `assets/`. Sin compilación, dependencias, analítica ni cookies.

## Ver en local

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Luego abre http://127.0.0.1:4173.

## Publicar en GitHub Pages

Sube esta carpeta como raíz del repositorio. En GitHub: Settings → Pages → Deploy from a branch → `main` / root. Las rutas son relativas, así que funciona tanto en `usuario.github.io/repo` como en un dominio propio.

## Editar

El sitio tiene dos páginas con el mismo contenido: `index.html` (español) y `en/index.html` (inglés). Comparten `styles.css`, `app.js` y `assets/`. Todo cambio de texto se hace en las dos.

- Avances: lista `<ol class="avances">`, un `<li>` por frente, con su estado en `<span class="estado">`.
- Equipo: lista `<ul class="equipo">`, un `<li>` por persona.
- Correo de contacto: el `mailto:` de la sección `#contacto`.
- Colores, radios y tipografía (manual de marca v3): variables al inicio de `styles.css`.
- Figuras de puntos: funciones de `formas` en `app.js`. Cada `<canvas class="figura">` elige la suya con `data-forma`.
- `notas/` la escribe la sala de redacción al publicar; no se edita a mano.

## Créditos

Marca: archivos del kit de identidad de Núcleo IA.
