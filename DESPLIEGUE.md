# Publicar, verificar y revertir

`nucleo-ia.cl` se sirve desde Railway: proyecto `nucleo-ia`, servicio `web`, entorno `production`. Railway construye el `Dockerfile` de `main` y ejecuta `server.mjs`. El DNS está en Cloudflare solo como DNS (nube gris) y Railway renueva el certificado. La excepción es `www`: lo redirige Cloudflare (nube naranja, Rules → Redirect Rules), porque el plan Hobby de Railway admite 2 dominios por servicio y los usan `nucleo-ia.cl` y `radar`.

`radar.nucleo-ia.cl` usa el mismo servicio: abre la sala, cuya primera pestaña es el radar, con la misma contraseña. Las demás rutas redirigen a `nucleo-ia.cl`.

Cada paso indica si se probó. Última revisión: 23-12-2026.

## Publicar

Railway despliega solo cada commit de `main`, incluidas las notas que publica la sala. Antes de fusionar o subir cambios, corre la suite local con `make` (o `./pruebas.sh`); el flujo `.github/workflows/pruebas.yml` queda solo para disparo manual.

Si un despliegue no parte, se puede pedir a mano:

- En Railway, abre el servicio `web`, presiona `Cmd + K` y elige **Deploy Latest Commit**. *(Según la documentación de Railway; no probado aquí.)*
- O por terminal, con el SHA completo del commit. *(Es la llamada con que se desplegó el sitio el 22-12-2026.)*

  ```sh
  railway api 'mutation { serviceInstanceDeployV2(serviceId: "01d8f755-58e5-46ea-9615-ff1717062698", environmentId: "a1020245-6b60-4a94-8621-4ee7c26fd26e", commitSha: "SHA") }'
  ```

### Si el despliegue automático deja de funcionar

1. En GitHub, garbanzo96, dueño del repositorio, revisa que la [app de Railway](https://github.com/settings/installations) siga instalada, con acceso a `nucleo-ia` y sin permisos pendientes.
2. En Railway: `web` → Settings → Source. La rama debe ser `main` y el despliegue automático debe estar activo (**Enable**).

### Ajustes que viven en Railway

En `web` → Settings → Deploy está activo el healthcheck HTTP con la ruta `/`. Sin él, Railway reemplaza la versión anterior sin comprobar que la nueva responda. No se configura en el repositorio: Railway deja de leer `railway.json` el 01-01-2027, y los reintentos que pedía ese archivo (3) no coincidían con los del servicio (10).

La contraseña de la sala es la variable `SALA_PASSWORD`. Sin ella, `/sala/` responde 503 y el resto del sitio funciona. Debe ser la misma del usuario `sala@nucleo-ia.cl` de Supabase: así se entra con una sola contraseña. `sala/cli/cambiar_clave.py` cambia las dos a la vez.

## Verificar

```sh
./verificar.sh
```

Revisa páginas, redirecciones, certificados, la puerta de `/sala/` y que lo publicado sea lo último de `main`. No cambia nada ni pide claves. *(Probado en producción y en Docker.)*

- **«es el de main» falla:** falta desplegar, el despliegue falló o aún no termina. Espera dos minutos y repite.
- **Todo responde `000`:** el sitio no contesta. Revisa los registros del despliegue y revierte.
- **Falla un certificado:** revisa el dominio en Railway → Settings → Networking antes de tocar Cloudflare. El de `www` lo emite Cloudflare.

La herramienta no ve los cambios de `server.mjs`. Para saber qué commit está activo, míralo en Railway → `web` → Deployments. Entrar a la sala con la contraseña también se comprueba a mano.

Antes de fusionar un cambio del servidor, prueba la imagen local. *(Probado.)*

```sh
node --test sala/tests/servidor.test.mjs
docker build -t nucleo . && docker run --rm -e SALA_PASSWORD=prueba -p 127.0.0.1:8080:8080 nucleo
./verificar.sh http://127.0.0.1:8080   # en otra terminal
```

## Revertir

Si el despliegue queda en `FAILED`, la versión nueva no llegó a activarse y la anterior sigue en pie. Corrige y vuelve a publicar. *(Según la documentación; no ensayado.)*

Si la versión nueva quedó activa y está mala:

1. **Restaura el sitio.** Railway → `web` → Deployments → menú `⋮` del último despliegue bueno → **Rollback**. Recupera la imagen y las variables de ese momento. *(Según la documentación; **no ensayado**.)*
   - El plan Hobby guarda las imágenes 72 horas. Si no aparece **Rollback**, pasa directo al paso 2.
   - **No vuelvas a un despliegue anterior a `761efd0`: deja `/sala/` sin contraseña.** El propio `761efd0` permite saltarla con `/%2Fsala/`.
   - Si `SALA_PASSWORD` cambió después de ese despliegue, el rollback trae la contraseña antigua. Corrígela.
2. **Corrige `main`.** Si no, el próximo despliegue repite la falla. *(Ensayado en Docker: versión rota, `git revert` y verificación correcta.)*

   ```sh
   git switch -c revertir-falla origin/main
   git revert SHA_DEL_CAMBIO      # si es una fusión: git revert -m 1 SHA
   git push -u origin revertir-falla   # y abre el PR
   ```

3. **Publica y ejecuta `./verificar.sh`.**

Para retirar una nota publicada, revierte su commit `Publicar nota …`. La sala la seguirá mostrando como publicada: su estado vive en Supabase. *(No ensayado.)*

## Caché y contenido privado

| Contenido | Caché |
| --- | --- |
| Páginas, CSS, JS y notas | 5 minutos, luego se revalida con ETag |
| `/assets/` | 1 día; si reemplazas un archivo, cámbiale el nombre |
| `/sala/` | nunca (`no-store`, `noindex`) |

- `Dockerfile` copia al sitio solo las rutas admitidas en `.dockerignore`. Al agregar una sección, incluye su carpeta en esa lista y verifica su URL con `./verificar.sh`. La sala conserva la descarga de `sala/cli/nucleo.py`. Las pruebas, la administración y el servidor MCP quedan fuera.
- Los borradores no pasan por este servidor: están en Supabase. El 23-12-2026, sin sesión, las tablas de la sala respondieron 401 y los buckets no listaron archivos.
- Mantén Cloudflare en «solo DNS», salvo `www`. Con el proxy activo habría una segunda caché que vaciar y habría que revisar el límite de intentos de la sala, que usa la IP que informa Railway.
