# Núcleo IA

[Entrar al sitio en español](https://nucleo-ia.cl/) · [Visit the site in English](https://nucleo-ia.cl/en/)

[Probar un caso](https://nucleo-ia.cl/#proyecto) · [Ver el equipo](https://nucleo-ia.cl/#equipo) · [Descargar tres ejemplos en JSON](https://nucleo-ia.cl/assets/casos.json)

Los ejemplos son simulaciones. El método MAPA está en desarrollo.

## Desarrollo

Para correr toda la suite local de pruebas y sintaxis en paralelo (Python, Node, PGlite y Deno, con dependencias cacheadas fuera del repositorio):

```sh
make          # o ./pruebas.sh
```

Para probar la web y las inscripciones desde la raíz del repositorio, usa Node 22.14 o superior de la rama 22. El servidor usa el módulo integrado `node:sqlite`. No requiere instalar paquetes.

```sh
export WEBINARS_DIR="$(mktemp -d)"
BIND_ADDRESS=127.0.0.1 PORT=4173 ROOT_DIR="$PWD" node server.mjs
```

Abre [la portada](http://127.0.0.1:4173/), [los webinars](http://127.0.0.1:4173/#webinars) o [la versión en inglés](http://127.0.0.1:4173/en/). Esa carpeta es temporal. Usa solo correos de prueba. Para revisar el servidor y el generador de notas, ejecuta `node --test sala/tests/servidor.test.mjs sala/supabase/functions/tests/*.test.mjs`.

## Inscripción al ciclo de webinars

La inscripción permite recibir las fechas y los enlaces del ciclo. No reserva un cupo en una sesión específica. Antes de anunciar el primer encuentro, confirma tema, expositor, fecha, hora de Santiago y enlace. Actualiza las dos portadas.

1. En el servidor Node, configura `WEBINARS_DIR` con la ruta absoluta de una carpeta privada, existente y escribible, fuera de `ROOT_DIR`. En Railway se necesita un volumen persistente, por ejemplo en `/data`, con `WEBINARS_DIR=/data` y una sola instancia del servidor. Mantén una copia de respaldo privada.
2. Al iniciar, el servidor crea `webinars.sqlite`. Si falta la configuración, el formulario queda deshabilitado y ofrece contacto por correo. Un servidor estático como GitHub Pages o `python3 -m http.server` tampoco procesa inscripciones.
3. Comprueba que `GET /api/webinars` devuelva `{"disponible":true}`. Prueba el formulario y verifica que la inscripción persista al reiniciar. El servidor comprueba el correo y el consentimiento y limita a 10 intentos por IP en 15 minutos. Repetir un correo conserva la primera inscripción.
4. La tabla `inscripciones` guarda correo normalizado, idioma de la portada, fecha UTC y consentimiento `webinars-v1` para enviar información de estos webinars. La API pública no entrega la lista. Solo quien tenga acceso al archivo debe consultar o eliminar registros. Atiende las solicitudes de baja que lleguen al correo de contacto y define un plazo de conservación.
5. La confirmación aparece en pantalla. Para enviar fechas y enlaces hay que organizar el envío manual o conectar un servicio de correo. No hay verificación de titularidad ni envío automático. No uses la lista para otros fines.

Para consultar la lista desde una sesión privada en el servidor con SQLite instalado, usa `sqlite3 -readonly "$WEBINARS_DIR/webinars.sqlite" 'SELECT email, idioma, registrado_utc FROM inscripciones ORDER BY registrado_utc;'`. No guardes exportaciones en el repositorio.

## Edición del sitio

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
