# Núcleo IA

[Entrar al sitio en español](https://nucleo-ia.cl/) · [Visit the site in English](https://nucleo-ia.cl/en/)

[Probar un caso](https://nucleo-ia.cl/#proyecto) · [Ver el equipo](https://nucleo-ia.cl/#equipo) · [Descargar tres ejemplos en JSON](https://nucleo-ia.cl/assets/casos.json)

Los ejemplos son simulaciones. La propuesta de 2027 está sujeta a financiamiento.

## Desarrollo

Para correr toda la suite local de pruebas y sintaxis en paralelo (Python, Node, PGlite y Deno, con dependencias cacheadas fuera del repositorio):

```sh
make          # o ./pruebas.sh
```

Desde la raíz del repositorio ejecuta `python3 -m http.server 4173 --bind 127.0.0.1` y abre [la portada](http://127.0.0.1:4173/) o [la versión en inglés](http://127.0.0.1:4173/en/).

- Edita `index.html` y `en/index.html` en paralelo. Conserva los identificadores de sección para los enlaces entre idiomas.
- Al modificar los casos, actualiza también `assets/casos.json`. Las pautas y los perfiles se pueden leer sin JavaScript.
- Ambas páginas comparten `base.css`, `styles.css`, `app.js` y `assets/`. No requieren compilación ni conexión a servicios de IA.
- `base.css` tiene las tipografías, los colores y los tamaños comunes de todo el sitio. `styles.css` agrega la portada y las notas; `sala/sala.css`, la sala. La puerta de contraseña (`server.mjs`) usa solo `base.css`.
- Si cambias esos archivos, sube su número de versión (`?v=7`) en `index.html`, `en/index.html`, `sala/index.html`, `server.mjs` y `VERSION` de `sala/supabase/functions/_shared/publicacion.mjs`. Una prueba avisa si no coinciden.
- El sitio se sirve desde Railway. [DESPLIEGUE.md](DESPLIEGUE.md) explica cómo publicar, verificar y revertir.
- GitHub Pages mantiene una copia en `garbanzo96.github.io/nucleo-ia/`, publicada desde la raíz de `main`.
- La sala de redacción administra `notas/` por separado. El diseño del índice y de cada nota está en `paginaNota` e `indiceNotas` (`publicacion.mjs`): un cambio hecho solo en `notas/index.html` se pierde con la siguiente publicación. Para que rija al publicar hay que desplegar la función `publicar_web`.
- La portada muestra las tres notas más recientes de `notas/index.json` y oculta esa sección mientras no haya ninguna.

## Créditos

Identidad visual de Núcleo IA, versión 4. Inter, IBM Plex Serif e IBM Plex Mono se sirven localmente con sus licencias en `assets/fonts/`.

Retratos de [ENIGMA](https://www.grupoenigma.cl/es/miembros), [Universidad de Chile](https://filosofia.uchile.cl/noticias/174417/cefh-celebrara-congreso-de-estudios-nueva-constitucion), [Oscar Muñoz Moya](https://researchid.co/omunozmoya) y [Martín Barra-Acuña](https://martinbarra.achefa.cl/).
