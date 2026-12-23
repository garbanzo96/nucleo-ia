# Sala de redacción

## Abrir la demostración

En Mac, haz doble clic en `ABRIR_DEMO.command`. Se abrirá la sala en el navegador con datos ficticios. La demostración no necesita cuentas, no guarda cambios y no publica. Cierra la ventana de Terminal para detenerla.

Si macOS no abre el archivo, desde Terminal ejecuta:

```sh
cd "$(dirname '/Users/gabrielsalas/Desktop/enigma/proyecto IA/03_Nucleo_IA/Web_Nucleo_IA/nucleo-ia-web/sala/ABRIR_DEMO.command')"
python3 preview.py
```

## Estado

El radar funciona contra el Supabase real y corre todos los días. Las funciones de la sala están desplegadas, pero el flujo de aprobar, publicar y corregir solo se ha probado en un Supabase local, con GitHub y el modelo simulados. Todavía no se ha publicado ninguna nota real. Para activarlo, sigue la sección 5 de `SETUP.md`.

Para revisar las pruebas desde la raíz del sitio:

```sh
PYTHONPATH=agentes python3 -m unittest discover -s agentes/tests -v
PYTHONPATH=agentes python3 agentes/ejecutar.py --ejemplo
node --test sala/supabase/functions/tests/*.test.mjs                # requiere typescript en NODE_PATH
npx -y deno test --allow-all --no-lock sala/supabase/functions/tests/*.test.ts
node --test sala/tests/servidor.test.mjs   # puerta de contraseña y sitio público
NODE_PATH=$(npm root -g) node --test sala/tests/interfaz.test.cjs   # requiere jsdom global
PGLITE_DIR=/private/tmp/nucleo-pglite node --test sala/tests/integracion_db.test.mjs
```

La última prueba aplica las migraciones en PGlite (Postgres con pgvector, sin cuentas) y revisa RLS, membresía, Storage, búsqueda vectorial y publicaciones protegidas. Para prepararla: `mkdir -p /private/tmp/nucleo-pglite && cd /private/tmp/nucleo-pglite && npm install @electric-sql/pglite@0.3.16`. No reemplaza una prueba con Supabase real.

Estas pruebas, las de Deno (`*.test.ts`) y las de `sala/cli` corren solas en cada PR y en cada push a `main`: los comandos y versiones están en `.github/workflows/pruebas.yml`.

La configuración futura está en `SETUP.md`. La foto y sus ajustes se guardan en el bucket privado cuando la sala está configurada; hace falta probarlo con Storage real. El estado detallado y las tareas pendientes están en `../../../LEEME_sala_y_marca.md`.
