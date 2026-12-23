# Núcleo IA

[Entrar al sitio en español](https://garbanzo96.github.io/nucleo-ia/) · [Visit the site in English](https://garbanzo96.github.io/nucleo-ia/en/)

[Probar un caso](https://garbanzo96.github.io/nucleo-ia/#proyecto) · [Ver el equipo](https://garbanzo96.github.io/nucleo-ia/#equipo) · [Descargar tres ejemplos en JSON](https://garbanzo96.github.io/nucleo-ia/assets/casos.json)

Los ejemplos son simulaciones. La propuesta de 2027 está sujeta a financiamiento.

## Desarrollo

Desde la raíz del repositorio ejecuta `python3 -m http.server 4173 --bind 127.0.0.1` y abre [la portada](http://127.0.0.1:4173/) o [la versión en inglés](http://127.0.0.1:4173/en/).

- Edita `index.html` y `en/index.html` en paralelo. Conserva los identificadores de sección para los enlaces entre idiomas.
- Al modificar los casos, actualiza también `assets/casos.json`. Las pautas y los perfiles se pueden leer sin JavaScript.
- Ambas páginas comparten `base.css`, `styles.css`, `app.js` y `assets/`. No requieren compilación ni conexión a servicios de IA.
- `base.css` tiene las tipografías, los colores y los tamaños comunes de todo el sitio. `styles.css` agrega la portada y las notas.
- Si cambias esos archivos, sube su número de versión (`?v=6`) en `index.html`, `en/index.html` y `VERSION` de `sala/supabase/functions/_shared/publicacion.mjs`. Una prueba avisa si no coinciden.
- GitHub Pages publica desde la raíz de `main`. Verifica las dos portadas después de actualizar el repositorio.
- La sala de redacción administra `notas/` por separado. El diseño del índice y de cada nota está en `paginaNota` e `indiceNotas` (`publicacion.mjs`): un cambio hecho solo en `notas/index.html` se pierde con la siguiente publicación. Para que rija al publicar hay que desplegar la función `publicar_web`.
- La portada muestra las tres notas más recientes de `notas/index.json` y oculta esa sección mientras no haya ninguna.

## Créditos

Identidad visual de Núcleo IA, versión 4. Inter, IBM Plex Serif e IBM Plex Mono se sirven localmente con sus licencias en `assets/fonts/`.

Retratos de [ENIGMA](https://www.grupoenigma.cl/es/miembros), [Universidad de Chile](https://filosofia.uchile.cl/noticias/174417/cefh-celebrara-congreso-de-estudios-nueva-constitucion), [Oscar Muñoz Moya](https://researchid.co/omunozmoya) y [Martín Barra-Acuña](https://martinbarra.achefa.cl/).
