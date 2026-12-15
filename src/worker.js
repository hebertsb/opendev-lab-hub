/**
 * Cloudflare Worker oficial de OpenDev.lab Hub.
 * - Sirve los archivos estáticos vía env.ASSETS
 * - Autenticación formal con Usuario/Contraseña (PBKDF2-SHA256), sesión HttpOnly HMAC-SHA256,
 *   2FA TOTP (Google Authenticator / Authy), recuperación de contraseña por 2FA,
 *   inicio de sesión con Google OAuth 2.0 y perfil de administrador.
 * - Persiste cambios de perfil/contraseña/2FA en Cloudflare KV (binding opcional AUTH_KV)
 *   y sincroniza proyectos + capturas con GitHub (opendev-lab-hub + portafolio hebertsb.github.io).
 * - Expone /api/mcp (JSON-RPC 2.0 remoto) para Antigravity, Claude Code o GlassIsland.
 */

const COOKIE_NAME = "opendev_session";
const KV_AUTH_KEY = "admin_auth_v1";
const KV_ANALYTICS_KEY = "site_analytics_v1";

const COUNTRY_NAMES = {
  BO: "Bolivia",
  MX: "México",
  AR: "Argentina",
  CO: "Colombia",
  PE: "Perú",
  CL: "Chile",
  ES: "España",
  US: "Estados Unidos",
  EC: "Ecuador",
  PY: "Paraguay",
  UY: "Uruguay",
  VE: "Venezuela",
  BR: "Brasil",
  GT: "Guatemala",
  CR: "Costa Rica",
  DO: "Rep. Dominicana",
  PA: "Panamá",
  HN: "Honduras",
  SV: "El Salvador",
  NI: "Nicaragua",
};

function createEmptyAnalytics() {
  return {
    totalVisits: 0,
    totalProjectClicks: 0,
    daily: {},
    projects: {},
    countries: {},
    updatedAt: new Date().toISOString(),
  };
}

