# Configurar la sala

Las claves no pasan por el chat, por archivos del repo ni por ningún agente. Tú inicias sesión una vez en tu terminal; el token queda en el llavero del Mac y desde ahí cualquier agente que trabaje en este computador puede aplicar migraciones y desplegar funciones sin ver la clave. Los secretos los escribes tú.

Todos los comandos se corren en Terminal desde la carpeta `sala/` del repo:

```sh
cd "/Users/gabrielsalas/Desktop/enigma/proyecto IA/03_Nucleo_IA/Web_Nucleo_IA/nucleo-ia-web/sala"
```

## 1. Supabase: proyecto y conexión

1. En supabase.com crea un proyecto gratuito, sin facturación. Anota el identificador del proyecto (Project Settings → General → Reference ID, 20 letras).
2. Inicia sesión en la CLI. Se abre el navegador para autorizar y el token queda en el llavero:

   ```sh
   npx -y supabase@2.40.7 login
   ```

3. Vincula la carpeta con el proyecto (reemplaza `REF` por el identificador):

   ```sh
   npx -y supabase@2.40.7 link --project-ref REF
   ```

   Si pide la contraseña de la base de datos, escríbela ahí mismo. No se guarda en el repo (la carpeta `supabase/.temp` está en `.gitignore`).

Desde aquí cualquier agente puede correr, en esta carpeta, `npx -y supabase@2.40.7 db push` (migraciones) y `npx -y supabase@2.40.7 functions deploy` (funciones). Pídele que antes corra las pruebas locales de `LEEME.md`.

### Actualizar una sala existente para guardar los recortes y el diseño

Antes de servir el editor con recortes por lámina o el diseño editorial, despliega la función desde la carpeta `sala/` vinculada al proyecto.

```sh
npx -y supabase@2.40.7 functions deploy guardar_post
```

La función anterior omite los campos `recorte` y `diseno` al guardar. La nueva los valida dentro de `posts.laminas` y admite borradores anteriores. Este cambio no requiere una migración SQL. Para verificarlo, guarda dos láminas con la misma foto y distintos recortes, vuelve a abrir el borrador y comprueba ambos encuadres.

## 2. Usuario compartido de la sala

1. En el panel de Supabase: Authentication → Users → Add user → Create new user.
   - Email: `sala@nucleo-ia.cl`. No tiene que existir ni ser tuyo: es solo el nombre interno del usuario y no se le envía ningún correo.
   - Password: la contraseña compartida que darás a los miembros.
   - Marca Auto Confirm User.
2. Authentication → Sign In / Providers: desactiva Allow new users to sign up.

Al crearlo queda como miembro de la sala por sí solo. Los miembros abren https://nucleo-ia.cl/sala/ y escriben una sola contraseña. Para eso, `SALA_PASSWORD` en Railway debe ser igual a la contraseña de este usuario; si no coinciden, la sala la pide otra vez.

## 3. La IA de la sala

La sala trae IA propia: usa la clave de Gemini del Núcleo, en el nivel gratuito, para ordenar los temas del radar, hacer las fichas de papers, redactar, ajustar la voz y verificar. Nadie más necesita cuentas ni claves.

Cada miembro puede, si quiere, conectar su propia IA en Configuración → Tu IA (clave de API de Claude, ChatGPT o Gemini). Entonces sus borradores salen con su cuenta. La clave queda solo en su navegador. Quien prefiera usar su suscripción de Claude o ChatGPT sin clave de API tiene el modo CLI (`sala/cli/LEEME.md`).

## 4. Secretos (una sola vez)

En la terminal, desde `sala/`, cada comando pide el valor sin mostrarlo:

```sh
read -rs "V?Token de GitHub: " && npx -y supabase@2.40.7 secrets set GITHUB_PUBLICAR_TOKEN="$V" GITHUB_DISPATCH_TOKEN="$V"; unset V
read -rs "V?Clave de Gemini: " && npx -y supabase@2.40.7 secrets set GEMINI_API_KEY="$V" GEMINI_FREE_TIER_CONFIRMED=true; unset V
```

