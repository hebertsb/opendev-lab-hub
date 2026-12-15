(function () {
  const PALETTES = [
    { id: "cobalto-cian", name: "Cobalto & Cian", gradient: "linear-gradient(135deg, #2563EB 0%, #06B6D4 52%, #7C3AED 100%)", accent: "#2563EB", accentSoft: "rgba(37, 99, 235, 0.16)" },
    { id: "esmeralda-lima", name: "Esmeralda & Lima", gradient: "linear-gradient(135deg, #059669 0%, #10B981 55%, #84CC16 100%)", accent: "#059669", accentSoft: "rgba(5, 150, 105, 0.16)" },
    { id: "coral-magenta", name: "Coral & Magenta", gradient: "linear-gradient(135deg, #F43F5E 0%, #FB923C 52%, #D946EF 100%)", accent: "#F43F5E", accentSoft: "rgba(244, 63, 94, 0.16)" },
    { id: "indigo-cielo", name: "Índigo & Cielo", gradient: "linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%)", accent: "#4F46E5", accentSoft: "rgba(79, 70, 229, 0.15)" },
    { id: "naranja-rosa", name: "Naranja & Rosa", gradient: "linear-gradient(135deg, #EA580C 0%, #EC4899 100%)", accent: "#EA580C", accentSoft: "rgba(234, 88, 12, 0.15)" },
    { id: "violeta-fucsia", name: "Violeta & Fucsia", gradient: "linear-gradient(135deg, #7C3AED 0%, #EC4899 55%, #F59E0B 100%)", accent: "#7C3AED", accentSoft: "rgba(124, 58, 237, 0.16)" },
    { id: "turquesa-neon", name: "Turquesa Neón", gradient: "linear-gradient(135deg, #0D9488 0%, #06B6D4 50%, #34D399 100%)", accent: "#0D9488", accentSoft: "rgba(13, 148, 136, 0.16)" },
    { id: "rubi-fuego", name: "Rubí & Fuego", gradient: "linear-gradient(135deg, #DC2626 0%, #F97316 58%, #FACC15 100%)", accent: "#DC2626", accentSoft: "rgba(220, 38, 38, 0.16)" },
    { id: "oro-ambar", name: "Oro & Ámbar", gradient: "linear-gradient(135deg, #D97706 0%, #F59E0B 50%, #F43F5E 100%)", accent: "#D97706", accentSoft: "rgba(217, 119, 6, 0.16)" },
    { id: "uva-electrica", name: "Uva Eléctrica", gradient: "linear-gradient(135deg, #6D28D9 0%, #A855F7 50%, #38BDF8 100%)", accent: "#6D28D9", accentSoft: "rgba(109, 40, 217, 0.16)" },
    { id: "oceano-profundo", name: "Océano Profundo", gradient: "linear-gradient(135deg, #1D4ED8 0%, #0284C7 55%, #10B981 100%)", accent: "#1D4ED8", accentSoft: "rgba(29, 78, 216, 0.16)" },
    { id: "aurora-boreal", name: "Aurora Boreal", gradient: "linear-gradient(135deg, #10B981 0%, #06B6D4 50%, #8B5CF6 100%)", accent: "#0891B2", accentSoft: "rgba(8, 145, 178, 0.16)" },
  ];

  const $ = (id) => document.getElementById(id);
  let catalogData = window.HUB_CONFIG
    ? JSON.parse(JSON.stringify(window.HUB_CONFIG))
    : { theme: "aurora-pearl", brand: { name: "OpenDev", accent: ".lab", socials: [] }, projects: [] };

  let authMeta = { googleReady: false, hasKv: false, totpEnabled: false };
  let currentUser = null;
  let selectedPaletteIdx = 0;
  let selectedOrigin = "own";
  let pendingImageBase64 = null;
  let pendingImagePreview = null;
  let dirtyList = false;

  let toastTimer = null;
  function showToast(msg, kind = "") {
    const el = $("toast");
    el.textContent = msg;
    el.className = `toast ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 4500);
  }

  function showAuthAlert(msg, ok = false) {
    const el = $("authAlert");
    el.textContent = msg;
    el.className = `auth-alert ${ok ? "ok" : ""}`;
  }

  function clearAuthAlert() {
    $("authAlert").classList.add("hidden");
  }

  function slugify(str) {
    return (
      String(str || "proyecto")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "proyecto"
    );
  }

  async function apiFetch(path, options = {}) {
    const res = await fetch(path, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  }

  // --- AUTH GATE (LOGIN, GOOGLE, 2FA RECOVERY) ---
  $("authTabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".auth-tab");
    if (!tab) return;
    clearAuthAlert();
    $("authTabs").querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const isLogin = tab.dataset.authTab === "login";
    $("loginForm").classList.toggle("hidden", !isLogin);
    $("recoverForm").classList.toggle("hidden", isLogin);
  });

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthAlert();
    $("loginSubmitBtn").disabled = true;
    $("loginSubmitBtn").textContent = "Verificando...";
    try {
      const { data } = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: $("loginUser").value.trim(),
          password: $("loginPass").value,
          totpCode: $("loginTotp").value.trim(),
        }),
      });
      if (data.requireTotp) {
        $("loginTotpWrap").classList.remove("hidden");
        $("loginTotp").focus();
        showAuthAlert(data.error || "Ingresá el código 2FA de 6 dígitos.");
        return;
      }
      if (!data.ok) {
        showAuthAlert(data.error || "No se pudo iniciar sesión.");
        return;
      }
      currentUser = data.user;
      await enterWorkspace();
    } catch {
      showAuthAlert("Abrí el panel desde tu URL de Cloudflare Workers para iniciar sesión.");
    } finally {
      $("loginSubmitBtn").disabled = false;
      $("loginSubmitBtn").textContent = "Entrar al panel";
    }
  });

  $("googleLoginBtn").addEventListener("click", () => {
    if (!authMeta.googleReady) {
      showAuthAlert(
        "Google Sign-In listo para activar: agregá GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y ADMIN_GOOGLE_EMAIL en Cloudflare Secrets.",
      );
      return;
    }
    window.location.href = "/api/auth/google";
  });

  $("recoverForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthAlert();
    $("recSubmitBtn").disabled = true;
    $("recSubmitBtn").textContent = "Verificando 2FA...";
    try {
      const { data } = await apiFetch("/api/auth/recover", {
        method: "POST",
        body: JSON.stringify({
          username: $("recUser").value.trim(),
          totpCode: $("recTotp").value.trim(),
          newPassword: $("recNewPass").value,
        }),
      });
      if (!data.ok) {
        showAuthAlert(data.error || "No se pudo recuperar la contraseña.");
        return;
      }
      showAuthAlert(data.message || "Contraseña restablecida. Ya podés entrar.", true);
      $("recoverForm").reset();
      $("authTabs").querySelector('[data-auth-tab="login"]').click();
    } catch {
      showAuthAlert("Error de conexión con Cloudflare Worker.");
    } finally {
      $("recSubmitBtn").disabled = false;
      $("recSubmitBtn").textContent = "Restablecer contraseña";
    }
  });

  function renderUserProfile() {
    if (!currentUser) return;
    const initials = (currentUser.avatarText || currentUser.displayName?.slice(0, 2) || "OD").toUpperCase();
    $("hdrAvatar").textContent = initials;
    $("hdrName").textContent = currentUser.displayName || currentUser.username || "Admin";
    $("hdr2fa").textContent = currentUser.totpEnabled ? "2FA Activo" : "2FA pendiente";

    $("profAvatarBig").textContent = initials;
    $("profNameBig").textContent = currentUser.displayName || "Admin OpenDev.lab";
    $("profRoleBig").textContent = currentUser.role || "Fundador · Open Source Lab";

    $("pDisplayName").value = currentUser.displayName || "";
    $("pAvatarText").value = initials;
    $("pRole").value = currentUser.role || "";
    $("pEmail").value = currentUser.email || currentUser.googleEmail || "";

    const badge = $("totpStatusBadge");
    badge.textContent = currentUser.totpEnabled ? "2FA Activo" : "Inactivo";
    badge.classList.toggle("ok", Boolean(currentUser.totpEnabled));
    $("kvNotice").classList.toggle("hidden", Boolean(authMeta.hasKv));
  }

  async function enterWorkspace() {
    $("authGate").classList.add("hidden");
    $("adminWorkspace").classList.remove("hidden");
    renderUserProfile();
    // Cargar catálogo vivo desde GitHub vía Worker
    const { ok, data } = await apiFetch("/api/catalog");
    if (ok && data.ok && data.data) {
      catalogData = data.data;
    }
    hydrateBrandFields();
    renderProjectList();
    updateLivePreview();
  }

  // Navegación Catálogo <-> Estadísticas <-> Perfil y Seguridad
  function switchView(view) {
    $("workspaceNav").querySelectorAll(".nav-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === view);
    });
    $("viewCatalog").classList.toggle("hidden", view !== "catalog");
    $("viewAnalytics").classList.toggle("hidden", view !== "analytics");
    $("viewProfile").classList.toggle("hidden", view !== "profile");
    if (view === "analytics") loadAdminAnalytics();
  }

  function renderAdminAnalytics(data) {
    const fmt = (n) => Number(n || 0).toLocaleString("es-BO");
    $("kpiTotalVisits").textContent = fmt(data.totalVisits);
    $("kpiTodayVisits").textContent = fmt(data.todayVisits);
    $("kpi7dVisits").textContent = fmt(data.last7DaysTotal);
    $("kpiTotalClicks").textContent = fmt(data.totalProjectClicks);
    if (data.updatedAt) {
      $("analyticsUpdated").textContent = `Actualizado: ${new Date(data.updatedAt).toLocaleString("es-BO")} · Analítica nativa en Cloudflare KV.`;
    }

    // 7-day bar chart
    const days = data.last7Days || [];
    const maxVal = Math.max(1, ...days.map((d) => Math.max(d.visits, d.clicks)));
    $("analyticsChart7d").innerHTML = days
      .map((d) => {
        const vh = Math.max(5, Math.round((d.visits / maxVal) * 100));
        const ch = d.clicks > 0 ? Math.max(5, Math.round((d.clicks / maxVal) * 100)) : 3;
        return `
          <div class="bar-col" title="${d.date}: ${d.visits} visitas · ${d.clicks} clics">
            <span class="bar-val">${d.visits}</span>
            <div class="bar-stack">
              <div class="bar-fill visits" style="height:${vh}%;"></div>
              <div class="bar-fill clicks" style="height:${ch}%;"></div>
            </div>
            <span class="bar-lbl">${d.label}</span>
          </div>
        `;
      })
      .join("");

    // Top projects
    const projs = data.topProjects || [];
    if (!projs.length) {
      $("analyticsTopProjects").innerHTML = `<div class="rank-empty">Aún no hay clics o vistas de proyectos registrados. En cuanto alguien navegue tu web aparecerán aquí.</div>`;
    } else {
      const maxP = Math.max(1, ...projs.map((p) => p.clicks + p.views));
      $("analyticsTopProjects").innerHTML = projs
        .map((p) => {
          const pct = Math.max(6, Math.round(((p.clicks + p.views) / maxP) * 100));
          return `
            <div class="rank-row">
              <div class="rank-head">
                <span>${p.name}</span>
                <span class="rank-meta">${fmt(p.views)} vistas · ${fmt(p.clicks)} clics</span>
              </div>
              <div class="rank-track"><div class="rank-fill" style="width:${pct}%;"></div></div>
            </div>
          `;
        })
        .join("");
    }

    // Top countries
    const countries = data.topCountries || [];
    if (!countries.length) {
      $("analyticsTopCountries").innerHTML = `<div class="rank-empty">Todavía no hay visitas registradas por país.</div>`;
    } else {
      $("analyticsTopCountries").innerHTML = countries
        .map(
          (c) => `
          <div class="rank-row">
            <div class="rank-head">
              <span>${c.name} <small style="color:var(--muted);font-weight:600;">(${c.code})</small></span>
              <span class="rank-meta">${fmt(c.visits)} (${c.pct}%)</span>
            </div>
            <div class="rank-track"><div class="rank-fill" style="width:${Math.max(5, c.pct)}%;"></div></div>
          </div>
        `,
        )
        .join("");
    }
  }

  async function loadAdminAnalytics() {
    try {
      const { ok, data } = await apiFetch("/api/analytics/admin");
      if (ok && data.ok) {
        renderAdminAnalytics(data);
      } else {
        showToast(data.error || "No se pudieron cargar las estadísticas.", "err");
      }
    } catch {
      showToast("Error al conectar con el Worker para cargar estadísticas.", "err");
    }
  }

  $("refreshAnalyticsBtn").addEventListener("click", async () => {
    await loadAdminAnalytics();
    showToast("Estadísticas actualizadas.", "ok");
  });

  $("resetAnalyticsBtn").addEventListener("click", async () => {
    if (!confirm("¿Seguro que querés reiniciar el contador de visitas y clics a 0?")) return;
    const { ok, data } = await apiFetch("/api/analytics/reset", { method: "POST" });
    if (ok && data.ok) {
      await loadAdminAnalytics();
      showToast("Contador reiniciado a cero.", "ok");
    } else {
      showToast(data.error || "No se pudo reiniciar el contador.", "err");
    }
  });

  $("workspaceNav").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-pill");
    if (!btn) return;
    switchView(btn.dataset.view);
  });
  $("headerProfileBtn").addEventListener("click", () => switchView("profile"));

  $("logoutSessionBtn").addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    currentUser = null;
    $("adminWorkspace").classList.add("hidden");
    $("authGate").classList.remove("hidden");
    $("loginPass").value = "";
    $("loginTotp").value = "";
    showToast("Sesión cerrada.");
  });

  // --- PERFIL, CONTRASEÑA Y 2FA ---
  $("profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("saveProfileBtn").disabled = true;
    try {
      const { data } = await apiFetch("/api/auth/profile", {
        method: "POST",
        body: JSON.stringify({
          displayName: $("pDisplayName").value.trim(),
          avatarText: $("pAvatarText").value.trim(),
          role: $("pRole").value.trim(),
          email: $("pEmail").value.trim(),
        }),
      });
      if (!data.ok) {
        showToast(data.error || "No se pudo guardar el perfil.", "err");
        return;
      }
      currentUser = data.user;
      renderUserProfile();
      showToast("Perfil actualizado.", "ok");
    } finally {
      $("saveProfileBtn").disabled = false;
    }
  });

  $("changePassForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const cur = $("cpCurrent").value;
    const next = $("cpNew").value;
    const conf = $("cpConfirm").value;
    if (next !== conf) {
      showToast("Las nuevas contraseñas no coinciden.", "err");
      return;
    }
    $("changePassBtn").disabled = true;
    try {
      const { data } = await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: cur, newPassword: next }),
      });
      if (!data.ok) {
        showToast(data.error || "No se pudo cambiar la contraseña.", "err");
        return;
      }
      $("changePassForm").reset();
      showToast(data.message || "Contraseña actualizada.", "ok");
    } finally {
      $("changePassBtn").disabled = false;
    }
  });

  $("setupTotpBtn").addEventListener("click", async () => {
    $("setupTotpBtn").disabled = true;
    try {
      const { data } = await apiFetch("/api/auth/totp/setup", { method: "POST" });
      if (!data.ok) {
        showToast(data.error || "No se pudo generar el QR 2FA.", "err");
        return;
      }
      $("totpSecretText").textContent = data.secret;
      $("totpQrImg").src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(data.otpauth)}`;
      $("totpQrBox").classList.remove("hidden");
      showToast("Escaneá el QR en Google Authenticator o Authy.", "ok");
    } finally {
      $("setupTotpBtn").disabled = false;
    }
  });

  $("enableTotpBtn").addEventListener("click", async () => {
    const code = $("totpVerifyCode").value.trim();
    if (!/^\d{6}$/.test(code)) {
      showToast("Ingresá los 6 dígitos de tu app Authenticator.", "err");
      return;
    }
    $("enableTotpBtn").disabled = true;
    try {
      const { data } = await apiFetch("/api/auth/totp/enable", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      if (!data.ok) {
        showToast(data.error || "Código incorrecto.", "err");
        return;
      }
      currentUser.totpEnabled = true;
      renderUserProfile();
      $("totpQrBox").classList.add("hidden");
      $("totpVerifyCode").value = "";
      showToast(data.message || "2FA activado.", "ok");
    } finally {
      $("enableTotpBtn").disabled = false;
    }
  });

  // --- CATÁLOGO: AUTOCOMPLETAR, PALETAS, IMAGEN Y PUBLICACIÓN ---
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Formato de imagen inválido."));
        img.onload = () => {
          const maxW = 1280;
          const scale = Math.min(1, maxW / img.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
          resolve({ dataUrl, base64: dataUrl.split(",")[1] });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  $("autofillBtn").addEventListener("click", async () => {
    const rawUrl = $("repoLookupUrl").value.trim();
    const match = rawUrl.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
    if (!match) {
      showToast("Pegá un link válido de GitHub.", "err");
      return;
    }
    const [, rOwner, rRepoRaw] = match;
    const rRepo = rRepoRaw.replace(/\.git$/i, "");
    $("autofillBtn").disabled = true;
    $("autofillBtn").textContent = "Leyendo...";
    try {
      const repoInfo = await fetch(`https://api.github.com/repos/${rOwner}/${rRepo}`).then((r) => {
        if (!r.ok) throw new Error("Repositorio no encontrado o privado.");
        return r.json();
      });
      let latestRelease = null;
      try {
        const rel = await fetch(`https://api.github.com/repos/${rOwner}/${rRepo}/releases/latest`);
        if (rel.ok) latestRelease = await rel.json();
      } catch {}

      const isOwn = rOwner.toLowerCase() === "hebertsb";
      setOrigin(isOwn ? "own" : "community");
      $("fName").value = repoInfo.name.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      $("fBadge").value = latestRelease?.tag_name || (isOwn ? "Open Source" : "Radar");
      $("fTagline").value = (repoInfo.description || `Proyecto Open Source ${repoInfo.name}`).slice(0, 96);
      $("fDescription").value = repoInfo.description || `Repositorio Open Source (${rOwner}/${rRepo}).`;
      const topics = (repoInfo.topics || []).slice(0, 4);
      if (repoInfo.language && !topics.includes(repoInfo.language)) topics.unshift(repoInfo.language);
      $("fHighlights").value = topics.length ? topics.join(", ") : "Open Source, GitHub";
      $("fPosterCode").value = (repoInfo.language || "OPEN SOURCE").toUpperCase();
      if (latestRelease?.html_url) {
        $("fPrimaryLabel").value = `Descargar ${latestRelease.tag_name}`;
        $("fPrimaryUrl").value = latestRelease.html_url;
        $("fSecondaryLabel").value = "Ver repositorio";
        $("fSecondaryUrl").value = repoInfo.html_url;
      } else {
        $("fPrimaryLabel").value = isOwn ? "Abrir en GitHub" : "Ir al repo oficial";
        $("fPrimaryUrl").value = repoInfo.html_url;
        $("fSecondaryLabel").value = "";
        $("fSecondaryUrl").value = "";
      }
      updateLivePreview();
      showToast("Datos autocompletados desde GitHub.", "ok");
    } catch (err) {
      showToast(err.message, "err");
    } finally {
      $("autofillBtn").disabled = false;
      $("autofillBtn").textContent = "Autocompletar";
    }
  });

  const swatchRow = $("swatchRow");
  swatchRow.innerHTML = PALETTES.map(
    (pal, idx) =>
      `<button type="button" class="swatch-btn ${idx === 0 ? "active" : ""}" data-p="${idx}" style="background:${pal.gradient};" title="${pal.name}"></button>`,
  ).join("");
  swatchRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".swatch-btn");
    if (btn) setPalette(Number(btn.dataset.p));
  });

  function setPalette(idx) {
    selectedPaletteIdx = idx;
    swatchRow.querySelectorAll(".swatch-btn").forEach((b, i) => b.classList.toggle("active", i === idx));
    updateLivePreview();
  }

  function setOrigin(val) {
    selectedOrigin = val;
    $("originSeg").querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.val === val));
  }

  $("originSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (btn) setOrigin(btn.dataset.val);
  });

  $("fImageFile").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl, base64 } = await compressImageFile(file);
      pendingImageBase64 = base64;
      pendingImagePreview = dataUrl;
      $("uploadPreviewImg").src = dataUrl;
      $("uploadPreviewWrap").classList.remove("hidden");
      $("uploadPlaceholder").classList.add("hidden");
      updateLivePreview();
    } catch (err) {
      showToast(err.message, "err");
    }
  });

  $("removeImgBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    pendingImageBase64 = null;
    pendingImagePreview = null;
    $("fExistingImage").value = "";
    $("fImageFile").value = "";
    $("uploadPreviewWrap").classList.add("hidden");
    $("uploadPlaceholder").classList.remove("hidden");
    updateLivePreview();
  });

  function updateLivePreview() {
    const pal = PALETTES[selectedPaletteIdx];
    const name = $("fName").value.trim() || "Tu nuevo proyecto";
    const badge = $("fBadge").value.trim() || "v1.0.0";
    const tagline = $("fTagline").value.trim() || "Vista previa de la tarjeta y Esfera 3D.";
    const imgSrc = pendingImagePreview || $("fExistingImage").value;
    $("livePreview").innerHTML = `
      <div class="pv-banner" style="background:${pal.gradient};">
        ${imgSrc ? `<img src="${imgSrc}" alt="${name}" />` : `<div class="pv-poster">${name}</div>`}
      </div>
      <div class="pv-body">
        <div class="pv-top">
          <span class="pv-title">${name}</span>
          <span class="pv-pill" style="background:${pal.gradient};">${badge}</span>
        </div>
        <p class="pv-sub">${tagline}</p>
      </div>
    `;
  }

  ["fName", "fBadge", "fTagline"].forEach((id) => $(id).addEventListener("input", updateLivePreview));

  function resetForm() {
    $("editingIndex").value = "-1";
    $("formHeading").textContent = "Nuevo proyecto o herramienta";
    $("publishBtn").textContent = "Publicar en la web ahora";
    $("cancelEditBtn").classList.add("hidden");
    $("projectForm").reset();
    $("repoLookupUrl").value = "";
    $("fExistingImage").value = "";
    pendingImageBase64 = null;
    pendingImagePreview = null;
    $("uploadPreviewWrap").classList.add("hidden");
    $("uploadPlaceholder").classList.remove("hidden");
    setOrigin("own");
    setPalette(0);
    updateLivePreview();
  }

  $("cancelEditBtn").addEventListener("click", resetForm);

  $("projectForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("fName").value.trim();
    const primaryUrl = $("fPrimaryUrl").value.trim();
    if (!name || !primaryUrl) {
      showToast("Completá al menos Nombre y Link principal.", "err");
      return;
    }

    const pal = PALETTES[selectedPaletteIdx];
    const slug = slugify(name);
    const editIdx = Number($("editingIndex").value);

    $("publishBtn").disabled = true;
    $("publishBtn").textContent = "Publicando en Cloudflare & GitHub...";
    try {
      let imagePath = $("fExistingImage").value.trim() || null;
      if (pendingImageBase64) {
        const up = await apiFetch("/api/upload", {
          method: "POST",
          body: JSON.stringify({ slug, base64: pendingImageBase64 }),
        });
        if (!up.data.ok) throw new Error(up.data.error || "Error subiendo imagen.");
        imagePath = up.data.path;
      }

      const highlights = $("fHighlights").value.split(",").map((s) => s.trim()).filter(Boolean);
      const newObj = {
        id: editIdx >= 0 ? catalogData.projects[editIdx].id : slug,
        origin: selectedOrigin,
        category: $("fCategory").value,
        name,
        badge: $("fBadge").value.trim() || "Open Source",
        tagline: $("fTagline").value.trim() || name,
        description: $("fDescription").value.trim() || $("fTagline").value.trim() || name,
        highlights: highlights.length ? highlights : ["Open Source"],
        image: imagePath,
        ...(imagePath ? {} : { posterCode: $("fPosterCode").value.trim() || "OPEN SOURCE" }),
        gradient: pal.gradient,
        accent: pal.accent,
        accentSoft: pal.accentSoft,
        primaryAction: { label: $("fPrimaryLabel").value.trim() || "Ver en GitHub", url: primaryUrl },
        ...($("fSecondaryUrl").value.trim()
          ? { secondaryAction: { label: $("fSecondaryLabel").value.trim() || "Ver código", url: $("fSecondaryUrl").value.trim() } }
          : {}),
      };

      if (editIdx >= 0) catalogData.projects[editIdx] = { ...catalogData.projects[editIdx], ...newObj };
      else catalogData.projects.unshift(newObj);

      const saveRes = await apiFetch("/api/catalog/save", {
        method: "POST",
        body: JSON.stringify({ data: catalogData, message: `hub(admin): ${editIdx >= 0 ? "actualiza" : "agrega"} ${name}` }),
      });
      if (!saveRes.data.ok) throw new Error(saveRes.data.error || "Error guardando catálogo.");

      dirtyList = false;
      $("saveOrderBtn").classList.add("hidden");
      renderProjectList();
      resetForm();
      showToast(`"${name}" publicado en OpenDev.lab y sincronizado (~15s en vivo).`, "ok");
    } catch (err) {
      showToast(err.message, "err");
    } finally {
      $("publishBtn").disabled = false;
      $("publishBtn").textContent = Number($("editingIndex").value) >= 0 ? "Guardar edición" : "Publicar en la web ahora";
    }
  });

  function renderProjectList() {
    const list = catalogData.projects || [];
    $("listCount").textContent = `${list.length} publicaciones activas`;
    $("projectList").innerHTML = list
      .map(
        (p, i) => `
      <div class="item-row">
        <div class="item-left">
          <div class="item-dot" style="background:${p.gradient};">${p.image ? `<img src="${p.image}" alt="" />` : ""}</div>
          <div class="item-meta">
            <div class="item-title">${p.name}</div>
            <div class="item-sub">${p.origin === "own" ? "Propio" : "De videos"} · ${p.badge}</div>
          </div>
        </div>
        <div class="item-actions">
          <button class="icon-act" data-act="up" data-i="${i}">↑</button>
          <button class="icon-act" data-act="down" data-i="${i}">↓</button>
          <button class="icon-act" data-act="edit" data-i="${i}">Editar</button>
          <button class="icon-act del" data-act="del" data-i="${i}">✕</button>
        </div>
      </div>
    `,
      )
      .join("");
  }

  $("projectList").addEventListener("click", (e) => {
    const btn = e.target.closest(".icon-act");
    if (!btn) return;
    const act = btn.dataset.act;
    const i = Number(btn.dataset.i);
    const list = catalogData.projects;
    if (act === "up" && i > 0) {
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      dirtyList = true;
      $("saveOrderBtn").classList.remove("hidden");
      renderProjectList();
    } else if (act === "down" && i < list.length - 1) {
      [list[i + 1], list[i]] = [list[i], list[i + 1]];
      dirtyList = true;
      $("saveOrderBtn").classList.remove("hidden");
      renderProjectList();
    } else if (act === "del") {
      if (!confirm(`¿Eliminar "${list[i].name}"?`)) return;
      list.splice(i, 1);
      dirtyList = true;
      $("saveOrderBtn").classList.remove("hidden");
      renderProjectList();
    } else if (act === "edit") {
      const p = list[i];
      $("editingIndex").value = String(i);
      $("formHeading").textContent = `Editando: ${p.name}`;
      $("publishBtn").textContent = "Guardar edición";
      $("cancelEditBtn").classList.remove("hidden");
      setOrigin(p.origin || "own");
      $("fName").value = p.name || "";
      $("fBadge").value = p.badge || "";
      $("fCategory").value = p.category || "windows";
      $("fPosterCode").value = p.posterCode || "";
      $("fTagline").value = p.tagline || "";
      $("fDescription").value = p.description || "";
      $("fHighlights").value = (p.highlights || []).join(", ");
      $("fPrimaryLabel").value = p.primaryAction?.label || "";
      $("fPrimaryUrl").value = p.primaryAction?.url || "";
      $("fSecondaryLabel").value = p.secondaryAction?.label || "";
      $("fSecondaryUrl").value = p.secondaryAction?.url || "";
      $("fExistingImage").value = p.image || "";
      pendingImageBase64 = null;
      pendingImagePreview = null;
      if (p.image) {
        $("uploadPreviewImg").src = p.image;
        $("uploadPreviewWrap").classList.remove("hidden");
        $("uploadPlaceholder").classList.add("hidden");
      } else {
        $("uploadPreviewWrap").classList.add("hidden");
        $("uploadPlaceholder").classList.remove("hidden");
      }
      const pIdx = PALETTES.findIndex((pal) => pal.accent.toLowerCase() === (p.accent || "").toLowerCase());
      setPalette(pIdx >= 0 ? pIdx : 0);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });

  $("saveOrderBtn").addEventListener("click", async () => {
    if (!dirtyList) return;
    $("saveOrderBtn").disabled = true;
    try {
      const { data } = await apiFetch("/api/catalog/save", {
        method: "POST",
        body: JSON.stringify({ data: catalogData, message: "hub(admin): actualiza orden de proyectos" }),
      });
      if (!data.ok) throw new Error(data.error);
      dirtyList = false;
      $("saveOrderBtn").classList.add("hidden");
      showToast("Orden guardado en vivo.", "ok");
    } catch (err) {
      showToast(err.message, "err");
    } finally {
      $("saveOrderBtn").disabled = false;
    }
  });

  function hydrateBrandFields() {
    $("bName").value = catalogData.brand?.name || "OpenDev";
    $("bAccent").value = catalogData.brand?.accent || ".lab";
    $("bGlobalTheme").value = catalogData.theme || "aurora-pearl";
    const tk = (catalogData.brand?.socials || []).find((s) => s.type === "tiktok");
    $("bTiktok").value = tk?.url || "";
  }

  $("saveBrandBtn").addEventListener("click", async () => {
    $("saveBrandBtn").disabled = true;
    try {
      catalogData.brand.name = $("bName").value.trim() || "OpenDev";
      catalogData.brand.accent = $("bAccent").value.trim();
      catalogData.theme = $("bGlobalTheme").value;
      const tkUrl = $("bTiktok").value.trim();
      if (tkUrl) {
        const socials = catalogData.brand.socials || [];
        const tk = socials.find((s) => s.type === "tiktok");
        if (tk) tk.url = tkUrl;
        else socials.unshift({ label: "TikTok", url: tkUrl, type: "tiktok" });
      }
      const { data } = await apiFetch("/api/catalog/save", {
        method: "POST",
        body: JSON.stringify({ data: catalogData, message: "hub(admin): actualiza marca y tema global" }),
      });
      if (!data.ok) throw new Error(data.error);
      showToast("Marca y tema actualizados (~15s en vivo).", "ok");
    } catch (err) {
      showToast(err.message, "err");
    } finally {
      $("saveBrandBtn").disabled = false;
    }
  });

  // --- BOOT: VERIFICAR SESIÓN AL CARGAR ---
  async function boot() {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get("auth_err");
    if (errParam) {
      const map = {
        google_not_configured: "Google Sign-In aún no tiene credenciales en Cloudflare Secrets.",
        google_email_denied: "Ese correo de Google no está autorizado como administrador.",
        google_state_invalid: "Sesión OAuth expirada. Probá nuevamente.",
        google_token_failed: "Google no pudo completar la verificación.",
      };
      showAuthAlert(map[errParam] || "Error al autenticar con Google.");
    }

    try {
      const { ok, data } = await apiFetch("/api/auth/me");
      if (!ok) return;
      authMeta = data;
      if (data.totpEnabled) $("loginTotpWrap").classList.remove("hidden");
      if (!data.googleReady) $("googleBtnText").textContent = "Continuar con Google (configurar en Secrets)";
      if (!data.configured) {
        showAuthAlert("Primer despliegue: agregá ADMIN_USER, ADMIN_PASS y GITHUB_TOKEN en Cloudflare → Settings → Variables & Secrets.");
      }
      if (data.authenticated && data.user) {
        currentUser = data.user;
        await enterWorkspace();
      }
    } catch {
      $("authStatusHint").textContent = "Vista local · Requiere URL desplegada en Cloudflare";
    }
  }

  boot();
})();