function getDayKey(daysAgo = 0) {
  // Ajuste UTC-4 (hora Bolivia) para que "hoy" coincida con tu día real
  const d = new Date(Date.now() - 4 * 3600 * 1000 - daysAgo * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function isLikelyBot(ua) {
  const s = String(ua || "").toLowerCase();
  if (!s) return true;
  return /bot|crawler|spider|slurp|curl|wget|headless|lighthouse|pingdom|uptime|facebookexternalhit|whatsapp|telegrambot|discordbot|preview/.test(s);
}

async function loadAnalytics(env) {
  if (env.AUTH_KV) {
    const raw = await env.AUTH_KV.get(KV_ANALYTICS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return {
          totalVisits: Number(parsed.totalVisits || 0),
          totalProjectClicks: Number(parsed.totalProjectClicks || 0),
          daily: parsed.daily && typeof parsed.daily === "object" ? parsed.daily : {},
          projects: parsed.projects && typeof parsed.projects === "object" ? parsed.projects : {},
          countries: parsed.countries && typeof parsed.countries === "object" ? parsed.countries : {},
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      } catch {
        // fallback vacío si KV corrupto
      }
    }
  }
  return createEmptyAnalytics();
}

async function saveAnalytics(env, stats) {
  // Mantener solo los últimos 45 días en daily para no crecer indefinidamente
  const keys = Object.keys(stats.daily || {}).sort();
  if (keys.length > 45) {
    for (const oldKey of keys.slice(0, keys.length - 45)) {
      delete stats.daily[oldKey];
    }
  }
  stats.updatedAt = new Date().toISOString();
  if (env.AUTH_KV) {
    await env.AUTH_KV.put(KV_ANALYTICS_KEY, JSON.stringify(stats));
  }
}

function buildPublicAnalytics(stats) {
  const today = getDayKey(0);
  const projOut = {};
  for (const [id, info] of Object.entries(stats.projects || {})) {
    projOut[id] = {
      views: Number(info?.views || 0),
      clicks: Number(info?.clicks || 0),
    };
  }
  return {
    ok: true,
    totalVisits: Number(stats.totalVisits || 0),
    todayVisits: Number(stats.daily?.[today]?.visits || 0),
    totalProjectClicks: Number(stats.totalProjectClicks || 0),
    projects: projOut,
  };
}

function buildAdminAnalytics(stats) {
  const today = getDayKey(0);
  const last7Days = [];
  let last7Total = 0;
  let last7Clicks = 0;
  const dayNames = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

  for (let i = 6; i >= 0; i--) {
    const key = getDayKey(i);
    const entry = stats.daily?.[key] || { visits: 0, clicks: 0 };
    const dt = new Date(`${key}T12:00:00Z`);
    const v = Number(entry.visits || 0);
    const c = Number(entry.clicks || 0);
    last7Total += v;
    last7Clicks += c;
    last7Days.push({
      date: key,
      label: i === 0 ? "Hoy" : `${dayNames[dt.getUTCDay()]} ${key.slice(8, 10)}`,
      visits: v,
      clicks: c,
    });
  }

  const topProjects = Object.entries(stats.projects || {})
    .map(([id, info]) => ({
      id,
      name: info?.name || id,
      views: Number(info?.views || 0),
      clicks: Number(info?.clicks || 0),
    }))
    .sort((a, b) => b.clicks * 2 + b.views - (a.clicks * 2 + a.views))
    .slice(0, 15);

  const totalCountryHits = Object.values(stats.countries || {}).reduce((s, n) => s + Number(n || 0), 0) || 1;
  const topCountries = Object.entries(stats.countries || {})
    .map(([code, count]) => ({
      code,
      name: COUNTRY_NAMES[code] || (code === "XX" ? "Otros / Local" : code),
      visits: Number(count || 0),
      pct: Math.round((Number(count || 0) / totalCountryHits) * 100),
    }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 10);

  return {
    ok: true,
    hasKv: Boolean(true),
    totalVisits: Number(stats.totalVisits || 0),
    todayVisits: Number(stats.daily?.[today]?.visits || 0),
    last7DaysTotal: last7Total,
    last7DaysClicks: last7Clicks,
    totalProjectClicks: Number(stats.totalProjectClicks || 0),
    last7Days,
    topProjects,
    topCountries,
    updatedAt: stats.updatedAt,
  };
}

const GLOBAL_THEMES = [
  "aurora-pearl",
  "solar-citrus",
  "ocean-prism",
  "mint-studio",
  "berry-pop",
  "obsidian-neon",
];

// --- UTILIDADES CRIPTOGRÁFICAS (WEB CRYPTO NATIVO, CERO DEPENDENCIAS) ---
const te = new TextEncoder();
const td = new TextDecoder();

function toHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function b64urlEncode(bytes) {
  let bin = "";
  new Uint8Array(bytes).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashPassword(password, saltHex) {
  const salt = saltHex || toHex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: te.encode(salt), iterations: 100000, hash: "SHA-256" },
    key,
    256,
  );
  return { salt, hash: toHex(bits) };
}

async function verifyPassword(password, salt, expectedHash) {
  const { hash } = await hashPassword(password, salt);
  return timingSafeEqual(hash, expectedHash);
}

// --- TOTP RFC 6238 (GOOGLE AUTHENTICATOR / AUTHY) ---
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function generateBase32Secret(len = 20) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += BASE32_ALPHABET[bytes[i] % 32];
  }
  return out;
}

function base32Decode(str) {
  const clean = String(str || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function computeTotpCode(secretBase32, counter) {
  const keyBytes = base32Decode(secretBase32);
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
  const offset = sig[sig.length - 1] & 0x0f;
  const binCode =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(binCode % 1000000).padStart(6, "0");
}

async function verifyTotp(secretBase32, code) {
  const clean = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean) || !secretBase32) return false;
  const step = Math.floor(Date.now() / 30000);
  for (const delta of [-1, 0, 1]) {
    const expected = await computeTotpCode(secretBase32, step + delta);
    if (timingSafeEqual(clean, expected)) return true;
  }
  return false;
}

// --- SESIONES FIRMADAS HMAC-SHA256 (HTTPONLY COOKIE) ---
async function getSessionSecret(env) {
  return env.SESSION_SECRET || env.ADMIN_PASS || env.GITHUB_TOKEN || "opendev-lab-default-ephemeral-secret";
}

