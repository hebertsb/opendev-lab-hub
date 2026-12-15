(function () {
  const cfg = window.HUB_CONFIG;
  if (!cfg) return;

  const GLOBAL_THEMES = [
    { id: "aurora-pearl", label: "Aurora", dot: "linear-gradient(135deg,#38bdf8,#fb7185,#34d399)" },
    { id: "solar-citrus", label: "Solar", dot: "linear-gradient(135deg,#fb923c,#facc15,#f43f5e)" },
    { id: "ocean-prism", label: "Prism", dot: "linear-gradient(135deg,#2563eb,#06b6d4,#7c3aed)" },
    { id: "mint-studio", label: "Mint", dot: "linear-gradient(135deg,#10b981,#84cc16,#06b6d4)" },
    { id: "berry-pop", label: "Berry", dot: "linear-gradient(135deg,#d946ef,#f43f5e,#7c3aed)" },
    { id: "obsidian-neon", label: "Neon", dot: "linear-gradient(135deg,#06b6d4,#ec4899,#84cc16)" },
  ];

  let currentThemeIdx = Math.max(
    0,
    GLOBAL_THEMES.findIndex((t) => t.id === (localStorage.getItem("opendev_hub_theme") || cfg.theme || "aurora-pearl")),
  );

  function applyGlobalTheme(idx, persist) {
    currentThemeIdx = (idx + GLOBAL_THEMES.length) % GLOBAL_THEMES.length;
    const t = GLOBAL_THEMES[currentThemeIdx];
    document.body.setAttribute("data-theme", t.id);
    const lbl = document.getElementById("themeNameLabel");
    const dot = document.getElementById("themeDot");
    if (lbl) lbl.textContent = t.label;
    if (dot) dot.style.background = t.dot;
    if (persist) localStorage.setItem("opendev_hub_theme", t.id);
  }

  applyGlobalTheme(currentThemeIdx, false);
  const themeCycleBtn = document.getElementById("themeCycleBtn");
  if (themeCycleBtn) {
    themeCycleBtn.addEventListener("click", () => applyGlobalTheme(currentThemeIdx + 1, true));
  }

  const projects = cfg.projects;
  let activeIndex = 0;
  let activeFilter = "all";
  let searchQuery = "";
  let analyticsCache = { totalVisits: 0, todayVisits: 0, projects: {} };
  const viewedInSession = new Set();

  function projectSlug(p) {
    return String(p?.id || p?.name || "app")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function formatNum(n) {
    return Number(n || 0).toLocaleString("es-BO");
  }

  function paintVisitorPill() {
    const cntEl = document.getElementById("visitCountText");
    const todayEl = document.getElementById("visitTodayText");
    if (!cntEl || !todayEl) return;
    const total = Number(analyticsCache.totalVisits || 0);
    const today = Number(analyticsCache.todayVisits || 0);
    cntEl.textContent = `${formatNum(total)} ${total === 1 ? "visita" : "visitas"}`;
    todayEl.textContent = `${formatNum(today)} hoy`;
  }

  function sendAnalyticsHit(payload) {
    const isHttp = location.protocol === "http:" || location.protocol === "https:";
    if (!isHttp) return;
    try {
      const body = JSON.stringify(payload);
      if (payload.type === "project_click" && navigator.sendBeacon) {
        navigator.sendBeacon("/api/analytics/hit", new Blob([body], { type: "text/plain" }));
        return;
      }
      fetch("/api/analytics/hit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && d.ok) {
            analyticsCache = d;
            paintVisitorPill();
            renderCatalog();
          }
        })
        .catch(() => {});
    } catch (_) {}
  }

  function trackProjectView(p) {
    if (!p) return;
    const pid = projectSlug(p);
    if (viewedInSession.has(pid)) return;
    viewedInSession.add(pid);
    sendAnalyticsHit({ type: "project_view", projectId: pid, projectName: p.name });
  }

  function trackProjectClick(p) {
    if (!p) return;
    const pid = projectSlug(p);
    sendAnalyticsHit({ type: "project_click", projectId: pid, projectName: p.name });
  }

  function initAnalytics() {
    const isHttp = location.protocol === "http:" || location.protocol === "https:";
    if (!isHttp) {
      paintVisitorPill();
      return;
    }
    const alreadyVisited = sessionStorage.getItem("opendev_visited_v1");
    if (!alreadyVisited) {
      sessionStorage.setItem("opendev_visited_v1", "1");
      sendAnalyticsHit({ type: "visit" });
    } else {
      fetch("/api/analytics/public")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && d.ok) {
            analyticsCache = d;
            paintVisitorPill();
            renderCatalog();
          }
        })
        .catch(() => {});
    }
  }

  // SVG vectoriales limpios (cero emojis)
  const SOCIAL_SVG = {
    tiktok:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/></svg>',
    github:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12 .5A12 12 0 0 0 8.2 23.9c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.9 1.2 1.9 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.7-2.8 5.7-5.5 6 .4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5Z"/></svg>',
    instagram:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none"/></svg>',
    facebook:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z"/></svg>',
  };

  // Hidratar marca
  document.title = `${cfg.brand.name}${cfg.brand.accent} — Laboratorio Open Source`;
  document.getElementById("brandWordmark").innerHTML =
    `${cfg.brand.name}<span>${cfg.brand.accent}</span>`;
  document.getElementById("heroHeadline").textContent = cfg.brand.headline;
  document.getElementById("heroLead").textContent = cfg.brand.description;
  document.getElementById("footerName").textContent =
    `${cfg.brand.name}${cfg.brand.accent}`;

  document.getElementById("socialLinks").innerHTML = cfg.brand.socials
    .map(
      (s) => `
      <a class="social-icon-btn" href="${s.url}" target="_blank" rel="noopener noreferrer">
        ${SOCIAL_SVG[s.type] || ""}
        <span>${s.label}</span>
      </a>
    `,
    )
    .join("");

  // Actualizar tema cromático vivo + tarjeta spotlight según proyecto activo en la Esfera 3D
  const spotlightEl = document.getElementById("activeSpotlight");
  const spotBadge = document.getElementById("spotBadge");
  const spotTitle = document.getElementById("spotTitle");
  const spotDesc = document.getElementById("spotDesc");
  const spotTags = document.getElementById("spotTags");
  const spotPrimary = document.getElementById("spotPrimary");
  const spotSecondary = document.getElementById("spotSecondary");
  const orbitPills = document.getElementById("orbitPills");

  function applyActiveProject(index, animateSwap) {
    activeIndex = (index + projects.length) % projects.length;
    const p = projects[activeIndex];

    document.documentElement.style.setProperty("--active-accent", p.accent);
    document.documentElement.style.setProperty("--active-gradient", p.gradient);
    document.documentElement.style.setProperty("--active-soft", p.accentSoft);

    spotBadge.textContent = p.badge;
    spotTitle.textContent = p.name;
    spotDesc.textContent = p.description;
    spotTags.innerHTML = p.highlights
      .map((t) => `<span class="chip-tag">${t}</span>`)
      .join("");

    spotPrimary.href = p.primaryAction.url;
    spotPrimary.querySelector(".btn-label").textContent = p.primaryAction.label;

    if (p.secondaryAction) {
      spotSecondary.classList.remove("hidden");
      spotSecondary.href = p.secondaryAction.url;
      spotSecondary.querySelector(".btn-label").textContent = p.secondaryAction.label;
    } else {
      spotSecondary.classList.add("hidden");
    }

    if (animateSwap) {
      spotlightEl.classList.remove("pulse-swap");
      void spotlightEl.offsetWidth;
      spotlightEl.classList.add("pulse-swap");
      trackProjectView(p);
    }

    spotPrimary.onclick = () => trackProjectClick(p);
    spotSecondary.onclick = () => trackProjectClick(p);

    orbitPills.querySelectorAll(".orbit-dot").forEach((dot, i) => {
      dot.classList.toggle("active", i === activeIndex);
    });
  }

  // Puntos rápidos de órbita
  orbitPills.innerHTML = projects
    .map(
      (p, i) =>
        `<button class="orbit-dot ${i === 0 ? "active" : ""}" data-idx="${i}" aria-label="Ver ${p.name}"></button>`,
    )
    .join("");

  // --- CARRUSEL ESFÉRICO 3D CON FÍSICA, ARRASTRE E INERCIA ---
  const sphereScene = document.getElementById("sphereScene");
  const sphereViewport = document.getElementById("sphereViewport");
  const count = projects.length;
  const stepAngle = (Math.PI * 2) / count;

  let currentAngle = 0;
  let targetAngle = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartAngle = 0;
  let lastAutoSpin = performance.now();

  function renderMediaInner(p, preferSecondary) {
    const src = preferSecondary ? p.secondaryImage || p.image : p.image;
    if (src) {
      return `<img src="${src}" alt="${p.name}" loading="eager" />`;
    }
    return `
      <div class="poster-art">
        <div class="poster-ring"></div>
        <div class="poster-code">${p.posterCode || p.badge}</div>
        <div class="poster-name">${p.name}</div>
      </div>
    `;
  }

  const sphereCards = projects.map((p, i) => {
    const card = document.createElement("div");
    card.className = "sphere-card";
    card.style.setProperty("--card-accent", p.accent);
    card.innerHTML = `
      <div class="sphere-card-media" style="background:${p.gradient};">
        ${renderMediaInner(p, false)}
      </div>
      <div class="sphere-card-body">
        <div class="sphere-card-row">
          <span class="sphere-card-title">${p.name}</span>
          <span class="sphere-card-pill" style="background:${p.gradient};">${p.badge}</span>
        </div>
        <p class="sphere-card-sub">${p.tagline}</p>
      </div>
    `;
    card.addEventListener("click", () => {
      if (Math.abs(currentAngle - dragStartAngle) > 0.14 && isDragging) return;
      snapToIndex(i);
    });
    sphereScene.appendChild(card);
    return card;
  });

  function snapToIndex(idx) {
    const targetMod = -idx * stepAngle;
    // Camino angular más corto
    const diff = Math.atan2(
      Math.sin(targetMod - currentAngle),
      Math.cos(targetMod - currentAngle),
    );
    targetAngle = currentAngle + diff;
    lastAutoSpin = performance.now();
    applyActiveProject(idx, true);
  }

  orbitPills.addEventListener("click", (e) => {
    const dot = e.target.closest(".orbit-dot");
    if (!dot) return;
    snapToIndex(Number(dot.dataset.idx));
  });

  document.getElementById("prevOrbit").addEventListener("click", () => {
    snapToIndex((activeIndex - 1 + count) % count);
  });

  document.getElementById("nextOrbit").addEventListener("click", () => {
    snapToIndex((activeIndex + 1) % count);
  });

  sphereViewport.addEventListener("pointerdown", (e) => {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartAngle = targetAngle;
    lastAutoSpin = performance.now();
    sphereViewport.setPointerCapture(e.pointerId);
  });

  sphereViewport.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    targetAngle = dragStartAngle + dx * 0.0085;
  });

  function endDrag() {
    if (!isDragging) return;
    isDragging = false;
    // Encontrar la tarjeta más cercana al frente
    const normalized = ((-targetAngle / stepAngle) % count + count) % count;
    const nearest = Math.round(normalized) % count;
    snapToIndex(nearest);
  }

  sphereViewport.addEventListener("pointerup", endDrag);
  sphereViewport.addEventListener("pointercancel", endDrag);

  function renderSphereLoop(now) {
    // Giro automático suave cada 5.5s si el usuario no interactúa
    if (!isDragging && now - lastAutoSpin > 5500) {
      snapToIndex((activeIndex + 1) % count);
    }

    currentAngle += (targetAngle - currentAngle) * 0.11;

    const w = sphereViewport.clientWidth || 600;
    const h = sphereViewport.clientHeight || 500;
    const rx = Math.min(w * 0.28, 205);
    const ry = Math.min(h * 0.14, 72);

    let frontIdx = 0;
    let maxZ = -Infinity;

    sphereCards.forEach((card, i) => {
      const theta = i * stepAngle + currentAngle;
      const x = Math.sin(theta) * rx;
      const z = Math.cos(theta); // -1 atrás, +1 frente
      const y = Math.sin(theta * 1.0) * ry * 0.45 - z * 16;
      const scale = 0.66 + (z + 1) * 0.21; // 0.66 a 1.08
      const opacity = 0.36 + (z + 1) * 0.32;
      const rotateY = Math.sin(theta) * -22;

      if (z > maxZ) {
        maxZ = z;
        frontIdx = i;
      }

      card.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px), ${(z * 120).toFixed(1)}px) scale(${scale.toFixed(3)}) rotateY(${rotateY.toFixed(1)}deg)`;
      card.style.opacity = opacity.toFixed(3);
      card.style.zIndex = String(Math.round((z + 2) * 20));
      card.style.filter = z < 0 ? `blur(${((0 - z) * 1.4).toFixed(2)}px)` : "none";
      card.classList.toggle("is-front", z > 0.72);
    });

    if (isDragging && frontIdx !== activeIndex) {
      applyActiveProject(frontIdx, false);
    }

    requestAnimationFrame(renderSphereLoop);
  }

  applyActiveProject(0, false);
  requestAnimationFrame(renderSphereLoop);

  // --- SECCIÓN 2: LÁMINAS HORIZONTALES EXPANSIBLES (PROYECTOS PROPIOS) ---
  const ownProjects = projects.filter((p) => p.origin === "own");
  const bladesEl = document.getElementById("expandingBlades");

  bladesEl.innerHTML = ownProjects
    .map(
      (p, idx) => `
      <article class="blade ${idx === 0 ? "expanded" : ""}" data-blade="${idx}" style="background:${p.gradient};">
        <div class="blade-content">
          <span class="blade-badge">${p.badge}</span>
          <div>
            <h3 class="blade-title">${p.name}</h3>
            <div class="blade-details">
              <p class="blade-desc">${p.description}</p>
              <div class="blade-actions">
                <a class="blade-btn solid" data-track-pid="${projectSlug(p)}" data-track-pname="${p.name}" href="${p.primaryAction.url}" target="_blank" rel="noopener noreferrer">${p.primaryAction.label}</a>
                ${
                  p.secondaryAction
                    ? `<a class="blade-btn ghost" data-track-pid="${projectSlug(p)}" data-track-pname="${p.name}" href="${p.secondaryAction.url}" target="_blank" rel="noopener noreferrer">${p.secondaryAction.label}</a>`
                    : ""
                }
              </div>
            </div>
          </div>
        </div>
        <div class="blade-bg-shot">
          ${renderMediaInner(p, true)}
        </div>
      </article>
    `,
    )
    .join("");

  const bladeNodes = Array.from(bladesEl.querySelectorAll(".blade"));
  bladeNodes.forEach((blade, idx) => {
    const activate = () => {
      bladeNodes.forEach((b) => b.classList.remove("expanded"));
      blade.classList.add("expanded");
      trackProjectView(ownProjects[idx]);
    };
    blade.addEventListener("mouseenter", activate);
    blade.addEventListener("click", activate);
  });
  bladesEl.querySelectorAll("[data-track-pid]").forEach((lnk) => {
    lnk.addEventListener("click", () => {
      sendAnalyticsHit({ type: "project_click", projectId: lnk.dataset.trackPid, projectName: lnk.dataset.trackPname });
    });
  });

  // --- DOCK ELÁSTICO + CUERDA ANIMADA + FILTRO CATÁLOGO ---
  const dock = document.getElementById("elasticDock");
  const indicator = document.getElementById("dockIndicator");
  const cordPath = document.getElementById("cordPath");
  const tabs = Array.from(dock.querySelectorAll(".dock-tab"));

  function positionIndicator(tab, pluck) {
    const rect = tab.getBoundingClientRect();
    const parentRect = dock.getBoundingClientRect();
    const left = rect.left - parentRect.left;
    indicator.style.width = `${rect.width}px`;
    indicator.style.transform = `translateX(${left - 5}px)`;

    if (pluck && cordPath) {
      const midX = Math.max(40, Math.min(380, ((left + rect.width / 2) / parentRect.width) * 420));
      let bounce = 0;
      const frames = [17, 2, 14, 6, 11, 8, 9];
      const step = () => {
        if (bounce >= frames.length) return;
        cordPath.setAttribute("d", `M 10 9 Q ${midX.toFixed(0)} ${frames[bounce]} 410 9`);
        bounce++;
        setTimeout(step, 55);
      };
      step();
    }
  }

  window.addEventListener("resize", () => {
    const activeTab = dock.querySelector(".dock-tab.active");
    if (activeTab) positionIndicator(activeTab, false);
  });

  // --- SECCIÓN 3: GRID FLUIDO ADAPTATIVO CON TILT 3D ---
  const fluidGrid = document.getElementById("fluidGrid");
  const resultCounter = document.getElementById("resultCounter");
  const emptyBox = document.getElementById("emptyBox");

  function renderCatalog() {
    const filtered = projects.filter((p) => {
      if (activeFilter === "own" && p.origin !== "own") return false;
      if (activeFilter === "community" && p.origin !== "community") return false;
      if (activeFilter === "windows" && p.category !== "windows") return false;
      if (activeFilter === "ia" && p.category !== "ia") return false;

      if (searchQuery) {
        const hay = [p.name, p.tagline, p.description, p.badge, ...(p.highlights || [])]
          .join(" ")
          .toLowerCase();
        return hay.includes(searchQuery);
      }
      return true;
    });

    resultCounter.textContent = `${filtered.length} ${filtered.length === 1 ? "proyecto" : "proyectos"}`;
    emptyBox.classList.toggle("hidden", filtered.length > 0);

    fluidGrid.innerHTML = filtered
      .map(
        (p) => {
          const pid = projectSlug(p);
          const pStat = analyticsCache.projects?.[pid];
          const interestCount = pStat ? Number(pStat.views || 0) + Number(pStat.clicks || 0) : 0;
          return `
      <article class="catalog-card" style="--card-accent:${p.accent};">
        <div class="catalog-banner" style="background:${p.gradient};">
          ${renderMediaInner(p, false)}
        </div>
        <div class="catalog-body">
          <div class="catalog-head">
            <h3 class="catalog-title">${p.name}</h3>
            <span class="catalog-badge" style="background:${p.gradient};">${p.badge}</span>
          </div>
          <p class="catalog-desc">${p.description}</p>
          <div class="catalog-tags">
            ${p.highlights.map((h) => `<span class="catalog-tag">${h}</span>`).join("")}
            ${
              interestCount > 0
                ? `<span class="card-views-pill"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>${formatNum(interestCount)}</span>`
                : ""
            }
          </div>
          <div class="catalog-footer">
            <a class="catalog-link" data-track-pid="${pid}" data-track-pname="${p.name}" style="background:${p.gradient};" href="${p.primaryAction.url}" target="_blank" rel="noopener noreferrer">
              ${p.primaryAction.label}
            </a>
            ${
              p.secondaryAction
                ? `<a class="catalog-link muted" data-track-pid="${pid}" data-track-pname="${p.name}" href="${p.secondaryAction.url}" target="_blank" rel="noopener noreferrer">Código</a>`
                : ""
            }
          </div>
        </div>
      </article>
    `;
        },
      )
      .join("");

    fluidGrid.querySelectorAll("[data-track-pid]").forEach((lnk) => {
      lnk.addEventListener("click", () => {
        sendAnalyticsHit({ type: "project_click", projectId: lnk.dataset.trackPid, projectName: lnk.dataset.trackPname });
      });
    });

    // Micro tilt 3D suave al pasar el cursor
    fluidGrid.querySelectorAll(".catalog-card").forEach((card) => {
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(900px) rotateX(${(-py * 5).toFixed(2)}deg) rotateY(${(px * 6).toFixed(2)}deg) translateY(-4px)`;
      });
      card.addEventListener("pointerleave", () => {
        card.style.transform = "";
      });
    });
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      activeFilter = tab.dataset.filter || "all";
      positionIndicator(tab, true);
      renderCatalog();
    });
  });

  document.getElementById("searchInput").addEventListener("input", (e) => {
    searchQuery = (e.target.value || "").trim().toLowerCase();
    renderCatalog();
  });

  // Botones magnéticos sutiles
  document.querySelectorAll(".magnetic-btn").forEach((btn) => {
    btn.addEventListener("pointermove", (e) => {
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) * 0.14;
      const dy = (e.clientY - (r.top + r.height / 2)) * 0.18;
      btn.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    });
    btn.addEventListener("pointerleave", () => {
      btn.style.transform = "";
    });
  });

  // Animación de entrada orquestada (siempre visible sin quedarse bloqueado)
  const revealNodes = Array.from(document.querySelectorAll(".reveal-item"));
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.01, rootMargin: "140px 0px" },
  );

  revealNodes.forEach((el, i) => {
    el.style.transitionDelay = `${Math.min(i * 80, 240)}ms`;
    observer.observe(el);
  });

  // Garantiza que todas las secciones se revelen en cascada al cargar
  setTimeout(() => {
    revealNodes.forEach((el) => el.classList.add("in-view"));
  }, 550);

  renderCatalog();
  initAnalytics();
  requestAnimationFrame(() => positionIndicator(tabs[0], false));
})();
