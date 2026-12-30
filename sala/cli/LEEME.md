# Sala en modo CLI

Para quien prefiere usar su suscripción de Claude o de ChatGPT en vez de una clave de API. La sala entrega los prompts maestros, la fuente y las reglas; tu Claude Code o tu Codex hace el trabajo en tu computador; la sala valida el resultado y lo guarda. Es el mismo arnés que usa la web.

## Una vez

1. Instala Python 3 (ya viene en Mac) y uno de estos dos, con tu sesión iniciada:
   - Claude Code: `npm install -g @anthropic-ai/claude-code` y luego `claude` para iniciar sesión.
   - Codex: `npm install -g @openai/codex` y luego `codex` para iniciar sesión.
2. Descarga el script:

   ```sh
   curl -fsSLO https://garbanzo96.github.io/nucleo-ia/sala/cli/nucleo.py
   ```

## Cada vez

```sh
python3 nucleo.py temas              # temas nuevos del radar, con su código
python3 nucleo.py evaluar            # tu IA puntúa los temas nuevos
python3 nucleo.py redactar 1a2b3c4d  # redacta el tema con ese código y lo guarda como borrador
python3 nucleo.py redactar https://arxiv.org/abs/2401.12345 --gancho "cifra concreta"
python3 nucleo.py opciones           # formatos y tipos de gancho válidos
```

Pide la contraseña de la sala al empezar. Después abre la sala en el navegador: el borrador aparece en Editor → Borradores guardados, donde se revisa, se pone la imagen y se aprueba como siempre.

Si dos temas comparten el código de ocho caracteres, el comando muestra sus títulos e identificadores. Repite `redactar` con el identificador completo del tema que elegiste.

Opciones: `--ia claude` o `--ia codex` (por defecto usa el que encuentre), `--modelo` para elegir modelo, `--formato` y `--gancho`.

## Qué hace y qué no

- El CLI pide a la IA que responda solo con JSON y quita `NUCLEO_SALA_CLAVE` del entorno del proceso. Con Claude Code desactiva las herramientas. Con Codex usa el modo de solo lectura, que aún permite leer archivos.
- Cada respuesta vuelve a la sala, que aplica las mismas validaciones que la web: cifras presentes en la fuente, enlaces, lista negra, rotación de ganchos y verificación lámina por lámina.
- No usa ni guarda claves de API. El consumo sale de tu plan de Claude o de ChatGPT, con sus límites.
- Reescribir una lámina con IA se hace en la web (con clave de API) o a mano en el editor.

## Como MCP: tu agente usa la sala

`mcp.py` le da a Claude Code, Codex o Claude Desktop cinco herramientas: ver temas, buscar en la biblioteca, lanzar el radar, avanzar un paso de la redacción y guardar un borrador. Escribe el mismo agente con el que conversas. No trae herramientas para aprobar ni publicar.

1. Guarda la contraseña de la sala en el Llavero (Mac). La pide sin mostrarla:

   ```sh
   security add-generic-password -U -s nucleo-sala -a sala -w
   ```

   En otros sistemas, o si la contraseña tiene tildes o ñ (el Llavero las entrega codificadas), define la variable `NUCLEO_SALA_CLAVE`. Si cambias la contraseña de la sala, repite este paso.

2. Regístralo una vez, desde la carpeta del repositorio:

   ```sh
   claude mcp add --scope user nucleo-sala -- python3 "$PWD/sala/cli/mcp.py"
   codex mcp add nucleo-sala -- python3 "$PWD/sala/cli/mcp.py"
   ```

3. Abre una conversación nueva y pide, por ejemplo: «mira los temas de la sala y déjame un borrador del mejor».

El MCP pide una verificación completa para guardar. Si la fuente no respalda una lámina o la descripción, puedes guardar el borrador con las alertas para revisarlas en la sala.

Ojo: la contraseña de la sala permite todo, también publicar. El MCP no ofrece esa opción, pero un agente con terminal podría leerla del Llavero. No lo dejes corriendo solo con esta cuenta.
