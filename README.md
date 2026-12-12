# OpenDev.lab

Catálogo interactivo de software Open Source, utilidades de escritorio y herramientas de inteligencia artificial probadas y documentadas por el laboratorio.

## Características

- **Carrusel Esférico 3D interactivo:** navegación orbital con arrastre, inercia y sincronización en vivo con cada proyecto.
- **Láminas horizontales expansibles:** escaparate dinámico para herramientas originales del laboratorio con capturas reales y acceso directo a descarga/código.
- **Radar de herramientas Open Source:** catálogo filtrable en tiempo real con buscador instantáneo y tarjetas reactivas.
- **Sistema cromático dinámico:** 6 ambientes globales (`Aurora Pearl`, `Solar Citrus`, `Ocean Prism`, `Mint Studio`, `Berry Pop`, `Obsidian Neon`) y 12 paletas vivas por proyecto.
- **Panel de gestión móvil (`/admin.html`):** alta, edición, reordenamiento, autocompletado desde GitHub y compresión automática de capturas directamente desde el celular.
- **Automatización MCP (`mcp/server.mjs`):** conector Model Context Protocol para actualizar, cambiar temas y sincronizar el catálogo mediante agentes de IA o comandos de voz.

## Estructura

```text
├── index.html       # Hub público interactivo
├── admin.html       # Panel móvil conectado a GitHub API
├── catalog.js       # Catálogo dinámico y tema activo
├── assets/          # Capturas y recursos visuales
└── mcp/             # Motor y servidor MCP (stdio)
```
