/**
 * ZCode Optimize - 记忆白名单（方案 B）
 *
 * 设置页只保留一行摘要，项目选择放到弹窗里：
 * - 总开关开启后，可只允许指定项目使用工作区记忆。
 * - 临时对话没有项目路径，永远不启用记忆。
 * - 项目列表来自最近项目 + 已有记忆项目；支持搜索。
 *
 * 真正的拦截发生在 Agent 运行时（zcode.cjs）：会话创建时读取
 * ~/.zcode/cli/memory-whitelist.json，只有工作区命中白名单才放行记忆。
 */
(() => {
  if (window.__ZCODE_MEMORY_WHITELIST_LOADED__) return;
  window.__ZCODE_MEMORY_WHITELIST_LOADED__ = true;

  const SWITCH_SELECTOR = '[data-testid="settings-memory-switch"]';
  const CARD_ID = "zcode-memory-whitelist-card";
  const STYLE_ID = "zcode-memory-whitelist-style";
  const VIEW_ICONS = {
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>',
  };
  const GEAR_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>';
  const CHECK_ICON =
    '<svg class="zmem-capsule-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

  const state = {
    ready: false,
    loading: false,
    saving: false,
    whitelistEnabled: false,
    projects: [],
    filter: "",
    error: "",
    savedAt: 0,
    modalOpen: false,
    view: "capsule",
  };

  let cardEl = null;
  let modalEl = null;
  let toggleEl = null;
  let summaryEl = null;
  let manageBtn = null;
  let countEl = null;
  let modalListEl = null;
  let modalCapsulesEl = null;
  let modalSearchEl = null;
  let modalStatusEl = null;
  let viewBtn = null;
  let saveTimer = null;
  let ensureTimer = null;

  function bridge() {
    const z = window.zcode;
    if (!z || typeof z.getMemoryWhitelist !== "function" || typeof z.setMemoryWhitelist !== "function") {
      return null;
    }
    return z;
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${CARD_ID} {
        box-sizing: border-box;
        border: 1px solid var(--border, #e4e4e7);
        border-radius: 10px;
        background: var(--surface, #ffffff);
        color: var(--foreground, #18181b);
        padding: 10px 12px;
        font-size: 13px;
      }
      #${CARD_ID} * { box-sizing: border-box; }
      #${CARD_ID} .zmem-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      #${CARD_ID} .zmem-title {
        font-size: 13px;
        font-weight: 600;
        line-height: 1.35;
      }
      #${CARD_ID} .zmem-desc {
        margin-top: 1px;
        font-size: 11px;
        line-height: 1.4;
        color: var(--muted-foreground, #71717a);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #${CARD_ID} .zmem-actions {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        gap: 9px;
      }
      #${CARD_ID} .zmem-summary {
        font-size: 11px;
        color: var(--muted-foreground, #71717a);
        white-space: nowrap;
      }
      #${CARD_ID} .zmem-summary.zmem-status-error { color: #b45309; }
      #${CARD_ID} .zmem-gear-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        padding: 0;
        border: 1px solid var(--border, #d4d4d8);
        border-radius: 9px;
        background: var(--background, #fff);
        color: var(--foreground, #18181b);
        cursor: pointer;
      }
      #${CARD_ID} .zmem-gear-btn:hover { background: var(--hover, #f4f4f5); }
      #${CARD_ID} .zmem-gear-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      #${CARD_ID} .zmem-gear-btn svg { width: 17px; height: 17px; }
      #${CARD_ID} .zmem-switch {
        position: relative;
        display: inline-flex;
        flex: 0 0 auto;
        align-items: center;
        cursor: pointer;
      }
      #${CARD_ID} .zmem-switch input {
        position: absolute;
        opacity: 0;
        width: 0;
        height: 0;
      }
      #${CARD_ID} .zmem-switch-track {
        width: 36px;
        height: 21px;
        border-radius: 999px;
        background: #d4d4d8;
        transition: background 0.15s;
        position: relative;
      }
      #${CARD_ID} .zmem-switch-track::after {
        content: "";
        position: absolute;
        top: 2px;
        left: 2px;
        width: 17px;
        height: 17px;
        border-radius: 50%;
        background: #fff;
        transition: transform 0.15s;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.18);
      }
      #${CARD_ID} .zmem-switch input:checked + .zmem-switch-track { background: #2563eb; }
      #${CARD_ID} .zmem-switch input:checked + .zmem-switch-track::after { transform: translateX(15px); }
      #${CARD_ID} .zmem-switch input:disabled + .zmem-switch-track { opacity: 0.5; cursor: not-allowed; }

      .zmem-modal-head-actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .zmem-view-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 7px;
        background: transparent;
        color: var(--muted-foreground, #71717a);
        cursor: pointer;
      }
      .zmem-view-btn:hover {
        background: var(--hover, #f4f4f5);
        color: var(--foreground, #18181b);
      }
      .zmem-view-btn svg { width: 16px; height: 16px; }

      .zmem-modal-overlay {
        position: fixed;
        inset: 0;
        z-index: 999999;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.46);
        backdrop-filter: blur(3px);
      }
      .zmem-modal {
        width: 560px;
        max-width: 92vw;
        max-height: 78vh;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--border, #e4e4e7);
        border-radius: 14px;
        background: var(--surface, #fff);
        color: var(--foreground, #18181b);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.24);
      }
      .zmem-modal * { box-sizing: border-box; }
      .zmem-modal-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 16px;
        border-bottom: 1px solid var(--border, #e4e4e7);
      }
      .zmem-modal-title { font-size: 15px; font-weight: 600; }
      .zmem-modal-close {
        border: none;
        background: transparent;
        color: var(--muted-foreground, #71717a);
        font-size: 17px;
        line-height: 1;
        cursor: pointer;
        padding: 3px;
        border-radius: 6px;
      }
      .zmem-modal-close:hover { background: var(--hover, #f4f4f5); }
      .zmem-modal-body {
        display: flex;
        flex-direction: column;
        gap: 9px;
        min-height: 0;
        padding: 12px 16px;
      }
      .zmem-toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .zmem-search {
        flex: 1;
        min-width: 0;
        height: 30px;
        padding: 0 10px;
        border: 1px solid var(--input, #d4d4d8);
        border-radius: 7px;
        background: var(--background, #fff);
        color: inherit;
        font-size: 12px;
        outline: none;
      }
      .zmem-search:focus { border-color: #3b82f6; }
      .zmem-count {
        flex: 0 0 auto;
        font-size: 11px;
        color: var(--muted-foreground, #71717a);
        white-space: nowrap;
      }
      .zmem-list {
        min-height: 0;
        max-height: calc(78vh - 190px);
        overflow-y: auto;
        border: 1px solid var(--border, #e4e4e7);
        border-radius: 8px;
        background: var(--background, #fff);
      }
      .zmem-capsules {
        display: flex;
        flex-wrap: wrap;
        align-content: flex-start;
        gap: 7px;
        min-height: 0;
        max-height: calc(78vh - 190px);
        overflow-y: auto;
        padding: 2px 0;
      }
      .zmem-capsule {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        max-width: 240px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: 5px 11px;
        border: 1px solid var(--border, #d4d4d8);
        border-radius: 999px;
        background: var(--background, #fff);
        color: var(--foreground, #18181b);
        font-size: 12px;
        line-height: 1.3;
        cursor: pointer;
        transition: background 0.12s, border-color 0.12s, color 0.12s;
      }
      .zmem-capsule:hover { background: var(--hover, #f4f4f5); }
      .zmem-capsule > span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .zmem-capsule.selected {
        background: #eff6ff;
        border-color: #bfdbfe;
        color: #1d4ed8;
        font-weight: 500;
      }
      .zmem-capsule-check {
        flex: 0 0 auto;
        width: 11px;
        height: 11px;
      }
      .zmem-item {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 38px;
        padding: 5px 10px;
        cursor: pointer;
        border-bottom: 1px solid var(--border, #f4f4f5);
      }
      .zmem-item:last-child { border-bottom: none; }
      .zmem-item:hover { background: var(--hover, rgba(0, 0, 0, 0.035)); }
      .zmem-item-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      .zmem-item-name {
        flex: 0 1 auto;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 12px;
        font-weight: 500;
      }
      .zmem-item-path {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 10px;
        color: var(--muted-foreground, #71717a);
      }
      .zmem-badge {
        flex: 0 0 auto;
        padding: 1px 6px;
        border-radius: 999px;
        font-size: 10px;
        color: #1d4ed8;
        background: #eff6ff;
        border: 1px solid #bfdbfe;
      }
      .zmem-row-switch {
        position: relative;
        display: inline-flex;
        flex: 0 0 auto;
        align-items: center;
        cursor: pointer;
      }
      .zmem-row-switch input {
        position: absolute;
        opacity: 0;
        width: 0;
        height: 0;
      }
      .zmem-row-switch-track {
        width: 32px;
        height: 19px;
        border-radius: 999px;
        background: #d4d4d8;
        transition: background 0.15s;
        position: relative;
      }
      .zmem-row-switch-track::after {
        content: "";
        position: absolute;
        top: 2px;
        left: 2px;
        width: 15px;
        height: 15px;
        border-radius: 50%;
        background: #fff;
        transition: transform 0.15s;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);
      }
      .zmem-row-switch input:checked + .zmem-row-switch-track { background: #2563eb; }
      .zmem-row-switch input:checked + .zmem-row-switch-track::after { transform: translateX(13px); }
      .zmem-empty {
        padding: 22px 12px;
        text-align: center;
        font-size: 12px;
        color: var(--muted-foreground, #71717a);
      }
      .zmem-modal-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 11px 16px;
        border-top: 1px solid var(--border, #e4e4e7);
        background: var(--footer, #fafafa);
      }
      .zmem-status {
        min-height: 16px;
        font-size: 11px;
        color: var(--muted-foreground, #71717a);
      }
      .zmem-status-error { color: #b45309; }
      .zmem-done {
        height: 30px;
        min-width: 64px;
        padding: 0 14px;
        border: none;
        border-radius: 7px;
        background: #2563eb;
        color: #fff;
        font-size: 12px;
        cursor: pointer;
      }
      .zmem-done:hover { background: #1d4ed8; }
      .dark #${CARD_ID},
      html.dark #${CARD_ID},
      body.dark #${CARD_ID},
      .dark .zmem-modal,
      html.dark .zmem-modal,
      body.dark .zmem-modal {
        --border: rgba(255, 255, 255, 0.14);
        --surface: #1c1c1e;
        --background: #141416;
        --input: rgba(255, 255, 255, 0.15);
        --muted-foreground: #a1a1aa;
        --hover: rgba(255, 255, 255, 0.06);
        --footer: #19191b;
      }
      .dark .zmem-badge,
      html.dark .zmem-badge,
      body.dark .zmem-badge {
        color: #93c5fd;
        background: rgba(59, 130, 246, 0.15);
        border-color: rgba(59, 130, 246, 0.3);
      }
      .dark .zmem-capsule.selected,
      html.dark .zmem-capsule.selected,
      body.dark .zmem-capsule.selected {
        background: rgba(59, 130, 246, 0.16);
        border-color: rgba(59, 130, 246, 0.32);
        color: #93c5fd;
      }
      .dark .zmem-switch-track,
      html.dark .zmem-switch-track,
      body.dark .zmem-switch-track,
      .dark .zmem-row-switch-track,
      html.dark .zmem-row-switch-track,
      body.dark .zmem-row-switch-track {
        background: rgba(255, 255, 255, 0.2);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function buildCard() {
    const card = document.createElement("div");
    card.id = CARD_ID;
    card.innerHTML = `
      <div class="zmem-head">
        <div>
          <div class="zmem-title">记忆白名单</div>
          <div class="zmem-desc" data-zmem-desc>仅勾选的项目使用工作区记忆；临时对话始终不启用，未勾选项目也不会注入记忆。</div>
        </div>
        <div class="zmem-actions">
          <span class="zmem-summary" data-zmem-summary></span>
          <button type="button" class="zmem-gear-btn" data-zmem-manage title="管理记忆白名单" aria-label="管理记忆白名单"></button>
          <label class="zmem-switch" title="记忆白名单">
            <input type="checkbox" data-zmem-toggle />
            <span class="zmem-switch-track"></span>
          </label>
        </div>
      </div>
    `;
    toggleEl = card.querySelector("[data-zmem-toggle]");
    summaryEl = card.querySelector("[data-zmem-summary]");
    manageBtn = card.querySelector("[data-zmem-manage]");
    manageBtn.innerHTML = GEAR_ICON;

    toggleEl.addEventListener("change", () => {
      state.whitelistEnabled = toggleEl.checked;
      renderCard();
      queueSave();
    });
    manageBtn.addEventListener("click", () => openModal());
    return card;
  }

  function buildModal() {
    const overlay = document.createElement("div");
    overlay.className = "zmem-modal-overlay";
    overlay.innerHTML = `
      <div class="zmem-modal" role="dialog" aria-modal="true" aria-label="记忆白名单项目">
        <div class="zmem-modal-head">
          <div class="zmem-modal-title">选择启用记忆的项目</div>
          <div class="zmem-modal-head-actions">
            <button type="button" class="zmem-view-btn" data-zmem-view title="列表视图" aria-label="列表视图"></button>
            <button type="button" class="zmem-modal-close" data-zmem-modal-close title="关闭">✕</button>
          </div>
        </div>
        <div class="zmem-modal-body">
          <div class="zmem-toolbar">
            <input type="text" class="zmem-search" data-zmem-modal-search placeholder="搜索项目..." />
            <span class="zmem-count" data-zmem-modal-count></span>
          </div>
          <div class="zmem-list" data-zmem-modal-list></div>
          <div class="zmem-capsules" data-zmem-modal-capsules></div>
        </div>
        <div class="zmem-modal-foot">
          <span class="zmem-status" data-zmem-modal-status></span>
          <button type="button" class="zmem-done" data-zmem-modal-done>完成</button>
        </div>
      </div>
    `;
    modalListEl = overlay.querySelector("[data-zmem-modal-list]");
    modalCapsulesEl = overlay.querySelector("[data-zmem-modal-capsules]");
    modalSearchEl = overlay.querySelector("[data-zmem-modal-search]");
    countEl = overlay.querySelector("[data-zmem-modal-count]");
    modalStatusEl = overlay.querySelector("[data-zmem-modal-status]");
    viewBtn = overlay.querySelector("[data-zmem-view]");

    modalSearchEl.addEventListener("input", () => {
      state.filter = modalSearchEl.value;
      renderProjects();
    });
    modalListEl.addEventListener("change", (e) => {
      const input = e.target.closest("input[data-zmem-path]");
      if (!input) return;
      const path = input.getAttribute("data-zmem-path");
      const project = state.projects.find((p) => p.path === path);
      if (!project) return;
      project.selected = input.checked;
      renderCard();
      renderProjects();
      queueSave();
    });
    modalCapsulesEl.addEventListener("click", (e) => {
      const capsule = e.target.closest("[data-zmem-capsule-path]");
      if (!capsule) return;
      const path = capsule.getAttribute("data-zmem-capsule-path");
      const project = state.projects.find((p) => p.path === path);
      if (!project) return;
      project.selected = !project.selected;
      renderCard();
      renderProjects();
      queueSave();
    });
    viewBtn.addEventListener("click", () => {
      state.view = state.view === "capsule" ? "list" : "capsule";
      syncViewButton();
      renderProjects();
    });
    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) closeModal();
    });
    overlay.querySelector("[data-zmem-modal-close]").addEventListener("click", closeModal);
    overlay.querySelector("[data-zmem-modal-done]").addEventListener("click", closeModal);
    syncViewButton();
    return overlay;
  }

  function filteredProjects() {
    const kw = state.filter.trim().toLowerCase();
    if (!kw) return state.projects;
    return state.projects.filter(
      (p) => p.label.toLowerCase().includes(kw) || p.path.toLowerCase().includes(kw)
    );
  }

  function syncViewButton() {
    if (!viewBtn) return;
    const capsule = state.view === "capsule";
    const label = capsule ? "列表视图" : "胶囊视图";
    viewBtn.innerHTML = capsule ? VIEW_ICONS.list : VIEW_ICONS.grid;
    viewBtn.title = label;
    viewBtn.setAttribute("aria-label", label);
  }

  function capsuleHtml(projects) {
    return projects
      .map(
        (p) => `
          <button type="button" class="zmem-capsule${p.selected ? " selected" : ""}"
            data-zmem-capsule-path="${escapeHtml(p.path)}"
            title="${escapeHtml(p.path)}"
            aria-pressed="${p.selected ? "true" : "false"}">
            ${p.selected ? CHECK_ICON : ""}<span>${escapeHtml(p.label)}</span>
          </button>
        `
      )
      .join("");
  }

  function listHtml(projects) {
    return projects
      .map(
        (p) => `
          <div class="zmem-item">
            <span class="zmem-item-main">
              <span class="zmem-item-name">${escapeHtml(p.label)}</span>
              <span class="zmem-item-path" title="${escapeHtml(p.path)}">${escapeHtml(p.path)}</span>
            </span>
            ${p.hasMemory ? '<span class="zmem-badge">有记忆</span>' : ""}
            <label class="zmem-row-switch">
              <input type="checkbox" data-zmem-path="${escapeHtml(p.path)}" ${p.selected ? "checked" : ""} />
              <span class="zmem-row-switch-track"></span>
            </label>
          </div>
        `
      )
      .join("");
  }

  // 只重绘当前可见视图，避免每次搜索/勾选都重建隐藏容器；切换视图时会重新渲染目标容器。
  function renderProjects() {
    if (!modalListEl || !modalCapsulesEl || !countEl) return;
    const capsule = state.view === "capsule";
    modalListEl.style.display = capsule ? "none" : "block";
    modalCapsulesEl.style.display = capsule ? "flex" : "none";
    countEl.textContent = `已选 ${state.projects.filter((p) => p.selected).length} / ${state.projects.length}`;

    const target = capsule ? modalCapsulesEl : modalListEl;
    const projects = filteredProjects();
    if (projects.length === 0) {
      target.innerHTML = `<div class="zmem-empty">${
        state.projects.length === 0 ? "没有找到最近项目" : "没有匹配的项目"
      }</div>`;
      return;
    }
    target.innerHTML = capsule ? capsuleHtml(projects) : listHtml(projects);
  }

  function renderCard() {
    if (!cardEl) return;
    const selectedCount = state.projects.filter((p) => p.selected).length;
    if (toggleEl) {
      toggleEl.checked = state.whitelistEnabled;
      toggleEl.disabled = state.loading || state.saving;
    }
    if (summaryEl) {
      // 卡片开关也会触发自动保存；失败时在摘要处给出提示（弹窗关闭时也能看到）。
      const failed = !!state.error;
      summaryEl.classList.toggle("zmem-status-error", failed);
      summaryEl.title = failed ? state.error : "";
      if (failed) summaryEl.textContent = "操作失败";
      else if (state.saving) summaryEl.textContent = "保存中…";
      else summaryEl.textContent = state.whitelistEnabled ? `已选 ${selectedCount} 个项目` : "";
    }
    if (manageBtn) manageBtn.disabled = !state.whitelistEnabled || state.loading || !bridge();

    if (modalStatusEl) {
      modalStatusEl.classList.toggle("zmem-status-error", !!state.error);
      if (state.error) modalStatusEl.textContent = state.error;
      else if (state.loading) modalStatusEl.textContent = "正在加载...";
      else if (state.saving) modalStatusEl.textContent = "正在保存...";
      else if (state.savedAt) modalStatusEl.textContent = "已保存";
      else modalStatusEl.textContent = "";
    }
  }

  async function loadState() {
    const z = bridge();
    if (!z) {
      state.ready = true;
      renderCard();
      return;
    }
    state.loading = true;
    state.error = "";
    state.savedAt = 0;
    renderCard();
    try {
      const res = await z.getMemoryWhitelist();
      if (!res || !res.success) throw new Error((res && res.error) || "读取白名单失败");
      const data = res.data || {};
      state.whitelistEnabled = data.whitelistEnabled === true;
      state.projects = (Array.isArray(data.projects) ? data.projects : []).map((p) => ({
        path: String(p.path || ""),
        label: String(p.label || p.path || ""),
        hasMemory: p.hasMemory === true,
        selected: p.selected === true,
      }));
      state.ready = true;
    } catch (err) {
      state.error = err instanceof Error ? err.message : String(err);
    } finally {
      state.loading = false;
      renderCard();
      renderProjects();
    }
  }

  function queueSave() {
    if (!state.ready) return;
    clearTimeout(saveTimer);
    state.saving = true;
    state.error = "";
    renderCard();
    saveTimer = setTimeout(persist, 220);
  }

  async function persist() {
    const z = bridge();
    if (!z) {
      state.saving = false;
      renderCard();
      return;
    }
    try {
      const projects = state.projects.filter((p) => p.selected).map((p) => p.path);
      const res = await z.setMemoryWhitelist({
        enabled: state.whitelistEnabled,
        projects,
      });
      if (!res || !res.success) throw new Error((res && res.error) || "保存白名单失败");
      state.savedAt = Date.now();
    } catch (err) {
      state.error = err instanceof Error ? err.message : String(err);
    } finally {
      state.saving = false;
      renderCard();
      renderProjects();
    }
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openModal() {
    if (!state.whitelistEnabled || !bridge()) return;
    if (!modalEl) modalEl = buildModal();
    state.modalOpen = true;
    state.view = "capsule";
    state.filter = "";
    if (modalSearchEl) modalSearchEl.value = "";
    if (!modalEl.isConnected) document.body.appendChild(modalEl);
    syncViewButton();
    renderProjects();
    if (modalSearchEl) modalSearchEl.focus();
  }

  function closeModal() {
    state.modalOpen = false;
    if (modalEl && modalEl.isConnected) modalEl.remove();
  }

  function ensureCard() {
    const switchEl = document.querySelector(SWITCH_SELECTOR);
    if (!switchEl) return;
    const root = switchEl.closest(".space-y-6");
    if (!root) return;

    if (!cardEl) {
      injectStyle();
      cardEl = buildCard();
    }
    if (!cardEl.isConnected) {
      let node = switchEl;
      while (node && node.parentElement && node.parentElement !== root) node = node.parentElement;
      if (node && node.parentElement === root) root.insertBefore(cardEl, node.nextSibling);
      else root.appendChild(cardEl);
      if (cardEl.__zmemRoot !== root) {
        cardEl.__zmemRoot = root;
        state.ready = false;
      }
      if (!state.ready && !state.loading) loadState();
    }
  }

  // 合并高频 DOM 变更（流式输出时尤甚），250ms 内的重复变更只扫一次。
  function scheduleEnsure() {
    if (ensureTimer) return;
    ensureTimer = window.setTimeout(() => {
      ensureTimer = null;
      ensureCard();
    }, 250);
  }

  const observer = new MutationObserver(scheduleEnsure);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  // 弹窗内的元素不一定持有焦点，Esc 监听挂到 document 才能稳定关闭。
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.modalOpen) closeModal();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureCard, { once: true });
  } else {
    ensureCard();
  }
})();
