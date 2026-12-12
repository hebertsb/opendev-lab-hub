import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const GLOBAL_THEMES = [
  "aurora-pearl",
  "solar-citrus",
  "ocean-prism",
  "mint-studio",
  "berry-pop",
  "obsidian-neon",
];

export const CARD_PALETTES = {
  "cobalto-cian": {
    gradient: "linear-gradient(135deg, #2563EB 0%, #06B6D4 52%, #7C3AED 100%)",
    accent: "#2563EB",
    accentSoft: "rgba(37, 99, 235, 0.16)",
  },
  "esmeralda-lima": {
    gradient: "linear-gradient(135deg, #059669 0%, #10B981 55%, #84CC16 100%)",
    accent: "#059669",
    accentSoft: "rgba(5, 150, 105, 0.16)",
  },
  "coral-magenta": {
    gradient: "linear-gradient(135deg, #F43F5E 0%, #FB923C 52%, #D946EF 100%)",
    accent: "#F43F5E",
    accentSoft: "rgba(244, 63, 94, 0.16)",
  },
  "indigo-cielo": {
    gradient: "linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%)",
    accent: "#4F46E5",
    accentSoft: "rgba(79, 70, 229, 0.15)",
  },
  "naranja-rosa": {
    gradient: "linear-gradient(135deg, #EA580C 0%, #EC4899 100%)",
    accent: "#EA580C",
    accentSoft: "rgba(234, 88, 12, 0.15)",
  },
  "violeta-fucsia": {
    gradient: "linear-gradient(135deg, #7C3AED 0%, #EC4899 55%, #F59E0B 100%)",
    accent: "#7C3AED",
    accentSoft: "rgba(124, 58, 237, 0.16)",
  },
  "turquesa-neon": {
    gradient: "linear-gradient(135deg, #0D9488 0%, #06B6D4 50%, #34D399 100%)",
    accent: "#0D9488",
    accentSoft: "rgba(13, 148, 136, 0.16)",
  },
  "rubi-fuego": {
    gradient: "linear-gradient(135deg, #DC2626 0%, #F97316 58%, #FACC15 100%)",
    accent: "#DC2626",
    accentSoft: "rgba(220, 38, 38, 0.16)",
  },
  "oro-ambar": {
    gradient: "linear-gradient(135deg, #D97706 0%, #F59E0B 50%, #F43F5E 100%)",
    accent: "#D97706",
    accentSoft: "rgba(217, 119, 6, 0.16)",
  },
  "uva-electrica": {
    gradient: "linear-gradient(135deg, #6D28D9 0%, #A855F7 50%, #38BDF8 100%)",
    accent: "#6D28D9",
    accentSoft: "rgba(109, 40, 217, 0.16)",
  },
  "oceano-profundo": {
    gradient: "linear-gradient(135deg, #1D4ED8 0%, #0284C7 55%, #10B981 100%)",
    accent: "#1D4ED8",
    accentSoft: "rgba(29, 78, 216, 0.16)",
  },
  "aurora-boreal": {
    gradient: "linear-gradient(135deg, #10B981 0%, #06B6D4 50%, #8B5CF6 100%)",
    accent: "#0891B2",
    accentSoft: "rgba(8, 145, 178, 0.16)",
  },
};

export function slugify(str) {
  return (
    String(str || "proyecto")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "proyecto"
  );
}

export function pickPalette(themeKey, indexFallback = 0) {
  if (themeKey && CARD_PALETTES[themeKey]) return CARD_PALETTES[themeKey];
  const keys = Object.keys(CARD_PALETTES);
  return CARD_PALETTES[keys[indexFallback % keys.length]];
}

export function parseCatalogJs(raw) {
  const cleaned = String(raw || "")
    .replace(/^[\s\S]*?window\.HUB_CONFIG\s*=\s*/, "")
    .replace(/;\s*$/, "")
    .trim();
  return JSON.parse(cleaned);
}

export function serializeCatalogJs(obj) {
  return `window.HUB_CONFIG = ${JSON.stringify(obj, null, 2)};\n`;
}