- Token de GitHub: github.com/settings/personal-access-tokens/new, solo para `garbanzo96/nucleo-ia`, permiso Contents en lectura y escritura. Sirve para lanzar la investigación y publicar notas.
- Clave de Gemini: aistudio.google.com → Get API key, en un proyecto sin facturación.

GitHub no necesita secretos en Actions: el radar corre en GitHub Actions y se identifica ante la sala con un token firmado por GitHub (OIDC), que la función `radar_api` verifica.

## 5. Activar la publicación en la web

En este orden, desde `sala/`:

1. Aplica las migraciones y despliega las funciones. Las migraciones van primero: las funciones leen columnas que ellas crean, y `redactar` usa el prompt de la nota (`202612260002_nota.sql`). Publica la web enseguida: hasta entonces la sala antigua no envía la nota y no podrá publicar.

   ```sh
   npx -y supabase@2.40.7 db push
   npx -y supabase@2.40.7 functions deploy
   ```

2. Activa la publicación:

   ```sh
   npx -y supabase@2.40.7 secrets set ENABLE_WEB_PUBLICATION=true
   ```

3. Entra a la sala y comprueba que el botón Publicar en la web funcione con una nota de prueba.
4. Comprueba que la nota de prueba llegue a nucleo-ia.cl en unos minutos. Si no llega, revisa el despliegue automático (ver `DESPLIEGUE.md`).

## 6. Uso

1. Radar → Investigar. En 5 a 15 minutos aparecen los temas, ordenados, con ángulo y gancho propuestos. También corre solo todos los días.
2. Hacer borrador en el tema elegido: la sala redacta el carrusel, ajusta la voz y verifica contra la fuente. Generar nota escribe la nota de la web a partir de la misma fuente; se pueden usar por separado.
3. Editor: revisar la nota contra la fuente, completar las fuentes y poner quién la revisó. La foto es opcional: se toma de la lámina 1 y necesita crédito y descripción.
4. Publicar en la web. Un solo botón guarda, compara con la fuente, muestra los avisos y publica la nota, sin el carrusel; debajo dice cuándo la nota queda visible en nucleo-ia.cl. Descargar láminas entrega los JPEG para subirlos a Instagram a mano.
5. Para corregir una nota publicada, ábrela en el Editor, haz el cambio, escribe en Corrección la fecha y qué cambió, y publica la corrección.

Los prompts maestros se editan en Configuración → Prompts; cada cambio crea una versión nueva.

## 7. Cambiar la contraseña

Con acceso a los dos proyectos, `python3 sala/cli/cambiar_clave.py` pide la contraseña nueva y la deja igual en Supabase y en Railway. La consola de Supabase solo ofrece recuperarla por correo, y `sala@nucleo-ia.cl` no tiene buzón.

Hazlo cuando alguien salga del Núcleo y comparte la nueva solo con quienes siguen.

Si quieres revocar el acceso de la CLI en este Mac: `npx -y supabase@2.40.7 logout`.

## 8. Instagram, más adelante

