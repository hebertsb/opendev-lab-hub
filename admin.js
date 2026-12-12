(function () {
  const STORAGE_KEY = "opendev_lab_admin_conn_v1";

  const PALETTES = [
    {
      id: "cobalto-cian",
      name: "Cobalto & Cian",
      gradient: "linear-gradient(135deg, #2563EB 0%, #06B6D4 52%, #7C3AED 100%)",
      accent: "#2563EB",
      accentSoft: "rgba(37, 99, 235, 0.16)",
    },
    {
      id: "esmeralda-lima",
      name: "Esmeralda & Lima",
      gradient: "linear-gradient(135deg, #059669 0%, #10B981 55%, #84CC16 100%)",
      accent: "#059669",
      accentSoft: "rgba(5, 150, 105, 0.16)",
    },
    {
      id: "coral-magenta",
      name: "Coral & Magenta",
      gradient: "linear-gradient(135deg, #F43F5E 0%, #FB923C 52%, #D946EF 100%)",
      accent: "#F43F5E",
      accentSoft: "rgba(244, 63, 94, 0.16)",
    },
    {
      id: "indigo-cielo",
      name: "Índigo & Cielo",
      gradient: "linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%)",
      accent: "#4F46E5",
      accentSoft: "rgba(79, 70, 229, 0.15)",
    },
    {
      id: "naranja-rosa",
      name: "Naranja & Rosa",
      gradient: "linear-gradient(135deg, #EA580C 0%, #EC4899 100%)",
      accent: "#EA580C",
      accentSoft: "rgba(234, 88, 12, 0.15)",
    },
    {
      id: "violeta-fucsia",
      name: "Violeta & Fucsia",
      gradient: "linear-gradient(135deg, #7C3AED 0%, #EC4899 55%, #F59E0B 100%)",
      accent: "#7C3AED",
      accentSoft: "rgba(124, 58, 237, 0.16)",
    },
    {
      id: "turquesa-neon",
      name: "Turquesa Neón",
      gradient: "linear-gradient(135deg, #0D9488 0%, #06B6D4 50%, #34D399 100%)",
      accent: "#0D9488",
      accentSoft: "rgba(13, 148, 136, 0.16)",
    },
    {
      id: "rubi-fuego",
      name: "Rubí & Fuego",
      gradient: "linear-gradient(135deg, #DC2626 0%, #F97316 58%, #FACC15 100%)",
      accent: "#DC2626",
      accentSoft: "rgba(220, 38, 38, 0.16)",
    },
    {
      id: "oro-ambar",
      name: "Oro & Ámbar",
      gradient: "linear-gradient(135deg, #D97706 0%, #F59E0B 50%, #F43F5E 100%)",
      accent: "#D97706",
      accentSoft: "rgba(217, 119, 6, 0.16)",
    },
    {
      id: "uva-electrica",
      name: "Uva Eléctrica",
      gradient: "linear-gradient(135deg, #6D28D9 0%, #A855F7 50%, #38BDF8 100%)",
      accent: "#6D28D9",
      accentSoft: "rgba(109, 40, 217, 0.16)",
    },
    {
      id: "oceano-profundo",
      name: "Océano Profundo",
      gradient: "linear-gradient(135deg, #1D4ED8 0%, #0284C7 55%, #10B981 100%)",
      accent: "#1D4ED8",
      accentSoft: "rgba(29, 78, 216, 0.16)",
    },
    {
      id: "aurora-boreal",
      name: "Aurora Boreal",
      gradient: "linear-gradient(135deg, #10B981 0%, #06B6D4 50%, #8B5CF6 100%)",
      accent: "#0891B2",
      accentSoft: "rgba(8, 145, 178, 0.16)",
    },
  ];

  // Estado
  let catalogData = window.HUB_CONFIG
    ? JSON.parse(JSON.stringify(window.HUB_CONFIG))
    : { brand: { name: "OpenDev", accent: ".lab", headline: "", description: "", socials: [] }, projects: [] };
  let catalogSha = null;
  let isConnected = false;
  let selectedPaletteIdx = 0;
  let selectedOrigin = "own";
  let pendingImageBase64 = null; // JPEG base64 sin prefijo data:
  let pendingImagePreview = null;
  let dirtyList = false;

  // Elementos
  const $ = (id) => document.getElementById(id);
  const connPill = $("connPill");
  const connFormWrap = $("connFormWrap");
  const toggleConnBtn = $("toggleConnBtn");
  const toastEl = $("toast");

  let toastTimer = null;
  function showToast(msg, kind = "") {
    toastEl.textContent = msg;
    toastEl.className = `toast ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 4200);
  }

  // Helpers Base64 UTF-8 seguros para GitHub Contents API
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s+/g, ""));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function parseCatalogJs(raw) {
    const cleaned = raw
      .replace(/^[\s\S]*?window\.HUB_CONFIG\s*=\s*/, "")
      .replace(/;\s*$/, "")
      .trim();
    return JSON.parse(cleaned);
  }

  function serializeCatalogJs(obj) {
    return `window.HUB_CONFIG = ${JSON.stringify(obj, null, 2)};\n`;
  }

  function slugify(str) {
    return (str || "proyecto")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "proyecto";
  }

  function getConn() {
    return {
      owner: $("ghOwner").value.trim(),
      repo: $("ghRepo").value.trim(),
      branch: $("ghBranch").value.trim() || "main",
      token: $("ghToken").value.trim(),
    };
  }

  function saveConnLocal() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(getConn()));
  }

  function loadConnLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!saved) return false;
      if (saved.owner) $("ghOwner").value = saved.owner;
      if (saved.repo) $("ghRepo").value = saved.repo;
      if (saved.branch) $("ghBranch").value = saved.branch;
      if (saved.token) $("ghToken").value = saved.token;
      return Boolean(saved.owner && saved.repo && saved.token);
    } catch {
      return false;
    }
  }

  async function ghRequest(path, options = {}) {
    const { token } = getConn();
    const headers = {
      Accept: "application/vnd.github+json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(`https://api.github.com${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Error GitHub (${res.status})`);
    }
    return data;
  }

  async function connectAndLoad(silent = false) {
    const { owner, repo, branch, token } = getConn();
    if (!owner || !repo || !token) {
      if (!silent) showToast("Completá usuario, repositorio y token de GitHub.", "err");
      return;
    }
    $("connectBtn").disabled = true;
    $("connectBtn").textContent = "Conectando...";
    try {
      const file = await ghRequest(
        `/repos/${owner}/${repo}/contents/catalog.js?ref=${encodeURIComponent(branch)}`,
      );
      catalogSha = file.sha;
      catalogData = parseCatalogJs(base64ToUtf8(file.content));
      isConnected = true;
      saveConnLocal();

      connPill.textContent = `Conectado · ${catalogData.projects.length} proyectos`;
      connPill.classList.add("ok");
      connFormWrap.classList.add("hidden");
      toggleConnBtn.classList.remove("hidden");
      hydrateBrandFields();
      renderProjectList();
      if (!silent) showToast("Conectado a GitHub. Catálogo sincronizado.", "ok");
    } catch (err) {
      isConnected = false;
      connPill.textContent = "Error conexión";
      connPill.classList.remove("ok");
      showToast(`No se pudo conectar: ${err.message}`, "err");
    } finally {
      $("connectBtn").disabled = false;
      $("connectBtn").textContent = "Conectar y cargar catálogo";
    }
  }

  async function commitCatalog(commitMsg) {
    const { owner, repo, branch } = getConn();
    if (!isConnected) {
      throw new Error("Primero conectá tu repositorio de GitHub arriba.");
    }
    // Refrescar SHA más reciente antes de escribir para evitar conflictos
    const latest = await ghRequest(
      `/repos/${owner}/${repo}/contents/catalog.js?ref=${encodeURIComponent(branch)}`,
    );
    catalogSha = latest.sha;

    const res = await ghRequest(`/repos/${owner}/${repo}/contents/catalog.js`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: commitMsg,
        content: utf8ToBase64(serializeCatalogJs(catalogData)),
        sha: catalogSha,
        branch,
      }),
    });
    catalogSha = res.content.sha;
    connPill.textContent = `Conectado · ${catalogData.projects.length} proyectos`;
  }

  async function uploadImageToRepo(slug, base64Body) {
    const { owner, repo, branch } = getConn();
    const assetPath = `assets/${slug}-${Date.now().toString(36)}.jpg`;
    await ghRequest(`/repos/${owner}/${repo}/contents/${assetPath}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `assets: agrega captura para ${slug}`,
        content: base64Body,
        branch,
      }),
    });
    return `./${assetPath}`;
  }

  // Comprimir imagen desde el celular/PC en Canvas (max 1280px, JPEG 0.86)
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
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
          resolve({
            dataUrl,
            base64: dataUrl.split(",")[1],
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Autocompletar desde cualquier link de repositorio GitHub
  $("autofillBtn").addEventListener("click", async () => {
    const rawUrl = $("repoLookupUrl").value.trim();
    const match = rawUrl.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
    if (!match) {
      showToast("Pegá un link válido de GitHub (ej. https://github.com/usuario/repo).", "err");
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
        const relRes = await fetch(`https://api.github.com/repos/${rOwner}/${rRepo}/releases/latest`);
        if (relRes.ok) latestRelease = await relRes.json();
      } catch {
        // Sin release publicado
      }

      const isOwn = rOwner.toLowerCase() === $("ghOwner").value.trim().toLowerCase();
      setOrigin(isOwn ? "own" : "community");

      $("fName").value = repoInfo.name
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      $("fBadge").value = latestRelease?.tag_name || (isOwn ? "Open Source" : "Radar");
      $("fTagline").value = (repoInfo.description || `Proyecto Open Source ${repoInfo.name}`).slice(0, 96);
      $("fDescription").value =
        repoInfo.description || `Repositorio Open Source disponible en GitHub (${rOwner}/${rRepo}).`;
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

  // Render Swatches
  const swatchRow = $("swatchRow");
  swatchRow.innerHTML = PALETTES.map(
    (pal, idx) =>
      `<button type="button" class="swatch-btn ${idx === 0 ? "active" : ""}" data-p="${idx}" style="background:${pal.gradient};" title="${pal.name}"></button>`,
  ).join("");

  swatchRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".swatch-btn");
    if (!btn) return;
    setPalette(Number(btn.dataset.p));
  });

  function setPalette(idx) {
    selectedPaletteIdx = idx;
    swatchRow.querySelectorAll(".swatch-btn").forEach((b, i) => {
      b.classList.toggle("active", i === idx);
    });
    updateLivePreview();
  }

  function setOrigin(val) {
    selectedOrigin = val;
    $("originSeg").querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === val);
    });
    updateLivePreview();
  }

  $("originSeg").addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    setOrigin(btn.dataset.val);
  });

  // Subida de imagen
  $("fImageFile").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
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
    const tagline = $("fTagline").value.trim() || "Tu descripción corta aparecerá aquí y en la esfera 3D.";
    const imgSrc = pendingImagePreview || $("fExistingImage").value;

    $("livePreview").innerHTML = `
      <div class="pv-banner" style="background:${pal.gradient};">
        ${
          imgSrc
            ? `<img src="${imgSrc}" alt="${name}" />`
            : `<div class="pv-poster">${name}</div>`
        }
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

  ["fName", "fBadge", "fTagline", "fPosterCode"].forEach((id) => {
    $(id).addEventListener("input", updateLivePreview);
  });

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

  // Publicar o actualizar proyecto
  $("projectForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isConnected) {
      showToast("Conectá primero tu repositorio de GitHub arriba.", "err");
      connFormWrap.classList.remove("hidden");
      return;
    }

    const name = $("fName").value.trim();
    const primaryUrl = $("fPrimaryUrl").value.trim();
    if (!name || !primaryUrl) {
      showToast("Completá al menos el Nombre y el Link principal.", "err");
      return;
    }

    const pal = PALETTES[selectedPaletteIdx];
    const slug = slugify(name);
    const editIdx = Number($("editingIndex").value);

    $("publishBtn").disabled = true;
    $("publishBtn").textContent = "Subiendo a GitHub...";

    try {
      let imagePath = $("fExistingImage").value.trim() || null;
      if (pendingImageBase64) {
        imagePath = await uploadImageToRepo(slug, pendingImageBase64);
      }

      const highlights = $("fHighlights")
        .value.split(",")
        .map((s) => s.trim())
        .filter(Boolean);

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
        primaryAction: {
          label: $("fPrimaryLabel").value.trim() || "Ver en GitHub",
          url: primaryUrl,
        },
        ...($("fSecondaryUrl").value.trim()
          ? {
              secondaryAction: {
                label: $("fSecondaryLabel").value.trim() || "Ver código",
                url: $("fSecondaryUrl").value.trim(),
              },
            }
          : {}),
      };

      if (editIdx >= 0) {
        catalogData.projects[editIdx] = {
          ...catalogData.projects[editIdx],
          ...newObj,
        };
        await commitCatalog(`hub: actualiza ${name}`);
        showToast(`"${name}" actualizado. En ~15s estará en vivo.`, "ok");
      } else {
        catalogData.projects.unshift(newObj);
        await commitCatalog(`hub: agrega ${name}`);
        showToast(`"${name}" publicado. En ~15s aparecerá en tu web.`, "ok");
      }

      dirtyList = false;
      $("saveOrderBtn").classList.add("hidden");
      renderProjectList();
      resetForm();
    } catch (err) {
      showToast(`Error al publicar: ${err.message}`, "err");
    } finally {
      $("publishBtn").disabled = false;
      $("publishBtn").textContent =
        Number($("editingIndex").value) >= 0 ? "Guardar edición en vivo" : "Publicar en la web ahora";
    }
  });

  // Lista de proyectos publicados
  function renderProjectList() {
    const list = catalogData.projects || [];
    $("listCount").textContent = `${list.length} publicaciones activas en el catálogo`;

    $("projectList").innerHTML = list
      .map(
        (p, i) => `
      <div class="item-row">
        <div class="item-left">
          <div class="item-dot" style="background:${p.gradient};">
            ${p.image ? `<img src="${p.image}" alt="" />` : ""}
          </div>
          <div class="item-meta">
            <div class="item-title">${p.name}</div>
            <div class="item-sub">${p.origin === "own" ? "Propio" : "De videos"} · ${p.badge}</div>
          </div>
        </div>
        <div class="item-actions">
          <button class="icon-act" data-act="up" data-i="${i}" title="Subir">↑</button>
          <button class="icon-act" data-act="down" data-i="${i}" title="Bajar">↓</button>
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
      if (!confirm(`¿Eliminar "${list[i].name}" del catálogo?`)) return;
      list.splice(i, 1);
      dirtyList = true;
      $("saveOrderBtn").classList.remove("hidden");
      renderProjectList();
      showToast("Eliminado en borrador. Tocá 'Guardar cambios' para aplicar en la web.");
    } else if (act === "edit") {
      const p = list[i];
      $("editingIndex").value = String(i);
      $("formHeading").textContent = `Editando: ${p.name}`;
      $("publishBtn").textContent = "Guardar edición en vivo";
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
    $("saveOrderBtn").textContent = "Guardando...";
    try {
      await commitCatalog("hub: actualiza orden/lista de proyectos");
      dirtyList = false;
      $("saveOrderBtn").classList.add("hidden");
      showToast("Cambios guardados en GitHub. Tu web se actualizará en ~15s.", "ok");
    } catch (err) {
      showToast(err.message, "err");
    } finally {
      $("saveOrderBtn").disabled = false;
      $("saveOrderBtn").textContent = "Guardar cambios";
    }
  });

  // Marca, tema global y redes
  function hydrateBrandFields() {
    $("bName").value = catalogData.brand?.name || "OpenDev";
    $("bAccent").value = catalogData.brand?.accent || ".lab";
    const themeSel = $("bGlobalTheme");
    if (themeSel) themeSel.value = catalogData.theme || "aurora-pearl";
    const tk = (catalogData.brand?.socials || []).find((s) => s.type === "tiktok");
    $("bTiktok").value = tk?.url || "";
  }

  $("saveBrandBtn").addEventListener("click", async () => {
    if (!isConnected) {
      showToast("Conectá primero tu repositorio de GitHub arriba.", "err");
      return;
    }
    $("saveBrandBtn").disabled = true;
    $("saveBrandBtn").textContent = "Actualizando...";
    try {
      catalogData.brand.name = $("bName").value.trim() || "OpenDev";
      catalogData.brand.accent = $("bAccent").value.trim();
      const themeSel = $("bGlobalTheme");
      if (themeSel) catalogData.theme = themeSel.value;
      const tkUrl = $("bTiktok").value.trim();
      if (tkUrl) {
        const socials = catalogData.brand.socials || [];
        const tk = socials.find((s) => s.type === "tiktok");
        if (tk) tk.url = tkUrl;
        else socials.unshift({ label: "TikTok", url: tkUrl, type: "tiktok" });
      }
      await commitCatalog("hub: actualiza marca, tema y redes");
      showToast("Marca y tema actualizados en GitHub.", "ok");
    } catch (err) {
      showToast(err.message, "err");
    } finally {
      $("saveBrandBtn").disabled = false;
      $("saveBrandBtn").textContent = "Actualizar marca y tema en GitHub";
    }
  });

  // Botones conexión
  $("connectBtn").addEventListener("click", () => connectAndLoad(false));
  toggleConnBtn.addEventListener("click", () => connFormWrap.classList.toggle("hidden"));
  $("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    $("ghToken").value = "";
    isConnected = false;
    connPill.textContent = "Sin conectar";
    connPill.classList.remove("ok");
    connFormWrap.classList.remove("hidden");
    showToast("Token eliminado de este dispositivo.");
  });

  // Init
  hydrateBrandFields();
  renderProjectList();
  updateLivePreview();
  if (loadConnLocal()) {
    connectAndLoad(true);
  }
})();