export async function fetchGitHubRepoMeta(repoUrl) {
  const m = String(repoUrl || "").match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (!m) throw new Error("URL de GitHub inválida. Usa https://github.com/usuario/repositorio");
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, "");

  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "OpenDev-Lab-Hub-MCP/1.0",
    ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
  };

  const r = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (!r.ok) throw new Error(`GitHub devolvió HTTP ${r.status} para ${owner}/${repo}`);
  const info = await r.json();

  let latestRelease = null;
  try {
    const rel = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, { headers });
    if (rel.ok) latestRelease = await rel.json();
  } catch {
    // sin releases publicados
  }

  return { owner, repo, info, latestRelease };
}

// --- MODO LOCAL (archivo en disco + git commit/push) ---
export function readLocalCatalog(hubDir) {
  const file = path.join(hubDir, "catalog.js");
  return parseCatalogJs(fs.readFileSync(file, "utf8"));
}

export function writeLocalCatalog(hubDir, data) {
  const file = path.join(hubDir, "catalog.js");
  fs.writeFileSync(file, serializeCatalogJs(data), "utf8");
}

export function copyLocalImage(hubDir, slug, sourceImagePath) {
  if (!sourceImagePath || !fs.existsSync(sourceImagePath)) return null;
  const ext = (path.extname(sourceImagePath) || ".png").toLowerCase();
  const safeExt = [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".png";
  const destName = `${slug}-${Date.now().toString(36)}${safeExt}`;
  const assetsDir = path.join(hubDir, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.copyFileSync(sourceImagePath, path.join(assetsDir, destName));
  return `./assets/${destName}`;
}

export async function publishLocalGit(hubDir, commitMessage = "hub: actualiza catálogo OpenDev.lab") {
  const opts = { cwd: hubDir, windowsHide: true };
  if (!fs.existsSync(path.join(hubDir, ".git"))) {
    return {
      ok: true,
      pushed: false,
      note: "Catálogo guardado localmente. Inicializá Git y conectalo a GitHub + Vercel para auto-despliegue.",
    };
  }
  await execFileAsync("git", ["add", "-A"], opts);
  const { stdout: statusOut } = await execFileAsync("git", ["status", "--porcelain"], opts);
  if (!statusOut.trim()) {
    return { ok: true, pushed: false, note: "Sin cambios pendientes por commitear." };
  }
  await execFileAsync("git", ["commit", "-m", commitMessage], opts);
  const { stdout: hashOut } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], opts);
  const commitHash = hashOut.trim();

  const { stdout: remoteOut } = await execFileAsync("git", ["remote"], opts);
  if (!remoteOut.trim()) {
    return {
      ok: true,
      pushed: false,
      commitHash,
      note: `Commit local ${commitHash} listo. Falta configurar 'git remote add origin ...' para subirlo a GitHub.`,
    };
  }
  await execFileAsync("git", ["push"], opts);
  return {
    ok: true,
    pushed: true,
    commitHash,
    note: `Publicado en GitHub (${commitHash}). Vercel/Cloudflare desplegará en ~15 segundos.`,
  };
}

// --- MODO REMOTO (GitHub Contents API para despliegue serverless Vercel /api/mcp) ---
export async function readRemoteCatalog({ owner, repo, branch = "main", token }) {
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/contents/catalog.js?ref=${encodeURIComponent(branch)}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "OpenDev-Lab-Hub-MCP/1.0",
      },
    },
  );
  if (!res.ok) throw new Error(`No se pudo leer catalog.js remoto (${res.status})`);
  const json = await res.json();
  const decoded = Buffer.from(json.content, "base64").toString("utf8");
  return { sha: json.sha, data: parseCatalogJs(decoded) };
}

