# Núcleo IA

[Entrar al sitio en español](https://nucleo-ia.cl/) · [Visit the site in English](https://nucleo-ia.cl/en/)

[Probar un caso](https://nucleo-ia.cl/#proyecto) · [Ver el equipo](https://nucleo-ia.cl/#equipo) · [Descargar tres ejemplos en JSON](https://nucleo-ia.cl/assets/casos.json)

Los ejemplos son simulaciones. La propuesta de 2027 está sujeta a financiamiento.

## Desarrollo

Desde la raíz del repositorio ejecuta `python3 -m http.server 4173 --bind 127.0.0.1` y abre [la portada](http://127.0.0.1:4173/) o [la versión en inglés](http://127.0.0.1:4173/en/).

- Edita `index.html` y `en/index.html` en paralelo. Conserva los identificadores de sección para los enlaces entre idiomas.
- Al modificar los casos, actualiza también `assets/casos.json`. Las pautas y los perfiles se pueden leer sin JavaScript.
- Ambas páginas comparten `styles.css`, `app.js` y `assets/`. No requieren compilación ni conexión a servicios de IA.
- El sitio se sirve desde Railway. [DESPLIEGUE.md](DESPLIEGUE.md) explica cómo publicar, verificar y revertir.
- GitHub Pages mantiene una copia en `garbanzo96.github.io/nucleo-ia/`, publicada desde la raíz de `main`.
- La sala de redacción administra `notas/` por separado.

## Créditos

Identidad visual de Núcleo IA, versión 4. Inter e IBM Plex Mono se sirven localmente con sus licencias en `assets/fonts/`.

Retratos de [ENIGMA](https://www.grupoenigma.cl/es/miembros), [Universidad de Chile](https://filosofia.uchile.cl/noticias/174417/cefh-celebrara-congreso-de-estudios-nueva-constitucion), [Oscar Muñoz Moya](https://researchid.co/omunozmoya) y [Martín Barra-Acuña](https://martinbarra.achefa.cl/).