Hará falta una cuenta profesional y una aplicación de Meta con el permiso `instagram_business_content_publish`. La API acepta carruseles de hasta 20 JPEG en URL públicas y tiene un tope diario que se consulta en `content_publishing_limit`. Revisa la [documentación de Meta](https://developers.facebook.com/docs/instagram-platform/content-publishing/) antes de activarla. Esta fase no está activa.

## 9. Webinars

El formulario de la portada recibe inscripciones desde que está hecho el paso 3, sin esperar el DNS ni Resend. Hasta que exista la clave del paso 4 no sale ningún correo: la persona queda en la lista, la sala muestra «No salió» y no se puede guardar la fecha. Si la lista no responde, la portada ofrece inscribirse por correo.

Estado al 26-12-2026: el paso 1 está hecho. El paso 2 espera acceso a Cloudflare, que administra Annael. No hay clave de API, y la migración y la función no se han desplegado.

1. Cuenta en [resend.com](https://resend.com) con `nucleo-ia.cl` agregado en Domains. *(Hecho.)*
2. Registros DNS en Cloudflare. **Copia los valores del panel de Resend (Domains → `nucleo-ia.cl`) en el momento de configurarlos**: mandan sobre esta tabla y sobre su documentación, que describe otros. El 26-12-2026 el panel mostraba:

   | Tipo | Nombre | Contenido | Proxy |
   | --- | --- | --- | --- |
   | TXT | `resend._domainkey` | el del panel | no aplica |
   | CNAME | `rsend` | el del panel | solo DNS (nube gris) |
   | CNAME | `send` | el del panel | solo DNS (nube gris) |

   Ese día no había registros públicos con esos nombres. Si Cloudflare avisa que alguno ya existe, no lo reemplaces sin revisar qué es: un CNAME no puede compartir nombre con otro registro. No hay que tocar los demás registros.

   Para ver si ya se publicaron:

   ```sh
   dig +short TXT resend._domainkey.nucleo-ia.cl; dig +short CNAME rsend.nucleo-ia.cl; dig +short CNAME send.nucleo-ia.cl
   ```

   Después, en Resend, pide verificar el dominio y espera el estado «Verified». Puede tardar hasta 72 horas.
3. Aplica la migración y despliega la función, en este orden. No depende del DNS y se puede adelantar:

   ```sh
   npx -y supabase@2.40.7 db push
   npx -y supabase@2.40.7 functions deploy webinars --use-api
   ```

4. **Solo con el dominio verificado**, crea en API Keys una clave con permiso «Sending access», limitada a `nucleo-ia.cl`, y guárdala como secreto. Con la clave puesta empiezan a salir las confirmaciones, y al guardar la fecha en la sala se avisa a todas las personas inscritas, también a las anteriores.

   ```sh
   read -rs "V?Clave de Resend: " && npx -y supabase@2.40.7 secrets set RESEND_API_KEY="$V"; unset V
   ```

5. Publica la web, si aún no lo está. `SALA_PASSWORD` en Railway debe ser la del usuario compartido (sección 2).
6. Comprueba que https://nucleo-ia.cl/api/webinars responda `{"disponible":true}`; puede tardar un minuto. Inscríbete con un correo tuyo, revisa que llegue la confirmación y que no caiga en spam, y prueba la baja.

## 10. Correo de contacto con dominio propio

La web muestra `gabriel.salas@uchile.cl`. **No la cambies antes de terminar los pasos 1 a 3**: al 26-12-2026 `nucleo-ia.cl` no tiene registros MX y un correo a `contacto@nucleo-ia.cl` no llegaría a nadie. Necesita el mismo acceso a Cloudflare que la sección 9.

Se usa Email Routing de Cloudflare, que recibe en el dominio y reenvía a un correo existente. Sus registros van en la raíz y los de Resend en `rsend`, `send` y `resend._domainkey`, así que pueden convivir.

1. En Cloudflare, `nucleo-ia.cl` → Email Routing: revisa los registros MX y TXT que propone y actívalos. Si avisa que ya existen otros MX, detente y averigua de qué son.
2. Crea la dirección `contacto@nucleo-ia.cl` con el correo de destino. Cloudflare envía un mensaje a ese destino y hay que abrir el enlace para verificarlo. Cada dirección reenvía a un solo destino.
3. Escribe a `contacto@nucleo-ia.cl` desde una cuenta distinta de la de destino y confirma que llegue.
4. Cambia la dirección en la web y en los correos de los webinars, corre las pruebas, vuelve a desplegar la función `webinars` y publica:

   ```sh
   perl -pi -e 's/gabriel\.salas\@uchile\.cl/contacto\@nucleo-ia.cl/g' index.html en/index.html server.mjs sala/supabase/functions/_shared/webinars.mjs
   ./pruebas.sh
   ```

Email Routing solo recibe. Las respuestas salen desde el correo de destino, salvo que se configure un servicio de envío para esa dirección.

Nota: GitHub Pages sirve el `robots.txt` del proyecto bajo `/nucleo-ia/`, pero los buscadores leen el de la raíz del dominio. La sala lleva `noindex`; ninguna de las dos cosas reemplaza el acceso con contraseña. El modelo de embeddings es `gemini-embedding-2` con 768 dimensiones, según la [guía de Google](https://ai.google.dev/gemini-api/docs/embeddings).