export async function writeRemoteCatalog({ owner, repo, branch = "main", token, sha, data, message }) {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/catalog.js`, {
    method: "PUT",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "OpenDev-Lab-Hub-MCP/1.0",
    },
    body: JSON.stringify({
      message: message || "mcp: actualiza catálogo OpenDev.lab",
      content: Buffer.from(serializeCatalogJs(data), "utf8").toString("base64"),
      sha,
      branch,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || `Error escribiendo catalog.js (${res.status})`);
  return body;
}

export const MCP_TOOLS_DEFINITION = [
  {
    name: "listar_proyectos",
    description:
      "Lista todos los proyectos propios y herramientas de videos actualmente publicados en la web OpenDev.lab junto con el tema global activo.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "agregar_proyecto_desde_github",
    description:
      "Autocompleta y agrega un repositorio de GitHub (propio o de otro creador) al catálogo de OpenDev.lab, con tema de color vivo, captura opcional y publicación automática.",
    inputSchema: {
      type: "object",
      properties: {
        repo_url: { type: "string", description: "URL completa del repo de GitHub (ej. https://github.com/hebertsb/glass-island)" },
        origin: { type: "string", enum: ["own", "community"], description: "'own' para proyectos propios, 'community' para herramientas de videos" },
        category: { type: "string", enum: ["windows", "ia"], description: "Categoría del proyecto" },
        color_theme: { type: "string", enum: Object.keys(CARD_PALETTES), description: "Paleta de color viva para la tarjeta y la esfera 3D" },
        tagline: { type: "string", description: "Frase corta opcional en español para la Esfera 3D" },
        description: { type: "string", description: "Descripción opcional en español" },
        image_path: { type: "string", description: "Ruta local opcional de una captura PNG/JPG para copiar a assets/" },
        publish: { type: "boolean", description: "Si es true, hace commit y push automático para actualizar la web desplegada" },
      },
      required: ["repo_url"],
    },
  },
  {
    name: "agregar_proyecto_manual",
    description:
      "Agrega cualquier herramienta, software o recurso al catálogo de OpenDev.lab sin depender de GitHub, y lo publica automáticamente si se solicita.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nombre de la app o herramienta" },
        url: { type: "string", description: "Link principal de descarga o sitio oficial" },
        tagline: { type: "string", description: "Frase corta de 1 línea" },
        description: { type: "string", description: "Descripción completa" },
        badge: { type: "string", description: "Etiqueta o versión (ej. v1.0.0, Gratis, Radar)" },
        origin: { type: "string", enum: ["own", "community"] },
        category: { type: "string", enum: ["windows", "ia"] },
        highlights: { type: "array", items: { type: "string" } },
        color_theme: { type: "string", enum: Object.keys(CARD_PALETTES) },
        image_path: { type: "string" },
        publish: { type: "boolean" },
      },
      required: ["name", "url", "tagline"],
    },
  },
  {
    name: "editar_o_eliminar_proyecto",
    description:
      "Actualiza datos, cambia color, mueve al inicio o elimina un proyecto existente del catálogo por su id o nombre.",
    inputSchema: {
      type: "object",
      properties: {
        id_or_name: { type: "string", description: "ID o nombre del proyecto a modificar" },
        action: { type: "string", enum: ["update", "delete", "move_to_top"] },
        badge: { type: "string" },
        tagline: { type: "string" },
        description: { type: "string" },
        color_theme: { type: "string", enum: Object.keys(CARD_PALETTES) },
        primary_url: { type: "string" },
        publish: { type: "boolean" },
      },
      required: ["id_or_name", "action"],
    },
  },
  {
    name: "cambiar_tema_web",
    description:
      "Cambia el tema cromático global de toda la web OpenDev.lab (aurora-pearl, solar-citrus, ocean-prism, mint-studio, berry-pop, obsidian-neon).",
    inputSchema: {
      type: "object",
      properties: {
        theme: { type: "string", enum: GLOBAL_THEMES },
        publish: { type: "boolean" },
      },
      required: ["theme"],
    },
  },
  {
    name: "publicar_web",
    description:
      "Hace commit y push inmediato de los cambios del catálogo OpenDev.lab hacia GitHub para que Vercel/Cloudflare Pages despliegue la web en vivo.",
    inputSchema: {
      type: "object",
      properties: {
        commit_message: { type: "string" },
      },
    },
  },
];

export function serializePortfolioFeaturedJs(ownProjects) {
  const mapped = ownProjects.map((p) => ({
    id: p.id,
    name: p.name,
    badge: p.badge || "Open Source",
    category: p.category || "windows",
    tagline: p.tagline || "",
    description: p.description || "",
    highlights: p.highlights || [],
    accent: p.accent || "#2563EB",
    primaryUrl: p.primaryAction?.url || "",
    primaryLabel: p.primaryAction?.label || "Ver proyecto",
    repoUrl: p.secondaryAction?.url || p.primaryAction?.url || "",
  }));
  return `window.FEATURED_PORTFOLIO_PROJECTS = ${JSON.stringify(mapped, null, 2)};\n`;
}

export async function syncLocalPortfolio(portfolioDir, allProjects, shouldPublish, commitMsg) {
  if (!portfolioDir || !fs.existsSync(portfolioDir)) {
    return { synced: false, note: "Carpeta de portafolio no configurada." };
  }
  const ownProjects = (allProjects || []).filter((p) => p.origin === "own");
  const featuredPath = path.join(portfolioDir, "featured_projects.js");
  fs.writeFileSync(featuredPath, serializePortfolioFeaturedJs(ownProjects), "utf8");

  if (!shouldPublish || !fs.existsSync(path.join(portfolioDir, ".git"))) {
    return { synced: true, pushed: false, count: ownProjects.length, note: "featured_projects.js actualizado localmente en tu portafolio." };
  }

  const opts = { cwd: portfolioDir, windowsHide: true };
  // SOLO agrega featured_projects.js para no tocar nunca PDFs/videos privados sin seguimiento
  await execFileAsync("git", ["add", "featured_projects.js"], opts);
  const { stdout: st } = await execFileAsync("git", ["diff", "--cached", "--name-only"], opts);
  if (!st.trim()) {
    return { synced: true, pushed: false, count: ownProjects.length, note: "Portafolio ya estaba al día." };
  }
  await execFileAsync("git", ["commit", "-m", commitMsg || "portfolio(mcp): sincroniza proyectos propios"], opts);
  await execFileAsync("git", ["push"], opts);
  return {
    synced: true,
    pushed: true,
    count: ownProjects.length,
    note: `Portafolio hebertsb.github.io actualizado y publicado (${ownProjects.length} proyectos propios).`,
  };
}

export async function syncRemotePortfolio({ owner, portfolioRepo, branch = "main", token }, allProjects, commitMsg) {
  if (!portfolioRepo || !token) return { synced: false };
  const ownProjects = (allProjects || []).filter((p) => p.origin === "own");
  const url = `https://api.github.com/repos/${owner}/${portfolioRepo}/contents/featured_projects.js`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "OpenDev-Lab-Hub-MCP/1.0",
  };
  let sha = undefined;
  const check = await fetch(`${url}?ref=${encodeURIComponent(branch)}`, { headers });
  if (check.ok) {
    const existing = await check.json();
    sha = existing.sha;
  }
  const putRes = await fetch(url, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: commitMsg || "portfolio(mcp): sincroniza proyectos propios",
      content: Buffer.from(serializePortfolioFeaturedJs(ownProjects), "utf8").toString("base64"),
      ...(sha ? { sha } : {}),
      branch,
    }),
  });
  if (!putRes.ok) {
    const b = await putRes.json().catch(() => ({}));
    return { synced: false, error: b.message || `HTTP ${putRes.status}` };
  }
  return { synced: true, pushed: true, count: ownProjects.length, note: `Portafolio ${portfolioRepo} actualizado vía GitHub API.` };
}