async function signSession(payload, env) {
  const secret = await getSessionSecret(env);
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = b64urlEncode(te.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", key, te.encode(body));
  return `${body}.${b64urlEncode(sig)}`;
}

async function verifySession(cookieHeader, env) {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return null;
  const parts = match[1].split(".");
  if (parts.length !== 2) return null;
  const [body, sigB64] = parts;
  const secret = await getSessionSecret(env);
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expectedSig = b64urlEncode(await crypto.subtle.sign("HMAC", key, te.encode(body)));
  if (!timingSafeEqual(sigB64, expectedSig)) return null;
  try {
    const data = JSON.parse(td.decode(b64urlDecode(body)));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function makeCookieHeader(token, maxAgeSec = 60 * 60 * 24 * 7) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
}

function clearCookieHeader() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

// --- ESTADO DE AUTH (KV OPCIONAL CON RESPALDO EN CLOUDFLARE SECRETS) ---
async function loadAuthState(env) {
  const envUser = (env.ADMIN_USER || "admin").trim();
  const envPass = (env.ADMIN_PASS || "").trim();
  const envTotp = (env.ADMIN_TOTP_SECRET || "").trim();
  const envGoogleEmail = (env.ADMIN_GOOGLE_EMAIL || "").trim().toLowerCase();

  let kvData = null;
  if (env.AUTH_KV) {
    try {
      const raw = await env.AUTH_KV.get(KV_AUTH_KEY);
      if (raw) kvData = JSON.parse(raw);
    } catch {
      kvData = null;
    }
  }

  return {
    hasKv: Boolean(env.AUTH_KV),
    configured: Boolean(kvData?.passwordHash || envPass || envGoogleEmail),
    username: kvData?.username || envUser,
    passwordHash: kvData?.passwordHash || null,
    passwordSalt: kvData?.passwordSalt || null,
    fallbackPlainPass: envPass || null,
    totpEnabled: Boolean(kvData?.totpEnabled || envTotp),
    totpSecret: kvData?.totpSecret || envTotp || null,
    pendingTotpSecret: kvData?.pendingTotpSecret || null,
    googleEmail: (kvData?.googleEmail || envGoogleEmail || "").toLowerCase(),
    googleReady: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    profile: {
      displayName: kvData?.profile?.displayName || "Admin OpenDev.lab",
      role: kvData?.profile?.role || "Fundador · Open Source Lab",
      email: kvData?.profile?.email || envGoogleEmail || "",
      avatarText: kvData?.profile?.avatarText || "OD",
    },
    updatedAt: kvData?.updatedAt || null,
  };
}

async function saveAuthState(env, state) {
  if (!env.AUTH_KV) {
    throw new Error(
      "Para guardar cambios de contraseña, 2FA y perfil desde la web, vinculá un Cloudflare KV gratis llamado AUTH_KV en Settings → Bindings.",
    );
  }
  const toStore = {
    username: state.username,
    passwordHash: state.passwordHash,
    passwordSalt: state.passwordSalt,
    totpEnabled: state.totpEnabled,
    totpSecret: state.totpSecret,
    pendingTotpSecret: state.pendingTotpSecret,
    googleEmail: state.googleEmail,
    profile: state.profile,
    updatedAt: new Date().toISOString(),
  };
  await env.AUTH_KV.put(KV_AUTH_KEY, JSON.stringify(toStore));
}

async function checkAdminCredentials(state, username, password) {
  if (!timingSafeEqual(username.trim().toLowerCase(), state.username.toLowerCase())) {
    return false;
  }
  if (state.passwordHash && state.passwordSalt) {
    return await verifyPassword(password, state.passwordSalt, state.passwordHash);
  }
  if (state.fallbackPlainPass) {
    return timingSafeEqual(password, state.fallbackPlainPass);
  }
  return false;
}

// --- GITHUB SYNC (OPENDEV-LAB-HUB + PORTAFOLIO HEBERTSB.GITHUB.IO) ---
function parseCatalogJs(raw) {
  const cleaned = String(raw || "")
    .replace(/^[\s\S]*?window\.HUB_CONFIG\s*=\s*/, "")
    .replace(/;\s*$/, "")
    .trim();
  return JSON.parse(cleaned);
}

function serializeCatalogJs(obj) {
  return `window.HUB_CONFIG = ${JSON.stringify(obj, null, 2)};\n`;
}

function serializePortfolioFeaturedJs(ownProjects) {
  const mapped = (ownProjects || []).map((p) => ({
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

function utf8ToB64(str) {
  const bytes = te.encode(str);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

function b64ToUtf8(b64) {
  const bin = atob(String(b64 || "").replace(/\s+/g, ""));
  return td.decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

async function ghApi(env, path, opts = {}) {
  const token = (env.GITHUB_TOKEN || "").trim();
  if (!token) throw new Error("Falta configurar GITHUB_TOKEN en Cloudflare Settings → Variables & Secrets.");
  const res = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "OpenDev-Lab-Cloudflare-Worker/1.0",
      ...(opts.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || `GitHub HTTP ${res.status}`);
  return body;
}

async function readCatalogFromGitHub(env) {
  const owner = env.GITHUB_OWNER || "hebertsb";
  const repo = env.GITHUB_REPO || "opendev-lab-hub";
  const branch = env.GITHUB_BRANCH || "main";
  const file = await ghApi(env, `/repos/${owner}/${repo}/contents/catalog.js?ref=${encodeURIComponent(branch)}`);
  return { sha: file.sha, data: parseCatalogJs(b64ToUtf8(file.content)) };
}

async function writeCatalogAndPortfolio(env, data, commitMsg) {
  const owner = env.GITHUB_OWNER || "hebertsb";
  const repo = env.GITHUB_REPO || "opendev-lab-hub";
  const branch = env.GITHUB_BRANCH || "main";
  const latest = await ghApi(env, `/repos/${owner}/${repo}/contents/catalog.js?ref=${encodeURIComponent(branch)}`);
  await ghApi(env, `/repos/${owner}/${repo}/contents/catalog.js`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: commitMsg || "hub(admin): actualiza catálogo OpenDev.lab",
      content: utf8ToB64(serializeCatalogJs(data)),
      sha: latest.sha,
      branch,
    }),
  });

  // Sincronización automática del portafolio personal (solo proyectos origin: "own")
  let portfolioSync = { synced: false };
  const portfolioRepo = (env.PORTFOLIO_REPO || `${owner}.github.io`).trim();
  try {
    const ownProjects = (data.projects || []).filter((p) => p.origin === "own");
    const pUrl = `/repos/${owner}/${portfolioRepo}/contents/featured_projects.js`;
    let pSha;
    try {
      const existing = await ghApi(env, `${pUrl}?ref=main`);
      pSha = existing.sha;
    } catch {
      pSha = undefined;
    }
    await ghApi(env, pUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "portfolio(sync): actualiza proyectos propios desde OpenDev.lab",
        content: utf8ToB64(serializePortfolioFeaturedJs(ownProjects)),
        ...(pSha ? { sha: pSha } : {}),
        branch: "main",
      }),
    });
    portfolioSync = { synced: true, count: ownProjects.length };
  } catch (err) {
    portfolioSync = { synced: false, note: err.message };
  }

  return { ok: true, portfolioSync };
}

// --- RESPUESTA JSON HELPER ---
function jsonRes(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

// --- ROUTER PRINCIPAL DEL CLOUDFLARE WORKER ---
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1) ENDPOINTS DE API (/api/*)
    if (url.pathname.startsWith("/api/")) {
      try {
        // --- ESTADO PÚBLICO DE AUTH (para saber si hay sesión y si Google/2FA están listos) ---
        if (url.pathname === "/api/auth/me" && request.method === "GET") {
          const state = await loadAuthState(env);
          const sess = await verifySession(request.headers.get("Cookie"), env);
          return jsonRes({
            authenticated: Boolean(sess),
            configured: state.configured,
            hasKv: state.hasKv,
            googleReady: state.googleReady,
            totpEnabled: state.totpEnabled,
            githubReady: Boolean(env.GITHUB_TOKEN),
            ...(sess
              ? {
                  user: {
                    username: state.username,
                    ...state.profile,
                    totpEnabled: state.totpEnabled,
                    googleEmail: state.googleEmail,
                  },
                }
              : {}),
          });
        }

        // --- LOGIN CON USUARIO + CONTRASEÑA (+ 2FA SI ESTÁ ACTIVADO) ---
        if (url.pathname === "/api/auth/login" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const username = String(body.username || "").trim();
          const password = String(body.password || "");
          const totpCode = String(body.totpCode || "").trim();

          const state = await loadAuthState(env);
          if (!state.configured) {
            return jsonRes(
              { ok: false, error: "Configurá ADMIN_USER y ADMIN_PASS en Cloudflare Settings → Variables & Secrets." },
              503,
            );
          }

          const validPass = await checkAdminCredentials(state, username, password);
          if (!validPass) {
            return jsonRes({ ok: false, error: "Usuario o contraseña incorrectos." }, 401);
          }

          if (state.totpEnabled) {
            if (!totpCode) {
              return jsonRes({ ok: false, requireTotp: true, error: "Ingresá el código de 6 dígitos de tu autenticador 2FA." }, 200);
            }
            const validTotp = await verifyTotp(state.totpSecret, totpCode);
            if (!validTotp) {
              return jsonRes({ ok: false, requireTotp: true, error: "Código 2FA inválido o expirado." }, 401);
            }
          }

          const token = await signSession(
            { sub: state.username, method: "password", exp: Date.now() + 1000 * 60 * 60 * 24 * 7 },
            env,
          );
          return jsonRes(
            {
              ok: true,
              user: { username: state.username, ...state.profile, totpEnabled: state.totpEnabled, googleEmail: state.googleEmail },
            },
            200,
            { "Set-Cookie": makeCookieHeader(token) },
          );
        }

        // --- LOGOUT ---
        if (url.pathname === "/api/auth/logout" && request.method === "POST") {
          return jsonRes({ ok: true }, 200, { "Set-Cookie": clearCookieHeader() });
        }

        // --- RECUPERAR CONTRASEÑA CON AUTENTICADOR 2FA ---
        if (url.pathname === "/api/auth/recover" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const username = String(body.username || "").trim();
          const totpCode = String(body.totpCode || "").trim();
          const newPassword = String(body.newPassword || "");

          if (newPassword.length < 8) {
            return jsonRes({ ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." }, 400);
          }
          const state = await loadAuthState(env);
          if (!state.totpEnabled || !state.totpSecret) {
            return jsonRes(
              { ok: false, error: "El autenticador 2FA aún no está activado en esta cuenta." },
              400,
            );
          }
          if (!timingSafeEqual(username.toLowerCase(), state.username.toLowerCase())) {
            return jsonRes({ ok: false, error: "Usuario no reconocido." }, 401);
          }
          const okTotp = await verifyTotp(state.totpSecret, totpCode);
          if (!okTotp) {
            return jsonRes({ ok: false, error: "Código 2FA incorrecto. Revisá tu app Authenticator." }, 401);
          }

          const { salt, hash } = await hashPassword(newPassword);
          state.passwordSalt = salt;
          state.passwordHash = hash;
          await saveAuthState(env, state);
          return jsonRes({ ok: true, message: "Contraseña restablecida con éxito. Ya podés iniciar sesión." });
        }

        // --- GOOGLE OAUTH 2.0 (INICIO + CALLBACK) ---
        if (url.pathname === "/api/auth/google" && request.method === "GET") {
          if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
            return Response.redirect(`${url.origin}/admin.html?auth_err=google_not_configured`, 302);
          }
          const redirectUri = `${url.origin}/api/auth/google/callback`;
          const oauthState = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)));
          const gUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
          gUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
          gUrl.searchParams.set("redirect_uri", redirectUri);
          gUrl.searchParams.set("response_type", "code");
          gUrl.searchParams.set("scope", "openid email profile");
          gUrl.searchParams.set("state", oauthState);
          gUrl.searchParams.set("prompt", "select_account");
          return new Response(null, {
            status: 302,
            headers: {
              Location: gUrl.toString(),
              "Set-Cookie": `opendev_gstate=${oauthState}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=300`,
            },
          });
        }

        if (url.pathname === "/api/auth/google/callback" && request.method === "GET") {
          const code = url.searchParams.get("code");
          const returnedState = url.searchParams.get("state");
          const cookieHeader = request.headers.get("Cookie") || "";
          const stateMatch = cookieHeader.match(/(?:^|;\s*)opendev_gstate=([^;]+)/);
          if (!code || !stateMatch || !timingSafeEqual(stateMatch[1], returnedState || "")) {
            return Response.redirect(`${url.origin}/admin.html?auth_err=google_state_invalid`, 302);
          }

          const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              code,
              client_id: env.GOOGLE_CLIENT_ID,
              client_secret: env.GOOGLE_CLIENT_SECRET,
              redirect_uri: `${url.origin}/api/auth/google/callback`,
              grant_type: "authorization_code",
            }),
          });
          const tok = await tokenRes.json().catch(() => ({}));
          if (!tokenRes.ok || !tok.access_token) {
            return Response.redirect(`${url.origin}/admin.html?auth_err=google_token_failed`, 302);
          }

          const uRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
            headers: { Authorization: `Bearer ${tok.access_token}` },
          });
          const gUser = await uRes.json().catch(() => ({}));
          const authState = await loadAuthState(env);
          const allowedEmail = authState.googleEmail;
          if (!gUser.email || !gUser.email_verified || !allowedEmail || gUser.email.toLowerCase() !== allowedEmail) {
            return Response.redirect(`${url.origin}/admin.html?auth_err=google_email_denied`, 302);
          }

          const sessTok = await signSession(
            { sub: authState.username, method: "google", email: gUser.email, exp: Date.now() + 1000 * 60 * 60 * 24 * 7 },
            env,
          );
          return new Response(null, {
            status: 302,
            headers: {
              Location: `${url.origin}/admin.html`,
              "Set-Cookie": makeCookieHeader(sessTok),
            },
          });
        }

        // --- ANALÍTICA NATIVA PRIVADA (CONTADOR PÚBLICO + TRACKEO PROYECTOS/PAÍSES) ---
        if (url.pathname === "/api/analytics/public" && request.method === "GET") {
          const stats = await loadAnalytics(env);
          return jsonRes(buildPublicAnalytics(stats));
        }

        if (url.pathname === "/api/analytics/hit" && request.method === "POST") {
          const ua = request.headers.get("User-Agent") || "";
          const rawText = await request.text().catch(() => "");
          let body = {};
          try {
            body = rawText ? JSON.parse(rawText) : {};
          } catch {
            body = {};
          }

          const stats = await loadAnalytics(env);
          if (isLikelyBot(ua)) {
            return jsonRes(buildPublicAnalytics(stats));
          }

          const type = String(body.type || "visit");
          const today = getDayKey(0);
          if (!stats.daily[today]) stats.daily[today] = { visits: 0, clicks: 0 };

          if (type === "visit") {
            stats.totalVisits += 1;
            stats.daily[today].visits += 1;
            const country = String(request.cf?.country || "XX").toUpperCase().slice(0, 2);
            stats.countries[country] = Number(stats.countries[country] || 0) + 1;
            await saveAnalytics(env, stats);
          } else if (type === "project_view" || type === "project_click") {
            const pid = String(body.projectId || "")
              .toLowerCase()
              .replace(/[^a-z0-9_-]/g, "")
              .slice(0, 64);
            const pname = String(body.projectName || pid).trim().slice(0, 80);
            if (pid) {
              if (!stats.projects[pid]) stats.projects[pid] = { name: pname, views: 0, clicks: 0 };
              if (pname) stats.projects[pid].name = pname;
              if (type === "project_view") {
                stats.projects[pid].views += 1;
              } else {
                stats.projects[pid].clicks += 1;
                stats.totalProjectClicks += 1;
                stats.daily[today].clicks += 1;
              }
              await saveAnalytics(env, stats);
            }
          }

          return jsonRes(buildPublicAnalytics(stats));
        }

        // --- ENDPOINT MCP REMOTO (/api/mcp, PROTEGIDO CON MCP_BEARER_TOKEN) ---
        if (url.pathname === "/api/mcp" && request.method === "POST") {
          const expected = (env.MCP_BEARER_TOKEN || "").trim();
          if (expected && request.headers.get("Authorization") !== `Bearer ${expected}`) {
            return jsonRes({ error: "Token Bearer inválido" }, 401);
          }
          const rpc = await request.json().catch(() => ({}));
          if (rpc.method === "initialize") {
            return jsonRes({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                protocolVersion: "2024-11-05",
                capabilities: { tools: {} },
                serverInfo: { name: "opendev-hub-cloudflare", version: "1.0.0" },
              },
            });
          }
          if (rpc.method === "tools/list") {
            return jsonRes({
              jsonrpc: "2.0",
              id: rpc.id,
              result: {
                tools: [
                  { name: "listar_proyectos", description: "Lista proyectos publicados en OpenDev.lab", inputSchema: { type: "object", properties: {} } },
                  { name: "cambiar_tema_web", description: "Cambia el tema global de la web", inputSchema: { type: "object", properties: { theme: { type: "string", enum: GLOBAL_THEMES } }, required: ["theme"] } },
                ],
              },
            });
          }
          if (rpc.method === "tools/call") {
            const name = rpc.params?.name;
            const args = rpc.params?.arguments || {};
            if (name === "listar_proyectos") {
              const { data } = await readCatalogFromGitHub(env);
              return jsonRes({
                jsonrpc: "2.0",
                id: rpc.id,
                result: { content: [{ type: "text", text: JSON.stringify({ theme: data.theme, total: data.projects.length, projects: data.projects }, null, 2) }] },
              });
            }
            if (name === "cambiar_tema_web" && GLOBAL_THEMES.includes(args.theme)) {
              const { data } = await readCatalogFromGitHub(env);
              data.theme = args.theme;
              await writeCatalogAndPortfolio(env, data, `hub(mcp-cf): cambia tema a ${args.theme}`);
              return jsonRes({
                jsonrpc: "2.0",
                id: rpc.id,
                result: { content: [{ type: "text", text: `Tema actualizado a ${args.theme}.` }] },
              });
            }
            return jsonRes({ jsonrpc: "2.0", id: rpc.id, error: { code: -32601, message: "Herramienta no encontrada" } });
          }
          return jsonRes({ jsonrpc: "2.0", id: rpc.id, error: { code: -32601, message: "Método no soportado" } });
        }

        // --- A PARTIR DE AQUÍ: RUTAS PROTEGIDAS POR SESIÓN ADMIN ---
        const sess = await verifySession(request.headers.get("Cookie"), env);
        if (!sess) {
          return jsonRes({ ok: false, error: "Sesión expirada o no autorizada." }, 401);
        }

        // Actualizar perfil del administrador
        if (url.pathname === "/api/auth/profile" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const state = await loadAuthState(env);
          state.profile.displayName = String(body.displayName || state.profile.displayName).trim().slice(0, 60);
          state.profile.role = String(body.role || state.profile.role).trim().slice(0, 80);
          state.profile.email = String(body.email || "").trim().slice(0, 120);
          state.profile.avatarText = String(body.avatarText || state.profile.displayName.slice(0, 2)).trim().toUpperCase().slice(0, 2);
          if (body.email) state.googleEmail = body.email.trim().toLowerCase();
          await saveAuthState(env, state);
          return jsonRes({ ok: true, user: { username: state.username, ...state.profile, totpEnabled: state.totpEnabled, googleEmail: state.googleEmail } });
        }

        // Cambiar contraseña (requiere contraseña actual)
        if (url.pathname === "/api/auth/change-password" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const currentPass = String(body.currentPassword || "");
          const newPass = String(body.newPassword || "");
          if (newPass.length < 8) {
            return jsonRes({ ok: false, error: "La nueva contraseña debe tener al menos 8 caracteres." }, 400);
          }
          const state = await loadAuthState(env);
          const valid = await checkAdminCredentials(state, state.username, currentPass);
          if (!valid) {
            return jsonRes({ ok: false, error: "Tu contraseña actual es incorrecta." }, 401);
          }
          const { salt, hash } = await hashPassword(newPass);
          state.passwordSalt = salt;
          state.passwordHash = hash;
          await saveAuthState(env, state);
          return jsonRes({ ok: true, message: "Contraseña actualizada de forma segura." });
        }

        // Configurar 2FA TOTP (genera secreto Base32 + otpauth URI)
        if (url.pathname === "/api/auth/totp/setup" && request.method === "POST") {
          const state = await loadAuthState(env);
          const secret = generateBase32Secret(20);
          state.pendingTotpSecret = secret;
          await saveAuthState(env, state);
          const issuer = "OpenDev.lab";
          const label = encodeURIComponent(`${issuer}:${state.username}`);
          const otpauth = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
          return jsonRes({ ok: true, secret, otpauth });
        }

        // Confirmar y activar 2FA TOTP
        if (url.pathname === "/api/auth/totp/enable" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const code = String(body.code || "").trim();
          const state = await loadAuthState(env);
          if (!state.pendingTotpSecret) {
            return jsonRes({ ok: false, error: "Primero generá el código QR de configuración 2FA." }, 400);
          }
          const valid = await verifyTotp(state.pendingTotpSecret, code);
          if (!valid) {
            return jsonRes({ ok: false, error: "Código incorrecto. Escaneá el QR y probá el código actual." }, 400);
          }
          state.totpSecret = state.pendingTotpSecret;
          state.pendingTotpSecret = null;
          state.totpEnabled = true;
          await saveAuthState(env, state);
          return jsonRes({ ok: true, message: "Autenticador 2FA activado. Ya podés usarlo para entrar y recuperar contraseña." });
        }

        // Leer catálogo en vivo desde GitHub (sin que el celular tenga ningún token)
        if (url.pathname === "/api/catalog" && request.method === "GET") {
          const { data } = await readCatalogFromGitHub(env);
          return jsonRes({ ok: true, data });
        }

        // Guardar catálogo en GitHub + sincronizar portafolio automáticamente
        if (url.pathname === "/api/catalog/save" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          if (!body.data || !Array.isArray(body.data.projects)) {
            return jsonRes({ ok: false, error: "Formato de catálogo inválido." }, 400);
          }
          const res = await writeCatalogAndPortfolio(env, body.data, body.message);
          return jsonRes(res);
        }

        // Subir captura comprimida desde el celular hacia assets/ en GitHub
        if (url.pathname === "/api/upload" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const slug = String(body.slug || "app").replace(/[^a-z0-9-]/gi, "").toLowerCase() || "app";
          const base64 = String(body.base64 || "").trim();
          if (!base64) return jsonRes({ ok: false, error: "Imagen vacía." }, 400);
          const owner = env.GITHUB_OWNER || "hebertsb";
          const repo = env.GITHUB_REPO || "opendev-lab-hub";
          const branch = env.GITHUB_BRANCH || "main";
          const assetPath = `assets/${slug}-${Date.now().toString(36)}.jpg`;
          await ghApi(env, `/repos/${owner}/${repo}/contents/${assetPath}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: `assets: agrega captura para ${slug}`,
              content: base64,
              branch,
            }),
          });
          return jsonRes({ ok: true, path: `./${assetPath}` });
        }

        // Analítica detallada para el Panel Admin (protegido por sesión)
        if (url.pathname === "/api/analytics/admin" && request.method === "GET") {
          const stats = await loadAnalytics(env);
          const payload = buildAdminAnalytics(stats);
          payload.hasKv = Boolean(env.AUTH_KV);
          return jsonRes(payload);
        }

        if (url.pathname === "/api/analytics/reset" && request.method === "POST") {
          const empty = createEmptyAnalytics();
          await saveAnalytics(env, empty);
          return jsonRes({ ok: true, message: "Contador reiniciado a cero." });
        }

        return jsonRes({ ok: false, error: "Ruta API no encontrada." }, 404);
      } catch (err) {
        return jsonRes({ ok: false, error: err?.message || "Error interno en Cloudflare Worker." }, 500);
      }
    }

    // 2) ARCHIVOS ESTÁTICOS (index.html, admin.html, assets/*)
    return env.ASSETS.fetch(request);
  },
};
