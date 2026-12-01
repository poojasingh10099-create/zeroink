/* ID Card Studio - Main Client Controller */
(function () {
  const state = {
    projects: [],
    activeProject: null,
    cards: [],
    statusFilter: "all",
    searchQuery: "",
    cropTarget: null, // "card" | "quick"
    cropImg: null,
    crop: { x: 0, y: 0, scale: 1, bright: 100, dragging: false, lx: 0, ly: 0 },
    tempCardPhoto: "",
    tempQuickPhoto: "",
    sampleDesignerPhoto: "",
    quickBatch: [],
    parsedCsvRows: [],
    lastPdfBlob: null,
    lastPdfName: "id_cards.pdf",
    previewCard: null,
    designerProject: null,
    customTemplates: [],
    account: null,
    studioStats: { projects: 0, cards: 0, custom_templates: 0, photos: 0 },
    tempProfileAvatar: "",
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  const API_BASE = String(window.ZEROINK_API_BASE || "").replace(/\/+$/, "");

  function apiUrl(path) {
    return path.startsWith("http") ? path : `${API_BASE}${path}`;
  }

  async function api(url, opts = {}) {
    const res = await fetch(apiUrl(url), {
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    $(`tab-${tabName}`).classList.add("active");
    document.querySelector(`.nav-btn[data-tab="${tabName}"]`)?.classList.add("active");

    if (tabName === "home") renderHomeDashboard();
    if (tabName === "quick") initQuickTab();
    if (tabName === "designer") initDesignerTab();
    if (tabName === "print") renderPrintHub();
    if (tabName === "settings") renderSettingsTab();
  }

  function goHome() {
    state.activeProject = null;
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
    switchTab("home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Modal close bindings
  document.querySelectorAll("dialog [data-close]").forEach((btn) => {
    btn.addEventListener("click", () => btn.closest("dialog").close());
  });

  // Navigation
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.tab === "home") goHome();
      else switchTab(btn.dataset.tab);
    });
  });
  $("btnTopHome").addEventListener("click", goHome);
  $("brandHomeBtn").addEventListener("click", goHome);
  $("btnTopSettings").addEventListener("click", () => switchTab("settings"));
  $("btnSettingsBack").addEventListener("click", goHome);

  // Home Dashboard Feature Tiles
  $("tileSerialSnap").addEventListener("click", () => openSerialSnapper(null));
  $("tileBulkExcel").addEventListener("click", () => openBulkWizard("new"));
  $("tileOrders").addEventListener("click", () => {
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
    switchTab("projects");
  });
  $("tileQuickCard").addEventListener("click", () => switchTab("quick"));
  $("tileTemplates").addEventListener("click", () => switchTab("designer"));
  $("tilePrintHub").addEventListener("click", () => switchTab("print"));
  $("btnHomeNewOrder").addEventListener("click", () => $("btnNewProject").click());
  $("btnHomeAllTemplates").addEventListener("click", () => switchTab("designer"));
  $("btnHomeViewAllOrders").addEventListener("click", () => {
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
    switchTab("projects");
  });

  function getSampleAvatarSvg(tpl, idx = 0) {
    const pal = [
      { bg: "#dbeafe", shirt: "#1e40af", skin: "#f5c6a5", hair: "#1e293b" },
      { bg: "#ede9fe", shirt: "#5b21b6", skin: "#eab38f", hair: "#292524" },
      { bg: "#d1fae5", shirt: "#065f46", skin: "#f1c29b", hair: "#0f172a" },
      { bg: "#fee2e2", shirt: "#991b1b", skin: "#e0a984", hair: "#1c1917" },
    ][idx % 4];
    const isFemale = /ananya|priya|sneha|meera|kavya|dr\.|nurse/i.test(tpl?.sample_name || "");
    const hairSvg = isFemale
      ? `<path d="M22 44c0-18 10-28 28-28s28 10 28 28v18c0 4-5 4-7 0V42c-4-7-11-11-21-11s-17 4-21 11v20c-2 4-7 4-7 0V44z" fill="${pal.hair}"/>`
      : `<path d="M26 37c1-13 11-21 24-21 12 0 22 8 24 21-4-6-13-10-24-10s-20 4-24 10z" fill="${pal.hair}"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120"><rect width="100" height="120" fill="${pal.bg}"/><path d="M16 120c3-24 16-36 34-36s31 12 34 36z" fill="${pal.shirt}"/><path d="M44 84h12l-2 22h-8z" fill="#ffffff" opacity="0.88"/><circle cx="50" cy="48" r="21" fill="${pal.skin}"/>${hairSvg}<circle cx="43" cy="48" r="2.2" fill="#0f172a"/><circle cx="57" cy="48" r="2.2" fill="#0f172a"/><path d="M44 58q6 4 12 0" stroke="#9a3412" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function renderHomeTemplateStrip() {
    const strip = $("homeTemplateStrip");
    if (!strip) return;
    const builtIn = (window.TemplateGallery && window.TemplateGallery.list) || [];
    const previewList = [
      ...state.customTemplates.slice(0, 2).map((ct) => ({ ...ct, isCustom: true })),
      ...builtIn.slice(0, 6),
    ];
    strip.innerHTML = "";
    previewList.forEach((tpl, idx) => {
      const card = document.createElement("div");
      card.className = "home-tpl-card";
      card.innerHTML = `<canvas></canvas><span>${esc(tpl.name)}</span>`;
      card.addEventListener("click", () => {
        pendingHomeTemplate = tpl;
        switchTab("designer");
      });
      strip.appendChild(card);

      const fakeProj = tpl.isCustom
        ? {
            orientation: tpl.orientation,
            use_custom_bg: true,
            custom_front_bg: tpl.front_bg,
            custom_layout: tpl.layout || {},
            photo_shape: tpl.photo_shape || "rounded",
            font_family: tpl.font_family || "sans",
            text_color: tpl.text_color || "#0f172a",
            accent_color: tpl.accent_color || "#1d4ed8",
            fields: [{ key: "f1", label: "Class" }],
          }
        : {
            ...tpl,
            fields: [{ key: "f1", label: "Dept / Class" }, { key: "f2", label: "Mobile" }],
            back_fields: [],
            show_qr: true,
          };
      const fakeCard = {
        card_code: tpl.sample_code || "101",
        full_name: tpl.sample_name || "AARAV SHARMA",
        fields: { f1: (tpl.category || "ID").toUpperCase(), f2: "98765 43210" },
        photo_data: getSampleAvatarSvg(tpl, idx),
      };
      window.CardRenderer.renderCardFace(card.querySelector("canvas"), fakeProj, fakeCard, "front", 0.2);
    });
  }

  function renderHomeDashboard() {
    const totalOrders = state.projects.length;
    const totalCards = state.projects.reduce((acc, p) => acc + Number(p.total_cards || 0), 0);
    $("homeStatsPill").textContent = `${totalOrders} Orders • ${totalCards} Cards`;
    const recentGrid = $("homeRecentGrid");
    const recent = state.projects.slice(0, 4);
    if (!recent.length) {
      recentGrid.innerHTML = `<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px;">No orders yet — tap <strong>+ New Order</strong> above!</div>`;
      return;
    }
    recentGrid.innerHTML = recent
      .map((p) => {
        const total = Number(p.total_cards || 0);
        const pending = Number(p.pending_cards || 0);
        const initials = (p.name || "ID")
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0].toUpperCase())
          .join("") || "ID";
        const bg = p.accent_color || "#2563eb";
        return `
          <div class="recent-tonal-row" data-homepid="${esc(p.id)}">
            <div class="recent-avatar" style="background:${esc(bg)};">${esc(initials)}</div>
            <div class="person-info">
              <h4>${esc(p.name)} ${pending ? `<span class="pill pending" style="font-size:10px;margin-left:4px;">${pending} Pending</span>` : ""}</h4>
              <div class="person-meta">${esc(p.org_name || p.category.toUpperCase())} • ${total} cards • ${esc(p.orientation)}</div>
            </div>
            <span class="recent-chev">›</span>
          </div>
        `;
      })
      .join("");
    recentGrid.querySelectorAll("[data-homepid]").forEach((el) => {
      el.addEventListener("click", () => openProject(el.dataset.homepid));
    });
  }

  // Onboarding Welcome Guide + Shortcuts
  if (localStorage.getItem("idstudio_hide_guide") === "1") {
    $("welcomeGuide").classList.add("hidden");
  }
  $("btnDismissGuide").addEventListener("click", () => {
    $("welcomeGuide").classList.add("hidden");
    localStorage.setItem("idstudio_hide_guide", "1");
  });
  $("btnShowGuide").addEventListener("click", () => {
    localStorage.removeItem("idstudio_hide_guide");
    $("welcomeGuide").classList.remove("hidden");
    switchTab("projects");
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
  });
  $("shortcutSerialSnap").addEventListener("click", () => openSerialSnapper(state.activeProject ? state.activeProject.id : null));
  $("shortcutBulkWizard").addEventListener("click", () => openBulkWizard("new"));
  $("shortcutNewOrder").addEventListener("click", () => $("btnNewProject").click());
  $("shortcutQuickCard").addEventListener("click", () => switchTab("quick"));
  $("shortcutTemplates").addEventListener("click", () => switchTab("designer"));
  $("shortcutPrintHub").addEventListener("click", () => switchTab("print"));

  // ================= PROJECTS LIST =================
  async function loadProjects() {
    const data = await api("/api/projects");
    state.projects = data.projects || [];
    renderHomeDashboard();
    renderProjectsGrid();
    populateProjectSelectors();
    if (state.activeProject) {
      const updated = state.projects.find((p) => p.id === state.activeProject.id);
      if (updated) state.activeProject = updated;
    }
  }

  function renderProjectsGrid() {
    const grid = $("projectsGrid");
    if (!state.projects.length) {
      grid.innerHTML = `<div class="empty-state">Koi order nahi hai. Upar <strong>+ New Order</strong> par click karke start karein!</div>`;
      return;
    }
    grid.innerHTML = state.projects
      .map((p, idx) => {
        const total = Number(p.total_cards || 0);
        const pending = Number(p.pending_cards || 0);
        const approved = Number(p.approved_cards || 0);
        const printed = Number(p.printed_cards || 0);
        return `
          <div class="card-box project-card" data-pid="${esc(p.id)}" style="--i:${idx};--proj-accent:${esc(p.accent_color || '#2563eb')};--proj-sec:${esc(p.secondary_color || '#0f172a')};">
            <div class="project-head">
              <div>
                <h3 style="margin:0 0 2px;font-size:15.5px;">${esc(p.name)}</h3>
                <div style="font-size:12px;color:var(--muted);">${esc(p.org_name || "No Org Name")} • ${esc(p.orientation)}</div>
              </div>
              <span class="cat-badge ${esc(p.category)}">${esc(p.category)}</span>
            </div>
            <div class="stat-row">
              <span class="pill">${total} Total</span>
              ${pending ? `<span class="pill pending">${pending} Pending</span>` : ""}
              <span class="pill approved">${approved} Approved</span>
              ${printed ? `<span class="pill printed">${printed} Printed</span>` : ""}
            </div>
            <div class="project-foot">
              <button type="button" class="btn btn-secondary btn-sm" style="padding:3px 9px;font-size:11px;" data-renamepid="${esc(p.id)}">✏️ Rename</button>
              <span>Open →</span>
            </div>
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-renamepid]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        renameProjectById(btn.dataset.renamepid);
      });
    });

    grid.querySelectorAll(".project-card").forEach((el) => {
      el.addEventListener("click", () => openProject(el.dataset.pid));
    });
  }

  async function renameProjectById(pid) {
    const proj = state.projects.find((p) => p.id === pid) || state.activeProject;
    if (!proj) return;
    const newName = prompt("Enter new folder / order name:", proj.name);
    if (!newName || !newName.trim() || newName.trim() === proj.name) return;
    const res = await api(`/api/projects/${encodeURIComponent(pid)}`, {
      method: "PUT",
      body: JSON.stringify({ name: newName.trim() }),
    });
    if (state.activeProject && state.activeProject.id === pid) {
      state.activeProject = res.project;
      $("projTitle").textContent = res.project.name;
    }
    await loadProjects();
    if ($("dlgSerialSnap").open) {
      $("serialProjectSelect").innerHTML = state.projects
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.category)})</option>`)
        .join("");
      $("serialProjectSelect").value = pid;
    }
    toast("Folder renamed!");
  }

  function populateProjectSelectors() {
    const opts = state.projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.category)})</option>`)
      .join("");
    $("quickProjectSelect").innerHTML = opts;
    $("designerProjectSelect").innerHTML = opts;
  }

  function findAnyTemplateById(id) {
    const custom = state.customTemplates.find((t) => t.id === id);
    if (custom) {
      return {
        isCustom: true,
        orientation: custom.orientation,
        use_custom_bg: true,
        custom_front_bg: custom.front_bg,
        custom_back_bg: custom.back_bg,
        custom_layout: custom.layout || {},
        photo_shape: custom.photo_shape || "rounded",
        font_family: custom.font_family || "sans",
        text_color: custom.text_color || "#0f172a",
        accent_color: custom.accent_color || "#1d4ed8",
      };
    }
    return window.TemplateGallery && window.TemplateGallery.findById(id);
  }

  function populateNewOrderTemplates(category) {
    const builtIn = (window.TemplateGallery && window.TemplateGallery.list) || [];
    const filtered = builtIn.filter((t) => t.category === category);
    const items = filtered.length ? filtered : builtIn;
    const customOpts = state.customTemplates.map(
      (t) => `<option value="${esc(t.id)}">⭐ ${esc(t.name)} (${esc(t.orientation)})</option>`
    );
    const builtOpts = items.map(
      (t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.orientation)})</option>`
    );
    $("newProjTemplate").innerHTML = [...customOpts, ...builtOpts].join("");
    const first = state.customTemplates[0] || items[0];
    if (first) $("newProjOrient").value = first.orientation;
  }

  if (window.FieldRules) {
    window.FieldRules.bindInputRule($("newProjName"), { key: "proj_name", label: "Order / Project Name", rule: "letters_needed", required: true });
    window.FieldRules.bindInputRule($("newProjOrg"), { key: "org_name", label: "Organization Name", rule: "letters_needed", required: true });
    window.FieldRules.bindInputRule($("newProjPhone"), { key: "org_phone", label: "Phone", rule: "phone", required: false });
    window.FieldRules.bindInputRule($("newProjAddr"), { key: "address", label: "Address", rule: "address", required: false });
  }

  $("btnNewProject").addEventListener("click", () => {
    $("formNewProject").reset();
    if (window.FieldRules) window.FieldRules.clearContainerErrors($("dlgNewProject"));
    populateNewOrderTemplates($("newProjCat").value);
    $("dlgNewProject").showModal();
  });

  $("newProjCat").addEventListener("change", (e) => {
    populateNewOrderTemplates(e.target.value);
  });

  $("newProjTemplate").addEventListener("change", (e) => {
    const tpl = findAnyTemplateById(e.target.value);
    if (tpl) $("newProjOrient").value = tpl.orientation;
  });

  $("formNewProject").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (window.FieldRules) {
      const check = window.FieldRules.validateFormInputs([
        { el: $("newProjName"), key: "proj_name", label: "Order / Project Name", rule: "letters_needed", required: true },
        { el: $("newProjOrg"), key: "org_name", label: "Organization Name", rule: "letters_needed", required: true },
        { el: $("newProjPhone"), key: "org_phone", label: "Phone", rule: "phone", required: false },
        { el: $("newProjAddr"), key: "address", label: "Address", rule: "address", required: false },
      ]);
      if (!check.ok) {
        if (check.firstBad) check.firstBad.focus();
        return toast(check.errors[0]);
      }
    }
    try {
      const tpl = findAnyTemplateById($("newProjTemplate").value);
      const payload = {
        category: $("newProjCat").value,
        name: $("newProjName").value.trim(),
        org_name: $("newProjOrg").value.trim(),
        org_subtitle: $("newProjSub").value.trim(),
        org_phone: $("newProjPhone").value.trim(),
        org_address: $("newProjAddr").value.trim(),
        orientation: $("newProjOrient").value,
        ...(tpl ? (tpl.isCustom ? {
          use_custom_bg: true,
          custom_front_bg: tpl.custom_front_bg,
          custom_back_bg: tpl.custom_back_bg,
          custom_layout: tpl.custom_layout,
          photo_shape: tpl.photo_shape,
          font_family: tpl.font_family,
          text_color: tpl.text_color,
          accent_color: tpl.accent_color,
        } : {
          template_style: tpl.template_style,
          accent_color: tpl.accent_color,
          secondary_color: tpl.secondary_color,
          photo_shape: tpl.photo_shape,
          bg_pattern: tpl.bg_pattern,
        }) : {}),
      };
      const res = await api("/api/projects", { method: "POST", body: JSON.stringify(payload) });
      $("dlgNewProject").close();
      await loadProjects();
      openProject(res.project.id);
      toast("Order created!");
    } catch (err) {
      toast(err.message);
    }
  });

  // ================= PROJECT DETAIL =================
  async function openProject(pid) {
    switchTab("projects");
    const data = await api(`/api/projects/${encodeURIComponent(pid)}/cards`);
    state.activeProject = data.project;
    state.cards = data.cards || [];
    state.statusFilter = "all";
    state.searchQuery = "";
    $("cardSearchInput").value = "";
    document.querySelectorAll("#statusFilters .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.status === "all");
    });

    $("projectsListView").classList.add("hidden");
    $("projectDetailView").classList.remove("hidden");
    $("projTitle").textContent = state.activeProject.name;
    $("projMeta").textContent = `${state.activeProject.org_name} • ${state.activeProject.category.toUpperCase()} • ${state.activeProject.orientation}`;
    renderCardsList();
  }

  $("btnBackProjects").addEventListener("click", async () => {
    state.activeProject = null;
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
    await loadProjects();
  });

  $("btnRenameProject").addEventListener("click", () => {
    if (!state.activeProject) return;
    renameProjectById(state.activeProject.id);
  });

  $("btnEditProjectTemplate").addEventListener("click", () => {
    if (!state.activeProject) return;
    switchTab("designer");
    $("designerProjectSelect").value = state.activeProject.id;
    loadDesignerProject(state.activeProject.id);
  });

  $("btnDeleteProject").addEventListener("click", async () => {
    if (!state.activeProject) return;
    if (!confirm(`Delete "${state.activeProject.name}" and all its cards?`)) return;
    await api(`/api/projects/${encodeURIComponent(state.activeProject.id)}`, { method: "DELETE" });
    state.activeProject = null;
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
    await loadProjects();
    toast("Order deleted");
  });

  function renderCardsList() {
    const pendingList = state.cards.filter((c) => c.status === "pending");
    if (pendingList.length > 0) {
      $("pendingBanner").classList.remove("hidden");
      $("pendingBannerText").textContent = `${pendingList.length} card(s) submitted via shared link waiting for approval`;
    } else {
      $("pendingBanner").classList.add("hidden");
    }

    const q = state.searchQuery.toLowerCase();
    const filtered = state.cards.filter((c) => {
      if (state.statusFilter !== "all" && c.status !== state.statusFilter) return false;
      if (!q) return true;
      const hay = `${c.full_name} ${c.card_code} ${JSON.stringify(c.fields)}`.toLowerCase();
      return hay.includes(q);
    });

    const listEl = $("cardsList");
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state">No cards match this filter. Click <strong>+ Add Card</strong> or <strong>Share Form Link</strong>!</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((c) => {
        const subParts = Object.values(c.fields || {}).filter(Boolean).slice(0, 3).join(" • ");
        const statusCls = c.status === "pending" ? "pending" : c.status === "printed" ? "printed" : "approved";
        const warnNoPhoto = !c.photo_data ? `<span class="pill pending">No Photo</span>` : "";
        return `
          <div class="person-row" data-cid="${esc(c.id)}">
            ${c.photo_data ? `<img class="person-thumb" src="${c.photo_data}" alt="" />` : `<div class="person-thumb" style="display:grid;place-items:center;font-size:10px;color:#64748b;">NO IMG</div>`}
            <div class="person-info">
              <h4>${esc(c.full_name)} <span class="pill ${statusCls}" style="font-size:10px;margin-left:4px;">${esc(c.status)}</span> ${warnNoPhoto}</h4>
              <div class="person-meta">${esc(c.card_code || "No ID")} • ${esc(subParts)}</div>
            </div>
            <div class="person-actions">
              ${c.status === "pending" ? `<button class="btn btn-success btn-sm" data-act="approve">Approve</button>` : ""}
              <button class="btn btn-secondary btn-sm" data-act="preview">View</button>
              <button class="btn btn-secondary btn-sm" data-act="edit">Edit</button>
              <button class="btn btn-danger btn-sm" data-act="del">✕</button>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll(".person-row").forEach((row) => {
      const cid = row.dataset.cid;
      const card = state.cards.find((x) => x.id === cid);
      row.querySelectorAll("button[data-act]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const act = btn.dataset.act;
          if (act === "preview") openCardPreview(state.activeProject, card);
          if (act === "edit") openCardFormModal(card);
          if (act === "approve") {
            await api(`/api/cards/${encodeURIComponent(cid)}`, {
              method: "PUT",
              body: JSON.stringify({ status: "approved" }),
            });
            card.status = "approved";
            renderCardsList();
            toast("Card approved");
          }
          if (act === "del") {
            if (!confirm(`Delete ${card.full_name}?`)) return;
            await api(`/api/cards/${encodeURIComponent(cid)}`, { method: "DELETE" });
            state.cards = state.cards.filter((x) => x.id !== cid);
            renderCardsList();
            toast("Card removed");
          }
        });
      });
    });
  }

  $("btnApproveAll").addEventListener("click", async () => {
    if (!state.activeProject) return;
    const ids = state.cards.filter((c) => c.status === "pending").map((c) => c.id);
    if (!ids.length) return;
    await api(`/api/projects/${encodeURIComponent(state.activeProject.id)}/cards/status`, {
      method: "POST",
      body: JSON.stringify({ card_ids: ids, status: "approved" }),
    });
    state.cards.forEach((c) => {
      if (c.status === "pending") c.status = "approved";
    });
    renderCardsList();
    toast(`Approved ${ids.length} cards!`);
  });

  $("cardSearchInput").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderCardsList();
  });

  $("statusFilters").querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $("statusFilters").querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.statusFilter = chip.dataset.status;
      renderCardsList();
    });
  });

  // ================= ADD / EDIT CARD + PHOTO CROPPER =================
  function buildDynamicFieldInputs(container, project, values = {}) {
    const allFields = [];
    const seen = new Set();
    [...(project.fields || []), ...(project.back_fields || [])].forEach((f) => {
      if (!seen.has(f.key)) {
        seen.add(f.key);
        allFields.push(f);
      }
    });
    container.innerHTML = "";
    allFields.forEach((f) => {
      const div = document.createElement("div");
      div.className = "field";
      const lbl = document.createElement("label");
      lbl.textContent = f.label;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.dataset.key = f.key;
      inp.value = values[f.key] || "";
      inp.placeholder = f.label;
      if (window.FieldRules) {
        window.FieldRules.bindInputRule(inp, { key: f.key, label: f.label, required: false, getProject: () => project });
      }
      div.append(lbl, inp);
      container.appendChild(div);
    });
  }

  if (window.FieldRules) {
    window.FieldRules.bindInputRule($("cardCodeInput"), { key: "card_code", label: "ID / Roll / Emp Code", rule: "code", required: false, getProject: () => state.activeProject });
    window.FieldRules.bindInputRule($("cardNameInput"), { key: "full_name", label: "Full Name", rule: "name", required: true, getProject: () => state.activeProject });
    window.FieldRules.bindInputRule($("quickCode"), { key: "card_code", label: "ID / Roll / Emp Code", rule: "code", required: false });
    window.FieldRules.bindInputRule($("quickName"), { key: "full_name", label: "Full Name", rule: "name", required: true });
    window.FieldRules.bindInputRule($("serialQuickName"), { key: "full_name", label: "Quick Name", rule: "name", required: false });
  }

  function openCardFormModal(card = null) {
    if (!state.activeProject) return;
    if (window.FieldRules) window.FieldRules.clearContainerErrors($("dlgCardForm"));
    $("cardFormErrSummary").classList.add("hidden");
    $("cardFormErrSummary").textContent = "";
    $("dlgCardTitle").textContent = card ? "Edit ID Card" : "Add New ID Card";
    $("editCardId").value = card ? card.id : "";
    $("cardCodeInput").value = card ? card.card_code : "";
    $("cardNameInput").value = card ? card.full_name : "";
    $("cardStatusInput").value = card ? card.status : "approved";
    state.tempCardPhoto = card ? card.photo_data : "";
    if (state.tempCardPhoto) {
      $("cardPhotoPreview").src = state.tempCardPhoto;
    } else {
      $("cardPhotoPreview").removeAttribute("src");
    }
    buildDynamicFieldInputs($("cardDynamicFields"), state.activeProject, card ? card.fields : {});
    $("dlgCardForm").showModal();
  }

  $("btnAddCard").addEventListener("click", () => openCardFormModal(null));

  $("formCard").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.activeProject) return;
    const sumBox = $("cardFormErrSummary");
    sumBox.classList.add("hidden");
    sumBox.textContent = "";
    if (window.FieldRules) {
      const specs = [
        { el: $("cardCodeInput"), key: "card_code", label: "ID / Roll / Emp Code", rule: "code", required: false },
        { el: $("cardNameInput"), key: "full_name", label: "Full Name", rule: "name", required: true },
        ...[...$("cardDynamicFields").querySelectorAll("input")].map((el) => ({ el })),
      ];
      const check = window.FieldRules.validateFormInputs(specs, state.activeProject);
      if (!check.ok) {
        sumBox.innerHTML = check.errors.map((m) => `<div>❌ ${esc(m)}</div>`).join("");
        sumBox.classList.remove("hidden");
        if (check.firstBad) check.firstBad.focus();
        return toast(check.errors[0]);
      }
    }
    const cid = $("editCardId").value;
    const fields = {};
    $("cardDynamicFields").querySelectorAll("input").forEach((inp) => {
      fields[inp.dataset.key] = inp.value.trim();
    });
    const payload = {
      card_code: $("cardCodeInput").value.trim(),
      full_name: $("cardNameInput").value.trim(),
      status: $("cardStatusInput").value,
      fields,
      photo_data: state.tempCardPhoto,
    };
    if (cid) {
      const res = await api(`/api/cards/${encodeURIComponent(cid)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      const idx = state.cards.findIndex((c) => c.id === cid);
      if (idx >= 0) state.cards[idx] = res.card;
      toast("Card updated");
    } else {
      const res = await api(`/api/projects/${encodeURIComponent(state.activeProject.id)}/cards`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      state.cards.unshift(res.card);
      toast("Card added");
    }
    $("dlgCardForm").close();
    renderCardsList();
  });

  // Photo Cropper Logic
  function syncCropBgPills() {
    const mode = (state.crop && state.crop.bgMode) || "original";
    $("cropBgPills")?.querySelectorAll(".crop-bg-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.cropbg === mode);
    });
  }

  function applyStudioBackdropMatte(ctx, w, h, bgMode) {
    if (!bgMode || bgMode === "original") return;
    const targetRgb = bgMode === "blue" ? [219, 234, 254] : [255, 255, 255];
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // Sample median border pixels from top corners + side top margins to detect current wall/backdrop color
    const samples = [];
    const pts = [
      [4, 4], [14, 6], [w - 5, 4], [w - 15, 6],
      [6, Math.round(h * 0.16)], [w - 7, Math.round(h * 0.16)],
      [Math.round(w * 0.22), 5], [Math.round(w * 0.78), 5],
    ];
    for (const [sx, sy] of pts) {
      const idx = (Math.min(h - 1, Math.max(0, sy)) * w + Math.min(w - 1, Math.max(0, sx))) * 4;
      samples.push([d[idx], d[idx + 1], d[idx + 2]]);
    }
    const rWall = samples.reduce((a, p) => a + p[0], 0) / samples.length;
    const gWall = samples.reduce((a, p) => a + p[1], 0) / samples.length;
    const bWall = samples.reduce((a, p) => a + p[2], 0) / samples.length;

    const cx = w * 0.5;
    const cyFace = h * 0.43;
    const cyTorso = h * 0.85;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Protect core center face oval and lower shirt silhouette from background erosion
        const fDx = (x - cx) / (w * 0.23);
        const fDy = (y - cyFace) / (h * 0.25);
        const inCoreFace = fDx * fDx + fDy * fDy < 1;
        const tDx = (x - cx) / (w * 0.34);
        const tDy = (y - cyTorso) / (h * 0.26);
        const inCoreTorso = y > h * 0.62 && (tDx * tDx + tDy * tDy < 1);
        if (inCoreFace || inCoreTorso) continue;

        const i = (y * w + x) * 4;
        const dr = d[i] - rWall;
        const dg = d[i + 1] - gWall;
        const db = d[i + 2] - bWall;
        const dist = Math.sqrt(dr * dr + dg * dg + db * db);
        if (dist < 62) {
          const blend = dist < 34 ? 1 : (62 - dist) / 28;
          d[i] = Math.round(d[i] * (1 - blend) + targetRgb[0] * blend);
          d[i + 1] = Math.round(d[i + 1] * (1 - blend) + targetRgb[1] * blend);
          d[i + 2] = Math.round(d[i + 2] * (1 - blend) + targetRgb[2] * blend);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function buildCroppedPortraitCanvas(outW, outH, withGuides = false) {
    const out = document.createElement("canvas");
    out.width = outW;
    out.height = outH;
    const ctx = out.getContext("2d");
    const c = $("cropCanvas");
    ctx.fillStyle = state.crop.bgMode === "blue" ? "#dbeafe" : "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    const img = state.cropImg;
    if (!img) return out;
    const base = Math.max(outW / img.width, outH / img.height);
    const s = base * state.crop.scale;
    const ratio = outW / c.width;
    const dw = img.width * s;
    const dh = img.height * s;
    ctx.save();
    ctx.filter = `brightness(${state.crop.bright}%)`;
    ctx.drawImage(img, (outW - dw) / 2 + state.crop.x * ratio, (outH - dh) / 2 + state.crop.y * ratio, dw, dh);
    ctx.restore();

    applyStudioBackdropMatte(ctx, outW, outH, state.crop.bgMode);

    if (withGuides) {
      ctx.save();
      ctx.strokeStyle = "rgba(29, 78, 216, 0.45)";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(outW / 2, outH * 0.44, 78, 102, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    return out;
  }

  function openCropperFromDataUrl(dataUrl, target) {
    const img = new Image();
    img.onload = () => {
      state.cropTarget = target;
      state.cropImg = img;
      state.crop = { x: 0, y: 0, scale: 1, bright: 100, bgMode: "original", dragging: false, lx: 0, ly: 0 };
      $("cropZoom").value = 1;
      $("cropBright").value = 100;
      syncCropBgPills();
      drawCropCanvas();
      $("dlgCrop").showModal();
    };
    img.src = dataUrl;
  }

  function openCropperFromFile(file, target) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => openCropperFromDataUrl(reader.result, target);
    reader.readAsDataURL(file);
  }

  function drawCropCanvas() {
    if (!state.cropImg) return;
    const c = $("cropCanvas");
    const ctx = c.getContext("2d");
    const rendered = buildCroppedPortraitCanvas(c.width, c.height, true);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(rendered, 0, 0);
  }

  // ================= WHATSAPP-STYLE LIVE CAMERA + GALLERY =================
  let camStream = null;
  let camFacing = "environment"; // "environment" (rear) or "user" (front)
  let camTarget = "card";

  function stopCameraStream() {
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    $("camVideo").srcObject = null;
  }

  async function startCameraStream() {
    stopCameraStream();
    const fallbackBox = $("camFallbackBox");
    if (fallbackBox) fallbackBox.classList.add("hidden");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (fallbackBox) fallbackBox.classList.remove("hidden");
      $("camStatusText").textContent = "Tap 'Open Phone Camera' or 'Gallery / Files' below";
      return;
    }
    try {
      $("camStatusText").textContent = "Starting live camera...";
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: camFacing }, width: { ideal: 1080 }, height: { ideal: 1440 } },
        audio: false,
      });
      $("camVideo").srcObject = camStream;
      if (fallbackBox) fallbackBox.classList.add("hidden");
      $("camStatusText").textContent = "Center face inside oval OR use Phone Camera below";
    } catch (_) {
      // Never block or silently fail on phones: keep dialog open with native Camera & Gallery buttons
      if (fallbackBox) fallbackBox.classList.remove("hidden");
      $("camStatusText").textContent = "Tap 'Open Phone Camera' or 'Gallery / Files' below to add photo";
    }
  }

  function openLiveCamera(target) {
    camTarget = target;
    $("dlgCamera").showModal();
    startCameraStream();
  }

  $("btnCardCam").addEventListener("click", () => openLiveCamera("card"));
  $("btnQuickCam").addEventListener("click", () => openLiveCamera("quick"));
  $("btnDesCam").addEventListener("click", () => openLiveCamera("designer"));

  $("btnCloseCamera").addEventListener("click", () => {
    stopCameraStream();
    $("dlgCamera").close();
  });
  $("dlgCamera").addEventListener("close", stopCameraStream);

  $("btnSwitchCam").addEventListener("click", () => {
    camFacing = camFacing === "environment" ? "user" : "environment";
    startCameraStream();
  });

  $("btnCaptureCam").addEventListener("click", () => {
    const vid = $("camVideo");
    if (!vid.videoWidth) {
      return toast("Live preview unavailable — tap 'Open Phone Camera' or 'Gallery' above!");
    }
    const snap = document.createElement("canvas");
    snap.width = vid.videoWidth;
    snap.height = vid.videoHeight;
    snap.getContext("2d").drawImage(vid, 0, 0);
    const dataUrl = snap.toDataURL("image/jpeg", 0.94);
    stopCameraStream();
    $("dlgCamera").close();
    openCropperFromDataUrl(dataUrl, camTarget);
  });

  ["camNativeFallbackInput", "camNativeSelfieInput", "camNativeGalleryInput"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (!f) return;
      stopCameraStream();
      $("dlgCamera").close();
      openCropperFromFile(f, camTarget);
      e.target.value = "";
    });
  });

  // ================= RAPID SERIAL SNAPPER (IDSNAPPER SPLIT-SCREEN MODE) =================
  const serialState = {
    stream: null,
    facing: "environment",
    gridOn: true,
    shotsCount: 0,
    lastCapturedCard: null,
    rollQueue: [],
    rollIdx: 0,
    retakingCard: null,
    project: null,
    cards: [],
    excelHeaders: [],
    excelRows: [],
    excelMap: null,
    excelBuilt: [],
  };

  function stopSerialCamera() {
    if (serialState.stream) {
      serialState.stream.getTracks().forEach((t) => t.stop());
      serialState.stream = null;
    }
    $("serialVideo").srcObject = null;
  }

  async function startSerialCamera() {
    stopSerialCamera();
    const fb = $("serialCamFallback");
    if (fb) fb.classList.add("hidden");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (fb) fb.classList.remove("hidden");
      return;
    }
    try {
      serialState.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: serialState.facing }, width: { ideal: 1080 }, height: { ideal: 1440 } },
        audio: false,
      });
      $("serialVideo").srcObject = serialState.stream;
    } catch (_) {
      if (fb) fb.classList.remove("hidden");
    }
  }

  async function loadSerialProjectContext(pid) {
    if (!pid) return;
    const data = await api(`/api/projects/${encodeURIComponent(pid)}/cards`);
    const cards = data.cards || [];
    serialState.project = data.project || state.projects.find((p) => p.id === pid) || null;
    serialState.cards = cards;
    serialState.rollQueue = cards.filter((c) => !c.photo_data);
    serialState.rollIdx = 0;

    // Auto-detect next serial number if cards exist
    let maxNum = 100;
    cards.forEach((c) => {
      const m = String(c.card_code || "").match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    });
    $("serialNextNum").value = maxNum + 1;
    updateSerialUi();
    renderSerialBatchCards();
    if (serialState.excelHeaders.length) {
      renderSerialExcelMapper();
      rebuildSerialExcelMatches();
    }
  }

  function renderSerialBatchCards() {
    const listEl = $("serialCardsList");
    const cards = serialState.cards || [];
    $("serialBatchCount").textContent = `${cards.length} card(s)`;
    if (!cards.length) {
      listEl.innerHTML = `<div style="padding:12px;text-align:center;color:var(--muted);font-size:12px;border:1px dashed var(--border);border-radius:12px;">Abhi is folder me koi card nahi hai — camera se 📸 Snap karein ya Excel upload karein!</div>`;
      return;
    }
    listEl.innerHTML = cards
      .map((c) => {
        const hasPhoto = Boolean(c.photo_data);
        const thumb = hasPhoto
          ? `<img class="person-thumb" src="${c.photo_data}" alt="" style="width:40px;height:48px;" />`
          : `<div class="person-thumb" style="width:40px;height:48px;display:grid;place-items:center;font-size:9px;color:#64748b;">NO PIC</div>`;
        const fldSummary = Object.values(c.fields || {}).filter(Boolean).slice(0, 3).join(" • ");
        const isMerged = hasPhoto && c.full_name && c.full_name !== "Student";
        const badge = isMerged
          ? `<span class="pill approved" style="font-size:10px;">✅ Photo + Data</span>`
          : hasPhoto
            ? `<span class="pill" style="font-size:10px;background:#dbeafe;color:#1e40af;">📷 Shot #${esc(c.card_code)}</span>`
            : `<span class="pill pending" style="font-size:10px;">⏳ Missing Photo</span>`;
        return `
          <div class="person-row" style="padding:8px 10px;">
            ${thumb}
            <div class="person-info">
              <h4 style="font-size:13.5px;">${esc(c.full_name)} <small style="color:var(--muted);">${esc(c.card_code)}</small></h4>
              <div class="person-meta">${esc(fldSummary || "Waiting Excel details")}</div>
              <div style="margin-top:3px;">${badge}</div>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" data-sview="${esc(c.id)}" title="Preview Card">👁️ View</button>
              <button type="button" class="btn btn-secondary btn-sm" data-sretake="${esc(c.id)}" title="Retake Photo">↻</button>
              <button type="button" class="btn btn-danger btn-sm" data-sdel="${esc(c.id)}" title="Delete">✕</button>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-sview]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = serialState.cards.find((c) => c.id === btn.dataset.sview);
        if (card && serialState.project) openCardPreview(serialState.project, card);
      });
    });
    listEl.querySelectorAll("[data-sretake]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = serialState.cards.find((c) => c.id === btn.dataset.sretake);
        if (!card) return;
        $("serialModeSelect").value = "counter";
        serialState.retakingCard = card;
        updateSerialUi();
        toast(`Ready to retake photo for ${card.card_code}`);
      });
    });
    listEl.querySelectorAll("[data-sdel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const card = serialState.cards.find((c) => c.id === btn.dataset.sdel);
        if (!card) return;
        await api(`/api/cards/${encodeURIComponent(card.id)}`, { method: "DELETE" });
        serialState.cards = serialState.cards.filter((c) => c.id !== card.id);
        renderSerialBatchCards();
        if (serialState.excelHeaders.length) rebuildSerialExcelMatches();
        toast(`Deleted ${card.card_code}`);
      });
    });
  }

  function updateSerialUi() {
    const mode = $("serialModeSelect").value;
    const isCounter = mode === "counter";
    $("serialCounterConfig").classList.toggle("hidden", !isCounter);
    $("btnSerialPrev").classList.toggle("hidden", isCounter);
    $("btnSerialSkip").classList.toggle("hidden", isCounter);
    $("btnSerialRetake").classList.toggle("hidden", !serialState.lastCapturedCard);
    $("btnSerialDeleteLast").classList.toggle("hidden", !serialState.lastCapturedCard || !isCounter);

    if (serialState.lastCapturedCard && serialState.lastCapturedCard.photo_data) {
      $("serialLastThumb").src = serialState.lastCapturedCard.photo_data;
    } else {
      $("serialLastThumb").removeAttribute("src");
    }

    $("serialCountBadge").textContent = `${serialState.shotsCount} Shot(s)`;

    if (isCounter) {
      const code = `${$("serialPrefix").value.trim()}${$("serialNextNum").value || 1}`;
      if (serialState.retakingCard) {
        $("serialLiveBadge").textContent = `RETAKE: ${serialState.retakingCard.card_code}`;
        $("serialTopTitle").textContent = `Retaking: ${serialState.retakingCard.full_name} (${serialState.retakingCard.card_code})`;
        $("serialTopSub").textContent = "Snap to replace photo (sequence stays intact)";
      } else {
        $("serialLiveBadge").textContent = `NEXT: ${code}`;
        if (serialState.lastCapturedCard) {
          $("serialTopTitle").textContent = `Saved: ${serialState.lastCapturedCard.card_code} (${serialState.lastCapturedCard.full_name})`;
          $("serialTopSub").textContent = `Ready for next shot: ${code}`;
        } else {
          $("serialTopTitle").textContent = `Ready to Shoot: #${code}`;
          $("serialTopSub").textContent = "Tap SNAP & NEXT to capture & auto-number";
        }
      }
    } else {
      const q = serialState.rollQueue;
      const cur = q[serialState.rollIdx];
      if (!q.length) {
        $("serialLiveBadge").textContent = "ALL DONE ✓";
        $("serialTopTitle").textContent = "All students/staff have photos!";
        $("serialTopSub").textContent = "Switch to Serial Counter Shoot to add new people.";
      } else if (!cur) {
        $("serialLiveBadge").textContent = "QUEUE END";
        $("serialTopTitle").textContent = "Reached end of missing photos queue";
        $("serialTopSub").textContent = "Tap Prev to go back or Done ✓ to finish.";
      } else {
        $("serialLiveBadge").textContent = `${serialState.rollIdx + 1} / ${q.length}`;
        $("serialTopTitle").textContent = `${cur.full_name} (${cur.card_code || "No ID"})`;
        const sub = Object.values(cur.fields || {}).filter(Boolean).slice(0, 3).join(" • ");
        $("serialTopSub").textContent = sub || "Missing photo — tap SNAP & NEXT";
      }
    }
  }

  function todayDateLabel() {
    const d = new Date();
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const dd = String(d.getDate()).padStart(2, "0");
    return `${dd}-${months[d.getMonth()]}-${d.getFullYear()}`;
  }

  async function createTodayDateFolder(forceNew = false) {
    const label = todayDateLabel();
    if (!forceNew) {
      const existing = state.projects.find((p) => p.name.includes(label));
      if (existing) return existing;
    }
    const sameCount = state.projects.filter((p) => p.name.includes(label)).length;
    const folderName = sameCount > 0 ? `Shoot ${label} (${sameCount + 1})` : `Shoot ${label}`;
    const res = await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        category: "school",
        name: folderName,
        org_name: `SHOOT ${label.toUpperCase()}`,
        org_subtitle: "ID Card Photo Shoot",
      }),
    });
    await loadProjects();
    return res.project;
  }

  async function openSerialSnapper(preferredPid = null) {
    serialState.shotsCount = 0;
    serialState.lastCapturedCard = null;
    serialState.retakingCard = null;
    serialState.excelHeaders = [];
    serialState.excelRows = [];
    serialState.excelMap = null;
    serialState.excelBuilt = [];
    $("serialExcelPreview").textContent = "";
    $("serialExcelMapper").classList.add("hidden");
    $("serialExcelActionRow").classList.add("hidden");

    let targetPid = preferredPid;
    if (!targetPid) {
      // Automatically create or pick today's date folder so today's shoot never mixes with old batches
      const todayProj = await createTodayDateFolder(false);
      targetPid = todayProj.id;
    }

    $("serialProjectSelect").innerHTML = state.projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.category)})</option>`)
      .join("");
    $("serialProjectSelect").value = targetPid;
    $("dlgSerialSnap").showModal();
    await loadSerialProjectContext(targetPid);
    startSerialCamera();
  }

  $("btnRenameSerialFolder").addEventListener("click", () => {
    const pid = $("serialProjectSelect").value;
    if (pid) renameProjectById(pid);
  });

  $("btnNewDateFolder").addEventListener("click", async () => {
    const created = await createTodayDateFolder(true);
    $("serialProjectSelect").innerHTML = state.projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.category)})</option>`)
      .join("");
    $("serialProjectSelect").value = created.id;
    await loadSerialProjectContext(created.id);
    toast(`Created folder "${created.name}"`);
  });

  $("btnOpenSerialSnap").addEventListener("click", () => {
    openSerialSnapper(state.activeProject ? state.activeProject.id : null);
  });

  $("serialProjectSelect").addEventListener("change", (e) => loadSerialProjectContext(e.target.value));
  $("serialModeSelect").addEventListener("change", () => {
    serialState.retakingCard = null;
    updateSerialUi();
  });
  $("serialPrefix").addEventListener("input", updateSerialUi);
  $("serialNextNum").addEventListener("input", updateSerialUi);

  $("btnSerialFlip").addEventListener("click", () => {
    serialState.facing = serialState.facing === "environment" ? "user" : "environment";
    startSerialCamera();
  });

  $("btnSerialGridToggle").addEventListener("click", () => {
    serialState.gridOn = !serialState.gridOn;
    $("serialGridOverlay").classList.toggle("hidden", !serialState.gridOn);
  });

  $("btnSerialPrev").addEventListener("click", () => {
    if (serialState.rollIdx > 0) serialState.rollIdx--;
    updateSerialUi();
  });

  $("btnSerialSkip").addEventListener("click", () => {
    if (serialState.rollIdx < serialState.rollQueue.length - 1) serialState.rollIdx++;
    updateSerialUi();
  });

  $("btnSerialRetake").addEventListener("click", () => {
    if (!serialState.lastCapturedCard) return;
    if ($("serialModeSelect").value === "counter") {
      serialState.retakingCard = serialState.lastCapturedCard;
      updateSerialUi();
    } else if (serialState.rollIdx > 0) {
      serialState.rollIdx--;
      updateSerialUi();
    }
  });

  $("btnSerialDeleteLast").addEventListener("click", async () => {
    const last = serialState.lastCapturedCard;
    if (!last) return;
    await api(`/api/cards/${encodeURIComponent(last.id)}`, { method: "DELETE" });
    serialState.cards = serialState.cards.filter((c) => c.id !== last.id);
    serialState.lastCapturedCard = null;
    serialState.retakingCard = null;
    serialState.shotsCount = Math.max(0, serialState.shotsCount - 1);
    updateSerialUi();
    renderSerialBatchCards();
    toast(`Deleted ${last.card_code}`);
  });

  async function saveSerialShot(rawDataUrl) {
    const useNeatClean = $("serialAutoClean").checked;
    const cropped = await autoPassportCropDataUrl(rawDataUrl, useNeatClean);
    const pid = $("serialProjectSelect").value;
    const mode = $("serialModeSelect").value;

    if (mode === "counter") {
      if (serialState.retakingCard) {
        const res = await api(`/api/cards/${encodeURIComponent(serialState.retakingCard.id)}`, {
          method: "PUT",
          body: JSON.stringify({ photo_data: cropped }),
        });
        serialState.lastCapturedCard = res.card;
        serialState.retakingCard = null;
        const cIdx = serialState.cards.findIndex((c) => c.id === res.card.id);
        if (cIdx >= 0) serialState.cards[cIdx] = res.card;
        toast(`Retake saved for ${res.card.card_code}`);
      } else {
        const num = Number($("serialNextNum").value) || 1;
        const code = `${$("serialPrefix").value.trim()}${num}`;
        const typedQuickName = $("serialQuickName").value.trim();
        if (typedQuickName && window.FieldRules) {
          const check = window.FieldRules.validateFormInputs([
            { el: $("serialQuickName"), key: "full_name", label: "Quick Name", rule: "name", required: false },
          ]);
          if (!check.ok) {
            $("serialQuickName").focus();
            return toast(check.errors[0]);
          }
        }
        const quickName = typedQuickName || "Student";
        const res = await api(`/api/projects/${encodeURIComponent(pid)}/cards`, {
          method: "POST",
          body: JSON.stringify({
            card_code: code,
            full_name: quickName,
            fields: {},
            photo_data: cropped,
            status: "approved",
            source: "serial_snap",
          }),
        });
        serialState.lastCapturedCard = res.card;
        serialState.cards.unshift(res.card);
        serialState.shotsCount++;
        $("serialNextNum").value = num + 1;
        $("serialQuickName").value = "";
        toast(`Saved ${code}!`);
      }
      updateSerialUi();
      renderSerialBatchCards();
      if (serialState.excelHeaders.length) rebuildSerialExcelMatches();
    } else {
      const target = serialState.rollQueue[serialState.rollIdx];
      if (!target) return toast("No pending student selected");
      const res = await api(`/api/cards/${encodeURIComponent(target.id)}`, {
        method: "PUT",
        body: JSON.stringify({ photo_data: cropped }),
      });
      serialState.lastCapturedCard = res.card;
      const cIdx = serialState.cards.findIndex((c) => c.id === res.card.id);
      if (cIdx >= 0) serialState.cards[cIdx] = res.card;
      serialState.shotsCount++;
      if (serialState.rollIdx < serialState.rollQueue.length - 1) {
        serialState.rollIdx++;
      } else {
        serialState.rollIdx = serialState.rollQueue.length;
      }
      updateSerialUi();
      renderSerialBatchCards();
      toast(`Attached photo to ${res.card.full_name}!`);
    }
  }

  // Serial Excel Merge handlers
  function serialDigitsToken(val) {
    const m = String(val || "").trim().match(/(\d+)$/);
    return m ? String(Number(m[1])) : "";
  }

  function findSerialCardMatch(codeVal) {
    const cards = serialState.cards || [];
    const normCode = normToken(codeVal);
    if (normCode) {
      const exact = cards.find((c) => normToken(c.card_code) === normCode);
      if (exact) return exact;
    }
    const numTok = serialDigitsToken(codeVal);
    if (numTok) {
      const byNum = cards.find((c) => serialDigitsToken(c.card_code) === numTok);
      if (byNum) return byNum;
    }
    return null;
  }

  function renderSerialExcelMapper() {
    const mapper = $("serialExcelMapper");
    const proj = serialState.project || { fields: [], back_fields: [] };
    const headers = serialState.excelHeaders || [];
    if (!headers.length) return;
    mapper.classList.remove("hidden");
    $("serialExcelActionRow").classList.remove("hidden");

    const optionsHtml = (selIdx) =>
      `<option value="-1">-- Skip --</option>` +
      headers.map((h, i) => `<option value="${i}" ${i === selIdx ? "selected" : ""}>${esc(h)}</option>`).join("");

    const codeIdx = findBestColIndex(headers, ["serial_no", "serial", "card_code", "roll_no", "roll", "emp_id", "id", "code"]);
    const nameIdx = findBestColIndex(headers, ["full_name", "student_name", "employee_name", "name"]);

    const seen = new Set();
    const fieldDefs = [...(proj.fields || []), ...(proj.back_fields || [])].filter((f) => {
      if (!f || !f.key || seen.has(f.key)) return false;
      seen.add(f.key);
      return true;
    });

    serialState.excelMap = { card_code: codeIdx, full_name: nameIdx, fields: {} };
    let html = `
      <div class="field">
        <label>Serial / Card Code Column *</label>
        <select data-smap="card_code">${optionsHtml(codeIdx)}</select>
      </div>
      <div class="field">
        <label>Full Name Column *</label>
        <select data-smap="full_name">${optionsHtml(nameIdx)}</select>
      </div>
    `;
    fieldDefs.forEach((f) => {
      const idx = findBestColIndex(headers, [f.key, f.label]);
      serialState.excelMap.fields[f.key] = idx;
      html += `
        <div class="field">
          <label>${esc(f.label)} Column</label>
          <select data-sfield="${esc(f.key)}">${optionsHtml(idx)}</select>
        </div>
      `;
    });
    mapper.innerHTML = html;
    mapper.querySelectorAll("select[data-smap]").forEach((sel) => {
      sel.addEventListener("change", () => {
        serialState.excelMap[sel.dataset.smap] = Number(sel.value);
        rebuildSerialExcelMatches();
      });
    });
    mapper.querySelectorAll("select[data-sfield]").forEach((sel) => {
      sel.addEventListener("change", () => {
        serialState.excelMap.fields[sel.dataset.sfield] = Number(sel.value);
        rebuildSerialExcelMatches();
      });
    });
  }

  function rebuildSerialExcelMatches() {
    const map = serialState.excelMap;
    const proj = serialState.project || { category: "school", fields: [], back_fields: [] };
    if (!map) return;

    const built = [];
    let matchedCount = 0;
    let invalidCount = 0;
    let firstErr = "";

    (serialState.excelRows || []).forEach((cols, rIdx) => {
      const fullName = map.full_name >= 0 ? String(cols[map.full_name] || "").trim() : "";
      const codeVal = map.card_code >= 0 ? String(cols[map.card_code] || "").trim() : "";
      if (!fullName && !codeVal) return;

      const fields = {};
      Object.entries(map.fields || {}).forEach(([k, idx]) => {
        if (idx >= 0 && cols[idx] !== undefined) fields[k] = String(cols[idx]).trim();
      });

      const matchCard = findSerialCardMatch(codeVal);
      if (matchCard) matchedCount++;

      const rowObj = {
        match_card_id: matchCard ? matchCard.id : "",
        card_code: codeVal || (matchCard ? matchCard.card_code : ""),
        full_name: fullName,
        fields,
      };
      if (window.FieldRules) {
        const check = window.FieldRules.validateCardObject(proj, rowObj, false);
        rowObj.errors = check.errors;
        if (check.errors.length) {
          invalidCount++;
          if (!firstErr) firstErr = `Row ${rIdx + 1} (${fullName || codeVal}): ${check.errors[0]}`;
        }
      } else {
        rowObj.errors = [];
      }
      built.push(rowObj);
    });

    serialState.excelBuilt = built;
    const unmatched = built.length - matchedCount;
    const statsEl = $("serialExcelStats");
    statsEl.style.color = invalidCount ? "var(--danger)" : "#065f46";
    statsEl.textContent = invalidCount
      ? `❌ ${invalidCount} Row(s) me Error hai — ${firstErr}`
      : `✅ ${matchedCount} Shot Photos Matched • ${unmatched} Without Shot Photo • Ready to Merge`;
    $("btnSerialMergeExcel").disabled = !built.length || invalidCount > 0;
  }

  $("serialExcelInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("serialExcelPreview").textContent = "Reading Excel / CSV...";
    try {
      const res = await parseSheetFile(file);
      serialState.excelHeaders = res.headers || [];
      serialState.excelRows = res.rows || [];
      $("serialExcelPreview").textContent = `Loaded "${file.name}": ${serialState.excelRows.length} rows.`;
      renderSerialExcelMapper();
      rebuildSerialExcelMatches();
    } catch (err) {
      $("serialExcelPreview").textContent = err.message;
      toast(err.message);
    }
    e.target.value = "";
  });

  $("btnSerialMergeExcel").addEventListener("click", async () => {
    const pid = $("serialProjectSelect").value;
    if (!pid || !serialState.excelBuilt.length) return;
    const btn = $("btnSerialMergeExcel");
    btn.disabled = true;
    btn.textContent = "Merging & Generating Cards...";
    try {
      const createUnmatched = $("serialCreateUnmatched").checked;
      const res = await api(`/api/projects/${encodeURIComponent(pid)}/cards/serial-merge`, {
        method: "POST",
        body: JSON.stringify({ rows: serialState.excelBuilt, create_unmatched: createUnmatched }),
      });
      serialState.cards = res.cards || [];
      renderSerialBatchCards();
      rebuildSerialExcelMatches();
      toast(`Merged ${res.updated} shot card(s)${res.created ? ` + ${res.created} new` : ""}!`);
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "⚡ Merge Excel & Generate Cards Below";
    }
  });

  $("btnSerialSnapNow").addEventListener("click", async () => {
    const vid = $("serialVideo");
    if (!vid.videoWidth) {
      const fb = $("serialCamFallback");
      if (fb) fb.classList.remove("hidden");
      toast("Tap '📷 Phone Camera' or '🖼️ Gallery' on screen!");
      return;
    }
    const snap = document.createElement("canvas");
    snap.width = vid.videoWidth;
    snap.height = vid.videoHeight;
    snap.getContext("2d").drawImage(vid, 0, 0);
    await saveSerialShot(snap.toDataURL("image/jpeg", 0.92));
  });

  ["serialFileSnapInput", "serialNativeCamInput", "serialPhoneCamFootInput", "serialGalleryFootInput"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const raw = await readFileAsBase64(file);
      await saveSerialShot(raw);
      e.target.value = "";
    });
  });

  async function closeSerialSnapperAndRefresh() {
    stopSerialCamera();
    const pid = $("serialProjectSelect").value;
    $("dlgSerialSnap").close();
    await loadProjects();
    if (pid) {
      switchTab("projects");
      await openProject(pid);
    }
  }

  $("btnCloseSerialSnap").addEventListener("click", closeSerialSnapperAndRefresh);
  $("btnSerialDone").addEventListener("click", closeSerialSnapperAndRefresh);
  $("dlgSerialSnap").addEventListener("close", stopSerialCamera);

  $("cardPhotoInput").addEventListener("change", (e) => {
    openCropperFromFile(e.target.files[0], "card");
    e.target.value = "";
  });

  $("btnRecropCardPhoto").addEventListener("click", () => {
    if (!state.tempCardPhoto) return toast("Please capture or upload a photo first");
    openCropperFromDataUrl(state.tempCardPhoto, "card");
  });

  const cropCanvas = $("cropCanvas");
  cropCanvas.addEventListener("pointerdown", (e) => {
    state.crop.dragging = true;
    state.crop.lx = e.clientX;
    state.crop.ly = e.clientY;
    cropCanvas.setPointerCapture(e.pointerId);
  });
  cropCanvas.addEventListener("pointermove", (e) => {
    if (!state.crop.dragging) return;
    state.crop.x += e.clientX - state.crop.lx;
    state.crop.y += e.clientY - state.crop.ly;
    state.crop.lx = e.clientX;
    state.crop.ly = e.clientY;
    drawCropCanvas();
  });
  cropCanvas.addEventListener("pointerup", () => { state.crop.dragging = false; });

  $("cropZoom").addEventListener("input", (e) => {
    state.crop.scale = Number(e.target.value);
    drawCropCanvas();
  });
  $("cropBright").addEventListener("input", (e) => {
    state.crop.bright = Number(e.target.value);
    drawCropCanvas();
  });

  $("btnAutoCleanCrop").addEventListener("click", () => {
    if (!state.cropImg) return;
    // Measure average brightness of image to apply smart studio lift
    const probe = document.createElement("canvas");
    probe.width = 64;
    probe.height = 64;
    const pctx = probe.getContext("2d");
    pctx.drawImage(state.cropImg, 0, 0, 64, 64);
    const data = pctx.getImageData(0, 0, 64, 64).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const avg = sum / (data.length / 4);
    const targetBright = avg < 110 ? 124 : avg < 145 ? 112 : 104;
    state.crop.x = 0;
    state.crop.y = 0;
    state.crop.scale = 1.05;
    state.crop.bright = targetBright;
    $("cropZoom").value = 1.05;
    $("cropBright").value = targetBright;
    drawCropCanvas();
    toast("Auto Neat & Clean applied!");
  });

  $("cropBgPills")?.querySelectorAll(".crop-bg-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      if (!state.crop) return;
      state.crop.bgMode = pill.dataset.cropbg || "original";
      syncCropBgPills();
      drawCropCanvas();
    });
  });

  async function exportPassportSheetFromCropper(sheetType) {
    if (!state.cropImg) return toast("Pick a photo first!");
    const out = buildCroppedPortraitCanvas(480, 576, false);
    const url = out.toDataURL("image/jpeg", 0.94);
    const blob = await window.PdfBuilder.generatePassportSheetPdf(url, { sheet: sheetType });
    downloadBlob(
      blob,
      sheetType === "a4" ? "ZeroInk_Passport_A4_30up.pdf" : "ZeroInk_Passport_4x6_8up.pdf"
    );
    toast(sheetType === "a4" ? "Passport A4 (30 photos) PDF downloaded!" : "Passport 4×6 (8 photos) PDF downloaded!");
  }

  $("btnCropPassport4x6")?.addEventListener("click", () => exportPassportSheetFromCropper("4x6"));
  $("btnCropPassportA4")?.addEventListener("click", () => exportPassportSheetFromCropper("a4"));

  $("printHubPassportInput")?.addEventListener("change", (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    openCropperFromFile(f, "passport");
    toast("Adjust framing, optionally clean backdrop, then click 4×6 or A4 Passport PDF!");
  });

  $("btnApplyCrop").addEventListener("click", () => {
    const out = buildCroppedPortraitCanvas(480, 576, false);
    const url = out.toDataURL("image/jpeg", 0.92);

    if (state.cropTarget === "card") {
      state.tempCardPhoto = url;
      $("cardPhotoPreview").src = url;
    } else if (state.cropTarget === "quick") {
      state.tempQuickPhoto = url;
      $("quickPhotoPreview").src = url;
      renderQuickLivePreview();
    } else if (state.cropTarget === "designer") {
      state.sampleDesignerPhoto = url;
      syncDesignerAssetThumbs();
      renderDesignerPreview();
    }
    $("dlgCrop").close();
  });

  // ================= SHARE FORM LINK =================
  $("btnShareForm").addEventListener("click", () => {
    if (!state.activeProject) return;
    const publicBase = API_BASE || location.origin;
    const url = `${publicBase}/form/${state.activeProject.share_token}`;
    $("shareUrlInput").value = url;
    const msg = encodeURIComponent(
      `Namaste! Kripya ${state.activeProject.org_name || state.activeProject.name} ke ID Card ke liye apni details aur photo is link par bhar dein:\n${url}`
    );
    $("btnWhatsappShare").href = `https://wa.me/?text=${msg}`;
    $("dlgShare").showModal();
  });

  $("btnCopyShareLink").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("shareUrlInput").value);
    toast("Link copied!");
  });

  // ================= CSV IMPORT =================
  // ================= BULK EXCEL / CSV + PHOTO AUTO-MATCH GENERATOR =================
  const bulkState = {
    headers: [],
    rawRows: [],
    mapping: {},       // { full_name: colIdx, card_code: colIdx, photo: colIdx, fields: { key: colIdx } }
    templateFields: [], // front + back fields for target template/project
    photos: [],        // [{ name, stem, dataUrl }]
    matchedRows: [],   // [{ card_code, full_name, fields, photo_data, matchNote }]
  };

  function populateBulkTemplates(category) {
    const list = (window.TemplateGallery && window.TemplateGallery.list) || [];
    const items = list.filter((t) => t.category === category);
    const use = items.length ? items : list;
    const customOpts = state.customTemplates.map(
      (t) => `<option value="${esc(t.id)}">⭐ ${esc(t.name)} (${esc(t.orientation)})</option>`
    );
    const builtOpts = use.map(
      (t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.orientation)})</option>`
    );
    $("bulkTemplateSelect").innerHTML = [...customOpts, ...builtOpts].join("");
  }

  async function refreshBulkTemplateFields() {
    if ($("bulkTargetMode").value === "existing") {
      const pid = $("bulkExistingProject").value;
      const proj = state.projects.find((p) => p.id === pid) || state.activeProject;
      if (proj) {
        bulkState.templateFields = [...(proj.fields || []), ...(proj.back_fields || [])];
        return;
      }
    }
    const cat = $("bulkNewCat").value;
    const preset = await api(`/api/presets/${encodeURIComponent(cat)}`);
    bulkState.templateFields = [...(preset.front || []), ...(preset.back || [])];
  }

  async function openBulkWizard(mode = "new") {
    bulkState.headers = [];
    bulkState.rawRows = [];
    bulkState.photos = [];
    bulkState.matchedRows = [];
    $("csvFileInput").value = "";
    $("bulkPhotosInput").value = "";
    $("bulkPhotosZipInput").value = "";
    $("csvPreviewBox").textContent = "";
    $("bulkColumnMapper").classList.add("hidden");
    $("bulkPhotoSection").classList.add("hidden");
    $("bulkMatchList").innerHTML = "";
    $("bulkMatchStats").textContent = "";
    $("btnConfirmCsv").disabled = true;

    $("bulkExistingProject").innerHTML = state.projects
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.category)})</option>`)
      .join("");
    if (state.activeProject) $("bulkExistingProject").value = state.activeProject.id;

    populateBulkTemplates($("bulkNewCat").value);
    $("bulkTargetMode").value = mode === "existing" && state.activeProject ? "existing" : "new";
    syncBulkTargetUi();
    await refreshBulkTemplateFields();
    $("dlgCsv").showModal();
  }

  function syncBulkTargetUi() {
    const isExisting = $("bulkTargetMode").value === "existing";
    $("bulkExistingWrap").style.display = isExisting ? "flex" : "none";
    $("bulkCatWrap").style.display = isExisting ? "none" : "flex";
    $("bulkNewFields").style.display = isExisting ? "none" : "grid";
  }

  $("bulkTargetMode").addEventListener("change", async () => {
    syncBulkTargetUi();
    await refreshBulkTemplateFields();
    if (bulkState.headers.length) renderBulkColumnMapper();
  });

  $("bulkExistingProject").addEventListener("change", async () => {
    await refreshBulkTemplateFields();
    if (bulkState.headers.length) renderBulkColumnMapper();
  });

  $("bulkNewCat").addEventListener("change", async () => {
    populateBulkTemplates($("bulkNewCat").value);
    await refreshBulkTemplateFields();
    if (bulkState.headers.length) renderBulkColumnMapper();
  });

  $("btnImportCsv").addEventListener("click", () => openBulkWizard("existing"));

  $("btnDownloadSampleCsv").addEventListener("click", async () => {
    await refreshBulkTemplateFields();
    const seen = new Set();
    const uniq = bulkState.templateFields.filter((f) => {
      if (seen.has(f.key)) return false;
      seen.add(f.key);
      return true;
    });
    const headers = ["card_code", "full_name", ...uniq.map((f) => f.key), "photo"];
    const sample1 = ["101", "Aarav Sharma", ...uniq.map((f) => `Sample ${f.label}`), "101.jpg"];
    const sample2 = ["102", "Ananya Verma", ...uniq.map((f) => `Sample ${f.label}`), "102.jpg"];
    const csv = "\ufeff" + headers.join(",") + "\n" + sample1.join(",") + "\n" + sample2.join(",") + "\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    downloadBlob(blob, "bulk_id_cards_sample.csv");
  });

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("File read failed"));
      r.readAsDataURL(file);
    });
  }

  function autoPassportCropDataUrl(dataUrl, neatClean = true) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const out = document.createElement("canvas");
        out.width = 480;
        out.height = 576; // 5:6 passport aspect
        const ctx = out.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, out.width, out.height);
        const scale = Math.max(out.width / img.width, out.height / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = (out.width - dw) / 2;
        // Slight top-weighted crop so faces/heads aren't clipped
        const dy = Math.min(0, (out.height - dh) * 0.26);

        if (neatClean) {
          // Sample brightness first for adaptive studio clean lighting
          const probe = document.createElement("canvas");
          probe.width = 48;
          probe.height = 48;
          const pctx = probe.getContext("2d");
          pctx.drawImage(img, 0, 0, 48, 48);
          const px = pctx.getImageData(0, 0, 48, 48).data;
          let sum = 0;
          for (let i = 0; i < px.length; i += 4) {
            sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          }
          const avg = sum / (px.length / 4);
          const bright = avg < 105 ? 122 : avg < 140 ? 112 : 104;
          ctx.filter = `brightness(${bright}%) contrast(108%) saturate(106%)`;
        }
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.filter = "none";
        resolve(out.toDataURL("image/jpeg", 0.9));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  async function parseSheetFile(file) {
    const b64 = await readFileAsBase64(file);
    return api("/api/parse-sheet", {
      method: "POST",
      body: JSON.stringify({ filename: file.name, data_b64: b64 }),
    });
  }

  $("csvFileInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("csvPreviewBox").textContent = "Reading sheet...";
    try {
      const res = await parseSheetFile(file);
      bulkState.headers = res.headers || [];
      bulkState.rawRows = res.rows || [];
      $("csvPreviewBox").textContent = `Loaded "${file.name}": ${bulkState.rawRows.length} rows, ${bulkState.headers.length} columns.`;
      await refreshBulkTemplateFields();
      renderBulkColumnMapper();
      $("bulkPhotoSection").classList.remove("hidden");
      rebuildMatchedRows();
    } catch (err) {
      $("csvPreviewBox").textContent = err.message;
      toast(err.message);
    }
  });

  function findBestColIndex(headers, candidates) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const nHeaders = headers.map(norm);
    for (const cand of candidates) {
      const nc = norm(cand);
      const exact = nHeaders.findIndex((h) => h === nc);
      if (exact >= 0) return exact;
    }
    for (const cand of candidates) {
      const nc = norm(cand);
      const partial = nHeaders.findIndex((h) => nc && h.includes(nc));
      if (partial >= 0) return partial;
    }
    return -1;
  }

  function renderBulkColumnMapper() {
    const mapper = $("bulkColumnMapper");
    mapper.classList.remove("hidden");
    const headers = bulkState.headers;

    const optionsHtml = (selectedIdx) =>
      `<option value="-1">-- Skip --</option>` +
      headers.map((h, i) => `<option value="${i}" ${i === selectedIdx ? "selected" : ""}>${esc(h)}</option>`).join("");

    const nameIdx = findBestColIndex(headers, ["full_name", "student_name", "employee_name", "name"]);
    const codeIdx = findBestColIndex(headers, ["card_code", "roll_no", "roll", "emp_id", "admission_no", "enroll_no", "id", "code"]);
    const photoIdx = findBestColIndex(headers, ["photo", "photo_file", "image", "pic", "picture"]);

    bulkState.mapping = { full_name: nameIdx, card_code: codeIdx, photo: photoIdx, fields: {} };

    const seen = new Set();
    const uniqFields = bulkState.templateFields.filter((f) => {
      if (seen.has(f.key)) return false;
      seen.add(f.key);
      return true;
    });

    let html = `
      <div class="field">
        <label>Full Name Column *</label>
        <select data-bmap="full_name">${optionsHtml(nameIdx)}</select>
      </div>
      <div class="field">
        <label>ID / Roll / Emp Code Column</label>
        <select data-bmap="card_code">${optionsHtml(codeIdx)}</select>
      </div>
      <div class="field">
        <label>Photo Filename Column (Optional)</label>
        <select data-bmap="photo">${optionsHtml(photoIdx)}</select>
      </div>
    `;

    uniqFields.forEach((f) => {
      const idx = findBestColIndex(headers, [f.key, f.label]);
      bulkState.mapping.fields[f.key] = idx;
      html += `
        <div class="field">
          <label>${esc(f.label)} Column</label>
          <select data-bfield="${esc(f.key)}">${optionsHtml(idx)}</select>
        </div>
      `;
    });

    mapper.innerHTML = html;
    mapper.querySelectorAll("select[data-bmap]").forEach((sel) => {
      sel.addEventListener("change", () => {
        bulkState.mapping[sel.dataset.bmap] = Number(sel.value);
        rebuildMatchedRows();
      });
    });
    mapper.querySelectorAll("select[data-bfield]").forEach((sel) => {
      sel.addEventListener("change", () => {
        bulkState.mapping.fields[sel.dataset.bfield] = Number(sel.value);
        rebuildMatchedRows();
      });
    });
  }

  function normToken(str) {
    return String(str || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function rebuildMatchedRows() {
    const map = bulkState.mapping;
    const mode = $("bulkPhotoMatchMode").value;
    const photos = bulkState.photos;
    const built = [];

    bulkState.rawRows.forEach((cols, rowIdx) => {
      const fullName = map.full_name >= 0 ? (cols[map.full_name] || "").trim() : "";
      if (!fullName) return;
      const cardCode = map.card_code >= 0 ? (cols[map.card_code] || "").trim() : "";
      const photoColVal = map.photo >= 0 ? (cols[map.photo] || "").trim() : "";
      const fields = {};
      Object.entries(map.fields || {}).forEach(([k, idx]) => {
        if (idx >= 0 && cols[idx] !== undefined) fields[k] = String(cols[idx]).trim();
      });

      // Preserve manually attached photo if already set at same row index
      const prev = bulkState.matchedRows[built.length];
      let photoData = prev && prev._manualPhoto ? prev.photo_data : "";
      let matchNote = prev && prev._manualPhoto ? "Manual photo" : "";

      if (!photoData && photos.length) {
        if (mode === "serial") {
          const p = photos[built.length];
          if (p) {
            photoData = p.dataUrl;
            matchNote = `Serial #${built.length + 1}: ${p.name}`;
          }
        } else {
          const nPhotoCol = normToken(photoColVal.replace(/\.[^.]+$/, ""));
          const nCode = normToken(cardCode);
          const nName = normToken(fullName);

          let found = null;
          if (nPhotoCol) {
            found = photos.find((p) => normToken(p.stem) === nPhotoCol || normToken(p.name) === normToken(photoColVal));
          }
          if (!found && nCode) {
            found = photos.find((p) => {
              const ns = normToken(p.stem);
              return ns === nCode || ns.startsWith(nCode) || ns.endsWith(nCode);
            });
          }
          if (!found && nName) {
            found = photos.find((p) => {
              const ns = normToken(p.stem);
              return ns === nName || (nName.length >= 4 && ns.includes(nName));
            });
          }
          if (found) {
            photoData = found.dataUrl;
            matchNote = `Auto-matched: ${found.name}`;
          }
        }
      }

      const rowObj = {
        card_code: cardCode,
        full_name: fullName,
        fields,
        photo_data: photoData,
        matchNote,
        _manualPhoto: Boolean(prev && prev._manualPhoto),
      };
      if (window.FieldRules) {
        const bulkProj = $("bulkTargetMode").value === "existing"
          ? state.projects.find((p) => p.id === $("bulkExistingProject").value) || { category: "school", fields: bulkState.templateFields || [], back_fields: [] }
          : { category: $("bulkNewCat").value, fields: bulkState.templateFields || [], back_fields: [] };
        const check = window.FieldRules.validateCardObject(bulkProj, rowObj, false);
        rowObj.validationErrors = check.errors;
      } else {
        rowObj.validationErrors = [];
      }
      built.push(rowObj);
    });

    bulkState.matchedRows = built;
    renderBulkMatchList();
  }

  function renderBulkMatchList() {
    const rows = bulkState.matchedRows;
    const matchedCount = rows.filter((r) => Boolean(r.photo_data)).length;
    const invalidCount = rows.filter((r) => r.validationErrors && r.validationErrors.length).length;
    $("btnConfirmCsv").disabled = rows.length === 0 || invalidCount > 0;
    $("bulkMatchStats").textContent = rows.length
      ? `${rows.length} Cards Ready • ${matchedCount} Photos Matched • ${rows.length - matchedCount} Without Photo` +
        (invalidCount ? ` • ❌ ${invalidCount} Row(s) Invalid` : "")
      : "Map the Full Name column above to preview rows.";

    const listEl = $("bulkMatchList");
    listEl.innerHTML = rows
      .map((r, idx) => {
        const thumb = r.photo_data
          ? `<img class="person-thumb" src="${r.photo_data}" alt="" style="width:38px;height:46px;" />`
          : `<div class="person-thumb" style="width:38px;height:46px;display:grid;place-items:center;font-size:9px;color:#64748b;">NO PIC</div>`;
        const badge = r.photo_data
          ? `<span class="pill approved" style="font-size:10px;">✅ ${esc(r.matchNote || "Photo")}</span>`
          : `<span class="pill pending" style="font-size:10px;">⚠️ Missing Photo</span>`;
        const errHtml =
          r.validationErrors && r.validationErrors.length
            ? `<div class="pill danger" style="font-size:10px;margin-top:4px;display:inline-block;">❌ ${esc(r.validationErrors[0])}</div>`
            : "";
        return `
          <div class="person-row" style="padding:8px 10px;">
            ${thumb}
            <div class="person-info">
              <h4 style="font-size:13.5px;">${esc(r.full_name)} <small style="color:var(--muted);">${esc(r.card_code)}</small></h4>
              <div>${badge}</div>
              ${errHtml}
            </div>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              📷
              <input type="file" accept="image/*" capture="user" class="hidden" data-fixphoto="${idx}" />
            </label>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("input[data-fixphoto]").forEach((inp) => {
      inp.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const idx = Number(inp.dataset.fixphoto);
        const raw = await readFileAsBase64(file);
        const cropped = await autoPassportCropDataUrl(raw);
        bulkState.matchedRows[idx].photo_data = cropped;
        bulkState.matchedRows[idx]._manualPhoto = true;
        bulkState.matchedRows[idx].matchNote = file.name;
        renderBulkMatchList();
      });
    });
  }

  $("bulkPhotoMatchMode").addEventListener("change", rebuildMatchedRows);

  $("bulkPhotosInput").addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    $("bulkMatchStats").textContent = `Processing & cropping ${files.length} photos...`;
    const added = [];
    for (const f of files) {
      const raw = await readFileAsBase64(f);
      const cropped = await autoPassportCropDataUrl(raw);
      added.push({
        name: f.name,
        stem: f.name.replace(/\.[^.]+$/, ""),
        dataUrl: cropped,
      });
    }
    bulkState.photos = bulkState.photos.concat(added);
    rebuildMatchedRows();
    toast(`Loaded ${added.length} photos!`);
  });

  $("bulkPhotosZipInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("bulkMatchStats").textContent = "Extracting & cropping photos from ZIP...";
    try {
      const b64 = await readFileAsBase64(file);
      const res = await api("/api/extract-photos-zip", {
        method: "POST",
        body: JSON.stringify({ data_b64: b64 }),
      });
      const extracted = [];
      for (const item of res.photos || []) {
        const cropped = await autoPassportCropDataUrl(item.data_url);
        extracted.push({ name: item.name, stem: item.stem, dataUrl: cropped });
      }
      bulkState.photos = bulkState.photos.concat(extracted);
      rebuildMatchedRows();
      toast(`Extracted ${extracted.length} photos from ZIP!`);
    } catch (err) {
      toast(err.message);
    }
  });

  $("btnConfirmCsv").addEventListener("click", async () => {
    if (!bulkState.matchedRows.length) return;
    const btn = $("btnConfirmCsv");
    btn.disabled = true;
    btn.textContent = "Generating ID Cards...";
    try {
      let targetProjectId = $("bulkExistingProject").value;
      if ($("bulkTargetMode").value === "new") {
        const orderName = $("bulkOrderName").value.trim() || `Bulk Order ${new Date().toLocaleDateString()}`;
        const orgName = $("bulkOrgName").value.trim() || orderName.toUpperCase();
        const tpl = findAnyTemplateById($("bulkTemplateSelect").value);
        const projRes = await api("/api/projects", {
          method: "POST",
          body: JSON.stringify({
            category: $("bulkNewCat").value,
            name: orderName,
            org_name: orgName,
            orientation: tpl ? tpl.orientation : "portrait",
            ...(tpl ? (tpl.isCustom ? {
              use_custom_bg: true,
              custom_front_bg: tpl.custom_front_bg,
              custom_back_bg: tpl.custom_back_bg,
              custom_layout: tpl.custom_layout,
              photo_shape: tpl.photo_shape,
              font_family: tpl.font_family,
              text_color: tpl.text_color,
              accent_color: tpl.accent_color,
            } : {
              template_style: tpl.template_style,
              accent_color: tpl.accent_color,
              secondary_color: tpl.secondary_color,
              photo_shape: tpl.photo_shape,
              bg_pattern: tpl.bg_pattern,
            }) : {}),
          }),
        });
        targetProjectId = projRes.project.id;
      }

      // Send in chunks of 35 so large photo batches always succeed smoothly
      const rowsToSend = bulkState.matchedRows.map((r) => ({
        card_code: r.card_code,
        full_name: r.full_name,
        fields: r.fields,
        photo_data: r.photo_data,
        status: "approved",
      }));
      let totalInserted = 0;
      for (let i = 0; i < rowsToSend.length; i += 35) {
        const chunk = rowsToSend.slice(i, i + 35);
        const res = await api(`/api/projects/${encodeURIComponent(targetProjectId)}/cards/bulk`, {
          method: "POST",
          body: JSON.stringify({ rows: chunk, source: "csv" }),
        });
        totalInserted += Number(res.inserted || 0);
      }

      $("dlgCsv").close();
      await loadProjects();
      switchTab("projects");
      await openProject(targetProjectId);
      toast(`Generated ${totalInserted} ID Cards! Tap Export / Print.`);
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "⚡ Generate All ID Cards";
    }
  });

  // ================= CARD PREVIEW MODAL (3D FLIP) =================
  async function openCardPreview(project, card) {
    state.previewCard = { project, card };
    $("flipCardBox").classList.remove("is-flipped");
    $("prevCardTitle").textContent = `${card.full_name} (${card.card_code || "No ID"})`;
    const canVerify = Boolean(card && card.id && !String(card.id).startsWith("sample") && card.id !== "studio_preview");
    $("btnOpenVerifyPass")?.classList.toggle("hidden", !canVerify);
    $("dlgPreviewCard").showModal();
    await Promise.all([
      window.CardRenderer.renderCardFace($("modalFrontCanvas"), project, card, "front", 0.5),
      window.CardRenderer.renderCardFace($("modalBackCanvas"), project, card, "back", 0.5),
    ]);
  }

  $("btnOpenVerifyPass")?.addEventListener("click", () => {
    if (!state.previewCard || !state.previewCard.card || !state.previewCard.card.id) return;
    const base = (API_BASE || location.origin).replace(/\/+$/, "");
    window.open(`${base}/verify/${encodeURIComponent(state.previewCard.card.id)}`, "_blank", "noopener");
  });

  $("flipCardBox").addEventListener("click", () => {
    $("flipCardBox").classList.toggle("is-flipped");
  });
  $("btnFlipModalCard").addEventListener("click", () => {
    $("flipCardBox").classList.toggle("is-flipped");
  });

  $("btnDownloadSinglePng").addEventListener("click", async () => {
    if (!state.previewCard) return;
    const { project, card } = state.previewCard;
    const cFront = document.createElement("canvas");
    await window.CardRenderer.renderCardFace(cFront, project, card, "front", 1);
    cFront.toBlob((blob) => {
      if (blob) downloadBlob(blob, `${(card.card_code || card.full_name || "card").replace(/\s+/g, "_")}_FRONT_300DPI.png`);
    }, "image/png");
  });

  $("btnPrintSingleFromModal").addEventListener("click", async () => {
    if (!state.previewCard) return;
    const { project, card } = state.previewCard;
    const blob = await window.PdfBuilder.generatePrintPdf(project, [card], {
      layout: "cr80_single",
      includeBack: true,
    });
    downloadBlob(blob, `${(card.card_code || card.full_name || "card").replace(/\s+/g, "_")}_CR80.pdf`);
  });

  // ================= EXPORT / PRINT SHOP MODAL =================
  function downloadBlob(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  $("btnOpenExport").addEventListener("click", () => openExportDialog(state.activeProject, state.cards));

  function openExportDialog(project, cards) {
    state.exportTarget = { project, cards };
    state.lastPdfBlob = null;
    $("btnSharePdf").classList.add("hidden");
    $("expProgressWrap").classList.add("hidden");
    $("dlgExport").showModal();
  }

  $("btnDownloadPdf").addEventListener("click", async () => {
    if (!state.exportTarget) return;
    const { project, cards } = state.exportTarget;
    const statusFilter = $("expStatusFilter").value;
    const selected = statusFilter === "all" ? cards : cards.filter((c) => c.status === statusFilter);
    if (!selected.length) return toast(`No cards with status "${statusFilter}"`);

    $("expProgressWrap").classList.remove("hidden");
    $("btnDownloadPdf").disabled = true;
    try {
      const blob = await window.PdfBuilder.generatePrintPdf(
        project,
        selected,
        {
          layout: $("expLayout").value,
          includeBack: $("expIncludeBack").value === "1",
          mirrorBack: $("expMirrorBack").checked,
          cropMarks: $("expCropMarks").checked,
          startSlot: Number($("expStartSlot").value) || 1,
        },
        (done, total, msg) => {
          $("expProgressText").textContent = msg;
          $("expProgressBar").style.width = `${Math.round((done / total) * 100)}%`;
        }
      );
      const fname = `${project.name.replace(/[^A-Za-z0-9_-]+/g, "_")}_PrintReady.pdf`;
      state.lastPdfBlob = blob;
      state.lastPdfName = fname;
      downloadBlob(blob, fname);
      if (navigator.canShare && navigator.share) {
        const testFile = new File([blob], fname, { type: "application/pdf" });
        if (navigator.canShare({ files: [testFile] })) {
          $("btnSharePdf").classList.remove("hidden");
        }
      }
      toast("300 DPI Print PDF downloaded!");
    } catch (err) {
      toast(err.message);
    } finally {
      $("btnDownloadPdf").disabled = false;
    }
  });

  $("btnSharePdf").addEventListener("click", async () => {
    if (!state.lastPdfBlob) return;
    const file = new File([state.lastPdfBlob], state.lastPdfName, { type: "application/pdf" });
    try {
      await navigator.share({ title: state.lastPdfName, files: [file] });
    } catch (_) {}
  });

  $("btnDownloadCorelZip").addEventListener("click", () => {
    if (!state.exportTarget) return;
    const pid = state.exportTarget.project.id;
    const st = $("expStatusFilter").value;
    window.location.href = apiUrl(`/api/projects/${encodeURIComponent(pid)}/export/corel-zip?status=${encodeURIComponent(st)}`);
  });

  // ================= TAB 2: QUICK CARD & URGENT REPRINT =================
  function initQuickTab() {
    if (!state.projects.length) return;
    const pid = $("quickProjectSelect").value || state.projects[0].id;
    $("quickProjectSelect").value = pid;
    const proj = state.projects.find((p) => p.id === pid);
    if (proj) {
      buildDynamicFieldInputs($("quickDynamicFields"), proj, {});
      $("quickDynamicFields").querySelectorAll("input").forEach((inp) => {
        inp.addEventListener("input", renderQuickLivePreview);
      });
      renderQuickLivePreview();
    }
  }

  $("quickProjectSelect").addEventListener("change", initQuickTab);
  $("quickCode").addEventListener("input", renderQuickLivePreview);
  $("quickName").addEventListener("input", renderQuickLivePreview);

  $("quickPhotoInput").addEventListener("change", (e) => {
    openCropperFromFile(e.target.files[0], "quick");
    e.target.value = "";
  });

  function buildQuickCardObject() {
    const fields = {};
    $("quickDynamicFields").querySelectorAll("input").forEach((inp) => {
      fields[inp.dataset.key] = inp.value.trim();
    });
    return {
      card_code: $("quickCode").value.trim() || "ID-001",
      full_name: $("quickName").value.trim() || "SAMPLE NAME",
      fields,
      photo_data: state.tempQuickPhoto,
      status: "approved",
    };
  }

  async function renderQuickLivePreview() {
    const pid = $("quickProjectSelect").value;
    const proj = state.projects.find((p) => p.id === pid);
    if (!proj) return;
    const card = buildQuickCardObject();
    await Promise.all([
      window.CardRenderer.renderCardFace($("quickFrontCanvas"), proj, card, "front", 0.45),
      window.CardRenderer.renderCardFace($("quickBackCanvas"), proj, card, "back", 0.45),
    ]);
  }

  function validateQuickTabInputs(proj) {
    const sumBox = $("quickFormErrSummary");
    if (sumBox) { sumBox.classList.add("hidden"); sumBox.textContent = ""; }
    if (!window.FieldRules) return Boolean($("quickName").value.trim());
    const specs = [
      { el: $("quickCode"), key: "card_code", label: "ID / Roll / Emp Code", rule: "code", required: false },
      { el: $("quickName"), key: "full_name", label: "Full Name", rule: "name", required: true },
      ...[...$("quickDynamicFields").querySelectorAll("input")].map((el) => ({ el })),
    ];
    const check = window.FieldRules.validateFormInputs(specs, proj || { category: "school" });
    if (!check.ok) {
      if (sumBox) {
        sumBox.innerHTML = check.errors.map((m) => `<div>❌ ${esc(m)}</div>`).join("");
        sumBox.classList.remove("hidden");
      }
      if (check.firstBad) check.firstBad.focus();
      toast(check.errors[0]);
      return false;
    }
    return true;
  }

  $("btnQuickSaveAndPrint").addEventListener("click", async () => {
    const pid = $("quickProjectSelect").value;
    const proj = state.projects.find((p) => p.id === pid);
    if (!proj) return;
    if (!validateQuickTabInputs(proj)) return;
    const cardData = buildQuickCardObject();
    const res = await api(`/api/projects/${encodeURIComponent(pid)}/cards`, {
      method: "POST",
      body: JSON.stringify(cardData),
    });
    openExportDialog(proj, [res.card]);
    toast("Card saved! Choose PDF layout to export.");
  });

  $("btnQuickAddToBatch").addEventListener("click", () => {
    const pid = $("quickProjectSelect").value;
    const proj = state.projects.find((p) => p.id === pid);
    if (!proj) return;
    if (!validateQuickTabInputs(proj)) return;
    state.quickBatch.push({ project: proj, card: buildQuickCardObject() });
    $("quickBatchCount").textContent = state.quickBatch.length;
    $("quickBatchExportWrap").classList.remove("hidden");
    $("quickBatchList").innerHTML = state.quickBatch
      .map(
        (b, idx) => `
      <div class="person-row">
        <div class="person-info"><h4>${esc(b.card.full_name)}</h4><div class="person-meta">${esc(b.card.card_code)} • ${esc(b.project.name)}</div></div>
        <button class="btn btn-danger btn-sm" data-qidx="${idx}">✕</button>
      </div>`
      )
      .join("");
    $("quickBatchList").querySelectorAll("button[data-qidx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.quickBatch.splice(Number(btn.dataset.qidx), 1);
        $("quickBatchCount").textContent = state.quickBatch.length;
        if (!state.quickBatch.length) $("quickBatchExportWrap").classList.add("hidden");
        btn.closest(".person-row").remove();
      });
    });
    $("quickCode").value = "";
    $("quickName").value = "";
    state.tempQuickPhoto = "";
    $("quickPhotoPreview").removeAttribute("src");
    toast("Added to Quick Batch!");
  });

  $("btnExportQuickBatch").addEventListener("click", async () => {
    if (!state.quickBatch.length) return;
    const firstProj = state.quickBatch[0].project;
    openExportDialog(firstProj, state.quickBatch.map((b) => b.card));
  });

  // Global Reprint Search
  async function runGlobalSearch() {
    const q = $("globalReprintSearch").value.trim();
    if (!q) {
      $("globalSearchResults").innerHTML = "";
      return;
    }
    const res = await api(`/api/cards/search?q=${encodeURIComponent(q)}`);
    const cards = res.cards || [];
    if (!cards.length) {
      $("globalSearchResults").innerHTML = `<div style="font-size:12.5px;color:var(--muted);">No matching cards found.</div>`;
      return;
    }
    $("globalSearchResults").innerHTML = cards
      .map(
        (c) => `
      <div class="person-row">
        ${c.photo_data ? `<img class="person-thumb" src="${c.photo_data}" alt="" />` : ""}
        <div class="person-info">
          <h4>${esc(c.full_name)}</h4>
          <div class="person-meta">${esc(c.card_code)} • ${esc(c.project_name)}</div>
        </div>
        <button class="btn btn-primary btn-sm" data-reprint="${esc(c.id)}" data-pid="${esc(c.project_id)}">Reprint</button>
      </div>`
      )
      .join("");
    $("globalSearchResults").querySelectorAll("button[data-reprint]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const card = cards.find((x) => x.id === btn.dataset.reprint);
        const pData = await api(`/api/projects/${encodeURIComponent(btn.dataset.pid)}`);
        openExportDialog(pData.project, [card]);
      });
    });
  }
  $("btnGlobalSearch").addEventListener("click", runGlobalSearch);

  // ================= TAB 3: CANVA-STYLE TEMPLATE STUDIO & GALLERY =================
  let tplGalleryCat = "all";
  let activeGalleryTplId = "";
  let pendingHomeTemplate = null;
  let currentWorkspaceScrollId = 0;

  let studioMode = "fill"; // "fill" | "design"
  let stageViewMode = window.innerWidth >= 860 ? "both" : "front";
  let selectedCtx = null; // "photo" | "text" | "layer" | null
  let activeLayerId = null;

  const studioCardDraft = { card_code: "", full_name: "", fields: {} };
  const studioUndoStack = [];
  const studioRedoStack = [];
  let isRestoringHistory = false;

  function updateUndoRedoButtons() {
    if ($("btnStudioUndo")) $("btnStudioUndo").disabled = studioUndoStack.length === 0;
    if ($("btnStudioRedo")) $("btnStudioRedo").disabled = studioRedoStack.length === 0;
  }

  function snapshotStudioState() {
    if (!state.designerProject) return null;
    return {
      project: JSON.parse(JSON.stringify(state.designerProject)),
      cardDraft: JSON.parse(JSON.stringify(studioCardDraft)),
      photo: state.sampleDesignerPhoto || "",
      activeLayerId,
      selectedCtx,
    };
  }

  function pushStudioHistory() {
    if (isRestoringHistory || !state.designerProject) return;
    const snap = snapshotStudioState();
    if (!snap) return;
    studioUndoStack.push(snap);
    if (studioUndoStack.length > 40) studioUndoStack.shift();
    studioRedoStack.length = 0;
    updateUndoRedoButtons();
  }

  function applyStudioSnapshot(snap) {
    if (!snap) return;
    isRestoringHistory = true;
    state.designerProject = JSON.parse(JSON.stringify(snap.project));
    studioCardDraft.card_code = snap.cardDraft.card_code || "";
    studioCardDraft.full_name = snap.cardDraft.full_name || "";
    studioCardDraft.fields = JSON.parse(JSON.stringify(snap.cardDraft.fields || {}));
    state.sampleDesignerPhoto = snap.photo || "";
    activeLayerId = snap.activeLayerId || null;
    selectedCtx = snap.selectedCtx || null;

    loadDesignerFormFromState(state.designerProject);
    renderDesignerFieldsList();
    renderStudioFillFields();
    renderDesignerPreview();
    isRestoringHistory = false;
  }

  function studioUndo() {
    if (!studioUndoStack.length) return toast("Nothing to undo");
    const cur = snapshotStudioState();
    if (cur) studioRedoStack.push(cur);
    const prev = studioUndoStack.pop();
    applyStudioSnapshot(prev);
    updateUndoRedoButtons();
    toast("Undone (Ctrl+Z)");
  }

  function studioRedo() {
    if (!studioRedoStack.length) return toast("Nothing to redo");
    const cur = snapshotStudioState();
    if (cur) studioUndoStack.push(cur);
    const next = studioRedoStack.pop();
    applyStudioSnapshot(next);
    updateUndoRedoButtons();
    toast("Redone");
  }

  function setGalleryCollapsed(collapsed) {
    const box = $("tplGallerySection");
    const btn = $("btnToggleTplGallery");
    if (!box) return;
    box.classList.toggle("collapsed", collapsed);
    if (btn) btn.textContent = collapsed ? "Browse 32+ Templates ▾" : "Hide Gallery ▴";
  }

  function switchStudioMode(mode) {
    studioMode = mode;
    $("studioModeSwitch")?.querySelectorAll(".studio-mode-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.smode === mode);
    });
    $("studioFillModePane")?.classList.toggle("hidden", mode !== "fill");
    $("studioDesignModePane")?.classList.toggle("hidden", mode !== "design");
  }

  function setStageViewMode(mode) {
    stageViewMode = mode;
    $("stageSidePills")?.querySelectorAll(".stage-side-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.stageview === mode);
    });
    $("stageFrontBox")?.classList.toggle("hidden", mode === "back");
    $("stageBackBox")?.classList.toggle("hidden", mode === "front");
  }

  function scrollIntoViewAsync(element, options) {
    const result = element.scrollIntoView(options);
    if (result instanceof Promise) return result;
    return new Promise((resolve) => {
      let tid;
      const finish = () => {
        clearTimeout(tid);
        window.removeEventListener("scrollend", finish);
        window.removeEventListener("scroll", onScroll);
        resolve();
      };
      const onScroll = () => {
        clearTimeout(tid);
        tid = setTimeout(finish, 110);
      };
      window.addEventListener("scrollend", finish, { once: true });
      window.addEventListener("scroll", onScroll, { passive: true });
      tid = setTimeout(finish, 110);
    });
  }

  async function scrollToDesignerWorkspace(tplName) {
    const anchor = $("designerWorkspaceAnchor");
    const stage = $("designerPreviewStage");
    if ($("selectedTplName") && tplName) {
      $("selectedTplName").textContent = tplName;
    }
    if (!anchor) return;
    const scrollId = ++currentWorkspaceScrollId;
    if (stage) stage.classList.remove("workspace-highlight");
    await scrollIntoViewAsync(anchor, { behavior: "smooth", block: "start" });
    if (scrollId !== currentWorkspaceScrollId) return;
    anchor.focus({ preventScroll: true });
    if (stage) {
      stage.classList.add("workspace-highlight");
    }
  }

  function initDesignerTab() {
    if (!state.projects.length) return;
    const pid = $("designerProjectSelect").value || state.projects[0].id;
    $("designerProjectSelect").value = pid;
    setStageViewMode(stageViewMode);
    switchStudioMode(studioMode);
    renderTemplateGallery();
    loadDesignerProject(pid).then(() => {
      if (pendingHomeTemplate) {
        const t = pendingHomeTemplate;
        pendingHomeTemplate = null;
        if (t.isCustom) applyCustomUploadedTemplate(t);
        else applyGalleryTemplate(t);
      }
    });
  }

  $("tplCategoryFilters").querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $("tplCategoryFilters").querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      tplGalleryCat = chip.dataset.tcat;
      renderTemplateGallery();
    });
  });

  async function loadCustomTemplates() {
    try {
      const res = await api("/api/custom-templates");
      state.customTemplates = res.templates || [];
    } catch (_) {
      state.customTemplates = [];
    }
  }

  async function renderTemplateGallery() {
    const grid = $("tplGalleryGrid");
    const list = (window.TemplateGallery && window.TemplateGallery.list) || [];
    grid.innerHTML = "";
    let idxCounter = 0;

    // Show user-uploaded templates first when "all" or "custom"
    if (tplGalleryCat === "all" || tplGalleryCat === "custom") {
      state.customTemplates.forEach((ct) => {
        const cardEl = document.createElement("div");
        cardEl.className = "tpl-item" + (activeGalleryTplId === ct.id ? " active" : "");
        cardEl.style.setProperty("--i", idxCounter++);
        cardEl.innerHTML = `
          <canvas class="tpl-thumb"></canvas>
          <div class="tpl-name">${esc(ct.name)}</div>
          <div style="display:flex;gap:4px;align-items:center;">
            <span class="tpl-badge" style="background:#fef3c7;color:#92400e;">⭐ Uploaded</span>
            <button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;font-size:10px;" data-delct="${esc(ct.id)}">✕</button>
          </div>
        `;
        cardEl.addEventListener("click", (ev) => {
          if (ev.target.dataset.delct) return;
          applyCustomUploadedTemplate(ct);
        });
        cardEl.querySelector("[data-delct]").addEventListener("click", async () => {
          if (!confirm(`Delete uploaded template "${ct.name}"?`)) return;
          await api(`/api/custom-templates/${encodeURIComponent(ct.id)}`, { method: "DELETE" });
          await loadCustomTemplates();
          renderTemplateGallery();
          toast("Uploaded template deleted");
        });
        grid.appendChild(cardEl);

        const fakeProj = {
          orientation: ct.orientation,
          use_custom_bg: true,
          custom_front_bg: ct.front_bg,
          custom_layout: ct.layout || {},
          photo_shape: ct.photo_shape || "rounded",
          font_family: ct.font_family || "sans",
          text_color: ct.text_color || "#0f172a",
          accent_color: ct.accent_color || "#1d4ed8",
          fields: [{ key: "f1", label: "Class / Dept" }, { key: "f2", label: "Mobile" }],
        };
        const fakeCard = { card_code: "101", full_name: "SAMPLE NAME", fields: { f1: ct.category.toUpperCase(), f2: "98765 43210" }, photo_data: "" };
        window.CardRenderer.renderCardFace(cardEl.querySelector("canvas"), fakeProj, fakeCard, "front", 0.24);
      });
    }

    if (tplGalleryCat === "custom") {
      if (!state.customTemplates.length) {
        grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;padding:20px;">No custom uploaded templates yet. Upload a School/College template below and click <strong>⭐ Save to My Templates Library</strong>!</div>`;
      }
      return;
    }

    const items = tplGalleryCat === "all" ? list : list.filter((t) => t.category === tplGalleryCat);
    items.forEach((tpl, tplIdx) => {
      const cardEl = document.createElement("div");
      cardEl.className = "tpl-item" + (activeGalleryTplId === tpl.id ? " active" : "");
      cardEl.style.setProperty("--i", idxCounter++);
      cardEl.innerHTML = `
        <canvas class="tpl-thumb"></canvas>
        <div class="tpl-name">${esc(tpl.name)}</div>
        <span class="tpl-badge">${esc(tpl.badge)}</span>
      `;
      cardEl.addEventListener("click", () => applyGalleryTemplate(tpl));
      grid.appendChild(cardEl);

      const thumbCanvas = cardEl.querySelector("canvas");
      const fakeProj = {
        ...tpl,
        fields: [
          { key: "f1", label: "Dept / Class" },
          { key: "f2", label: "Mobile" },
          { key: "f3", label: "Blood Grp" },
        ],
        back_fields: [],
        show_qr: true,
      };
      const fakeCard = {
        card_code: tpl.sample_code,
        full_name: tpl.sample_name,
        fields: { f1: tpl.category.toUpperCase(), f2: "98765 43210", f3: "B+" },
        photo_data: getSampleAvatarSvg(tpl, tplIdx),
      };
      window.CardRenderer.renderCardFace(thumbCanvas, fakeProj, fakeCard, "front", 0.24);
    });
  }

  function applyCustomUploadedTemplate(ct) {
    if (!state.designerProject) return;
    pushStudioHistory();
    activeGalleryTplId = ct.id;
    const p = state.designerProject;
    p.orientation = ct.orientation || "portrait";
    p.use_custom_bg = true;
    p.custom_front_bg = ct.front_bg || "";
    p.custom_back_bg = ct.back_bg || "";
    p.custom_layout = JSON.parse(JSON.stringify(ct.layout || {}));
    p.photo_shape = ct.photo_shape || p.photo_shape;
    p.font_family = ct.font_family || p.font_family;
    p.text_color = ct.text_color || p.text_color;
    p.accent_color = ct.accent_color || p.accent_color;
    setGalleryCollapsed(true);
    switchStudioMode("fill");
    loadDesignerFormFromState(p);
    renderStudioFillFields();
    renderTemplateGallery();
    renderDesignerPreview();
    scrollToDesignerWorkspace(ct.name);
    toast(`Selected "${ct.name}" — fill details or customize!`);
  }

  function applyGalleryTemplate(tpl) {
    if (!state.designerProject) return;
    pushStudioHistory();
    activeGalleryTplId = tpl.id;
    const p = state.designerProject;
    p.use_custom_bg = false;
    p.orientation = tpl.orientation;
    p.template_style = tpl.template_style;
    p.photo_shape = tpl.photo_shape;
    p.bg_pattern = tpl.bg_pattern;
    p.font_family = tpl.font_family || "sans";
    p.accent_color = tpl.accent_color;
    p.secondary_color = tpl.secondary_color;
    p.card_bg_color = tpl.card_bg_color || (tpl.template_style === "lanyard_dark" ? "#111827" : "#ffffff");
    p.text_color = tpl.text_color || (tpl.template_style === "lanyard_dark" ? "#f8fafc" : "#0f172a");
    // Update card_size preset cleanly inside custom_layout
    const prevLay = p.custom_layout || {};
    const nextSize = tpl.orientation === "landscape" ? "cr80_landscape" : "cr80_portrait";
    p.custom_layout = {
      ...prevLay,
      card_size: nextSize,
      card_w_mm: tpl.orientation === "landscape" ? 85.6 : 54,
      card_h_mm: tpl.orientation === "landscape" ? 54 : 85.6,
      custom_pos_active: false,
    };

    setGalleryCollapsed(true);
    switchStudioMode("fill");
    loadDesignerFormFromState(p);
    renderStudioFillFields();
    renderTemplateGallery();
    renderDesignerPreview();
    scrollToDesignerWorkspace(tpl.name);
    toast(`Selected "${tpl.name}" — fill details or drag elements!`);
  }

  function syncDesignerAssetThumbs() {
    const p = state.designerProject;
    if (!p) return;
    if (p.logo_data) {
      $("desLogoThumb").src = p.logo_data;
      $("btnClearLogo").classList.remove("hidden");
    } else {
      $("desLogoThumb").removeAttribute("src");
      $("btnClearLogo").classList.add("hidden");
    }
    if (p.sign_data) {
      $("desSignThumb").src = p.sign_data;
      $("btnClearSign").classList.remove("hidden");
      $("btnCleanSignPaper")?.classList.remove("hidden");
    } else {
      $("desSignThumb").removeAttribute("src");
      $("btnClearSign").classList.add("hidden");
      $("btnCleanSignPaper")?.classList.add("hidden");
    }
    const EMPTY_PHOTO_SVG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 96'%3E%3Crect width='80' height='96' fill='%23e2e8f0'/%3E%3Ccircle cx='40' cy='34' r='16' fill='%2394a3b8'/%3E%3Cpath d='M16 84c2-16 14-24 24-24s22 8 24 24' fill='%2394a3b8'/%3E%3C/svg%3E";
    if (state.sampleDesignerPhoto) {
      $("desPhotoThumb").src = state.sampleDesignerPhoto;
      if ($("studioFillPhotoThumb")) $("studioFillPhotoThumb").src = state.sampleDesignerPhoto;
      $("btnClearSamplePhoto").classList.remove("hidden");
    } else {
      $("desPhotoThumb").removeAttribute("src");
      if ($("studioFillPhotoThumb")) $("studioFillPhotoThumb").src = EMPTY_PHOTO_SVG;
      $("btnClearSamplePhoto").classList.add("hidden");
    }
    if (p.custom_front_bg) {
      $("desCustomFrontThumb").src = p.custom_front_bg;
      $("btnClearCustomFront").classList.remove("hidden");
    } else {
      $("desCustomFrontThumb").removeAttribute("src");
      $("btnClearCustomFront").classList.add("hidden");
    }
    if (p.custom_back_bg) {
      $("desCustomBackThumb").src = p.custom_back_bg;
      $("btnClearCustomBack").classList.remove("hidden");
    } else {
      $("desCustomBackThumb").removeAttribute("src");
      $("btnClearCustomBack").classList.add("hidden");
    }
  }

  function renderStudioFillFields() {
    const p = state.designerProject;
    const container = $("studioDynamicFields");
    if (!p || !container) return;
    if ($("fillCardCode")) $("fillCardCode").value = studioCardDraft.card_code || "";
    if ($("fillCardName")) $("fillCardName").value = studioCardDraft.full_name || "";
    if ($("fillOrgNameQuick")) $("fillOrgNameQuick").value = p.org_name || "";
    if ($("fillOrgSubQuick")) $("fillOrgSubQuick").value = p.org_subtitle || "";

    container.innerHTML = "";
    const seen = new Set();
    [...(p.fields || []), ...(p.back_fields || [])].forEach((f) => {
      if (seen.has(f.key)) return;
      seen.add(f.key);
      const wrap = document.createElement("div");
      wrap.className = "field";
      const lbl = document.createElement("label");
      lbl.textContent = f.label;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.placeholder = `Enter ${f.label}`;
      inp.value = studioCardDraft.fields[f.key] || "";
      inp.addEventListener("input", () => {
        studioCardDraft.fields[f.key] = inp.value;
        renderDesignerPreview();
      });
      wrap.append(lbl, inp);
      container.appendChild(wrap);
    });
  }

  function loadDesignerFormFromState(p) {
    $("desOrgName").value = p.org_name || "";
    $("desOrgSub").value = p.org_subtitle || "";
    $("desCategory").value = p.category || "school";
    $("desOrientation").value = p.orientation || "portrait";
    $("desStyle").value = p.template_style || "modern_header";
    $("desPhotoShape").value = p.photo_shape || "rounded";
    $("desBgPattern").value = p.bg_pattern || "none";
    $("desFontFamily").value = p.font_family || "sans";
    syncFontPillsUi();
    $("desFontScale").value = String(p.font_scale || 1);
    $("desBadgeText").value = p.badge_text || "";
    $("desLanyardHole").checked = Boolean(p.show_lanyard_hole);
    $("desShowQr").value = p.show_qr ? "1" : "0";
    $("desAccent").value = p.accent_color || "#1d4ed8";
    $("desSecondary").value = p.secondary_color || "#0f172a";
    $("desCardBg").value = p.card_bg_color || "#ffffff";
    $("desTextColor").value = p.text_color || "#0f172a";
    syncCanvaColorUi();
    $("desPhone").value = p.org_phone || "";
    $("desAddress").value = p.org_address || "";
    $("desTerms").value = p.back_terms || "";

    const isPort = (p.orientation || "portrait") === "portrait";
    const lay = p.custom_layout || {};
    $("desUseCustomBg").checked = Boolean(p.use_custom_bg);
    $("btnSaveCustomTplLibrary").classList.toggle("hidden", !p.custom_front_bg);

    const cardSize = lay.card_size || (isPort ? "cr80_portrait" : "cr80_landscape");
    $("desCardSize").value = cardSize;
    $("customCardSizeBox").classList.toggle("hidden", cardSize !== "custom");
    $("desCardWmm").value = lay.card_w_mm || (isPort ? 54 : 85.6);
    $("desCardHmm").value = lay.card_h_mm || (isPort ? 85.6 : 54);

    const defLay = window.CardRenderer.getDefaultLayout(p);
    $("layPhotoX").value = lay.photo_x ?? defLay.photo_x;
    $("layPhotoY").value = lay.photo_y ?? defLay.photo_y;
    $("layPhotoSize").value = lay.photo_size ?? defLay.photo_size;
    $("layPhotoBorder").value = lay.photo_border ?? defLay.photo_border ?? 4;
    $("layTextX").value = lay.text_x ?? defLay.text_x;
    $("layTextY").value = lay.text_y ?? defLay.text_y;
    $("desShowIdPill").checked = lay.show_id_pill !== false;
    $("desShowFooter").checked = lay.show_footer !== false;
    if ($("desShowBarcode")) $("desShowBarcode").checked = Boolean(lay.show_barcode);

    const curTAlign = lay.text_align || defLay.text_align;
    $("textAlignGroup")?.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("btn-primary", b.dataset.talign === curTAlign);
      b.classList.toggle("btn-secondary", b.dataset.talign !== curTAlign);
    });

    if ($("selectedTplName")) {
      $("selectedTplName").textContent = `${p.org_name || p.name} (${cardSize === "custom" ? `${$("desCardWmm").value}×${$("desCardHmm").value}mm` : p.orientation})`;
    }
    syncDesignerAssetThumbs();
    renderCanvaLayersUi();
  }

  $("designerProjectSelect").addEventListener("change", (e) => loadDesignerProject(e.target.value));

  async function loadDesignerProject(pid) {
    const data = await api(`/api/projects/${encodeURIComponent(pid)}`);
    const p = JSON.parse(JSON.stringify(data.project));
    state.designerProject = p;
    studioUndoStack.length = 0;
    studioRedoStack.length = 0;
    updateUndoRedoButtons();
    loadDesignerFormFromState(p);
    renderDesignerFieldsList();
    renderStudioFillFields();
    renderDesignerPreview();
  }

  function renderDesignerFieldsList() {
    const p = state.designerProject;
    if (!p) return;
    const box = $("desFrontFieldsList");
    box.innerHTML = "";
    (p.fields || []).forEach((f, idx) => {
      const row = document.createElement("div");
      row.className = "field-builder-row";
      row.innerHTML = `
        <input type="text" value="${esc(f.label)}" placeholder="Label (e.g. Blood Group)" data-idx="${idx}" data-part="label" />
        <input type="text" value="${esc(f.key)}" placeholder="key_name" data-idx="${idx}" data-part="key" />
        <button type="button" class="btn btn-danger btn-sm" data-del="${idx}">✕</button>
      `;
      row.querySelectorAll("input").forEach((inp) => {
        inp.addEventListener("input", () => {
          p.fields[idx][inp.dataset.part] = inp.value;
          renderDesignerPreview();
        });
      });
      row.querySelector("[data-del]").addEventListener("click", () => {
        p.fields.splice(idx, 1);
        renderDesignerFieldsList();
        renderDesignerPreview();
      });
      box.appendChild(row);
    });
  }

  $("btnAddFrontField").addEventListener("click", () => {
    if (!state.designerProject) return;
    const n = (state.designerProject.fields || []).length + 1;
    state.designerProject.fields.push({ key: `field_${n}`, label: `Custom ${n}`, required: false });
    renderDesignerFieldsList();
    renderDesignerPreview();
  });

  function syncDesignerInputs(markPosActive = false) {
    const p = state.designerProject;
    if (!p) return;
    p.org_name = $("desOrgName").value;
    p.org_subtitle = $("desOrgSub").value;
    p.category = $("desCategory").value;
    p.orientation = $("desOrientation").value;
    p.template_style = $("desStyle").value;
    p.photo_shape = $("desPhotoShape").value;
    p.bg_pattern = $("desBgPattern").value;
    p.font_family = $("desFontFamily").value;
    p.font_scale = Number($("desFontScale").value) || 1;
    p.badge_text = $("desBadgeText").value;
    p.show_lanyard_hole = $("desLanyardHole").checked;
    p.show_qr = $("desShowQr").value === "1";
    p.accent_color = $("desAccent").value;
    p.secondary_color = $("desSecondary").value;
    p.card_bg_color = $("desCardBg").value;
    p.text_color = $("desTextColor").value;
    p.org_phone = $("desPhone").value;
    p.org_address = $("desAddress").value;
    p.back_terms = $("desTerms").value;
    p.use_custom_bg = $("desUseCustomBg").checked;
    const prev = p.custom_layout || {};
    const sizeKey = $("desCardSize").value || "cr80_portrait";
    const preset = window.CardRenderer.CARD_SIZE_PRESETS[sizeKey];
    const wMm = sizeKey === "custom" ? Number($("desCardWmm").value) || 54 : (preset ? preset.w_mm : 54);
    const hMm = sizeKey === "custom" ? Number($("desCardHmm").value) || 85.6 : (preset ? preset.h_mm : 85.6);
    if (sizeKey === "custom") {
      p.orientation = hMm >= wMm ? "portrait" : "landscape";
      $("desOrientation").value = p.orientation;
    } else if (preset && preset.orientation) {
      p.orientation = preset.orientation;
      $("desOrientation").value = p.orientation;
    }

    p.custom_layout = {
      ...prev,
      card_size: sizeKey,
      card_w_mm: wMm,
      card_h_mm: hMm,
      custom_pos_active: markPosActive ? true : Boolean(prev.custom_pos_active),
      photo_x: Number($("layPhotoX").value),
      photo_y: Number($("layPhotoY").value),
      photo_size: Number($("layPhotoSize").value),
      photo_border: Number($("layPhotoBorder").value),
      text_x: Number($("layTextX").value),
      text_y: Number($("layTextY").value),
      show_id_pill: $("desShowIdPill").checked,
      show_footer: $("desShowFooter").checked,
      show_barcode: Boolean($("desShowBarcode")?.checked),
      layers: Array.isArray(prev.layers) ? prev.layers : [],
    };
  }

  ["desOrgName", "desOrgSub", "desCategory", "desOrientation", "desStyle", "desPhotoShape", "desBgPattern", "desFontFamily", "desFontScale", "desBadgeText", "desLanyardHole", "desShowQr", "desAccent", "desSecondary", "desCardBg", "desTextColor", "desPhone", "desAddress", "desTerms", "desUseCustomBg", "desCardWmm", "desCardHmm", "layPhotoBorder", "desShowIdPill", "desShowFooter", "desShowBarcode"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("input", () => {
      syncDesignerInputs(false);
      renderDesignerPreview();
    });
    el.addEventListener("change", () => {
      syncDesignerInputs(false);
      renderDesignerPreview();
    });
  });

  ["layPhotoX", "layPhotoY", "layPhotoSize", "layTextX", "layTextY"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("input", () => {
      syncDesignerInputs(true);
      renderDesignerPreview();
    });
    el.addEventListener("change", () => {
      syncDesignerInputs(true);
      renderDesignerPreview();
    });
  });

  $("desColorSwatches").querySelectorAll(".swatch-btn").forEach((sw) => {
    sw.addEventListener("click", () => {
      $("desAccent").value = sw.dataset.a;
      $("desSecondary").value = sw.dataset.s;
      $("desCardBg").value = sw.dataset.bg;
      $("desTextColor").value = sw.dataset.t;
      syncCanvaColorUi();
      syncDesignerInputs();
      renderDesignerPreview();
      toast("Color theme applied!");
    });
  });

  // ================= CANVA-STYLE FONT PILLS & COLOR + BRUSH STUDIO =================
  const CANVA_COLORS = [
    "#000000", "#1e293b", "#475569", "#94a3b8", "#e2e8f0", "#ffffff", "#fffbeb", "#f0f9ff", "#fef2f2", "#f0fdf4",
    "#dc2626", "#991b1b", "#ea580c", "#d97706", "#eab308", "#65a30d", "#16a34a", "#0f766e", "#0891b2", "#0284c7",
    "#2563eb", "#1d4ed8", "#1e3a8a", "#4f46e5", "#7c3aed", "#9333ea", "#c026d3", "#db2777", "#e11d48", "#78350f",
  ];
  let activeColorTarget = "accent"; // accent | secondary | cardbg | text
  let brushActive = false;

  function syncFontPillsUi() {
    const cur = $("desFontFamily").value || "sans";
    $("desFontPills").querySelectorAll(".font-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.font === cur);
    });
  }

  $("desFontPills").querySelectorAll(".font-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("desFontFamily").value = btn.dataset.font;
      syncFontPillsUi();
      syncDesignerInputs();
      renderDesignerPreview();
    });
  });

  function targetInputId(t) {
    return ({ accent: "desAccent", secondary: "desSecondary", cardbg: "desCardBg", text: "desTextColor" })[t] || "desAccent";
  }

  function syncCanvaColorUi() {
    $("dotAccent").style.background = $("desAccent").value;
    $("dotSecondary").style.background = $("desSecondary").value;
    $("dotCardBg").style.background = $("desCardBg").value;
    $("dotTextColor").style.background = $("desTextColor").value;
    const curVal = $(targetInputId(activeColorTarget)).value;
    $("canvaCustomPicker").value = curVal;
    $("canvaHexInput").value = curVal.toUpperCase();
  }

  function applyColorToActiveTarget(hex) {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    $(targetInputId(activeColorTarget)).value = hex.toLowerCase();
    syncCanvaColorUi();
    syncDesignerInputs();
    renderDesignerPreview();
  }

  $("canvaSpectrumGrid").innerHTML = CANVA_COLORS
    .map((c) => `<button type="button" class="cgrid-dot" style="background:${c}" data-hex="${c}" title="${c}"></button>`)
    .join("");

  $("canvaSpectrumGrid").querySelectorAll(".cgrid-dot").forEach((dot) => {
    dot.addEventListener("click", () => applyColorToActiveTarget(dot.dataset.hex));
  });

  $("colorTargetTabs").querySelectorAll(".ctarget-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $("colorTargetTabs").querySelectorAll(".ctarget-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      activeColorTarget = chip.dataset.ctarget;
      syncCanvaColorUi();
    });
  });

  $("canvaCustomPicker").addEventListener("input", (e) => applyColorToActiveTarget(e.target.value));
  $("canvaHexInput").addEventListener("input", (e) => {
    let v = e.target.value.trim();
    if (!v.startsWith("#")) v = "#" + v;
    if (/^#[0-9a-fA-F]{6}$/.test(v)) applyColorToActiveTarget(v);
  });

  function setBrushMode(on) {
    brushActive = on;
    $("brushActiveBanner").classList.toggle("hidden", !on);
    $("desFrontCanvas").classList.toggle("eyedropper-mode", on);
    $("desBackCanvas").classList.toggle("eyedropper-mode", on);
    $("btnEyedropperBrush").textContent = on ? "🖌️ Brush ON (Tap Card)" : "🖌️ Pick Color Brush";
  }

  $("btnEyedropperBrush").addEventListener("click", () => setBrushMode(!brushActive));
  $("btnCancelBrush").addEventListener("click", () => setBrushMode(false));

  function pickColorFromCanvas(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(canvas.width - 1, Math.floor(((clientX - rect.left) / rect.width) * canvas.width)));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.floor(((clientY - rect.top) / rect.height) * canvas.height)));
    const px = canvas.getContext("2d").getImageData(x, y, 1, 1).data;
    const toHex = (n) => n.toString(16).padStart(2, "0");
    return `#${toHex(px[0])}${toHex(px[1])}${toHex(px[2])}`;
  }

  [$("desFrontCanvas"), $("desBackCanvas")].forEach((cvs) => {
    cvs.addEventListener("click", (e) => {
      if (!brushActive) return;
      const hex = pickColorFromCanvas(cvs, e.clientX, e.clientY);
      applyColorToActiveTarget(hex);
      setBrushMode(false);
      toast(`Picked color ${hex.toUpperCase()}!`);
    });
  });

  if ("EyeDropper" in window) {
    $("btnScreenEyeDropper").classList.remove("hidden");
    $("btnScreenEyeDropper").addEventListener("click", async () => {
      try {
        const res = await new window.EyeDropper().open();
        if (res && res.sRGBHex) {
          applyColorToActiveTarget(res.sRGBHex);
          toast(`Picked ${res.sRGBHex.toUpperCase()}!`);
        }
      } catch (_) {}
    });
  }

  $("desLogoInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !state.designerProject) return;
    const r = new FileReader();
    r.onload = () => {
      state.designerProject.logo_data = r.result;
      syncDesignerAssetThumbs();
      renderDesignerPreview();
    };
    r.readAsDataURL(file);
  });

  $("desSignInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !state.designerProject) return;
    const r = new FileReader();
    r.onload = () => {
      state.designerProject.sign_data = r.result;
      syncDesignerAssetThumbs();
      renderDesignerPreview();
    };
    r.readAsDataURL(file);
  });

  $("desSamplePhotoInput").addEventListener("change", (e) => {
    openCropperFromFile(e.target.files[0], "designer");
    e.target.value = "";
  });

  $("btnClearLogo").addEventListener("click", () => {
    if (!state.designerProject) return;
    state.designerProject.logo_data = "";
    syncDesignerAssetThumbs();
    renderDesignerPreview();
  });

  function cleanSignaturePaperDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => {
        const w = Math.min(720, im.naturalWidth || 400);
        const h = Math.max(40, Math.round((w / (im.naturalWidth || w)) * (im.naturalHeight || 160)));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        ctx.drawImage(im, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
          const sat = maxC - minC;
          if (luma > 182 && sat < 38) {
            d[i + 3] = 0;
          } else if (luma > 145 && sat < 30) {
            d[i + 3] = Math.round(((182 - luma) / 37) * d[i + 3]);
          } else {
            // Crisp dark ink boost
            d[i] = Math.max(0, Math.round(r * 0.78));
            d[i + 1] = Math.max(0, Math.round(g * 0.78));
            d[i + 2] = Math.max(0, Math.round(b * 0.85));
          }
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(c.toDataURL("image/png"));
      };
      im.onerror = () => reject(new Error("Could not clean signature image"));
      im.src = dataUrl;
    });
  }

  $("btnCleanSignPaper")?.addEventListener("click", async () => {
    const p = state.designerProject;
    if (!p || !p.sign_data) return;
    try {
      pushStudioHistory();
      p.sign_data = await cleanSignaturePaperDataUrl(p.sign_data);
      syncDesignerAssetThumbs();
      renderDesignerPreview();
      toast("Paper background removed! Transparent ink signature ready.");
    } catch (err) {
      toast(err.message);
    }
  });

  $("btnStudioDarkMat")?.addEventListener("click", () => {
    const st = $("designerPreviewStage");
    if (!st) return;
    const isDark = st.classList.toggle("dark-mat");
    $("btnStudioDarkMat").textContent = isDark ? "☀️ Light Mat" : "🌙 Dark Mat";
  });

  $("studioZoomSelect")?.addEventListener("change", (e) => {
    const wrap = document.querySelector("#designerPreviewStage .preview-canvas-wrap");
    if (!wrap) return;
    const z = Number(e.target.value) || 1;
    wrap.classList.add("zoomed-stage");
    wrap.style.transform = z === 1 ? "" : `scale(${z})`;
    wrap.style.marginBottom = z > 1 ? `${Math.round((z - 1) * 320)}px` : "";
  });

  $("btnClearSign").addEventListener("click", () => {
    if (!state.designerProject) return;
    state.designerProject.sign_data = "";
    syncDesignerAssetThumbs();
    renderDesignerPreview();
  });

  $("btnClearSamplePhoto").addEventListener("click", () => {
    state.sampleDesignerPhoto = "";
    syncDesignerAssetThumbs();
    renderDesignerPreview();
  });

  $("desCustomFrontInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !state.designerProject) return;
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const isLand = img.width > img.height;
        const p = state.designerProject;
        p.custom_front_bg = r.result;
        p.use_custom_bg = true;
        p.orientation = isLand ? "landscape" : "portrait";
        const prevLayers = (p.custom_layout && p.custom_layout.layers) || [];
        p.custom_layout = isLand
          ? { photo_x: 18, photo_y: 27, photo_size: 24, text_x: 34, text_y: 30, custom_pos_active: true, layers: prevLayers }
          : { photo_x: 50, photo_y: 21, photo_size: 36, text_x: 50, text_y: 53, custom_pos_active: true, layers: prevLayers };
        loadDesignerFormFromState(p);
        renderDesignerPreview();
        toast("Custom Front Template uploaded! Adjust sliders if needed.");
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });

  $("desCustomBackInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !state.designerProject) return;
    const r = new FileReader();
    r.onload = () => {
      state.designerProject.custom_back_bg = r.result;
      state.designerProject.use_custom_bg = true;
      loadDesignerFormFromState(state.designerProject);
      renderDesignerPreview();
      toast("Custom Back Template uploaded!");
    };
    r.readAsDataURL(file);
  });

  $("btnClearCustomFront").addEventListener("click", () => {
    if (!state.designerProject) return;
    state.designerProject.custom_front_bg = "";
    state.designerProject.use_custom_bg = false;
    loadDesignerFormFromState(state.designerProject);
    renderDesignerPreview();
  });

  $("btnClearCustomBack").addEventListener("click", () => {
    if (!state.designerProject) return;
    state.designerProject.custom_back_bg = "";
    loadDesignerFormFromState(state.designerProject);
    renderDesignerPreview();
  });

  $("btnSaveCustomTplLibrary").addEventListener("click", async () => {
    const p = state.designerProject;
    if (!p || !p.custom_front_bg) return toast("Please upload a Front Template image first!");
    const name = prompt("Give a name to this custom template:", p.org_name || "My School Template");
    if (!name) return;
    syncDesignerInputs();
    const res = await api("/api/custom-templates", {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        category: p.category,
        orientation: p.orientation,
        front_bg: p.custom_front_bg,
        back_bg: p.custom_back_bg || "",
        layout: p.custom_layout || {},
        photo_shape: p.photo_shape,
        font_family: p.font_family,
        text_color: p.text_color,
        accent_color: p.accent_color,
      }),
    });
    await loadCustomTemplates();
    activeGalleryTplId = res.template.id;
    renderTemplateGallery();
    toast("Saved to My Templates Library!");
  });

  function buildLiveStudioCard() {
    const p = state.designerProject || {};
    const hasCustomData = Boolean(
      (studioCardDraft.card_code && studioCardDraft.card_code.trim()) ||
      (studioCardDraft.full_name && studioCardDraft.full_name.trim()) ||
      Object.values(studioCardDraft.fields || {}).some((v) => v && String(v).trim())
    );
    const mergedFields = {};
    (p.fields || []).forEach((f) => {
      const val = studioCardDraft.fields && studioCardDraft.fields[f.key];
      mergedFields[f.key] = val && String(val).trim() ? val.trim() : hasCustomData ? "" : `Sample ${f.label}`;
    });
    (p.back_fields || []).forEach((f) => {
      const val = studioCardDraft.fields && studioCardDraft.fields[f.key];
      mergedFields[f.key] = val && String(val).trim() ? val.trim() : hasCustomData ? "" : `Sample ${f.label}`;
    });
    return {
      id: "studio_preview",
      card_code: (studioCardDraft.card_code || "").trim() || (hasCustomData ? "" : "ID-2026-01"),
      full_name: (studioCardDraft.full_name || "").trim() || (hasCustomData ? "YOUR NAME" : "AARAV SHARMA"),
      fields: mergedFields,
      photo_data: state.sampleDesignerPhoto || "",
    };
  }

  async function renderDesignerPreview() {
    const p = state.designerProject;
    if (!p) return;
    const liveCard = buildLiveStudioCard();
    await Promise.all([
      window.CardRenderer.renderCardFace($("desFrontCanvas"), p, liveCard, "front", 0.5),
      window.CardRenderer.renderCardFace($("desBackCanvas"), p, liveCard, "back", 0.5),
    ]);
    drawCanvaSelectionOverlay();
    syncContextBarUi();
  }

  async function saveActiveTemplateDesign(silent = false) {
    if (!state.designerProject) return;
    syncDesignerInputs();
    const res = await api(`/api/projects/${encodeURIComponent(state.designerProject.id)}`, {
      method: "PUT",
      body: JSON.stringify(state.designerProject),
    });
    state.designerProject = res.project;
    await loadProjects();
    if (!silent) toast("Card Design Saved!");
  }

  $("btnSaveTemplate").addEventListener("click", () => saveActiveTemplateDesign(false));
  $("btnSaveTemplateTop")?.addEventListener("click", () => saveActiveTemplateDesign(false));
  $("btnStudioUndo")?.addEventListener("click", studioUndo);
  $("btnStudioRedo")?.addEventListener("click", studioRedo);

  $("btnToggleTplGallery")?.addEventListener("click", () => {
    const box = $("tplGallerySection");
    if (!box) return;
    setGalleryCollapsed(!box.classList.contains("collapsed"));
  });

  $("btnJumpToTemplates")?.addEventListener("click", () => {
    setGalleryCollapsed(false);
    $("tplGallerySection")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("studioModeSwitch")?.querySelectorAll(".studio-mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchStudioMode(btn.dataset.smode));
  });
  $("btnFillOpenCustomize")?.addEventListener("click", () => switchStudioMode("design"));

  $("stageSidePills")?.querySelectorAll(".stage-side-pill").forEach((btn) => {
    btn.addEventListener("click", () => setStageViewMode(btn.dataset.stageview));
  });

  // ---- STUDIO FILL CARD DATA BINDINGS & SAVE / PRINT ----
  $("fillCardCode")?.addEventListener("input", () => {
    studioCardDraft.card_code = $("fillCardCode").value;
    renderDesignerPreview();
  });
  $("fillCardName")?.addEventListener("input", () => {
    studioCardDraft.full_name = $("fillCardName").value;
    renderDesignerPreview();
  });
  $("fillOrgNameQuick")?.addEventListener("input", () => {
    $("desOrgName").value = $("fillOrgNameQuick").value;
    syncDesignerInputs(false);
    renderDesignerPreview();
  });
  $("fillOrgSubQuick")?.addEventListener("input", () => {
    $("desOrgSub").value = $("fillOrgSubQuick").value;
    syncDesignerInputs(false);
    renderDesignerPreview();
  });
  $("fillLogoQuickInput")?.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !state.designerProject) return;
    pushStudioHistory();
    const r = new FileReader();
    r.onload = () => {
      state.designerProject.logo_data = r.result;
      syncDesignerAssetThumbs();
      renderDesignerPreview();
      toast("Organization Logo added!");
    };
    r.readAsDataURL(file);
    e.target.value = "";
  });

  $("btnStudioCam")?.addEventListener("click", () => openLiveCamera("designer"));
  $("studioFillPhotoInput")?.addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (f) {
      pushStudioHistory();
      openCropperFromFile(f, "designer");
    }
    e.target.value = "";
  });
  $("btnStudioRecrop")?.addEventListener("click", () => {
    if (!state.sampleDesignerPhoto) return toast("Upload or click a photo first!");
    pushStudioHistory();
    openCropperFromDataUrl(state.sampleDesignerPhoto, "designer");
  });

  async function saveFilledStudioCardToOrder() {
    if (!state.designerProject) return;
    const name = (studioCardDraft.full_name || "").trim();
    if (!name) {
      toast("Please enter Full Name first!");
      $("fillCardName")?.focus();
      return;
    }
    await saveActiveTemplateDesign(true);
    const fields = {};
    Object.entries(studioCardDraft.fields || {}).forEach(([k, v]) => {
      if (v && String(v).trim()) fields[k] = String(v).trim();
    });
    const res = await api(`/api/projects/${encodeURIComponent(state.designerProject.id)}/cards`, {
      method: "POST",
      body: JSON.stringify({
        card_code: (studioCardDraft.card_code || "").trim(),
        full_name: name,
        fields,
        photo_data: state.sampleDesignerPhoto || "",
        status: "approved",
        source: "studio",
      }),
    });
    await loadProjects();
    toast(`✅ Saved "${res.card.full_name}" into "${state.designerProject.name}"!`);
    return res.card;
  }

  $("btnStudioSaveCard")?.addEventListener("click", saveFilledStudioCardToOrder);

  async function exportCurrentStudioCard() {
    if (!state.designerProject) return;
    await saveActiveTemplateDesign(true);
    const card = buildLiveStudioCard();
    openExportDialog(state.designerProject, [card]);
  }
  $("btnStudioExportThisCard")?.addEventListener("click", exportCurrentStudioCard);
  $("btnStudioExportCard")?.addEventListener("click", exportCurrentStudioCard);

  // Global Studio Undo/Redo keyboard shortcuts (Ctrl+Z / Cmd+Z / Ctrl+Y)
  document.addEventListener("keydown", (e) => {
    if (!$("tab-designer")?.classList.contains("active")) return;
    const isMod = e.metaKey || e.ctrlKey;
    if (!isMod) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    const inText = tag === "INPUT" || tag === "TEXTAREA";
    if (inText && document.activeElement.type !== "range" && document.activeElement.type !== "checkbox" && document.activeElement.type !== "color") {
      return;
    }
    if (e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      studioUndo();
    } else if (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey)) {
      e.preventDefault();
      studioRedo();
    }
  });

  // ---- CANVA STUDIO DOCK, CARD SIZES, ALIGNMENT & LAYERS ----
  function switchCanvaPane(paneName) {
    $("canvaDockTabs")?.querySelectorAll(".canva-dock-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.dpane === paneName);
    });
    ["style", "layout", "elements", "info"].forEach((k) => {
      $(`pane-${k}`)?.classList.toggle("hidden", k !== paneName);
    });
  }

  $("canvaDockTabs")?.querySelectorAll(".canva-dock-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchCanvaPane(btn.dataset.dpane));
  });

  $("desCardSize")?.addEventListener("change", () => {
    pushStudioHistory();
    const k = $("desCardSize").value;
    $("customCardSizeBox").classList.toggle("hidden", k !== "custom");
    const preset = window.CardRenderer.CARD_SIZE_PRESETS[k];
    if (preset) {
      $("desCardWmm").value = preset.w_mm;
      $("desCardHmm").value = preset.h_mm;
    }
    syncDesignerInputs(false);
    loadDesignerFormFromState(state.designerProject);
    renderDesignerPreview();
  });

  document.querySelectorAll("[data-palign]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.designerProject) return;
      pushStudioHistory();
      $("layPhotoX").value = btn.dataset.palign;
      selectedCtx = "photo";
      syncDesignerInputs(true);
      renderDesignerPreview();
    });
  });

  document.querySelectorAll("[data-talign]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.designerProject) return;
      pushStudioHistory();
      const align = btn.dataset.talign;
      const lay = state.designerProject.custom_layout || {};
      lay.text_align = align;
      lay.custom_pos_active = true;
      const isPort = (state.designerProject.orientation || "portrait") === "portrait";
      const defX = align === "left" ? (isPort ? 10 : 32) : align === "right" ? 90 : (isPort ? 50 : 62);
      lay.text_x = defX;
      $("layTextX").value = defX;
      state.designerProject.custom_layout = lay;
      selectedCtx = "text";
      loadDesignerFormFromState(state.designerProject);
      renderDesignerPreview();
    });
  });

  $("btnResetFreeformLayout")?.addEventListener("click", () => {
    if (!state.designerProject) return;
    pushStudioHistory();
    const lay = state.designerProject.custom_layout || {};
    lay.custom_pos_active = false;
    delete lay.photo_x;
    delete lay.photo_y;
    delete lay.photo_size;
    delete lay.text_x;
    delete lay.text_y;
    delete lay.text_align;
    state.designerProject.custom_layout = lay;
    loadDesignerFormFromState(state.designerProject);
    renderDesignerPreview();
    toast("Reset to clean template layout!");
  });

  function ensureLayersArray() {
    if (!state.designerProject) return [];
    state.designerProject.custom_layout = state.designerProject.custom_layout || {};
    if (!Array.isArray(state.designerProject.custom_layout.layers)) {
      state.designerProject.custom_layout.layers = [];
    }
    return state.designerProject.custom_layout.layers;
  }

  function addCanvaLayer(layer) {
    pushStudioHistory();
    const layers = ensureLayersArray();
    const id = "lyr_" + Math.random().toString(36).slice(2, 8);
    const full = { id, x: 50, y: 50, w: 26, h: 16, rotation: 0, opacity: 0.92, side: "front", behind: false, ...layer };
    layers.push(full);
    activeLayerId = id;
    selectedCtx = "layer";
    renderCanvaLayersUi();
    renderDesignerPreview();
    return full;
  }

  function renderCanvaLayersUi() {
    const p = state.designerProject;
    const listEl = $("canvaLayersList");
    const inspEl = $("canvaLayerInspector");
    if (!p || !listEl || !inspEl) return;
    const layers = (p.custom_layout && p.custom_layout.layers) || [];
    if (!layers.length) {
      listEl.innerHTML = `<small style="color:var(--muted);">No extra shapes, stickers or text added yet. Tap any shape or upload image above!</small>`;
      inspEl.classList.add("hidden");
      activeLayerId = null;
      return;
    }
    listEl.innerHTML = layers
      .map((l, idx) => {
        const icon = l.type === "image" ? "🖼️" : l.type === "text" ? "🔤" : "🔷";
        const label = l.type === "text" ? (l.text || "Text").slice(0, 14) : l.type === "image" ? `Image ${idx + 1}` : (l.shape || "Shape");
        return `<button type="button" class="canva-layer-pill ${activeLayerId === l.id ? "active" : ""}" data-sel-layer="${esc(l.id)}">${icon} ${esc(label)}</button>`;
      })
      .join("");
    listEl.querySelectorAll("[data-sel-layer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeLayerId = btn.dataset.selLayer;
        renderCanvaLayersUi();
        drawCanvaSelectionOverlay();
      });
    });

    const active = layers.find((l) => l.id === activeLayerId) || null;
    inspEl.classList.toggle("hidden", !active);
    if (active) {
      $("canvaInspectorTitle").textContent = active.type === "text" ? "Editing Text Layer" : active.type === "image" ? "Editing Image / Sticker" : `Editing Shape (${active.shape})`;
      $("layerTextEditRow").classList.toggle("hidden", active.type !== "text");
      if (active.type === "text") $("layerTextVal").value = active.text || "";
      $("layerXRange").value = active.x ?? 50;
      $("layerYRange").value = active.y ?? 50;
      $("layerWRange").value = active.w ?? 26;
      $("layerHRange").value = active.h ?? 16;
      $("layerRotRange").value = active.rotation ?? 0;
      $("layerAlphaRange").value = Math.round((active.opacity ?? 0.92) * 100);
      $("layerColorPicker").value = active.color || (p.accent_color || "#1d4ed8");
      $("layerBehindChk").checked = Boolean(active.behind);
      $("layerSideSelect").value = active.side || "front";
    }
  }

  function getActiveLayer() {
    const p = state.designerProject;
    if (!p || !activeLayerId) return null;
    const layers = (p.custom_layout && p.custom_layout.layers) || [];
    return layers.find((l) => l.id === activeLayerId) || null;
  }

  $("canvaShapePalette")?.querySelectorAll("[data-addshape]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const shape = btn.dataset.addshape;
      const accent = state.designerProject?.accent_color || "#1d4ed8";
      const isSq = ["circle", "ring", "star", "triangle", "diamond"].includes(shape);
      addCanvaLayer({
        type: "shape",
        shape,
        x: 50,
        y: shape === "wave" || shape === "line" ? 78 : 30,
        w: shape === "line" || shape === "wave" || shape === "ribbon" ? 68 : isSq ? 22 : 34,
        h: shape === "line" ? 5 : isSq ? 22 : 12,
        color: accent,
        opacity: shape === "wave" ? 0.35 : 0.9,
      });
      toast(`Added ${shape} shape — drag on card to position!`);
    });
  });

  $("canvaAddImageInput")?.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file || !state.designerProject) return;
    const r = new FileReader();
    r.onload = () => {
      addCanvaLayer({ type: "image", src: r.result, x: 50, y: 28, w: 28, h: 20, opacity: 1, radius: 10 });
      toast("Sticker/image added — drag on card to place & resize!");
    };
    r.readAsDataURL(file);
    e.target.value = "";
  });

  function insertClipboardImageBlob(blob) {
    if (!blob || !state.designerProject) return;
    const r = new FileReader();
    r.onload = () => {
      addCanvaLayer({ type: "image", src: r.result, x: 50, y: 32, w: 30, h: 22, opacity: 1, radius: 10 });
      toast("Pasted image onto card!");
    };
    r.readAsDataURL(blob);
  }

  $("btnCanvaPasteImg")?.addEventListener("click", async () => {
    if (navigator.clipboard && navigator.clipboard.read) {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith("image/"));
          if (imgType) {
            const blob = await item.getType(imgType);
            insertClipboardImageBlob(blob);
            return;
          }
        }
      } catch (_) {}
    }
    const hint = $("canvaPasteDropHint");
    if (hint) {
      hint.classList.remove("hidden");
      $("canvaPasteBox")?.focus();
      toast("Long-press or Ctrl+V inside the dashed box to paste!");
    }
  });

  document.addEventListener("paste", (e) => {
    if (!$("tab-designer")?.classList.contains("active")) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        e.preventDefault();
        insertClipboardImageBlob(item.getAsFile());
        $("canvaPasteDropHint")?.classList.add("hidden");
        break;
      }
    }
  });

  $("btnCanvaAddText")?.addEventListener("click", () => {
    const txt = prompt("Enter custom badge / label text:", "2026–2027") || "";
    if (!txt.trim()) return;
    addCanvaLayer({
      type: "text",
      text: txt.trim(),
      x: 50,
      y: 80,
      w: 44,
      h: 10,
      fontSize: 28,
      color: state.designerProject?.accent_color || "#1d4ed8",
      opacity: 1,
    });
    toast("Text added — drag anywhere on card!");
  });

  [
    ["layerTextVal", (l, v) => { l.text = v; }],
    ["layerXRange", (l, v) => { l.x = Number(v); }],
    ["layerYRange", (l, v) => { l.y = Number(v); }],
    ["layerWRange", (l, v) => { l.w = Number(v); l.fontSize = Math.max(14, Math.round(Number(v) * 1.1)); }],
    ["layerHRange", (l, v) => { l.h = Number(v); }],
    ["layerRotRange", (l, v) => { l.rotation = Number(v); }],
    ["layerAlphaRange", (l, v) => { l.opacity = Number(v) / 100; }],
    ["layerColorPicker", (l, v) => { l.color = v; }],
  ].forEach(([id, apply]) => {
    $(id)?.addEventListener("input", () => {
      const l = getActiveLayer();
      if (!l) return;
      apply(l, $(id).value);
      renderDesignerPreview();
    });
  });

  $("layerBehindChk")?.addEventListener("change", () => {
    const l = getActiveLayer();
    if (!l) return;
    l.behind = $("layerBehindChk").checked;
    renderDesignerPreview();
  });

  $("layerSideSelect")?.addEventListener("change", () => {
    const l = getActiveLayer();
    if (!l) return;
    l.side = $("layerSideSelect").value;
    renderDesignerPreview();
  });

  $("btnLayerDup")?.addEventListener("click", () => {
    const l = getActiveLayer();
    if (!l) return;
    const copy = JSON.parse(JSON.stringify(l));
    copy.x = Math.min(92, (copy.x || 50) + 6);
    copy.y = Math.min(92, (copy.y || 50) + 6);
    delete copy.id;
    addCanvaLayer(copy);
  });

  $("btnLayerFront")?.addEventListener("click", () => {
    const layers = ensureLayersArray();
    const idx = layers.findIndex((l) => l.id === activeLayerId);
    if (idx >= 0 && idx < layers.length - 1) {
      pushStudioHistory();
      const [item] = layers.splice(idx, 1);
      layers.push(item);
      renderCanvaLayersUi();
      renderDesignerPreview();
    }
  });

  $("btnLayerDelete")?.addEventListener("click", () => {
    const layers = ensureLayersArray();
    const idx = layers.findIndex((l) => l.id === activeLayerId);
    if (idx >= 0) {
      pushStudioHistory();
      layers.splice(idx, 1);
      activeLayerId = null;
      selectedCtx = null;
      renderCanvaLayersUi();
      renderDesignerPreview();
    }
  });

  // ---- DIRECT INTERACTIVE CANVAS DRAGGING + CORNER RESIZING + SNAP GUIDES ----
  let canvaDrag = null; // { target, mode: 'move'|'resize', layerId?, startX, startY, origX, origY, origSize, origW, origH, snapX, snapY, moved }
  let lastTapTime = 0;
  let lastTapTarget = null;

  function announceStudioDrag(msg) {
    const el = $("studioDragLive");
    if (!el || !msg) return;
    el.textContent = msg;
    setTimeout(() => { if (el.textContent === msg) el.textContent = ""; }, 1100);
  }

  function getSelectedBoxPct() {
    const p = state.designerProject;
    if (!p) return null;
    const lay = p.custom_layout || {};
    if (selectedCtx === "layer") {
      const l = getActiveLayer();
      if (!l || (l.side || "front") !== "front") return null;
      return { cx: Number(l.x ?? 50), cy: Number(l.y ?? 50), w: Math.max(8, Number(l.w ?? 25)), h: Math.max(7, Number(l.h ?? 16)) };
    }
    const defLay = window.CardRenderer.getDefaultLayout(p);
    const useCustom = lay.custom_pos_active || p.use_custom_bg;
    if (selectedCtx === "photo") {
      const px = useCustom ? Number(lay.photo_x ?? defLay.photo_x) : defLay.photo_x;
      const py = useCustom ? Number(lay.photo_y ?? defLay.photo_y) : defLay.photo_y;
      const pSize = Number(lay.photo_size ?? defLay.photo_size);
      const dims = window.CardRenderer.getCardDims(p);
      const isSq = p.photo_shape === "circle" || p.photo_shape === "hexagon";
      const wPx = (pSize / 100) * dims.w;
      const hPx = isSq ? wPx : wPx * 1.21;
      const hPct = (hPx / dims.h) * 100;
      return { cx: px, cy: py + hPct / 2, w: pSize, h: hPct };
    }
    if (selectedCtx === "text") {
      const tx = useCustom ? Number(lay.text_x ?? defLay.text_x) : defLay.text_x;
      const ty = useCustom ? Number(lay.text_y ?? defLay.text_y) : defLay.text_y;
      return { cx: tx, cy: ty + 9, w: 66, h: 24 };
    }
    return null;
  }

  function syncContextBarUi() {
    const bar = $("canvaContextBar");
    if (!bar) return;
    if (!selectedCtx || !state.designerProject) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const isLayer = selectedCtx === "layer" && Boolean(getActiveLayer());
    $("canvaCtxLabel").textContent =
      selectedCtx === "photo" ? "Photo Selected" : selectedCtx === "text" ? "Text Block Selected" : `Layer: ${getActiveLayer()?.shape || getActiveLayer()?.type || "Item"}`;
    $("ctxPhotoBtn")?.classList.toggle("hidden", selectedCtx !== "photo");
    $("ctxEditTextBtn")?.classList.toggle("hidden", selectedCtx !== "text" && !(isLayer && getActiveLayer()?.type === "text"));
    $("ctxDeleteBtn")?.classList.toggle("hidden", !isLayer);
  }

  function drawCanvaSelectionOverlay() {
    const front = $("desFrontCanvas");
    const ov = $("desCanvasOverlay");
    const p = state.designerProject;
    if (!front || !ov || !p || !front.width) return;
    if (ov.width !== front.width) ov.width = front.width;
    if (ov.height !== front.height) ov.height = front.height;
    const octx = ov.getContext("2d");
    octx.clearRect(0, 0, ov.width, ov.height);

    // Canva center snap guides while actively dragging
    if (canvaDrag && canvaDrag.snapX) {
      octx.save();
      octx.strokeStyle = "#ec4899";
      octx.lineWidth = 1.5;
      octx.setLineDash([4, 4]);
      octx.beginPath();
      octx.moveTo(ov.width / 2, 0);
      octx.lineTo(ov.width / 2, ov.height);
      octx.stroke();
      octx.restore();
    }
    if (canvaDrag && canvaDrag.snapY) {
      octx.save();
      octx.strokeStyle = "#ec4899";
      octx.lineWidth = 1.5;
      octx.setLineDash([4, 4]);
      octx.beginPath();
      octx.moveTo(0, ov.height / 2);
      octx.lineTo(ov.width, ov.height / 2);
      octx.stroke();
      octx.restore();
    }

    const box = getSelectedBoxPct();
    if (!box) return;
    const x = (box.cx / 100) * ov.width;
    const y = (box.cy / 100) * ov.height;
    const w = (box.w / 100) * ov.width;
    const h = (box.h / 100) * ov.height;
    octx.save();
    octx.strokeStyle = "#2563eb";
    octx.lineWidth = 2;
    octx.strokeRect(x - w / 2, y - h / 2, w, h);
    [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x - w / 2, y + h / 2], [x + w / 2, y + h / 2]].forEach(([cx, cy]) => {
      octx.beginPath();
      octx.arc(cx, cy, 5.5, 0, Math.PI * 2);
      octx.fillStyle = "#ffffff";
      octx.fill();
      octx.lineWidth = 2;
      octx.strokeStyle = "#2563eb";
      octx.stroke();
    });
    octx.restore();
  }

  function resizeSelectedTarget(delta) {
    if (!state.designerProject || !selectedCtx) return;
    pushStudioHistory();
    if (selectedCtx === "photo") {
      const cur = Number($("layPhotoSize").value) || 36;
      $("layPhotoSize").value = Math.max(15, Math.min(62, cur + delta * 3));
      syncDesignerInputs(true);
    } else if (selectedCtx === "text") {
      const scales = ["0.88", "1", "1.15", "1.28"];
      const idx = Math.max(0, scales.indexOf(String($("desFontScale").value || "1")));
      $("desFontScale").value = scales[Math.max(0, Math.min(scales.length - 1, idx + (delta > 0 ? 1 : -1)))];
      syncDesignerInputs(true);
    } else if (selectedCtx === "layer") {
      const l = getActiveLayer();
      if (!l) return;
      l.w = Math.max(6, Math.min(100, Math.round((l.w || 24) + delta * 4)));
      l.h = Math.max(5, Math.min(100, Math.round((l.h || 16) + delta * 3)));
      if (l.type === "text") l.fontSize = Math.max(14, Math.min(96, Math.round((l.fontSize || 28) + delta * 3)));
      syncDesignerInputs(false);
      renderCanvaLayersUi();
    }
    renderDesignerPreview();
  }

  $("ctxShrinkBtn")?.addEventListener("click", () => resizeSelectedTarget(-1));
  $("ctxGrowBtn")?.addEventListener("click", () => resizeSelectedTarget(1));
  $("ctxCenterBtn")?.addEventListener("click", () => {
    if (!state.designerProject || !selectedCtx) return;
    pushStudioHistory();
    if (selectedCtx === "photo") {
      $("layPhotoX").value = 50;
      syncDesignerInputs(true);
    } else if (selectedCtx === "text") {
      const lay = state.designerProject.custom_layout || {};
      lay.text_align = "center";
      lay.text_x = 50;
      $("layTextX").value = 50;
      syncDesignerInputs(true);
    } else if (selectedCtx === "layer") {
      const l = getActiveLayer();
      if (l) {
        l.x = 50;
        renderCanvaLayersUi();
      }
    }
    announceStudioDrag(`${selectedCtx} centered`);
    renderDesignerPreview();
  });
  $("ctxPhotoBtn")?.addEventListener("click", () => openLiveCamera("designer"));
  $("ctxEditTextBtn")?.addEventListener("click", () => {
    const l = getActiveLayer();
    if (selectedCtx === "layer" && l && l.type === "text") {
      switchStudioMode("design");
      switchCanvaPane("elements");
      $("layerTextVal")?.focus();
    } else {
      switchStudioMode("fill");
      $("fillCardName")?.focus();
    }
  });
  $("ctxDeleteBtn")?.addEventListener("click", () => $("btnLayerDelete")?.click());

  $("ctxMoveKeyBtn")?.addEventListener("keydown", (e) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) || !state.designerProject || !selectedCtx) return;
    e.preventDefault();
    pushStudioHistory();
    const step = e.shiftKey ? 5 : 2;
    const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    const clamp = (n, a, b) => Math.max(a, Math.min(b, Math.round(n)));
    if (selectedCtx === "photo") {
      $("layPhotoX").value = clamp(Number($("layPhotoX").value) + dx, 10, 90);
      $("layPhotoY").value = clamp(Number($("layPhotoY").value) + dy, 5, 72);
      syncDesignerInputs(true);
    } else if (selectedCtx === "text") {
      $("layTextX").value = clamp(Number($("layTextX").value) + dx, 6, 94);
      $("layTextY").value = clamp(Number($("layTextY").value) + dy, 14, 86);
      syncDesignerInputs(true);
    } else if (selectedCtx === "layer") {
      const l = getActiveLayer();
      if (l) {
        l.x = clamp((l.x ?? 50) + dx, 4, 96);
        l.y = clamp((l.y ?? 50) + dy, 4, 96);
        renderCanvaLayersUi();
      }
    }
    announceStudioDrag(`Moved ${selectedCtx}`);
    renderDesignerPreview();
  });

  $("desStageShell")?.addEventListener("pointerdown", (e) => {
    if (brushActive || !state.designerProject || e.button !== 0) return;
    const cvs = $("desFrontCanvas");
    const rect = cvs.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const p = state.designerProject;
    const lay = p.custom_layout || {};
    const layers = Array.isArray(lay.layers) ? lay.layers : [];

    // Check corner resize handles of currently selected item first
    const curBox = getSelectedBoxPct();
    if (curBox && selectedCtx) {
      const corners = [
        [curBox.cx - curBox.w / 2, curBox.cy - curBox.h / 2],
        [curBox.cx + curBox.w / 2, curBox.cy - curBox.h / 2],
        [curBox.cx - curBox.w / 2, curBox.cy + curBox.h / 2],
        [curBox.cx + curBox.w / 2, curBox.cy + curBox.h / 2],
      ];
      if (corners.some(([kx, ky]) => Math.hypot(xPct - kx, yPct - ky) <= 7.5)) {
        const l = getActiveLayer();
        pushStudioHistory();
        canvaDrag = {
          target: selectedCtx,
          mode: "resize",
          layerId: l ? l.id : null,
          startX: xPct,
          startY: yPct,
          origSize: Number($("layPhotoSize").value) || 36,
          origScale: Number($("desFontScale").value) || 1,
          origW: l ? Number(l.w || 26) : 26,
          origH: l ? Number(l.h || 16) : 16,
          origFontSize: l ? Number(l.fontSize || 28) : 28,
          moved: false,
        };
        $("desStageShell").setPointerCapture(e.pointerId);
        return;
      }
    }

    // 1. Check Canva layers from top to bottom
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if ((l.side || "front") !== "front") continue;
      const hw = Math.max(8, (l.w || 22) / 2);
      const hh = Math.max(7, (l.h || 14) / 2);
      if (Math.abs(xPct - (l.x ?? 50)) <= hw && Math.abs(yPct - (l.y ?? 50)) <= hh) {
        activeLayerId = l.id;
        selectedCtx = "layer";
        pushStudioHistory();
        canvaDrag = { target: "layer", mode: "move", layerId: l.id, startX: xPct, startY: yPct, origX: l.x ?? 50, origY: l.y ?? 50, moved: false };
        renderCanvaLayersUi();
        drawCanvaSelectionOverlay();
        syncContextBarUi();
        $("desStageShell").setPointerCapture(e.pointerId);
        return;
      }
    }

    // 2. Check Photo frame hit box
    const defLay = window.CardRenderer.getDefaultLayout(p);
    const px = lay.custom_pos_active || p.use_custom_bg ? Number(lay.photo_x ?? defLay.photo_x) : defLay.photo_x;
    const py = lay.custom_pos_active || p.use_custom_bg ? Number(lay.photo_y ?? defLay.photo_y) : defLay.photo_y;
    const pSize = Number(lay.photo_size ?? defLay.photo_size);
    if (Math.abs(xPct - px) <= Math.max(16, pSize * 0.65) && yPct >= py - 6 && yPct <= py + pSize * 0.95) {
      const now = Date.now();
      const isDoubleTap = now - lastTapTime < 350 && lastTapTarget === "photo";
      lastTapTime = now;
      lastTapTarget = "photo";
      activeLayerId = null;
      selectedCtx = "photo";
      if (isDoubleTap) {
        openLiveCamera("designer");
        return;
      }
      pushStudioHistory();
      canvaDrag = { target: "photo", mode: "move", startX: xPct, startY: yPct, origX: px, origY: py, moved: false };
      drawCanvaSelectionOverlay();
      syncContextBarUi();
      $("desStageShell").setPointerCapture(e.pointerId);
      return;
    }

    // 3. Name & Details Text block
    const tx = lay.custom_pos_active || p.use_custom_bg ? Number(lay.text_x ?? defLay.text_x) : defLay.text_x;
    const ty = lay.custom_pos_active || p.use_custom_bg ? Number(lay.text_y ?? defLay.text_y) : defLay.text_y;
    if (yPct >= Math.max(18, ty - 12)) {
      const now = Date.now();
      const isDoubleTap = now - lastTapTime < 350 && lastTapTarget === "text";
      lastTapTime = now;
      lastTapTarget = "text";
      activeLayerId = null;
      selectedCtx = "text";
      if (isDoubleTap) {
        switchStudioMode("fill");
        $("fillCardName")?.focus();
        return;
      }
      pushStudioHistory();
      canvaDrag = { target: "text", mode: "move", startX: xPct, startY: yPct, origX: tx, origY: ty, moved: false };
      drawCanvaSelectionOverlay();
      syncContextBarUi();
      $("desStageShell").setPointerCapture(e.pointerId);
    }
  });

  $("desStageShell")?.addEventListener("pointermove", (e) => {
    if (!canvaDrag || !state.designerProject || !$("desStageShell").hasPointerCapture(e.pointerId)) return;
    const cvs = $("desFrontCanvas");
    const rect = cvs.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const dx = xPct - canvaDrag.startX;
    const dy = yPct - canvaDrag.startY;
    if (!canvaDrag.moved && Math.hypot(dx, dy) < 1.2) return;
    canvaDrag.moved = true;
    $("desStageShell").classList.add("dragging");

    const clamp = (n, a, b) => Math.max(a, Math.min(b, Math.round(n)));
    if (canvaDrag.mode === "resize") {
      const delta = (dx + dy) * 0.45;
      if (canvaDrag.target === "photo") {
        $("layPhotoSize").value = clamp(canvaDrag.origSize + delta, 15, 62);
        syncDesignerInputs(true);
      } else if (canvaDrag.target === "text") {
        const scales = ["0.88", "1", "1.15", "1.28"];
        const stepShift = Math.round(delta / 8);
        const origIdx = Math.max(0, scales.indexOf(String(canvaDrag.origScale)));
        $("desFontScale").value = scales[Math.max(0, Math.min(scales.length - 1, origIdx + stepShift))];
        syncDesignerInputs(true);
      } else if (canvaDrag.target === "layer") {
        const l = getActiveLayer();
        if (l) {
          l.w = clamp(canvaDrag.origW + delta * 1.1, 6, 100);
          l.h = clamp(canvaDrag.origH + delta * 0.9, 5, 100);
          if (l.type === "text") l.fontSize = clamp(canvaDrag.origFontSize + delta * 0.8, 14, 96);
          $("layerWRange").value = l.w;
          $("layerHRange").value = l.h;
        }
      }
      renderDesignerPreview();
      return;
    }

    let nextX = clamp(canvaDrag.origX + dx, 4, 96);
    let nextY = clamp(canvaDrag.origY + dy, 4, 96);
    canvaDrag.snapX = Math.abs(nextX - 50) <= 2;
    canvaDrag.snapY = Math.abs(nextY - 50) <= 2;
    if (canvaDrag.snapX) nextX = 50;
    if (canvaDrag.snapY) nextY = 50;

    if (canvaDrag.target === "layer") {
      const l = getActiveLayer();
      if (!l) return;
      l.x = nextX;
      l.y = nextY;
      $("layerXRange").value = l.x;
      $("layerYRange").value = l.y;
    } else if (canvaDrag.target === "photo") {
      $("layPhotoX").value = clamp(nextX, 10, 90);
      $("layPhotoY").value = clamp(nextY, 5, 72);
      syncDesignerInputs(true);
    } else if (canvaDrag.target === "text") {
      $("layTextX").value = clamp(nextX, 6, 94);
      $("layTextY").value = clamp(nextY, 14, 86);
      syncDesignerInputs(true);
    }
    renderDesignerPreview();
  });

  function finishCanvaDrag() {
    if (canvaDrag && canvaDrag.moved) {
      announceStudioDrag(`${canvaDrag.target} ${canvaDrag.mode === "resize" ? "resized" : "moved"}`);
    }
    canvaDrag = null;
    $("desStageShell")?.classList.remove("dragging");
    drawCanvaSelectionOverlay();
  }

  $("desStageShell")?.addEventListener("lostpointercapture", finishCanvaDrag);
  $("desStageShell")?.addEventListener("pointerup", finishCanvaDrag);

  // ================= TAB 4: PRINT HUB =================
  function renderPrintHub() {
    const box = $("printHubProjects");
    if (!state.projects.length) {
      box.innerHTML = `<div class="empty-state">No orders yet.</div>`;
      return;
    }
    box.innerHTML = state.projects
      .map(
        (p) => `
      <div class="person-row">
        <div class="person-info">
          <h4>${esc(p.name)}</h4>
          <div class="person-meta">${esc(p.total_cards || 0)} cards • ${esc(p.approved_cards || 0)} approved • ${esc(p.orientation)}</div>
        </div>
        <button class="btn btn-primary btn-sm" data-hubexp="${esc(p.id)}">Export</button>
      </div>`
      )
      .join("");
    box.querySelectorAll("button[data-hubexp]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const data = await api(`/api/projects/${encodeURIComponent(btn.dataset.hubexp)}/cards`);
        openExportDialog(data.project, data.cards || []);
      });
    });
  }

  // ================= TAB 5: SETTINGS, ACCOUNT, LANGUAGE & FILES =================
  async function loadAccount() {
    try {
      const res = await api("/api/account");
      state.account = res.account;
      state.studioStats = res.stats || state.studioStats;
      if (window.ZeroInkI18n && state.account.language) {
        window.ZeroInkI18n.applyLanguage(state.account.language);
      }
      renderAccountVisuals();
    } catch (_) {
      // keep fallback state silently
    }
  }

  function avatarInitial(name) {
    const clean = String(name || "Z").trim();
    return clean ? clean[0].toUpperCase() : "Z";
  }

  function providerBadgeText(acc) {
    if (!acc || !acc.signed_in) return "● Signed Out — Tap Continue below";
    if (acc.provider === "google") return "● Signed in with Google";
    if (acc.provider === "apple") return "● Signed in with Apple";
    return "● Active Local Profile";
  }

  function renderAccountVisuals() {
    const acc = state.account || {
      display_name: "ZeroInk Studio",
      business_name: "Smart ID & Print Studio",
      email: "",
      avatar_data: "",
      provider: "local",
      signed_in: true,
      language: "en",
      prefs: {},
    };
    const mini = $("topMiniAvatar");
    if (mini) {
      if (acc.avatar_data) {
        mini.innerHTML = `<img src="${acc.avatar_data}" alt="Profile" />`;
      } else {
        mini.textContent = avatarInitial(acc.display_name);
      }
    }
    const nameEl = $("settingsDisplayName");
    if (nameEl) nameEl.textContent = acc.display_name || "ZeroInk Studio";
    const subEl = $("settingsAccountSub");
    if (subEl) {
      const parts = [acc.business_name || "Smart ID & Print Studio"];
      if (acc.email) parts.push(acc.email);
      parts.push(acc.signed_in ? "Signed In" : "Signed Out");
      subEl.textContent = parts.join(" • ");
    }
    const badgeEl = $("settingsProviderBadge");
    if (badgeEl) {
      badgeEl.textContent = providerBadgeText(acc);
      badgeEl.style.background = acc.signed_in ? "#dcfce7" : "#fef3c7";
      badgeEl.style.color = acc.signed_in ? "#166534" : "#92400e";
    }
    const avImg = $("settingsAvatarImg");
    const avFb = $("settingsAvatarFallback");
    if (avImg && avFb) {
      if (acc.avatar_data) {
        avImg.src = acc.avatar_data;
        avImg.classList.remove("hidden");
        avFb.classList.add("hidden");
      } else {
        avImg.removeAttribute("src");
        avImg.classList.add("hidden");
        avFb.textContent = avatarInitial(acc.display_name);
        avFb.classList.remove("hidden");
      }
    }
    const langMeta = window.ZeroInkI18n ? window.ZeroInkI18n.getLanguageMeta(acc.language) : { native: "English" };
    if ($("settingsLangCurrent")) $("settingsLangCurrent").textContent = langMeta.native;

    const st = state.studioStats || {};
    if ($("settingsStorageSummary")) {
      $("settingsStorageSummary").textContent = `${st.projects || state.projects.length} Orders • ${st.cards || 0} Cards • ${st.photos || 0} Photos`;
    }

    const prefs = acc.prefs || {};
    if ($("prefAutoNeatCrop")) $("prefAutoNeatCrop").checked = prefs.auto_neat_crop !== false;
    if ($("prefAutoDateFolder")) $("prefAutoDateFolder").checked = prefs.auto_date_folder !== false;
    if ($("prefStrictRules")) $("prefStrictRules").checked = prefs.strict_validation !== false;
  }

  function renderSettingsTab() {
    loadAccount();
    renderAccountVisuals();
  }

  function compressAvatarFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result);
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 240;
          canvas.height = 240;
          const ctx = canvas.getContext("2d");
          const scale = Math.max(240 / img.width, 240 / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          ctx.drawImage(img, (240 - dw) / 2, (240 - dh) / 2, dw, dh);
          resolve(canvas.toDataURL("image/jpeg", 0.88));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openEditProfileModal() {
    const acc = state.account || {};
    if (window.FieldRules) window.FieldRules.clearContainerErrors($("dlgEditProfile"));
    $("editProfName").value = acc.display_name || "ZeroInk Studio";
    $("editProfBiz").value = acc.business_name || "Smart ID & Print Studio";
    $("editProfEmail").value = acc.email || "";
    $("editProfPhone").value = acc.phone || "";
    state.tempProfileAvatar = acc.avatar_data || "";
    syncEditProfileAvatarPreview();
    $("dlgEditProfile").showModal();
  }

  function syncEditProfileAvatarPreview() {
    const img = $("editProfPreviewImg");
    const fb = $("editProfFallback");
    if (state.tempProfileAvatar) {
      img.src = state.tempProfileAvatar;
      img.classList.remove("hidden");
      fb.classList.add("hidden");
    } else {
      img.removeAttribute("src");
      img.classList.add("hidden");
      fb.textContent = avatarInitial($("editProfName").value);
      fb.classList.remove("hidden");
    }
  }

  if (window.FieldRules) {
    window.FieldRules.bindInputRule($("editProfName"), { key: "full_name", label: "Your Name", rule: "name", required: true });
    window.FieldRules.bindInputRule($("editProfPhone"), { key: "mobile", label: "Mobile Number", rule: "phone", required: false });
    window.FieldRules.bindInputRule($("authNameInput"), { key: "full_name", label: "Display Name", rule: "name", required: true });
  }

  $("btnOpenEditProfile").addEventListener("click", openEditProfileModal);
  $("btnAvatarQuickChange").addEventListener("click", openEditProfileModal);

  $("editProfPhotoInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    state.tempProfileAvatar = await compressAvatarFile(file);
    syncEditProfileAvatarPreview();
    e.target.value = "";
  });

  $("btnRemoveProfPhoto").addEventListener("click", () => {
    state.tempProfileAvatar = "";
    syncEditProfileAvatarPreview();
  });

  $("formEditProfile").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (window.FieldRules) {
      const check = window.FieldRules.validateFormInputs([
        { el: $("editProfName"), key: "full_name", label: "Your Name", rule: "name", required: true },
        { el: $("editProfPhone"), key: "mobile", label: "Mobile Number", rule: "phone", required: false },
      ]);
      if (!check.ok) {
        if (check.firstBad) check.firstBad.focus();
        return toast(check.errors[0]);
      }
    }
    const res = await api("/api/account", {
      method: "PUT",
      body: JSON.stringify({
        display_name: $("editProfName").value.trim(),
        business_name: $("editProfBiz").value.trim(),
        email: $("editProfEmail").value.trim(),
        phone: $("editProfPhone").value.trim(),
        avatar_data: state.tempProfileAvatar,
        signed_in: true,
      }),
    });
    state.account = res.account;
    renderAccountVisuals();
    $("dlgEditProfile").close();
    toast("Profile updated!");
  });

  // Continue with Google / Apple / Saved Profile
  function openAuthConnectModal(provider) {
    const acc = state.account || {};
    if (window.FieldRules) window.FieldRules.clearContainerErrors($("dlgAuthConnect"));
    $("authProviderInput").value = provider;
    $("authConnectTitle").textContent = provider === "apple" ? "Continue with Apple" : "Continue with Google";
    $("authConnectSub").textContent =
      provider === "apple"
        ? "Sign in with your Apple ID details to sync your ZeroInk profile on iOS."
        : "Sign in with your Google Account details to personalize your ZeroInk Studio.";
    $("authEmailLabel").textContent = provider === "apple" ? "Apple ID Email *" : "Google Gmail *";
    $("authNameInput").value = acc.display_name && acc.display_name !== "Guest Vendor" ? acc.display_name : "";
    $("authEmailInput").value = acc.email || "";
    $("authEmailInput").placeholder = provider === "apple" ? "name@icloud.com" : "name@gmail.com";
    $("dlgAuthConnect").showModal();
  }

  $("btnContinueGoogle").addEventListener("click", () => openAuthConnectModal("google"));
  $("btnContinueApple").addEventListener("click", () => openAuthConnectModal("apple"));

  $("btnContinueSavedProfile").addEventListener("click", async () => {
    const res = await api("/api/account", {
      method: "PUT",
      body: JSON.stringify({ signed_in: true }),
    });
    state.account = res.account;
    renderAccountVisuals();
    toast(`Continuing as ${state.account.display_name}!`);
  });

  $("formAuthConnect").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (window.FieldRules) {
      const check = window.FieldRules.validateFormInputs([
        { el: $("authNameInput"), key: "full_name", label: "Display Name", rule: "name", required: true },
      ]);
      if (!check.ok) {
        if (check.firstBad) check.firstBad.focus();
        return toast(check.errors[0]);
      }
    }
    const provider = $("authProviderInput").value || "google";
    const email = $("authEmailInput").value.trim();
    if (!email || !email.includes("@")) return toast("Please enter a valid email address");
    const res = await api("/api/account", {
      method: "PUT",
      body: JSON.stringify({
        display_name: $("authNameInput").value.trim(),
        email,
        provider,
        signed_in: true,
      }),
    });
    state.account = res.account;
    renderAccountVisuals();
    $("dlgAuthConnect").close();
    toast(`Connected with ${provider === "apple" ? "Apple" : "Google"}!`);
  });

  // Multi-Language Picker (Indian + Global)
  function renderLanguageList(filterText = "") {
    if (!window.ZeroInkI18n) return;
    const q = filterText.trim().toLowerCase();
    const curLang = (state.account && state.account.language) || "en";
    const list = window.ZeroInkI18n.LANGUAGES.filter(
      (l) => !q || l.native.toLowerCase().includes(q) || l.english.toLowerCase().includes(q) || l.code.toLowerCase().includes(q)
    );
    const indian = list.filter((l) => l.group === "Indian");
    const globalList = list.filter((l) => l.group === "Global");

    const buildGroup = (title, items) => {
      if (!items.length) return "";
      return (
        `<div class="lang-group-head">${title}</div>` +
        items
          .map(
            (l) => `
          <button type="button" class="lang-item ${l.code === curLang ? "active" : ""}" data-langcode="${esc(l.code)}">
            <div>
              <strong>${esc(l.flag)} ${esc(l.native)}</strong>
              <div style="font-size:11.5px;color:var(--muted);">${esc(l.english)}</div>
            </div>
            <span style="font-weight:800;color:var(--primary);">${l.code === curLang ? "✓ Active" : ""}</span>
          </button>`
          )
          .join("")
      );
    };

    const box = $("langListContainer");
    box.innerHTML = buildGroup("🇮🇳 Indian Languages", indian) + buildGroup("🌍 Global Languages", globalList);
    if (!box.innerHTML) {
      box.innerHTML = `<div style="padding:18px;text-align:center;color:var(--muted);font-size:13px;">No language matches "${esc(filterText)}"</div>`;
      return;
    }
    box.querySelectorAll("[data-langcode]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const code = btn.dataset.langcode;
        window.ZeroInkI18n.applyLanguage(code);
        const res = await api("/api/account", {
          method: "PUT",
          body: JSON.stringify({ language: code }),
        });
        state.account = res.account;
        renderAccountVisuals();
        $("dlgLanguages").close();
        const meta = window.ZeroInkI18n.getLanguageMeta(code);
        toast(`Language set to ${meta.native}`);
      });
    });
  }

  $("btnOpenLanguageModal").addEventListener("click", () => {
    $("langSearchInput").value = "";
    renderLanguageList("");
    $("dlgLanguages").showModal();
  });
  $("langSearchInput").addEventListener("input", (e) => renderLanguageList(e.target.value));

  // Files & Storage Actions
  $("btnSettingsOpenFolders").addEventListener("click", () => {
    $("projectDetailView").classList.add("hidden");
    $("projectsListView").classList.remove("hidden");
    switchTab("projects");
  });

  $("btnSettingsBackup").addEventListener("click", () => {
    window.location.href = apiUrl("/api/account/backup");
    toast("Downloading ZeroInk_Studio_Backup.json...");
  });

  $("btnSettingsClearCache").addEventListener("click", async () => {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      toast("Offline cache cleared!");
    } catch (_) {
      toast("Cache refreshed!");
    }
  });

  // Studio Preference Switches
  async function savePrefSwitch(key, val) {
    const prefs = { ...((state.account && state.account.prefs) || {}), [key]: Boolean(val) };
    const res = await api("/api/account", {
      method: "PUT",
      body: JSON.stringify({ prefs }),
    });
    state.account = res.account;
    if (key === "auto_neat_crop" && $("serialAutoClean")) {
      $("serialAutoClean").checked = Boolean(val);
    }
    toast("Preference saved");
  }

  $("prefAutoNeatCrop").addEventListener("change", (e) => savePrefSwitch("auto_neat_crop", e.target.checked));
  $("prefAutoDateFolder").addEventListener("change", (e) => savePrefSwitch("auto_date_folder", e.target.checked));
  $("prefStrictRules").addEventListener("change", (e) => savePrefSwitch("strict_validation", e.target.checked));

  $("btnSettingsGuide").addEventListener("click", () => $("btnShowGuide").click());

  // Log Out & Delete Account
  $("btnSettingsLogout").addEventListener("click", async () => {
    if (!confirm("Log out of your active ZeroInk profile? Your folders and ID cards will remain safe.")) return;
    const res = await api("/api/account/logout", { method: "POST", body: "{}" });
    state.account = res.account;
    renderAccountVisuals();
    toast("Logged out safely! Tap Continue with Profile, Google or Apple to sign back in.");
  });

  $("btnSettingsDeleteAcc").addEventListener("click", () => {
    $("deleteConfirmInput").value = "";
    $("chkWipeAllData").checked = false;
    $("dlgDeleteAccount").showModal();
  });

  $("formDeleteAccount").addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("deleteConfirmInput").value.trim().toUpperCase() !== "DELETE") {
      return toast("Please type DELETE to confirm account deletion");
    }
    const wipe = $("chkWipeAllData").checked ? "1" : "0";
    const res = await api(`/api/account?wipe=${wipe}`, { method: "DELETE" });
    state.account = res.account;
    state.studioStats = res.stats || state.studioStats;
    if (wipe === "1") {
      await loadProjects();
    }
    renderAccountVisuals();
    $("dlgDeleteAccount").close();
    toast(wipe === "1" ? "Account & studio data deleted." : "Profile deleted & signed out.");
  });

  // Boot
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  Promise.all([loadCustomTemplates(), loadProjects(), loadAccount()])
    .then(() => renderHomeTemplateStrip())
    .catch((err) => toast(err.message));
})();
