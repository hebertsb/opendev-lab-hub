# OpenDev.lab — Hub Interactivo Open Source

Sitio web estático de alto impacto diseñado como **link único para TikTok, Instagram, Facebook y YouTube**, con:
- **Paleta cromática viva** con auroras suaves que cambian dinámicamente según el proyecto activo.
- **Carrusel Esférico 3D interactivo** arrastrable con inercia, rotación orbital y capturas reales de cada app.
- **Dock de filtros con cuerda elástica animada** y buscador instantáneo.
- **Láminas horizontales expansibles** para tus proyectos propios (`GlassIsland`, `DiscoClaro`, `Diagramas UML Skill`).
- **Grid fluido adaptativo con efecto tilt 3D** para todas las herramientas Open Source que reseñes en tus videos.

## Cómo editar proyectos o agregar nuevas herramientas
1. Copiá una captura real dentro de [`assets/`](./assets).
2. Abrí [`catalog.js`](./catalog.js) y agregá un bloque en `projects` (con su propio gradiente vivo, `origin: "own"` o `"community"`, y links oficiales).

## Publicar gratis con URL fija (1 minuto)
Subí esta carpeta a un repositorio en GitHub e importalo en **Vercel** (`opendev-lab.vercel.app`) o **Cloudflare Pages** (`opendev-lab.pages.dev`).