export async function runHubTool(toolName, args = {}, env = {}) {
  const mode = env.mode || "local"; // "local" | "remote"
  const hubDir = env.hubDir;
  const portfolioDir =
    env.portfolioDir ||
    process.env.OPENDEV_PORTFOLIO_DIR ||
    (hubDir ? path.resolve(hubDir, "..", "portafolio_Hebert") : null);

  const loadState = async () => {
    if (mode === "remote") {
      return await readRemoteCatalog(env.remote);
    }
    return { sha: null, data: readLocalCatalog(hubDir) };
  };

  const saveState = async (state, commitMsg, shouldPublish, syncPortfolio = true) => {
    if (mode === "remote") {
      await writeRemoteCatalog({
        ...env.remote,
        sha: state.sha,
        data: state.data,
        message: commitMsg,
      });
      const portfolio = syncPortfolio
        ? await syncRemotePortfolio(
            {
              owner: env.remote.owner,
              portfolioRepo: env.remote.portfolioRepo || process.env.PORTFOLIO_REPO || `${env.remote.owner}.github.io`,
              branch: env.remote.portfolioBranch || "main",
              token: env.remote.token,
            },
            state.data.projects,
            commitMsg,
          )
        : { synced: false };
      return {
        ok: true,
        pushed: true,
        portfolio,
        note: "Commit directo en GitHub API (OpenDev.lab + Portafolio). Despliegue automático en curso (~15s).",
      };
    }
    writeLocalCatalog(hubDir, state.data);
    const portfolio = syncPortfolio
      ? await syncLocalPortfolio(portfolioDir, state.data.projects, Boolean(shouldPublish), commitMsg)
      : { synced: false };
    if (shouldPublish) {
      const hubPub = await publishLocalGit(hubDir, commitMsg);
      return { ...hubPub, portfolio };
    }
    return {
      ok: true,
      pushed: false,
      portfolio,
      note: "Guardado en catalog.js y sincronizado con portafolio local (usa publicar_web o publish:true para subir ambos).",
    };
  };

  if (toolName === "listar_proyectos") {
    const { data } = await loadState();
    return {
      ok: true,
      theme: data.theme || "aurora-pearl",
      total: data.projects.length,
      projects: data.projects.map((p, idx) => ({
        posicion: idx + 1,
        id: p.id,
        name: p.name,
        origin: p.origin,
        category: p.category,
        badge: p.badge,
        url: p.primaryAction?.url || "",
      })),
    };
  }

  if (toolName === "agregar_proyecto_desde_github") {
    const state = await loadState();
    const { owner, repo, info, latestRelease } = await fetchGitHubRepoMeta(args.repo_url);
    const defaultOwnOwner = (env.remote?.owner || process.env.GITHUB_OWNER || "hebertsb").toLowerCase();
    const origin = args.origin || (owner.toLowerCase() === defaultOwnOwner ? "own" : "community");
    const category = args.category || "windows";
    const pal = pickPalette(args.color_theme, state.data.projects.length);
    const niceName = info.name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const slug = slugify(info.name);
    const imageRel = mode === "local" ? copyLocalImage(hubDir, slug, args.image_path) : null;

    const topics = (info.topics || []).slice(0, 4);
    if (info.language && !topics.includes(info.language)) topics.unshift(info.language);

    const project = {
      id: slug,
      origin,
      category,
      name: niceName,
      badge: latestRelease?.tag_name || (origin === "own" ? "Open Source" : "Radar"),
      tagline: args.tagline || (info.description || `Proyecto Open Source ${niceName}`).slice(0, 100),
      description: args.description || info.description || `Repositorio Open Source (${owner}/${repo}).`,
      highlights: topics.length ? topics : ["Open Source", "GitHub"],
      image: imageRel,
      ...(imageRel ? {} : { posterCode: (info.language || "OPEN SOURCE").toUpperCase() }),
      gradient: pal.gradient,
      accent: pal.accent,
      accentSoft: pal.accentSoft,
      primaryAction: latestRelease?.html_url
        ? { label: `Descargar ${latestRelease.tag_name}`, url: latestRelease.html_url }
        : { label: origin === "own" ? "Abrir en GitHub" : "Ir al repo oficial", url: info.html_url },
      ...(latestRelease?.html_url
        ? { secondaryAction: { label: "Ver repositorio", url: info.html_url } }
        : {}),
    };

    const existingIdx = state.data.projects.findIndex((p) => p.id === slug);
    if (existingIdx >= 0) {
      state.data.projects[existingIdx] = { ...state.data.projects[existingIdx], ...project };
    } else {
      state.data.projects.unshift(project);
    }

    const pub = await saveState(state, `hub(mcp): agrega ${niceName}`, Boolean(args.publish));
    return { ok: true, project: { id: slug, name: niceName, badge: project.badge, origin }, deploy: pub };
  }

  if (toolName === "agregar_proyecto_manual") {
    const state = await loadState();
    const slug = slugify(args.name);
    const pal = pickPalette(args.color_theme, state.data.projects.length);
    const imageRel = mode === "local" ? copyLocalImage(hubDir, slug, args.image_path) : null;

    const project = {
      id: slug,
      origin: args.origin || "community",
      category: args.category || "windows",
      name: args.name,
      badge: args.badge || "Radar",
      tagline: args.tagline,
      description: args.description || args.tagline,
      highlights: Array.isArray(args.highlights) && args.highlights.length ? args.highlights : ["Open Source"],
      image: imageRel,
      ...(imageRel ? {} : { posterCode: (args.badge || "TOOL").toUpperCase() }),
      gradient: pal.gradient,
      accent: pal.accent,
      accentSoft: pal.accentSoft,
      primaryAction: { label: "Abrir proyecto", url: args.url },
    };

    const existingIdx = state.data.projects.findIndex((p) => p.id === slug);
    if (existingIdx >= 0) state.data.projects[existingIdx] = { ...state.data.projects[existingIdx], ...project };
    else state.data.projects.unshift(project);

    const pub = await saveState(state, `hub(mcp): agrega ${args.name}`, Boolean(args.publish));
    return { ok: true, project: { id: slug, name: args.name }, deploy: pub };
  }

  if (toolName === "editar_o_eliminar_proyecto") {
    const state = await loadState();
    const q = String(args.id_or_name || "").toLowerCase().trim();
    const idx = state.data.projects.findIndex(
      (p) => p.id.toLowerCase() === q || p.name.toLowerCase() === q || p.name.toLowerCase().includes(q),
    );
    if (idx < 0) return { ok: false, error: `No se encontró el proyecto "${args.id_or_name}".` };

    const target = state.data.projects[idx];
    if (args.action === "delete") {
      state.data.projects.splice(idx, 1);
    } else if (args.action === "move_to_top") {
      state.data.projects.splice(idx, 1);
      state.data.projects.unshift(target);
    } else {
      if (args.badge) target.badge = args.badge;
      if (args.tagline) target.tagline = args.tagline;
      if (args.description) target.description = args.description;
      if (args.primary_url && target.primaryAction) target.primaryAction.url = args.primary_url;
      if (args.color_theme && CARD_PALETTES[args.color_theme]) {
        const pal = CARD_PALETTES[args.color_theme];
        target.gradient = pal.gradient;
        target.accent = pal.accent;
        target.accentSoft = pal.accentSoft;
      }
    }

    const pub = await saveState(state, `hub(mcp): ${args.action} ${target.name}`, Boolean(args.publish));
    return { ok: true, action: args.action, target: target.name, deploy: pub };
  }

  if (toolName === "cambiar_tema_web") {
    if (!GLOBAL_THEMES.includes(args.theme)) {
      return { ok: false, error: `Tema inválido. Opciones: ${GLOBAL_THEMES.join(", ")}` };
    }
    const state = await loadState();
    state.data.theme = args.theme;
    const pub = await saveState(state, `hub(mcp): cambia tema a ${args.theme}`, Boolean(args.publish));
    return { ok: true, theme: args.theme, deploy: pub };
  }

  if (toolName === "publicar_web") {
    if (mode === "remote") {
      return { ok: true, pushed: true, note: "En modo remoto cada cambio ya se publica automáticamente vía GitHub API." };
    }
    const { data } = await loadState();
    const msg = args.commit_message || "hub(mcp): publica actualización OpenDev.lab";
    const hubPub = await publishLocalGit(hubDir, msg);
    const portfolio = await syncLocalPortfolio(portfolioDir, data.projects, true, msg);
    return { ...hubPub, portfolio };
  }

  throw new Error(`Herramienta MCP desconocida: ${toolName}`);
}
