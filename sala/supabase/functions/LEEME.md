# Funciones de redacción: estado de desarrollo

`redactar`, `reescribir` y `evaluar` requieren una sesión autorizada y la clave de IA del miembro en la cabecera `x-ia-clave` (Claude `sk-ant-…` o Gemini `AIza…`, ver `_shared/ia.mjs`). La clave se usa solo para ese pedido: no se guarda, no se registra y los errores del proveedor se traducen sin mostrarla. El modelo de cada tarea sale de `config.modelos[proveedor][tarea]`. `evaluar` puntúa hasta 36 temas nuevos del radar en lotes de 12, con los ejemplos de las últimas 20 decisiones humanas.

Se aceptan enlaces directos a resúmenes de arXiv, DOI en `https://doi.org/` con resumen en Crossref y páginas de leyes, organismos y documentos oficiales cuyo dominio esté en `_shared/primarias.json` (la misma lista que usan los radares en Python). arXiv y Crossref se consultan en servicios fijos sin seguir redirecciones. Las fuentes oficiales pasan por `_shared/oficial.mjs`: solo HTTPS al puerto 443, host exacto o subdominio de la lista, resolución DNS con rechazo de IP privadas, locales y reservadas, cada redirección revalidada con tope de 5, 15 s de timeout, 3 MB como máximo y tipo HTML, texto o PDF. El HTML se convierte a texto (máximo 100.000 caracteres). Un PDF no se interpreta: queda marcado como `requiere_lectura_humana`, el modelo no redacta sobre él y, como no hay texto de respaldo, el borrador manual no puede llevar cifras. Las páginas que arman su contenido con JavaScript (por ejemplo LeyChile o UNESDOC) se rechazan por no tener texto legible.

Límite conocido: `fetch` vuelve a resolver el dominio después del chequeo, así que un cambio de DNS entre ambas consultas no se detecta. El riesgo queda acotado a los dominios oficiales de la lista.

`redactar` recibe `{fuente_primaria, formato, tipo_gancho}`. `reescribir` recibe `{fuente_primaria, formato, tipo_gancho, tipo, instrucciones, contenido}`, con `tipo` igual a `lamina` o `gancho`. Con `pieza: 'nota'`, `redactar` escribe la nota de la web en vez del carrusel y devuelve `{nota, fuente_primaria, alertas, advertencia}`; usa el prompt `nota`. Ambas devuelven contenido y un informe de una segunda pasada, nunca publican ni guardan ni aprueban un post.

Se controla por código la forma del resultado, rotación por fecha real de publicación, cifras presentes en el resumen, enlaces, DOI y una parte de la lista negra. Que una cifra aparezca en el resumen no garantiza que se haya interpretado correctamente; tampoco la segunda pasada garantiza que una afirmación esté respaldada. Una persona debe leer la fuente y verificar hechos y cifras antes de aprobar. Si hay posts publicados sin `publicado_en`, no se genera contenido hasta corregir esas fechas.

La migración y las funciones no han sido probadas con Supabase, Deno, Gemini, Claude ni red real. Las pruebas locales de las reglas usan `node --test sala/supabase/functions/tests/*.test.mjs` desde la raíz del repositorio. No activarlas en producción hasta probar autenticación, límites, conectividad, privacidad y validación de extremo a extremo.

El corrector recibe hasta diez posts aprobados o publicados y sus correcciones como ejemplos. Queda pendiente ampliar las fuentes primarias admitidas y probar el comportamiento real del modelo. Las pruebas automáticas cubren reglas puras; no verifican que el modelo interprete correctamente la evidencia ni que el despliegue funcione.

## Guardado, aprobación y web

El servidor exige sesión de miembro; los permisos directos de escritura en `posts` siguen retirados. `guardar_post` acepta los campos del borrador, la nota (`nota`: título, bajada, cuerpo, fuentes, foto, revisor y corrección), fuente primaria y, para una edición, `id` y `revision`. La edición invalida cualquier aprobación anterior. También se puede guardar sobre una nota publicada: eso abre su corrección.

`aprobar_post` recibe `{id, revision, nombre, foto}`. La foto va solo si la nota la lleva: un JPEG de 1500 × 1000 en base64, de hasta 2 MB. Con `solo_vista: true` no aprueba: devuelve el HTML de la nota y `avisos`, la lista de lo que no calza con la fuente o con las reglas editoriales (cifras, enlaces, largo, voz). Los avisos no bloquean: la sala los muestra antes de publicar y decide la persona. Solo bloquea lo que impide armar la nota: sin fuente, sin título, bajada, texto o revisor, fuentes sin título o enlace, y foto sin crédito, sin descripción o inválida. El carrusel no es requisito. Las cifras se contrastan con todas las fuentes de la nota; si alguna no se puede leer (un PDF, por ejemplo), no se revisan y se avisa cuál. La aprobación guarda la huella del contenido y de la foto, y la foto en el bucket privado.

`publicar_web` recibe `{id, revision}`. Solo opera cuando `ENABLE_WEB_PUBLICATION=true` y existe `GITHUB_PUBLICAR_TOKEN` como secreto de Supabase con permisos fine-grained de lectura y escritura de contenido en el repositorio indicado. No habilitarlo hasta completar las pruebas de integración. Toma un bloqueo global, comprueba las huellas de lo aprobado y crea un commit que incluye una página indexable, `nota.json`, la foto si la hay y el índice de notas. No fuerza el avance de `main`.

El estado `publicado` significa que el commit está en `main`, no que la nota se vea en nucleo-ia.cl: eso depende del despliegue del sitio. `publicar_web` con `{id, comprobar: true}` lo pregunta al sitio público y responde `en_linea` solo si sirve la página y esa misma revisión.

### Correcciones

Una nota publicada se corrige abriéndola en el editor. Al guardar vuelve a `borrador` con una revisión nueva y hay que publicarla otra vez; mientras tanto el sitio conserva la versión anterior. La corrección reemplaza la nota en la misma dirección, conserva `publicado_en` y su lugar en el índice, y borra la foto si ya no la lleva. No se le exige rotación de formato ni de gancho. Las versiones anteriores quedan en el historial de git.

### Publicación a medias

La escritura en GitHub y el cambio de estado en la base son operaciones separadas. Si GitHub rechaza el cambio (HTTP 4xx), el post vuelve a `aprobado`. Si la respuesta se pierde o la función se corta, el post queda en `publicando` y el bloqueo sigue tomado. Pasados 10 minutos, el mismo `{id, comprobar: true}` (botón Comprobar en el sitio) lee la nota en `main`: si está esa revisión, cierra como `publicado`; si no, devuelve el post a `aprobado`. Si GitHub no responde, no cambia nada.

La página muestra el crédito bajo la foto. Sin crédito no se puede publicar una nota con foto.
