# Sala de redacción

## Abrir la demostración

En Mac, haz doble clic en `ABRIR_DEMO.command`. Se abrirá la sala en el navegador con datos ficticios. La demostración no necesita cuentas ni publica. Solo recuerda los encuadres de las fotos de ejemplo en el navegador si está disponible el almacenamiento local. Cierra la ventana de Terminal para detenerla.

Si macOS no abre el archivo, desde Terminal ejecuta:

```sh
cd "$(dirname '/Users/gabrielsalas/Desktop/enigma/proyecto IA/03_Nucleo_IA/Web_Nucleo_IA/nucleo-ia-web/sala/ABRIR_DEMO.command')"
python3 preview.py
```

## Editar un carrusel

En el Editor, elige **3. Láminas** y abre **Foto y recorte**. Toca una foto para cambiar solo la lámina que ves o arrástrala a otra miniatura. Si subes varias, se usa la primera y las demás quedan en la bandeja durante la sesión. Solo se guardan las imágenes asignadas al borrador.

- **Diseño del carrusel** cambia todas las láminas a la vez. **Clásico** es el de siempre. **Editorial** alterna láminas claras y oscuras según el tipo, pone el texto en serifa, agranda la cifra de las láminas de tipo dato y muestra el ojo de puntos en la portada. Si la portada tiene foto, la foto reemplaza al ojo.
- Para repetir la foto actual, abre **Aplicar a varias láminas**, marca los destinos y pulsa **Usar esta foto**. También puedes quitar fotos en grupo.

- Arrastra la foto dentro del marco. Aumenta el zoom si necesitas más espacio para moverla. Con el foco en la vista previa, las flechas desplazan la foto y Mayús aumenta el paso.
- **Guardar encuadre** fija el zoom, la posición y el oscurecimiento de esta lámina y guarda el borrador completo. **Recuperar guardado** recupera el último encuadre de esa foto en la lámina si vuelves a moverla. **Restablecer** centra la imagen al 100 %. **Volver al diseño automático** recupera la composición original, incluidas las panorámicas.
- Usa las flechas del contador para recorrer las láminas. Para cambiar el orden, arrastra las miniaturas o elige **Texto → Más opciones de la lámina → Mover a la posición**. Los recortes manuales viajan con cada lámina.
- Guarda el borrador antes de salir. Las fotos nuevas aún sin subir quedan fuera del respaldo local.

La cabecera muestra la operación en curso y el tiempo transcurrido. En el radar, la barra cuenta etapas completadas. Cada etapa puede tardar un tiempo distinto. Si recargas la sala, el seguimiento se reanuda para la investigación activa más reciente de los últimos 40 minutos.

## Estado

El radar funciona contra el Supabase real y corre todos los días. Las funciones de la sala están desplegadas, pero el flujo de aprobar, publicar y corregir solo se ha probado en un Supabase local, con GitHub y el modelo simulados. Todavía no se ha publicado ninguna nota real. Para activarlo, sigue la sección 5 de `SETUP.md`.

Para revisar toda la suite de pruebas desde la raíz del sitio en un solo comando (en paralelo y con caché externa de dependencias, sin escribir en el repositorio):

```sh
make          # equivale a ./pruebas.sh (usa ./pruebas.sh --verbose para ver todo el detalle)
```

Si necesitas correr algún bloque por separado:

```sh
PYTHONPATH=agentes python3 -m unittest discover -s agentes/tests -v
PYTHONPATH=agentes python3 agentes/ejecutar.py --ejemplo
node --test sala/supabase/functions/tests/*.test.mjs                # requiere typescript en NODE_PATH
npx -y deno test --allow-all --no-lock sala/supabase/functions/tests/*.test.ts
node --test sala/tests/servidor.test.mjs   # puerta de contraseña y sitio público
NODE_PATH=$(npm root -g) node --test sala/tests/interfaz.test.cjs   # requiere jsdom global
PGLITE_DIR=/private/tmp/nucleo-pglite node --test sala/tests/integracion_db.test.mjs
```

La última prueba aplica las migraciones en PGlite (Postgres con pgvector, sin cuentas) y revisa RLS, membresía, Storage, búsqueda vectorial y publicaciones protegidas. `make` / `./pruebas.sh` prepara y cachea automáticamente las dependencias en `~/.cache/nucleo-ia-ci` (fuera del repositorio). No reemplaza una prueba con Supabase real.

La verificación por defecto es local (`make` / `./pruebas.sh`). El flujo `.github/workflows/pruebas.yml` quedó bajo disparo manual (`workflow_dispatch`).

La configuración futura está en `SETUP.md`. La foto y sus ajustes se guardan en el bucket privado cuando la sala está configurada; hace falta probarlo con Storage real. El estado detallado y las tareas pendientes están en `../../../LEEME_sala_y_marca.md`.
