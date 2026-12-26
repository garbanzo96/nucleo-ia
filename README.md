# Núcleo IA

[Entrar al sitio en español](https://nucleo-ia.cl/) · [Visit the site in English](https://nucleo-ia.cl/en/)

Gobernanza y seguridad de la IA. [Ver el equipo](https://nucleo-ia.cl/#equipo)

## Desarrollo

Para correr toda la suite local de pruebas y sintaxis en paralelo (Python, Node, PGlite y Deno, con dependencias cacheadas fuera del repositorio):

```sh
make          # o ./pruebas.sh
```

Para ver la web desde la raíz del repositorio usa Node 22.14 o superior de la rama 22. No requiere instalar paquetes.

```sh
BIND_ADDRESS=127.0.0.1 PORT=4173 ROOT_DIR="$PWD" node server.mjs
```

Abre [la portada](http://127.0.0.1:4173/) o [la versión en inglés](http://127.0.0.1:4173/en/). Así, sin `SALA_PASSWORD`, el formulario de webinars queda cerrado. Las pruebas recorren la inscripción, los correos y la baja con servicios simulados: `node --test sala/tests/servidor.test.mjs sala/supabase/functions/tests/*.test.mjs`.

## Webinars

El recorrido completo:

1. La persona se inscribe en la portada. `server.mjs` revisa el correo y el consentimiento, limita a 10 intentos por IP en 15 minutos y llama a la función `webinars` de Supabase con la sesión de la sala.
2. La función guarda el correo en la tabla `inscripciones` y envía la confirmación por Resend, a lo más una al día por correo.
3. En la sala, pestaña Webinars, están la lista, su descarga en CSV y la fecha con el enlace. Al guardar la fecha se avisa a todos. Quien se inscribe después recibe el enlace enseguida.
4. El recordatorio sale solo desde las 9:00 del día anterior. `server.mjs` pregunta cada hora si queda algo por enviar.
5. Cada correo trae su enlace de baja, que borra la inscripción completa.

El plan gratuito de Resend permite 100 correos al día. Si se acaba el cupo, el resto sale cuando se renueva, a medianoche UTC. Con más de 200 inscritos conviene pasar al plan pagado antes del recordatorio.

Los textos de los correos están en `sala/supabase/functions/_shared/webinars.mjs`. Los posts (imagen, texto y texto alternativo) se arman en la pestaña Webinars con la fecha del formulario. Para el siguiente encuentro cambia ahí `ENCUENTRO`, despliega la función, actualiza las dos portadas y edita `WEBINAR` y los textos de `piezasWebinar` en `sala/sala.js`.

La autorización cubre solo información de estos webinars: no uses la lista para otra cosa ni guardes descargas en el repositorio. Cuando termine el ciclo, bórrala en Supabase con `delete from public.inscripciones;`.

La configuración inicial está en `sala/SETUP.md`, sección 9.

## Edición del sitio

- Edita `index.html` y `en/index.html` en paralelo. Conserva los identificadores de sección para los enlaces entre idiomas.
- `assets/compartir.jpg` y `assets/compartir-en.jpg` son las imágenes que se ven al compartir el enlace. Salen de `Identidad_Nucleo_IA/Fuente_editable/compartir_web.html`, fuera de este repositorio. Una nota con foto comparte su foto.
- El correo de contacto con dominio propio está pendiente: `sala/SETUP.md`, sección 10.
- Ambas páginas comparten `base.css`, `styles.css`, `app.js` y `assets/`. No requieren compilación ni conexión a servicios de IA.
- `base.css` tiene las tipografías, los colores y los tamaños comunes de todo el sitio. `styles.css` agrega la portada y las notas; `sala/sala.css`, la sala. La puerta de contraseña (`server.mjs`) usa solo `base.css`.
- Si cambias esos archivos, sube su número de versión (`?v=8`) en `index.html`, `en/index.html`, `sala/index.html`, `server.mjs` y `VERSION` de `sala/supabase/functions/_shared/publicacion.mjs`. Una prueba avisa si no coinciden.
- El sitio se sirve desde Railway. [DESPLIEGUE.md](DESPLIEGUE.md) explica cómo publicar, verificar y revertir.
- GitHub Pages mantiene una copia en `garbanzo96.github.io/nucleo-ia/`, publicada desde la raíz de `main`.
- La sala de redacción administra `notas/` por separado. El diseño del índice y de cada nota está en `paginaNota` e `indiceNotas` (`publicacion.mjs`): un cambio hecho solo en `notas/index.html` se pierde con la siguiente publicación. Para que rija al publicar hay que desplegar las funciones `aprobar_post` y `publicar_web`.
- Una nota lleva título, bajada, fecha y revisión, texto, fuentes enlazadas y, si corresponde, foto y corrección. El carrusel es solo para Instagram. El formato y sus límites están en `sala/supabase/functions/_shared/nota.mjs`.
- La portada muestra las tres notas más recientes de `notas/index.json` y oculta esa sección mientras no haya ninguna.

## Créditos

Identidad visual de Núcleo IA, versión 4. Inter, IBM Plex Serif e IBM Plex Mono se sirven localmente con sus licencias en `assets/fonts/`.

Retratos aportados por cada integrante o tomados de su perfil de LinkedIn. El de Juan Castro viene de [ENIGMA](https://www.grupoenigma.cl/es/miembros).
