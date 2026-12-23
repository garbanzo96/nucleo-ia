# Publicar, verificar y revertir

`nucleo-ia.cl` se sirve desde Railway: proyecto `nucleo-ia`, servicio `web`, entorno `production`. Railway construye el `Dockerfile` de `main` y ejecuta `server.mjs`. El DNS está en Cloudflare solo como DNS (nube gris) y Railway renueva el certificado. La excepción es `www`: lo redirige Cloudflare (nube naranja, Rules → Redirect Rules), porque el plan Hobby de Railway admite 2 dominios por servicio y los usan `nucleo-ia.cl` y `radar`.

`radar.nucleo-ia.cl` usa el mismo servicio: abre la sala, cuya primera pestaña es el radar, con la misma contraseña. Las demás rutas redirigen a `nucleo-ia.cl`.

Cada paso indica si se probó. Última revisión: 23-12-2026.

## Publicar

Cada commit en `main`, incluidas las notas que publica la sala, se despliega solo cuando pasan las pruebas: lo pide el trabajo `desplegar` de `.github/workflows/pruebas.yml`. Si las pruebas fallan, el sitio conserva la versión anterior. Que `desplegar` termine bien significa que Railway aceptó el pedido, no que el sitio ya cambió: eso lo dice `./verificar.sh`.

Para desplegar a mano:

- En Railway, abre el servicio `web`, presiona `Cmd + K` y elige **Deploy Latest Commit**. *(Según la documentación de Railway; no probado aquí.)*
- O por terminal, con el SHA completo del commit. *(Es la llamada con que se desplegó el sitio el 22-12-2026.)*

  ```sh
  railway api 'mutation { serviceInstanceDeployV2(serviceId: "01d8f755-58e5-46ea-9615-ff1717062698", environmentId: "a1020245-6b60-4a94-8621-4ee7c26fd26e", commitSha: "SHA") }'
  ```

### El token del despliegue

`desplegar` usa el secreto `RAILWAY_TOKEN` del repositorio en GitHub. Es un token del proyecto `nucleo-ia` limitado a `production`, llamado `github-actions-despliegue`. Permite desplegar y leer las variables de ese entorno, incluida `SALA_PASSWORD`: no lo uses en otros trabajos. Para cambiarlo, en Railway: proyecto → Settings → Tokens; crea uno nuevo, reemplaza el secreto en GitHub y borra el anterior.

Si más adelante se activa el despliegue automático propio de Railway, quita `desplegar`, el secreto y el token: con ambos, cada commit se desplegaría dos veces.

### Ajustes que viven en Railway

En `web` → Settings → Deploy está activo el healthcheck HTTP con la ruta `/`. Sin él, Railway reemplaza la versión anterior sin comprobar que la nueva responda. No se configura en el repositorio: Railway deja de leer `railway.json` el 01-01-2027, y los reintentos que pedía ese archivo (3) no coincidían con los del servicio (10).

La contraseña de la sala es la variable `SALA_PASSWORD`. Sin ella, `/sala/` responde 503 y el resto del sitio funciona. Debe ser la misma del usuario `sala@nucleo-ia.cl` de Supabase: así se entra con una sola contraseña. Si se cambia una, hay que cambiar la otra.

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

- `Dockerfile` publica todo el repositorio salvo lo que excluye `.dockerignore`. Agrega ahí cualquier archivo nuevo que no sea del sitio.
- Los borradores no pasan por este servidor: están en Supabase. El 23-12-2026, sin sesión, las tablas de la sala respondieron 401 y los buckets no listaron archivos.
- Mantén Cloudflare en «solo DNS», salvo `www`. Con el proxy activo habría una segunda caché que vaciar y habría que revisar el límite de intentos de la sala, que usa la IP que informa Railway.
