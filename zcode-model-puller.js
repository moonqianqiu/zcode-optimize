/**
 * ZCode Optimize - 自定义模型供应商自动拉取模型列表
 * 1. 极致现代视觉：精致高级渐变质感按钮（自适应深浅主题、悬停微光与物理动效）
 * 2. 100% 精准识别：配置中已有的模型禁止重复勾选，新模型默认不勾选
 * 3. 自动配置：用 /models 返回的元数据填充上下文窗口、思考档位、模态与工具能力
 * 4. 完美交互：滚动位置丝毫不动，搜索就地过滤
 * 5. 自动原生刷新：保存后自动触发官方刷新与组件重新装载，新模型卡片秒级呈现
 * 6. 跨进程安全 IPC 桥梁：原生无 CORS 限制、极速安全持久化
 */
(() => {
  if (window.__ZCODE_MODEL_PULLER_LOADED_PRO__) return;
  window.__ZCODE_MODEL_PULLER_LOADED_PRO__ = true;

  console.log("[ZCode Optimize] 模型拉取插件已装载");

  // ZCode 3.18+ 的真实 testid；文字扫描只作为上游改版后的最后兜底。
  const NATIVE_ADD_MODEL_SELECTOR = '[data-testid="model-provider-add-model-button"]';
  const SETTINGS_FORM_SELECTOR = '[data-testid="model-provider-base-url-input"]';

  // 样式系统
  const style = document.createElement("style");
  style.id = "zcode-model-puller-style-pro";
  style.textContent = `
    :root {
      --zpull-bg: #ffffff;
      --zpull-fg: #18181b;
      --zpull-fg-muted: #71717a;
      --zpull-border: #e4e4e7;
      --zpull-border-subtle: #f4f4f5;
      --zpull-input-bg: #ffffff;
      --zpull-input-border: #d4d4d8;
      --zpull-list-bg: #fcfcfd;
      --zpull-item-hover: #f4f4f5;
      --zpull-header-bg: #fafafa;
      --zpull-footer-bg: #fafafa;
      --zpull-shadow: 0 20px 40px rgba(0, 0, 0, 0.12);
      --zpull-btn-cancel-bg: #f4f4f5;
      --zpull-btn-cancel-border: #e4e4e7;
      --zpull-btn-cancel-fg: #27272a;
      --zpull-btn-cancel-hover: #e4e4e7;
      --zpull-badge-exists-bg: #f4f4f5;
      --zpull-badge-exists-fg: #71717a;
      --zpull-badge-exists-border: #e4e4e7;
      --zpull-badge-new-bg: #ecfdf5;
      --zpull-badge-new-fg: #059669;
      --zpull-badge-new-border: #a7f3d0;
      --zpull-badge-warn-bg: #fffbeb;
      --zpull-badge-warn-fg: #b45309;
      --zpull-badge-warn-border: #fde68a;
      --zpull-badge-limit-bg: #eff6ff;
      --zpull-badge-limit-fg: #1d4ed8;
      --zpull-badge-limit-border: #bfdbfe;

      /* 浅色模式：与官方「添加模型」同族的次级按钮 */
      --zpull-trigger-bg: #f4f4f5;
      --zpull-trigger-fg: #18181b;
      --zpull-trigger-border: transparent;
      --zpull-trigger-hover-bg: #e8e8ea;
      --zpull-trigger-icon: #2563eb;
    }

    .dark, html.dark, body.dark {
      --zpull-bg: #1c1c1e;
      --zpull-fg: #f0f0f0;
      --zpull-fg-muted: #a1a1aa;
      --zpull-border: rgba(255, 255, 255, 0.14);
      --zpull-border-subtle: rgba(255, 255, 255, 0.06);
      --zpull-input-bg: #141416;
      --zpull-input-border: rgba(255, 255, 255, 0.15);
      --zpull-list-bg: #151517;
      --zpull-item-hover: rgba(255, 255, 255, 0.05);
      --zpull-header-bg: #19191b;
      --zpull-footer-bg: #19191b;
      --zpull-shadow: 0 24px 48px rgba(0, 0, 0, 0.6);
      --zpull-btn-cancel-bg: rgba(255, 255, 255, 0.08);
      --zpull-btn-cancel-border: rgba(255, 255, 255, 0.1);
      --zpull-btn-cancel-fg: #eee;
      --zpull-btn-cancel-hover: rgba(255, 255, 255, 0.14);
      --zpull-badge-exists-bg: rgba(107, 114, 128, 0.2);
      --zpull-badge-exists-fg: #9ca3af;
      --zpull-badge-exists-border: rgba(107, 114, 128, 0.25);
      --zpull-badge-new-bg: rgba(16, 185, 129, 0.15);
      --zpull-badge-new-fg: #10b981;
      --zpull-badge-new-border: rgba(16, 185, 129, 0.3);
      --zpull-badge-warn-bg: rgba(245, 158, 11, 0.15);
      --zpull-badge-warn-fg: #fbbf24;
      --zpull-badge-warn-border: rgba(245, 158, 11, 0.3);
      --zpull-badge-limit-bg: rgba(59, 130, 246, 0.15);
      --zpull-badge-limit-fg: #93c5fd;
      --zpull-badge-limit-border: rgba(59, 130, 246, 0.3);

      /* 暗黑模式：与官方「添加模型」同族的次级按钮 */
      --zpull-trigger-bg: rgba(255, 255, 255, 0.08);
      --zpull-trigger-fg: #ededed;
      --zpull-trigger-border: transparent;
      --zpull-trigger-hover-bg: rgba(255, 255, 255, 0.14);
      --zpull-trigger-icon: #60a5fa;
    }

    /* 与官方按钮同族的次级按钮样式（尺寸在注入时向官方按钮同步） */
    #zcode-auto-pull-models-btn,
    #zcode-context-limit-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      flex-shrink: 0;
      white-space: nowrap;
      height: 36px;
      padding: 0 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      background: var(--zpull-trigger-bg);
      color: var(--zpull-trigger-fg);
      border: 1px solid var(--zpull-trigger-border);
      cursor: pointer;
      transition: background-color 0.15s ease, opacity 0.15s ease;
      user-select: none;
    }
    #zcode-auto-pull-models-btn:hover,
    #zcode-context-limit-btn:hover {
      background: var(--zpull-trigger-hover-bg);
    }
    #zcode-auto-pull-models-btn:active,
    #zcode-context-limit-btn:active {
      opacity: 0.85;
    }
    #zcode-auto-pull-models-btn.loading {
      opacity: 0.75;
      cursor: wait;
      pointer-events: none;
    }
    .zcode-pull-bolt-icon {
      width: 15px;
      height: 15px;
      fill: currentColor;
      color: var(--zpull-trigger-icon);
    }

    @keyframes zcodeSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .zcode-spin-icon {
      animation: zcodeSpin 1s linear infinite;
    }

    /* 弹窗遮罩 */
    .zcode-pull-modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 999999;
      background: rgba(0, 0, 0, 0.5);
      backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      animation: zcodeFadeIn 0.15s ease-out;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    @keyframes zcodeFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    .zcode-pull-modal {
      width: 580px;
      max-width: 92vw;
      max-height: 85vh;
      background: var(--zpull-bg);
      color: var(--zpull-fg);
      border: 1px solid var(--zpull-border);
      border-radius: 14px;
      box-shadow: var(--zpull-shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: zcodeScaleIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes zcodeScaleIn {
      from { opacity: 0; transform: scale(0.96); }
      to { opacity: 1; transform: scale(1); }
    }
    .zcode-pull-header {
      padding: 16px 20px;
      background: var(--zpull-header-bg);
      border-bottom: 1px solid var(--zpull-border);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .zcode-pull-title {
      font-size: 16px;
      font-weight: 600;
      color: var(--zpull-fg);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .zcode-pull-close {
      background: transparent;
      border: none;
      color: var(--zpull-fg-muted);
      cursor: pointer;
      font-size: 18px;
      padding: 4px;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s;
    }
    .zcode-pull-close:hover {
      background: var(--zpull-item-hover);
      color: var(--zpull-fg);
    }
    .zcode-pull-body {
      padding: 16px 20px;
      overflow-y: hidden;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .zcode-pull-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .zcode-pull-search {
      flex: 1;
      background: var(--zpull-input-bg);
      border: 1px solid var(--zpull-input-border);
      border-radius: 8px;
      padding: 7px 12px;
      color: var(--zpull-fg);
      font-size: 13px;
      outline: none;
      transition: border-color 0.15s;
    }
    .zcode-pull-search:focus {
      border-color: #3b82f6;
    }
    .zcode-pull-btn-group {
      display: flex;
      gap: 6px;
    }
    .zcode-pull-mini-btn {
      background: var(--zpull-btn-cancel-bg);
      border: 1px solid var(--zpull-btn-cancel-border);
      color: var(--zpull-fg);
      font-size: 12px;
      padding: 5px 10px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s;
    }
    .zcode-pull-mini-btn:hover {
      background: var(--zpull-btn-cancel-hover);
    }
    .zcode-pull-mini-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .zcode-pull-list {
      flex: 1;
      max-height: 380px;
      overflow-y: auto;
      border: 1px solid var(--zpull-border);
      border-radius: 8px;
      background: var(--zpull-list-bg);
    }
    .zcode-pull-item {
      display: flex;
      align-items: center;
      padding: 9px 12px;
      cursor: pointer;
      user-select: none;
      transition: background 0.1s;
      border-bottom: 1px solid var(--zpull-border-subtle);
    }
    .zcode-pull-item:last-child {
      border-bottom: none;
    }
    .zcode-pull-item:hover {
      background: var(--zpull-item-hover);
    }
    .zcode-pull-item-disabled {
      cursor: default;
      opacity: 0.6;
    }
    .zcode-pull-item-disabled:hover {
      background: transparent;
    }
    .zcode-pull-item-disabled input[type="checkbox"] {
      cursor: not-allowed;
    }
    .zcode-pull-item input[type="checkbox"] {
      margin-right: 12px;
      accent-color: #2563eb;
      width: 16px;
      height: 16px;
      cursor: pointer;
      pointer-events: none;
    }
    .zcode-pull-item-name {
      flex: 1;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      color: var(--zpull-fg);
    }
    .zcode-pull-badge {
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 4px;
      font-weight: 500;
    }
    .zcode-pull-badge-new {
      background: var(--zpull-badge-new-bg);
      color: var(--zpull-badge-new-fg);
      border: 1px solid var(--zpull-badge-new-border);
    }
    .zcode-pull-badge-exists {
      background: var(--zpull-badge-exists-bg);
      color: var(--zpull-badge-exists-fg);
      border: 1px solid var(--zpull-badge-exists-border);
    }
    .zcode-pull-badge-warn {
      background: var(--zpull-badge-warn-bg);
      color: var(--zpull-badge-warn-fg);
      border: 1px solid var(--zpull-badge-warn-border);
    }
    .zcode-pull-badge-limit {
      background: var(--zpull-badge-limit-bg);
      color: var(--zpull-badge-limit-fg);
      border: 1px solid var(--zpull-badge-limit-border);
    }
    .zcode-pull-item .zcode-pull-badge + .zcode-pull-badge {
      margin-left: 6px;
    }

    /* 压缩阈值弹窗 */
    .zcode-context-modal {
      width: 780px;
      max-height: 92vh;
    }
    .zcode-context-modal .zcode-pull-header {
      padding: 10px 16px;
    }
    .zcode-context-modal .zcode-pull-title {
      font-size: 15px;
    }
    .zcode-context-modal .zcode-pull-body {
      padding: 10px 16px;
      gap: 8px;
      min-height: 0;
    }
    .zcode-context-modal .zcode-pull-footer {
      padding: 10px 16px;
    }
    .zcode-context-modal .zcode-pull-search {
      padding: 5px 10px;
      font-size: 12px;
    }
    .zcode-context-modal .zcode-pull-mini-btn {
      padding: 4px 9px;
    }
    .zcode-context-modal .zcode-pull-list {
      max-height: 520px;
    }
    .zcode-context-intro {
      font-size: 11px;
      line-height: 1.35;
      color: var(--zpull-fg-muted);
    }
    .zcode-context-presets {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 10px;
      padding: 8px 10px;
      border: 1px solid var(--zpull-border);
      border-radius: 8px;
      background: var(--zpull-list-bg);
    }
    .zcode-context-preset-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .zcode-context-preset-label {
      font-size: 11px;
      color: var(--zpull-fg-muted);
      white-space: nowrap;
    }
    .zcode-context-chips {
      display: flex;
      flex-wrap: nowrap;
      gap: 4px;
      align-items: center;
    }
    .zcode-context-chip {
      background: var(--zpull-btn-cancel-bg);
      border: 1px solid var(--zpull-btn-cancel-border);
      color: var(--zpull-fg);
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 6px;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s;
    }
    .zcode-context-chip:hover {
      background: var(--zpull-btn-cancel-hover);
    }
    .zcode-context-chip.active {
      background: #2563eb;
      border-color: #2563eb;
      color: #fff;
    }
    .zcode-context-chip:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .zcode-context-custom-input {
      width: 84px;
      background: var(--zpull-input-bg);
      border: 1px solid var(--zpull-input-border);
      border-radius: 6px;
      padding: 3px 7px;
      color: var(--zpull-fg);
      font-size: 11px;
      outline: none;
    }
    .zcode-context-custom-input:focus {
      border-color: #3b82f6;
    }
    .zcode-context-custom-error {
      font-size: 11px;
      color: var(--zpull-badge-warn-fg);
    }
    .zcode-context-head,
    .zcode-context-row {
      display: grid;
      grid-template-columns: 20px minmax(190px, 1.7fr) 68px 70px minmax(136px, 1.1fr) minmax(72px, auto);
      align-items: center;
      gap: 8px;
      padding: 0 12px;
    }
    .zcode-context-head {
      font-size: 11px;
      color: var(--zpull-fg-muted);
      padding-bottom: 2px;
    }
    .zcode-context-row {
      padding-top: 6px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--zpull-border-subtle);
      cursor: pointer;
      user-select: none;
      transition: background 0.1s;
    }
    .zcode-context-row:last-child {
      border-bottom: none;
    }
    .zcode-context-row:hover {
      background: var(--zpull-item-hover);
    }
    .zcode-context-row-disabled {
      cursor: default;
      opacity: 0.6;
    }
    .zcode-context-row-disabled:hover {
      background: transparent;
    }
    .zcode-context-row input[type="checkbox"] {
      margin: 0;
      accent-color: #2563eb;
      width: 15px;
      height: 15px;
      cursor: pointer;
      pointer-events: none;
    }
    .zcode-context-row-disabled input[type="checkbox"] {
      cursor: not-allowed;
    }
    .zcode-context-model {
      min-width: 0;
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 6px;
    }
    .zcode-context-model-name {
      flex: 1 1 auto;
      min-width: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: var(--zpull-fg);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .zcode-context-badges {
      flex: 0 0 auto;
      display: flex;
      gap: 4px;
    }
    .zcode-context-badges .zcode-pull-badge {
      margin-left: 0;
      padding: 1px 5px;
      font-size: 10px;
      white-space: nowrap;
    }
    .zcode-context-cell,
    .zcode-context-preview {
      font-size: 12px;
      color: var(--zpull-fg);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .zcode-context-cell-muted {
      color: var(--zpull-fg-muted);
    }
    .zcode-context-preview-changed {
      color: #2563eb;
      font-weight: 500;
    }
    .dark .zcode-context-preview-changed,
    html.dark .zcode-context-preview-changed,
    body.dark .zcode-context-preview-changed {
      color: #60a5fa;
    }
    .zcode-context-status {
      font-size: 11px;
      color: var(--zpull-fg-muted);
      line-height: 1.35;
      display: flex;
      flex-direction: row;
      align-items: center;
      gap: 6px;
    }
    .zcode-context-status-warn {
      color: var(--zpull-badge-warn-fg);
    }
    .zcode-context-status-ok {
      color: var(--zpull-badge-new-fg);
    }
    .zcode-context-restore-btn {
      background: none;
      border: none;
      padding: 0;
      color: var(--zpull-trigger-icon);
      font-size: 11px;
      cursor: pointer;
      text-decoration: underline;
      white-space: nowrap;
    }
    .zcode-context-restore-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .zcode-pull-btn-cancel:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .zcode-pull-empty {
      padding: 24px 16px;
      text-align: center;
      font-size: 12px;
      color: var(--zpull-fg-muted);
    }
    .zcode-pull-hint {
      display: none;
      font-size: 12px;
      line-height: 1.5;
      color: var(--zpull-badge-warn-fg);
      background: var(--zpull-badge-warn-bg);
      border: 1px solid var(--zpull-badge-warn-border);
      border-radius: 8px;
      padding: 7px 10px;
    }
    .zcode-pull-footer {
      padding: 14px 20px;
      background: var(--zpull-footer-bg);
      border-top: 1px solid var(--zpull-border);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .zcode-pull-count-info {
      font-size: 13px;
      color: var(--zpull-fg-muted);
    }
    .zcode-pull-footer-btns {
      display: flex;
      gap: 10px;
    }
    .zcode-pull-btn-cancel {
      padding: 7px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      background: var(--zpull-btn-cancel-bg);
      border: 1px solid var(--zpull-btn-cancel-border);
      color: var(--zpull-btn-cancel-fg);
      cursor: pointer;
      transition: all 0.15s;
    }
    .zcode-pull-btn-cancel:hover {
      background: var(--zpull-btn-cancel-hover);
    }
    .zcode-pull-btn-submit {
      padding: 7px 18px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      background: #2563eb;
      border: 1px solid rgba(59, 130, 246, 0.5);
      color: #fff;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      transition: all 0.15s;
    }
    .zcode-pull-btn-submit:hover {
      background: #1d4ed8;
    }
    .zcode-pull-btn-submit:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .zcode-custom-toast {
      position: fixed;
      top: 24px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 1000000;
      background: var(--zpull-bg);
      color: var(--zpull-fg);
      padding: 10px 20px;
      border-radius: 10px;
      border: 1px solid var(--zpull-border);
      box-shadow: var(--zpull-shadow);
      font-size: 14px;
      display: flex;
      align-items: center;
      gap: 8px;
      white-space: pre-line;
      max-width: min(720px, 92vw);
      animation: zcodeToastPop 0.25s ease-out;
    }
    @keyframes zcodeToastPop {
      from { opacity: 0; transform: translate(-50%, -10px); }
      to { opacity: 1; transform: translate(-50%, 0); }
    }
  `;
  document.head.appendChild(style);

  function showToast(message, duration = 3000) {
    const existing = document.querySelector(".zcode-custom-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.className = "zcode-custom-toast";
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.transition = "opacity 0.2s, transform 0.2s";
      toast.style.opacity = "0";
      toast.style.transform = "translate(-50%, -10px)";
      setTimeout(() => toast.remove(), 200);
    }, duration);
  }

  function getZCodeApi() {
    return window.zcode;
  }

  // 自定义供应商配置（ZCode 3.12+ 存放于 ~/.zcode/v2/provider_config.json）
  async function readZCodeConfigRaw() {
    const api = getZCodeApi();
    if (!api?.readProviderConfigFile) return null;
    try {
      return await api.readProviderConfigFile();
    } catch (e) {
      return { success: false, error: e?.message || String(e) };
    }
  }

  async function readZCodeConfig() {
    const res = await readZCodeConfigRaw();
    return res?.data ?? null;
  }

  // 主进程在文件锁内写入并校验，返回 { success, conflict, revision, error }
  async function writeZCodeConfig(data, revision) {
    const api = getZCodeApi();
    if (!api?.writeProviderConfigFile) {
      return { success: false, error: "当前注入版本缺少配置写入接口，请重新注入插件" };
    }
    try {
      const res = await api.writeProviderConfigFile(data, revision);
      if (res && typeof res === "object") return res;
      return { success: !!res };
    } catch (e) {
      return { success: false, error: e?.message || String(e) };
    }
  }

  // 读-改-写同一个配置文件：写入时如发现文件已被 ZCode 修改，就重新读取后重新应用
  async function commitProviderConfig(apply) {
    let lastConflict = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await readZCodeConfigRaw();
      if (!res?.success || !res.data || !res.data.config) {
        throw new Error(res?.error ? `读取配置失败: ${res.error}` : "未能获取到 ZCode 供应商配置数据");
      }
      const outcome = apply(res.data);
      const written = await writeZCodeConfig(res.data, res.revision);
      if (written?.success) return outcome;
      if (written?.conflict) {
        lastConflict = written.error || "配置文件已被修改";
        await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
        continue;
      }
      throw new Error(written?.error ? `写入配置文件失败: ${written.error}` : "写入配置文件失败");
    }
    throw new Error(`配置文件正被 ZCode 修改，请稍后重试（${lastConflict || "冲突"}）`);
  }

  function normalizeUrl(url) {
    return (url || "").trim().replace(/\/+$/, "");
  }

  function getProviderRules(cfg) {
    const rules = cfg?.config?.providerConfigRules?.providerRules;
    return Array.isArray(rules) ? rules : [];
  }

  // 依据 Base URL / API Key / 供应商名称定位当前编辑的供应商规则
  function resolveProviderRule(cfg, baseUrl, apiKey, providerName) {
    const rules = getProviderRules(cfg);
    const cleanBase = normalizeUrl(baseUrl);

    if (cleanBase) {
      const byBase = rules.find((r) => normalizeUrl(r?.config?.api?.baseUrl) === cleanBase);
      if (byBase) return byBase;
    }

    const key = (apiKey || "").trim();
    if (key) {
      const byKey = rules.find((r) => (r?.config?.access?.apiKey || "").trim() === key);
      if (byKey) return byKey;
    }

    const name = (providerName || "").trim();
    if (name) {
      const byName = rules.find((r) => (r?.providerName || "").trim() === name);
      if (byName) return byName;
    }

    if (rules.length === 1) return rules[0];
    return null;
  }

  // 供应商已声明的全部模型 ID
  function getExistingModelIds(rule) {
    const found = new Set();
    const cfg = rule?.config || {};
    for (const list of [cfg.personalModelIds, cfg.modelOrder, cfg.builtinModelIds]) {
      if (!Array.isArray(list)) continue;
      for (const id of list) {
        if (typeof id === "string" && id.trim()) found.add(id.trim());
      }
    }
    return found;
  }

  // 保持既有顺序，把新增模型 ID 去重追加到末尾
  function appendUniqueIds(list, ids) {
    const result = Array.isArray(list) ? list.slice() : [];
    for (const id of ids) {
      if (!result.includes(id)) result.push(id);
    }
    return [...new Set(result)];
  }

  function parseThresholdInput(raw) {
    const text = String(raw || "").trim().toLowerCase().replace(/,/g, "");
    if (!text) return null;
    const m = /^(\d+(?:\.\d+)?)\s*(k|m)?$/.exec(text);
    if (!m) return null;
    const num = Number(m[1]);
    if (!Number.isFinite(num) || num <= 0) return null;
    let tokens = num;
    if (m[2] === "k") tokens = num * 1000;
    else if (m[2] === "m") tokens = num * 1000000;
    tokens = Math.floor(tokens);
    return tokens >= MIN_COMPACT_THRESHOLD ? tokens : null;
  }

  // ---------- 压缩阈值：与 ZCode 运行时保持一致的换算 ----------
  const CONTEXT_LIMITS_STORAGE_KEY = ["zcode", "opt", "limits", "v1"].join(".");
  const DEFAULT_CONTEXT_WINDOW = 200000;
  const DEFAULT_MAX_OUTPUT_TOKENS = 32000;
  const COMPACT_OUTPUT_RESERVE_MIN = 21000;
  const COMPACT_OUTPUT_RESERVE_RATIO = 0.08;
  const COMPACT_BUFFER_TOKENS = 13000;
  const MIN_COMPACT_THRESHOLD = 64000;
  const RATIO_PRESETS = [0.4, 0.5, 0.6, 0.7, 0.8];
  const ABSOLUTE_PRESETS = [128000, 200000, 256000, 272000];

  function normalizePositiveInt(value, fallback) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  // 与 zcode.cjs 的 positiveInt 对齐：0 是合法值，缺失或非法才回退
  function normalizeNonNegativeInt(value, fallback) {
    if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) return fallback;
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
  }

  function formatTokens(value) {
    const n = Math.max(0, Math.round(Number(value) || 0));
    if (n < 1000) return String(n);
    if (n % 1000 === 0) return `${(n / 1000).toLocaleString("en-US")}k`;
    return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }

  // 与 zcode.cjs 的 shouldAutoCompact / getAutoCompactThreshold 保持一致
  function computeCompactPolicy(contextWindow, maxOutputTokens) {
    const cw = normalizeNonNegativeInt(contextWindow, DEFAULT_CONTEXT_WINDOW);
    const maxOut = normalizeNonNegativeInt(maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS);
    const reserveCandidate = Math.min(
      maxOut,
      Math.max(COMPACT_OUTPUT_RESERVE_MIN, Math.floor(cw * COMPACT_OUTPUT_RESERVE_RATIO))
    );
    const outputReserve = Math.min(reserveCandidate, cw);
    const effectiveContextWindow = Math.max(0, cw - outputReserve);
    const thresholdTokens = Math.max(0, effectiveContextWindow - COMPACT_BUFFER_TOKENS);
    return {
      contextWindow: cw,
      maxOutputTokens: maxOut,
      outputReserve,
      effectiveContextWindow,
      thresholdTokens,
    };
  }

  // 反算：要自动压缩发生在 targetThreshold，最小需要声明多少 contextWindow
  function contextWindowForThreshold(targetThreshold, maxOutputTokens) {
    const target = Math.max(1, Math.ceil(Number(targetThreshold) || 0));
    const maxOut = normalizeNonNegativeInt(maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS);
    let lo = 1;
    let hi = target + Math.max(maxOut, COMPACT_OUTPUT_RESERVE_MIN) + COMPACT_BUFFER_TOKENS + 1000;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (computeCompactPolicy(mid, maxOut).thresholdTokens >= target) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  function ratioPreset(value) {
    return { mode: "ratio", value, key: `ratio:${value}` };
  }

  function absolutePreset(value) {
    return { mode: "absolute", value, key: `absolute:${value}` };
  }

  function presetKey(preset) {
    return preset ? `${preset.mode}:${preset.value}` : "";
  }

  function presetText(preset) {
    if (!preset) return "";
    return preset.mode === "ratio" ? `${Math.round(preset.value * 100)}%` : formatTokens(preset.value);
  }

  function recordPreset(record) {
    if (!record || typeof record !== "object") return null;
    if (record.mode === "ratio") {
      const value = Number(record.value);
      return Number.isFinite(value) && value > 0 ? { mode: "ratio", value } : null;
    }
    if (record.mode !== "absolute") return null;
    const tokens = Number(record.triggerTokens ?? record.value);
    return Number.isFinite(tokens) && tokens > 0 ? { mode: "absolute", value: Math.floor(tokens) } : null;
  }

  function limitBadgeText(record) {
    const preset = recordPreset(record);
    return preset ? `上限 ${presetText(preset)}` : "已设阈值";
  }

  function computeTargetCap(preset, trueWindow, maxOutputTokens) {
    const tw = normalizePositiveInt(trueWindow, 0);
    if (!tw) return { valid: false, reason: "未知真实窗口" };
    const mode = preset?.mode === "ratio" ? "ratio" : "absolute";
    const value = Number(preset?.value);
    if (!Number.isFinite(value) || value <= 0) return { valid: false, reason: "阈值无效" };
    const targetThreshold = mode === "ratio" ? Math.max(1, Math.floor(tw * value)) : Math.floor(value);
    if (targetThreshold < MIN_COMPACT_THRESHOLD) {
      return { valid: false, reason: `阈值不能低于 ${formatTokens(MIN_COMPACT_THRESHOLD)}` };
    }
    const original = computeCompactPolicy(tw, maxOutputTokens);
    if (targetThreshold > tw) {
      return { valid: false, reason: `超过原窗口 ${formatTokens(tw)}` };
    }
    if (targetThreshold >= original.thresholdTokens) {
      return { valid: false, reason: `原阈值仅 ${formatTokens(original.thresholdTokens)}，无需调整` };
    }
    const contextWindow = contextWindowForThreshold(targetThreshold, maxOutputTokens);
    const policy = computeCompactPolicy(contextWindow, maxOutputTokens);
    return {
      valid: true,
      contextWindow,
      thresholdTokens: policy.thresholdTokens,
      targetThreshold,
      outputReserve: policy.outputReserve,
      original,
    };
  }

  function getRuleContextWindow(ruleConfig) {
    return normalizePositiveInt(ruleConfig?.properties?.contextWindow, DEFAULT_CONTEXT_WINDOW);
  }

  function getRuleMaxOutputTokens(ruleConfig) {
    const max = ruleConfig?.optionSpecs?.maxOutputTokens?.max;
    // ZCode 的 Y9n 对 <=0 的 maxOutputTokens 会回退到 32000，这里保持一致
    return normalizePositiveInt(max, DEFAULT_MAX_OUTPUT_TOKENS);
  }

  // 把已保存的阈值记录套到新的模型配置上；真实窗口已不大于阈值时自动失效并还原
  function applyStoredLimitToConfig(modelConfig, record, trueWindow, maxOutputTokens) {
    const preset = recordPreset(record);
    if (!preset) return { config: modelConfig, record: null, removed: false };
    const cap = computeTargetCap(preset, trueWindow, maxOutputTokens);
    const properties = {
      ...(modelConfig.properties || {}),
      contextWindow: cap.valid ? cap.contextWindow : trueWindow,
    };
    modelConfig.properties = properties;
    if (!cap.valid) return { config: modelConfig, record: null, removed: true };
    return {
      config: modelConfig,
      record: {
        trueWindow,
        mode: preset.mode,
        value: preset.value,
        triggerTokens: cap.targetThreshold,
      },
      removed: false,
    };
  }

  function loadLimitState() {
    try {
      const raw = localStorage.getItem(CONTEXT_LIMITS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveLimitState(state) {
    try {
      if (!state || Object.keys(state).length === 0) {
        localStorage.removeItem(CONTEXT_LIMITS_STORAGE_KEY);
      } else {
        localStorage.setItem(CONTEXT_LIMITS_STORAGE_KEY, JSON.stringify(state));
      }
    } catch (e) {
      console.warn("[ZCode Optimize] 保存压缩阈值记录失败:", e);
    }
  }

  // 清掉已删除供应商 / 已删除模型 / 结构损坏的记录
  function pruneLimitState(cfg, state) {
    const providers = getProviderRules(cfg);
    const rawRules = cfg?.config?.modelConfigRules?.providerModelRules;
    const modelRules = Array.isArray(rawRules) ? rawRules : [];
    const next = {};
    let changed = false;
    for (const [providerId, models] of Object.entries(state || {})) {
      if (!providers.some((r) => r?.providerId === providerId)) {
        changed = true;
        continue;
      }
      const modelIds = new Set(
        modelRules
          .filter((r) => r?.providerId === providerId && typeof r?.modelId === "string")
          .map((r) => r.modelId)
      );
      const kept = {};
      for (const [modelId, record] of Object.entries(models || {})) {
        const trueWindow = normalizePositiveInt(record?.trueWindow, 0);
        if (!modelIds.has(modelId) || !recordPreset(record) || !trueWindow) {
          changed = true;
          continue;
        }
        kept[modelId] = { ...record, trueWindow };
      }
      if (Object.keys(kept).length > 0) next[providerId] = kept;
      else changed = true;
    }
    return { state: next, changed };
  }

  function reconcileLimitState(cfg) {
    const result = pruneLimitState(cfg, loadLimitState());
    if (result.changed) saveLimitState(result.state);
    return result.state;
  }

  async function getProviderLimitContext(baseUrl, apiKey) {
    const cfg = await readZCodeConfig();
    if (!cfg) return {};
    const state = reconcileLimitState(cfg);
    const providerId = resolveProviderRule(cfg, baseUrl, apiKey, getCurrentProviderName())?.providerId;
    return providerId ? state[providerId] || {} : {};
  }

  // 从锚点向上找包含「Base URL 输入框」的最小容器（即自定义供应商编辑卡片）。
  // 智谱 / 内置账号供应商页不渲染这个输入框，因此返回 null，天然不会注入或拉取。
  // 不做全局 document 扫描：内嵌浏览器标签页的地址栏 input（值以 http 开头）会先于表单命中，
  // 导致 baseUrl 被误抓成 127.0.0.1:8420/web 这类无关地址。
  function findFormScope(anchor) {
    let node = anchor && anchor.parentElement;
    while (node) {
      if (node.querySelector(SETTINGS_FORM_SELECTOR)) return node;
      node = node.parentElement;
    }
    return null;
  }

  function getCurrentProviderName(scope) {
    const nameInputs = (scope || document).querySelectorAll("input[value]");
    for (const inp of nameInputs) {
      const val = inp.value.trim();
      if (val && !val.startsWith("http") && !val.startsWith("sk-") && !val.includes("/")) {
        return val;
      }
    }
    return "";
  }

  // 界面上回显的 API Key 是掩码（如 ••••••），不是真实密钥。
  // 把它塞进请求头会直接抛 ERR_INVALID_CHAR，必须识别并回退到配置文件里的真钥匙。
  function isMaskedSecret(value) {
    if (!value) return false;
    if (/[\u2022\u00b7\u25cf\u25cb\u2027\u2219*\u00b0]/.test(value)) return true;
    return /[^\x20-\x7e]/.test(value);
  }

  function getFormCredentials(scope) {
    let baseUrl = "";
    let apiKey = "";

    const inputs = Array.from((scope || document).querySelectorAll("input"));
    for (const input of inputs) {
      const val = input.value.trim();
      const placeholder = (input.placeholder || "").toLowerCase();
      const testid = input.getAttribute("data-testid") || "";

      if (
        !apiKey &&
        (input.type === "password" ||
          testid.includes("Pne") ||
          placeholder.includes("key") ||
          placeholder.includes("sk-"))
      ) {
        if (val && !isMaskedSecret(val)) apiKey = val;
      }

      if (
        !baseUrl &&
        input.type === "text" &&
        (placeholder.includes("http") ||
          placeholder.includes("v1") ||
          placeholder.includes("api") ||
          val.startsWith("http"))
      ) {
        if (val) baseUrl = val;
      }
    }

    return { baseUrl, apiKey };
  }

  // 表单里拿不到真钥匙时（掩码显示），回退到 provider_config.json 中已保存的密钥
  async function resolveCredentials(scope) {
    const form = getFormCredentials(scope);
    let { baseUrl, apiKey } = form;
    let storedApiKey = "";
    let storedBaseUrl = "";
    try {
      const cfg = await readZCodeConfig();
      const rule = cfg ? resolveProviderRule(cfg, baseUrl, apiKey, getCurrentProviderName(scope)) : null;
      storedApiKey = ((rule?.config?.access?.apiKey) || "").trim();
      storedBaseUrl = ((rule?.config?.api?.baseUrl) || "").trim();
    } catch (e) {
      console.warn("[ZCode Optimize] 读取已保存的供应商凭据失败:", e);
    }
    if (!apiKey) apiKey = storedApiKey;
    if (!baseUrl) baseUrl = storedBaseUrl;
    console.log("[ZCode Optimize] 凭据解析结果:", {
      baseUrl,
      fromForm: !!form.apiKey,
      fallbackToStored: !form.apiKey && !!storedApiKey,
    });
    return { baseUrl, apiKey, storedApiKey };
  }

  // 配置里已声明的模型 ID（唯一权威来源）
  async function getConfiguredModelIds(baseUrl, apiKey) {
    const configIds = new Set();
    try {
      const cfg = await readZCodeConfig();
      const rule = resolveProviderRule(cfg, baseUrl, apiKey, getCurrentProviderName());
      if (rule) {
        for (const id of getExistingModelIds(rule)) configIds.add(id);
      }
    } catch (e) {
      console.warn("[ZCode Optimize] 读取配置模型列表失败:", e);
    }
    console.log("[ZCode Optimize] 配置中已有模型:", Array.from(configIds));
    return configIds;
  }

  // 模型 ID 来自外部接口，插入 innerHTML 前必须转义
  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])
    );
  }

  // 用接口返回的元数据生成模型规则配置；传入模板时保留模板中元数据未覆盖的字段。
  function buildModelConfig(meta, template) {
    const cfg = template ? JSON.parse(JSON.stringify(template)) : {};
    if (typeof cfg.enabled !== "boolean") cfg.enabled = true;
    const m = meta || {};
    const props = cfg.properties || {};
    const inputs = Array.isArray(m.input)
      ? m.input.filter((v) => typeof v === "string" && v.trim())
      : [];

    const contextWindow = Number(m.contextWindow);
    if (Number.isFinite(contextWindow) && contextWindow > 0) {
      props.contextWindow = Math.trunc(contextWindow);
    }
    if (inputs.length > 0) {
      props.inputFormat = {
        supportsText: inputs.includes("text"),
        supportsImage: inputs.includes("image"),
        supportsVideo: inputs.includes("video"),
        supportsAudio: inputs.includes("audio"),
        supportsPdf: inputs.includes("pdf"),
      };
    }
    if (typeof m.toolCall === "boolean") props.supportsToolCall = m.toolCall;
    if (typeof m.jsonSchema === "boolean") props.supportsJsonSchemaOutput = m.jsonSchema;
    if (cfg.properties || Object.keys(props).length > 0) cfg.properties = props;

    const opts = cfg.optionSpecs || {};
    if (Array.isArray(m.reasoningLevels)) {
      const levels = [...new Set(m.reasoningLevels.filter((v) => typeof v === "string" && v.trim()))];
      if (levels.length > 0) {
        opts.reasoningLevel = { values: levels };
      } else {
        delete opts.reasoningLevel;
      }
    }
    const maxOutputTokens = Number(m.maxOutputTokens);
    if (Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
      opts.maxOutputTokens = { max: Math.trunc(maxOutputTokens) };
    }
    if (cfg.optionSpecs || Object.keys(opts).length > 0) cfg.optionSpecs = opts;
    return cfg;
  }

  // 接口是否真的给了可用元数据（避免给没有元数据的供应商写空配置）
  function hasMeta(meta) {
    if (!meta) return false;
    const ctx = Number(meta.contextWindow);
    const out = Number(meta.maxOutputTokens);
    return (
      (Number.isFinite(ctx) && ctx > 0) ||
      (Number.isFinite(out) && out > 0) ||
      (Array.isArray(meta.input) && meta.input.some((v) => typeof v === "string" && v.trim())) ||
      (Array.isArray(meta.reasoningLevels) &&
        meta.reasoningLevels.some((v) => typeof v === "string" && v.trim())) ||
      typeof meta.toolCall === "boolean" ||
      typeof meta.jsonSchema === "boolean"
    );
  }

  /**
   * 核心突破：百分之百自动触发官方原生刷新
   * 直接联动页面上部的原生刷新按钮与左侧导航，促使 React 立即重新加载模型
   */
  function triggerZCodeUIRefresh() {
    console.log("[ZCode Optimize] 触发原生自动刷新...");

    // 1. 优先点击页面右上方的官方原生刷新按钮
    // 特征：位于“管理自定义模型供应商...”文案同一横向容器右侧
    let refreshClicked = false;
    const descParagraph = Array.from(document.querySelectorAll("p")).find(
      (p) => p.textContent.includes("管理自定义模型供应商") || p.textContent.includes("配置后可在聊天时选择使用")
    );
    if (descParagraph && descParagraph.parentElement) {
      const btn = descParagraph.parentElement.querySelector("button");
      if (btn) {
        console.log("[ZCode Optimize] 点击官方主刷新按钮");
        btn.click();
        refreshClicked = true;
      }
    }

    // 2. 兜底尝试查找右上角带有刷新旋转图标的按钮
    if (!refreshClicked) {
      const buttons = Array.from(document.querySelectorAll("button"));
      for (const b of buttons) {
        if (b.id === "zcode-auto-pull-models-btn" || b.id === "zcode-context-limit-btn") continue;
        const aria = (b.getAttribute("aria-label") || "").toLowerCase();
        const title = (b.getAttribute("title") || "").toLowerCase();
        const rect = b.getBoundingClientRect();
        if (
          (aria.includes("刷新") || aria.includes("refresh") || title.includes("刷新") || title.includes("refresh")) ||
          (rect.top < 180 && rect.right > window.innerWidth - 200 && b.querySelector("svg"))
        ) {
          b.click();
          refreshClicked = true;
          break;
        }
      }
    }

    // 3. 伴随轻点当前选中的供应商项，触发组件重新渲染
    setTimeout(() => {
      const pName = getCurrentProviderName();
      if (pName) {
        const sideItems = Array.from(
          document.querySelectorAll("div[class*='rounded'], button, div[class*='cursor-pointer']")
        );
        for (const item of sideItems) {
          const rect = item.getBoundingClientRect();
          if (rect.left < 360 && item.textContent.includes(pName)) {
            item.click();
            break;
          }
        }
      }
    }, 150);
  }

  // 模型选择弹窗
  // mode: "add" 添加新模型 | "refresh" 刷新已有模型参数
  async function openModelSelectModal(models, baseUrl, apiKey, meta, mode = "add", initialSearch = "", initialScroll = 0) {
    models = [
      ...new Set(models.map((id) => (typeof id === "string" ? id.trim() : "")).filter(Boolean)),
    ];
    const configuredIds = await getConfiguredModelIds(baseUrl, apiKey);
    const limitMap = await getProviderLimitContext(baseUrl, apiKey);
    const metaMap = meta || {};

    const stateMap = new Map();
    let newCount = 0;
    let refreshableCount = 0;
    for (const id of models) {
      const inConfig = configuredIds.has(id);
      const refreshable = inConfig && hasMeta(metaMap[id]);
      stateMap.set(id, { id, inConfig, refreshable });
      if (!inConfig) newCount++;
      if (refreshable) refreshableCount++;
    }

    // 默认全不选；切换模式时重建弹窗，选择自然清空
    const selected = new Set();
    let saving = false;
    const isSelectable = (info) => (mode === "add" ? !info.inConfig : info.refreshable);

    const badgeFor = (info) => {
      if (mode === "add") {
        if (info.inConfig) return { cls: "zcode-pull-badge-exists", text: "已添加" };
        return hasMeta(metaMap[info.id])
          ? { cls: "zcode-pull-badge-new", text: "新模型" }
          : { cls: "zcode-pull-badge-warn", text: "新模型 · 无参数" };
      }
      if (info.refreshable) return { cls: "zcode-pull-badge-new", text: "可刷新" };
      if (info.inConfig) return { cls: "zcode-pull-badge-exists", text: "无参数" };
      return { cls: "zcode-pull-badge-exists", text: "新模型" };
    };

    const titleText =
      mode === "add"
        ? `选择要同步的模型 (共 ${models.length} 个，待添加新模型 ${newCount} 个)`
        : `选择要刷新参数的模型 (共 ${models.length} 个，可刷新已有模型 ${refreshableCount} 个)`;
    const toggleText =
      mode === "add" ? `刷新已有参数 (${refreshableCount})` : `返回添加新模型 (${newCount})`;
    const confirmText = mode === "add" ? "确认添加并保存" : "刷新模型参数";

    const overlay = document.createElement("div");
    overlay.className = "zcode-pull-modal-overlay";
    overlay.innerHTML = `
      <div class="zcode-pull-modal">
        <div class="zcode-pull-header">
          <div class="zcode-pull-title">
            <svg class="zcode-pull-bolt-icon" viewBox="0 0 24 24" style="color: #3b82f6;">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
            </svg>
            <span id="zcode-modal-title">${titleText}</span>
          </div>
          <button class="zcode-pull-close" id="zcode-modal-close-btn" title="关闭">✕</button>
        </div>
        <div class="zcode-pull-body">
          <div class="zcode-pull-toolbar">
            <input type="text" class="zcode-pull-search" id="zcode-modal-search" placeholder="搜索模型名称..." />
            <div class="zcode-pull-btn-group">
              <button class="zcode-pull-mini-btn" id="zcode-select-all">全选</button>
              <button class="zcode-pull-mini-btn" id="zcode-select-none">清空</button>
              <button class="zcode-pull-mini-btn" id="zcode-mode-toggle" ${
                mode === "add" && refreshableCount === 0 ? "disabled" : ""
              }>${toggleText}</button>
            </div>
          </div>
          <div class="zcode-pull-list" id="zcode-modal-list"></div>
          <div class="zcode-pull-hint" id="zcode-pull-hint"></div>
        </div>
        <div class="zcode-pull-footer">
          <div class="zcode-pull-count-info" id="zcode-pull-count-info"></div>
          <div class="zcode-pull-footer-btns">
            <button class="zcode-pull-btn-cancel" id="zcode-modal-cancel">取消</button>
            <button class="zcode-pull-btn-submit" id="zcode-modal-confirm" disabled>
              <span>${confirmText} (<span id="zcode-btn-selected-num">0</span>)</span>
            </button>
          </div>
        </div>
      </div>
    `;

    const listContainer = overlay.querySelector("#zcode-modal-list");
    const searchInput = overlay.querySelector("#zcode-modal-search");
    const confirmBtn = overlay.querySelector("#zcode-modal-confirm");

    function applySearch() {
      const kw = searchInput.value.toLowerCase().trim();
      listContainer.querySelectorAll(".zcode-pull-item").forEach((it) => {
        const id = it.getAttribute("data-id").toLowerCase();
        it.style.display = id.includes(kw) ? "flex" : "none";
      });
    }

    function updateChrome() {
      const count = selected.size;
      const info = overlay.querySelector("#zcode-pull-count-info");
      const num = overlay.querySelector("#zcode-btn-selected-num");
      if (info) {
        info.innerHTML =
          mode === "add"
            ? `已选中 <strong style="color: #2563eb;">${count}</strong> / 可添加 ${newCount} 个模型`
            : `已选中 <strong style="color: #2563eb;">${count}</strong> / 可刷新 ${refreshableCount} 个模型`;
      }
      if (num) num.textContent = count;
      if (confirmBtn) confirmBtn.disabled = count === 0;

      const hint = overlay.querySelector("#zcode-pull-hint");
      if (hint) {
        const noMeta = [...selected].filter((id) => !hasMeta(metaMap[id])).length;
        if (mode === "add" && noMeta > 0) {
          hint.style.display = "block";
          hint.textContent = `⚠️ 其中 ${noMeta} 个模型接口未返回参数，将只写入模型清单并使用 ZCode 默认值`;
        } else {
          hint.style.display = "none";
          hint.textContent = "";
        }
      }

      listContainer.querySelectorAll(".zcode-pull-item").forEach((it) => {
        const id = it.getAttribute("data-id");
        const itemInfo = stateMap.get(id);
        const cb = it.querySelector("input[type='checkbox']");
        if (!itemInfo || !cb) return;
        const locked = !isSelectable(itemInfo);
        it.classList.toggle("zcode-pull-item-disabled", locked);
        cb.disabled = locked;
        cb.checked = selected.has(id);
      });
    }

    function renderList() {
      const top = listContainer.scrollTop;
      listContainer.innerHTML = models
        .map((id) => {
          const info = stateMap.get(id);
          const badge = badgeFor(info);
          const limitRecord = limitMap[id];
          const limitBadge = limitRecord
            ? `<span class="zcode-pull-badge zcode-pull-badge-limit">${escapeHtml(limitBadgeText(limitRecord))}</span>`
            : "";
          const locked = !isSelectable(info);
          const safeId = escapeHtml(id);
          return `
              <div class="zcode-pull-item${locked ? " zcode-pull-item-disabled" : ""}" data-id="${safeId}">
                <input type="checkbox" ${locked ? "disabled" : ""} data-id="${safeId}" />
                <span class="zcode-pull-item-name">${safeId}</span>
                <span class="zcode-pull-badge ${badge.cls}">${badge.text}</span>${limitBadge}
              </div>
            `;
        })
        .join("");
      applySearch();
      listContainer.scrollTop = top;
      updateChrome();
    }

    listContainer.addEventListener("click", (e) => {
      if (saving) return;
      const itemEl = e.target.closest(".zcode-pull-item");
      if (!itemEl) return;
      const id = itemEl.getAttribute("data-id");
      const info = stateMap.get(id);
      if (!info || !isSelectable(info)) return;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      updateChrome();
    });

    searchInput.oninput = applySearch;

    overlay.querySelector("#zcode-select-all").onclick = () => {
      if (saving) return;
      for (const [id, info] of stateMap) {
        if (isSelectable(info)) selected.add(id);
      }
      updateChrome();
    };

    overlay.querySelector("#zcode-select-none").onclick = () => {
      if (saving) return;
      selected.clear();
      updateChrome();
    };

    overlay.querySelector("#zcode-mode-toggle").onclick = (e) => {
      const toggleBtn = e.currentTarget;
      toggleBtn.disabled = true;
      const nextMode = mode === "add" ? "refresh" : "add";
      const kw = searchInput.value;
      const top = listContainer.scrollTop;
      overlay.remove();
      openModelSelectModal(models, baseUrl, apiKey, meta, nextMode, kw, top).catch((err) => {
        console.error("[ZCode Optimize] 切换模式失败:", err);
        showToast(`❌ 切换模式失败: ${err.message}`);
      });
    };

    const closeModal = () => overlay.remove();
    overlay.querySelector("#zcode-modal-close-btn").onclick = closeModal;
    overlay.querySelector("#zcode-modal-cancel").onclick = closeModal;

    confirmBtn.onclick = async () => {
      const ids = [...selected];
      if (ids.length === 0 || saving) return;
      saving = true;
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = `<span>⏳ 正在保存...</span>`;
      const toggleBtn = overlay.querySelector("#zcode-mode-toggle");
      if (toggleBtn) toggleBtn.disabled = true;
      const selectBtns = ["#zcode-select-all", "#zcode-select-none"].map((sel) =>
        overlay.querySelector(sel)
      );
      selectBtns.forEach((btn) => btn && (btn.disabled = true));

      try {
        const ruleMissingError = baseUrl
          ? `未在配置中找到与 ${baseUrl} 匹配的供应商，请先保存该供应商后再拉取`
          : "未找到匹配的供应商，请先填写 Base URL 并保存";
        const prepareConfig = (cfg) => {
          const rule = resolveProviderRule(cfg, baseUrl, apiKey, getCurrentProviderName());
          if (!rule) throw new Error(ruleMissingError);
          const mcr = cfg.config.modelConfigRules || (cfg.config.modelConfigRules = {});
          if (!Array.isArray(mcr.providerModelRules)) mcr.providerModelRules = [];
          if (!Array.isArray(mcr.manualProviderModelRules)) mcr.manualProviderModelRules = [];
          return { rule, mcr };
        };

        if (mode === "refresh") {
          const outcome = await commitProviderConfig((cfg) => {
            const { rule, mcr } = prepareConfig(cfg);
            const { state: workingState } = pruneLimitState(cfg, loadLimitState());
            const providerLimits = { ...(workingState[rule.providerId] || {}) };

            let updatedCount = 0;
            let createdCount = 0;
            let keptLimits = 0;
            let removedLimits = 0;
            const applyLimit = (id, baseConfig) => {
              const record = providerLimits[id];
              if (!record) return baseConfig;
              const modelMeta = metaMap[id];
              const metaCtx = normalizePositiveInt(modelMeta?.contextWindow, 0);
              const trueWindow = metaCtx || record.trueWindow;
              const result = applyStoredLimitToConfig(
                baseConfig,
                record,
                trueWindow,
                getRuleMaxOutputTokens(baseConfig)
              );
              if (result.record) {
                providerLimits[id] = result.record;
                keptLimits++;
              } else {
                delete providerLimits[id];
                if (result.removed) removedLimits++;
              }
              return result.config;
            };

            for (const id of ids) {
              const modelMeta = metaMap[id];
              if (!hasMeta(modelMeta)) continue;
              const target = mcr.providerModelRules.find(
                (r) => r?.providerId === rule.providerId && r.modelId === id
              );
              if (target) {
                const baseConfig = buildModelConfig(modelMeta, target.config || {});
                target.config = applyLimit(id, baseConfig);
                updatedCount++;
              } else {
                const baseConfig = applyLimit(id, buildModelConfig(modelMeta, null));
                mcr.providerModelRules.push({
                  modelId: id,
                  providerId: rule.providerId,
                  config: baseConfig,
                });
                createdCount++;
              }
            }
            if (updatedCount + createdCount === 0) throw new Error("没有可刷新的模型参数");
            if (Object.keys(providerLimits).length > 0) workingState[rule.providerId] = providerLimits;
            else delete workingState[rule.providerId];
            return {
              updated: updatedCount,
              created: createdCount,
              keptLimits,
              removedLimits,
              nextState: workingState,
            };
          });
          saveLimitState(outcome.nextState);
          const { updated, created, keptLimits, removedLimits } = outcome;
          const extra = created > 0 ? `，补建 ${created} 条规则` : "";
          const limitNote =
            (keptLimits > 0 ? `，保留 ${keptLimits} 个压缩阈值` : "") +
            (removedLimits > 0 ? `，移除 ${removedLimits} 个失效阈值` : "");
          showToast(`🎉 已刷新 ${updated} 个模型的参数${extra}${limitNote}`);
        } else {
          const { added, noMetaCount } = await commitProviderConfig((cfg) => {
            const { rule, mcr } = prepareConfig(cfg);

            const pcfg = rule.config || (rule.config = {});
            const existingIds = getExistingModelIds(rule);
            const addedIds = ids.filter((id) => !existingIds.has(id));

            // 1. 写入模型清单（去重，保持既有顺序，新模型追加在末尾）
            pcfg.personalModelIds = appendUniqueIds(pcfg.personalModelIds, addedIds);
            pcfg.modelOrder = appendUniqueIds(pcfg.modelOrder, addedIds);

            // 2. 只为接口返回了参数的模型创建规则；无参数模型只进清单，由 ZCode 使用默认值
            const declared = new Set(
              mcr.providerModelRules
                .filter((r) => r?.providerId === rule.providerId)
                .map((r) => r.modelId)
            );
            for (const id of addedIds) {
              if (declared.has(id)) continue;
              const modelMeta = metaMap[id];
              if (!hasMeta(modelMeta)) continue;
              mcr.providerModelRules.push({
                modelId: id,
                providerId: rule.providerId,
                config: buildModelConfig(modelMeta),
              });
            }
            return {
              added: addedIds,
              noMetaCount: addedIds.filter((id) => !hasMeta(metaMap[id])).length,
            };
          });
          showToast(
            added.length > 0
              ? `🎉 成功添加 ${added.length} 个模型${
                  noMetaCount > 0 ? `（其中 ${noMetaCount} 个无参数，使用 ZCode 默认值）` : ""
                }！已自动刷新列表`
              : "ℹ️ 勾选的模型都已存在，无需重复添加"
          );
        }

        closeModal();
        setTimeout(() => triggerZCodeUIRefresh(), 120);
      } catch (err) {
        console.error("[ZCode Optimize] 保存失败:", err);
        showToast(`❌ 保存出错: ${err.message}`);
        saving = false;
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = `<span>${confirmText} (${ids.length})</span>`;
        if (toggleBtn) toggleBtn.disabled = mode === "add" && refreshableCount === 0;
        selectBtns.forEach((btn) => btn && (btn.disabled = false));
      }
    };

    document.body.appendChild(overlay);
    if (initialSearch) {
      searchInput.value = initialSearch;
      applySearch();
    }
    renderList();
    if (initialScroll) listContainer.scrollTop = initialScroll;
  }

  // 批量设置当前供应商模型的自动压缩阈值；底层按 ZCode 公式反算并改写 contextWindow
  async function openContextThresholdModal(baseUrl, apiKey) {
    if (document.querySelector(".zcode-context-modal-overlay")) return;
    const raw = await readZCodeConfigRaw();
    if (!raw?.success || !raw.data?.config) {
      throw new Error(raw?.error ? `读取配置失败: ${raw.error}` : "未能获取到 ZCode 供应商配置数据");
    }
    if (document.querySelector(".zcode-context-modal-overlay")) return;
    const cfg = raw.data;
    const limitState = reconcileLimitState(cfg);
    const providerRule = resolveProviderRule(cfg, baseUrl, apiKey, getCurrentProviderName());
    if (!providerRule) throw new Error("未找到匹配的供应商，请先保存该供应商后再调整压缩阈值");
    const providerId = providerRule.providerId || "";
    const providerName = providerRule.providerName || getCurrentProviderName() || "当前供应商";
    const providerLimits = { ...(providerId ? limitState[providerId] || {} : {}) };

    const mcr = cfg.config.modelConfigRules || {};
    const providerModelRules = Array.isArray(mcr.providerModelRules) ? mcr.providerModelRules : [];
    const ruleMap = new Map();
    for (const r of providerModelRules) {
      if (r?.providerId === providerId && typeof r?.modelId === "string") ruleMap.set(r.modelId, r);
    }
    const orderedIds = getExistingModelIds(providerRule);
    for (const id of ruleMap.keys()) orderedIds.add(id);

    const infos = new Map();
    for (const id of orderedIds) {
      const rule = ruleMap.get(id) || null;
      const config = rule?.config;
      const canAdjust =
        !!rule &&
        !!config &&
        typeof config === "object" &&
        !!config.properties &&
        typeof config.properties === "object";
      const record = providerLimits[id] || null;
      const trueWindow = normalizePositiveInt(record?.trueWindow, 0) || getRuleContextWindow(config);
      const maxOutputTokens = getRuleMaxOutputTokens(config);
      const currentWindow = getRuleContextWindow(config);
      infos.set(id, {
        id,
        canAdjust,
        readonlyReason: rule ? "缺少模型属性，不可调整" : "未配置模型规则，不可调整",
        trueWindow,
        maxOutputTokens,
        currentWindow,
        currentPolicy: computeCompactPolicy(currentWindow, maxOutputTokens),
        originalPolicy: computeCompactPolicy(trueWindow, maxOutputTokens),
        record,
      });
    }

    const adjustables = [...infos.values()].filter((info) => info.canAdjust).map((info) => info.id);
    let selected = new Set(adjustables);
    let autoSkipped = new Set();
    let restoreIds = new Set();
    let currentPreset = null;
    let saving = false;
    let errorMessage = "";

    const ratioChips = RATIO_PRESETS.map(
      (v) =>
        `<button type="button" class="zcode-context-chip" data-preset-kind="ratio" data-preset-value="${v}">${Math.round(
          v * 100
        )}%</button>`
    ).join("");
    const absoluteChips = ABSOLUTE_PRESETS.map(
      (v) =>
        `<button type="button" class="zcode-context-chip" data-preset-kind="absolute" data-preset-value="${v}">${formatTokens(
          v
        )}</button>`
    ).join("");

    const overlay = document.createElement("div");
    overlay.className = "zcode-pull-modal-overlay zcode-context-modal-overlay";
    overlay.innerHTML = `
      <div class="zcode-pull-modal zcode-context-modal">
        <div class="zcode-pull-header">
          <div class="zcode-pull-title">
            <span>📐</span>
            <span>调整压缩阈值 · ${escapeHtml(providerName)}</span>
          </div>
          <button class="zcode-pull-close" id="zcode-context-close-btn" type="button" title="关闭">✕</button>
        </div>
        <div class="zcode-pull-body">
          <div class="zcode-context-intro">选择期望的自动压缩阈值，保存时自动换算为模型上下文窗口。</div>
          <div class="zcode-context-presets">
            <div class="zcode-context-preset-group">
              <span class="zcode-context-preset-label">按真实窗口比例</span>
              <div class="zcode-context-chips">${ratioChips}</div>
            </div>
            <div class="zcode-context-preset-group">
              <span class="zcode-context-preset-label">固定阈值</span>
              <div class="zcode-context-chips">${absoluteChips}</div>
            </div>
            <div class="zcode-context-preset-group">
              <span class="zcode-context-preset-label">自定义</span>
              <div class="zcode-context-chips">
                <input type="text" class="zcode-context-custom-input" id="zcode-context-custom-input" placeholder="如 500k" />
                <button type="button" class="zcode-context-chip" id="zcode-context-custom-apply">应用</button>
              </div>
              <span class="zcode-context-custom-error" id="zcode-context-custom-error"></span>
            </div>
          </div>
          <div class="zcode-pull-toolbar">
            <input type="text" class="zcode-pull-search" id="zcode-context-search" placeholder="搜索模型名称..." />
            <div class="zcode-pull-btn-group">
              <button class="zcode-pull-mini-btn" id="zcode-context-select-all" type="button">全选</button>
              <button class="zcode-pull-mini-btn" id="zcode-context-select-none" type="button">清空</button>
            </div>
          </div>
          <div class="zcode-context-head">
            <span></span>
            <span>模型</span>
            <span>真实窗口</span>
            <span>当前阈值</span>
            <span>调整后窗口 → 阈值</span>
            <span>状态 / 操作</span>
          </div>
          <div class="zcode-pull-list zcode-context-list" id="zcode-context-list"></div>
          <div class="zcode-pull-hint" id="zcode-context-hint"></div>
        </div>
        <div class="zcode-pull-footer">
          <div class="zcode-pull-count-info" id="zcode-context-count"></div>
          <div class="zcode-pull-footer-btns">
            <button class="zcode-pull-btn-cancel" id="zcode-context-restore-all" type="button">恢复本供应商</button>
            <button class="zcode-pull-btn-cancel" id="zcode-context-cancel" type="button">取消</button>
            <button class="zcode-pull-btn-submit" id="zcode-context-confirm" type="button" disabled>
              <span>保存修改 (0)</span>
            </button>
          </div>
        </div>
      </div>
    `;

    const listEl = overlay.querySelector("#zcode-context-list");
    const searchInput = overlay.querySelector("#zcode-context-search");
    const hintEl = overlay.querySelector("#zcode-context-hint");
    const countEl = overlay.querySelector("#zcode-context-count");
    const confirmBtn = overlay.querySelector("#zcode-context-confirm");
    const restoreAllBtn = overlay.querySelector("#zcode-context-restore-all");
    const customInput = overlay.querySelector("#zcode-context-custom-input");
    const customError = overlay.querySelector("#zcode-context-custom-error");
    const customApplyBtn = overlay.querySelector("#zcode-context-custom-apply");
    const selectAllBtn = overlay.querySelector("#zcode-context-select-all");
    const selectNoneBtn = overlay.querySelector("#zcode-context-select-none");
    const cancelBtn = overlay.querySelector("#zcode-context-cancel");
    const closeBtn = overlay.querySelector("#zcode-context-close-btn");

    function planFor(info) {
      if (!info.canAdjust) return { kind: "readonly", reason: info.readonlyReason };
      const isSelected = selected.has(info.id);
      if (isSelected && restoreIds.has(info.id) && info.record) {
        return {
          kind: "restore",
          selected: true,
          changed: true,
          contextWindow: info.trueWindow,
          thresholdTokens: info.originalPolicy.thresholdTokens,
          targetThreshold: info.originalPolicy.thresholdTokens,
        };
      }
      if (!currentPreset) return { kind: "idle", selected: isSelected };
      const cap = computeTargetCap(currentPreset, info.trueWindow, info.maxOutputTokens);
      if (!cap.valid) return { kind: "invalid", selected: isSelected, reason: cap.reason };
      if (!isSelected) {
        return {
          kind: "unselected",
          selected: false,
          contextWindow: cap.contextWindow,
          thresholdTokens: cap.thresholdTokens,
          targetThreshold: cap.targetThreshold,
        };
      }
      const record = info.record;
      const sameWindow = info.currentWindow === cap.contextWindow;
      const sameRecord =
        !!record &&
        record.mode === currentPreset.mode &&
        Number(record.value) === Number(currentPreset.value) &&
        normalizePositiveInt(record.trueWindow, 0) === info.trueWindow &&
        normalizePositiveInt(record.triggerTokens ?? record.value, 0) === cap.targetThreshold;
      return {
        kind: "apply",
        selected: true,
        changed: !sameWindow || !sameRecord,
        contextWindow: cap.contextWindow,
        thresholdTokens: cap.thresholdTokens,
        targetThreshold: cap.targetThreshold,
      };
    }

    function applySearch() {
      const kw = searchInput.value.toLowerCase().trim();
      listEl.querySelectorAll(".zcode-context-row").forEach((row) => {
        const id = (row.getAttribute("data-id") || "").toLowerCase();
        row.style.display = id.includes(kw) ? "" : "none";
      });
    }

    function renderList() {
      const top = listEl.scrollTop;
      if (infos.size === 0) {
        listEl.innerHTML = `<div class="zcode-pull-empty">当前供应商还没有模型参数规则，请先自动拉取模型或刷新参数</div>`;
        return;
      }
      listEl.innerHTML = [...infos.values()]
        .map((info) => {
          const plan = planFor(info);
          const selectable = info.canAdjust && plan.kind !== "invalid";
          const checked = selected.has(info.id) && selectable;
          const limitBadge = info.record
            ? `<span class="zcode-pull-badge zcode-pull-badge-limit">${escapeHtml(limitBadgeText(info.record))}</span>`
            : "";

          let preview = `<span class="zcode-context-preview zcode-context-cell-muted">—</span>`;
          if (plan.kind === "apply" || plan.kind === "restore") {
            const muted = plan.kind === "apply" && !plan.changed;
            preview = `<span class="zcode-context-preview${muted ? "" : " zcode-context-preview-changed"}">${formatTokens(
              plan.contextWindow
            )} → ${formatTokens(plan.thresholdTokens)}</span>`;
          }

          const restoreBtn = info.record
            ? `<button type="button" class="zcode-context-restore-btn" data-action="restore" data-id="${escapeHtml(
                info.id
              )}">${restoreIds.has(info.id) && selected.has(info.id) ? "取消恢复" : "恢复"}</button>`
            : "";

          let statusText = "";
          let statusClass = "zcode-context-status";
          switch (plan.kind) {
            case "readonly":
              statusText = escapeHtml(info.readonlyReason);
              break;
            case "invalid":
              statusText = escapeHtml(plan.reason);
              statusClass += " zcode-context-status-warn";
              break;
            case "restore":
              statusText = "将恢复";
              statusClass += " zcode-context-status-ok";
              break;
            case "apply":
              statusText = plan.changed ? "将调整" : "无变化";
              if (plan.changed) statusClass += " zcode-context-status-ok";
              break;
            case "unselected":
              statusText = "未勾选";
              break;
          }
          const status = `<span class="${statusClass}">${statusText}${
            plan.kind === "readonly" ? "" : restoreBtn
          }</span>`;

          const rowDisabled = !info.canAdjust || plan.kind === "invalid";
          return `
            <div class="zcode-context-row${rowDisabled ? " zcode-context-row-disabled" : ""}" data-id="${escapeHtml(
              info.id
            )}">
              <input type="checkbox" ${checked ? "checked" : ""} ${rowDisabled ? "disabled" : ""} />
              <div class="zcode-context-model">
                <span class="zcode-context-model-name" title="${escapeHtml(info.id)}">${escapeHtml(info.id)}</span>
                ${limitBadge ? `<span class="zcode-context-badges">${limitBadge}</span>` : ""}
              </div>
              <span class="zcode-context-cell">${formatTokens(info.trueWindow)}</span>
              <span class="zcode-context-cell">${formatTokens(info.currentPolicy.thresholdTokens)}</span>
              ${preview}
              ${status}
            </div>
          `;
        })
        .join("");
      applySearch();
      listEl.scrollTop = top;
    }

    function updateChrome() {
      const presetsEnabled = adjustables.length > 0 && !saving;
      overlay.querySelectorAll(".zcode-context-chip[data-preset-kind]").forEach((chip) => {
        const kind = chip.getAttribute("data-preset-kind");
        const value = Number(chip.getAttribute("data-preset-value"));
        const active = !!currentPreset && currentPreset.mode === kind && Number(currentPreset.value) === value;
        chip.classList.toggle("active", active);
        chip.disabled = !presetsEnabled;
      });
      customApplyBtn.disabled = !presetsEnabled;
      customInput.disabled = !presetsEnabled;
      selectAllBtn.disabled = !presetsEnabled;
      selectNoneBtn.disabled = !presetsEnabled;

      let saveItems = 0;
      let adjustedCount = 0;
      let restoredCount = 0;
      let skippedCount = 0;
      let hasRestorable = false;
      for (const info of infos.values()) {
        if (info.canAdjust && info.record) hasRestorable = true;
        const plan = planFor(info);
        if (plan.kind === "invalid" && autoSkipped.has(info.id)) skippedCount++;
        if (!selected.has(info.id) || !info.canAdjust) continue;
        if (plan.kind === "restore" && plan.changed) {
          saveItems++;
          restoredCount++;
        } else if (plan.kind === "apply" && plan.changed) {
          saveItems++;
          adjustedCount++;
        }
      }

      if (adjustables.length === 0) {
        countEl.textContent = "没有可调整的模型";
      } else {
        const parts = [];
        if (adjustedCount > 0) parts.push(`将调整 ${adjustedCount} 个模型`);
        if (restoredCount > 0) parts.push(`恢复 ${restoredCount} 个`);
        if (skippedCount > 0) parts.push(`跳过 ${skippedCount} 个`);
        countEl.textContent = parts.length ? parts.join(" · ") : "选择目标阈值";
      }
      confirmBtn.disabled = saving || saveItems === 0;
      confirmBtn.innerHTML = saving
        ? `<span>⏳ 正在保存...</span>`
        : `<span>保存修改 (${saveItems})</span>`;
      restoreAllBtn.disabled = saving || !hasRestorable;
      cancelBtn.disabled = saving;
      closeBtn.disabled = saving;

      let hintText = errorMessage;
      if (!hintText && skippedCount > 0) {
        hintText = `⚠️ 已跳过 ${skippedCount} 个模型：目标阈值不低于原阈值或超过原窗口`;
      }
      hintEl.style.display = hintText ? "block" : "none";
      hintEl.textContent = hintText || "";
    }

    function renderAll() {
      renderList();
      updateChrome();
    }

    function setPreset(preset, toggleIfSame) {
      if (saving) return;
      const wasAuto = autoSkipped;
      autoSkipped = new Set();
      for (const id of wasAuto) {
        if (infos.get(id)?.canAdjust) selected.add(id);
      }
      restoreIds.clear();
      const same = !!currentPreset && presetKey(currentPreset) === presetKey(preset);
      currentPreset = toggleIfSame && same ? null : preset;
      errorMessage = "";
      customError.textContent = "";
      if (currentPreset) {
        for (const id of [...selected]) {
          const info = infos.get(id);
          if (!info?.canAdjust) {
            selected.delete(id);
            continue;
          }
          const cap = computeTargetCap(currentPreset, info.trueWindow, info.maxOutputTokens);
          if (!cap.valid) {
            selected.delete(id);
            autoSkipped.add(id);
          }
        }
      }
      renderAll();
    }

    overlay.querySelectorAll(".zcode-context-chip[data-preset-kind]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const kind = chip.getAttribute("data-preset-kind");
        const value = Number(chip.getAttribute("data-preset-value"));
        setPreset(kind === "ratio" ? ratioPreset(value) : absolutePreset(value), true);
      });
    });

    const applyCustomInput = () => {
      if (saving) return;
      const tokens = parseThresholdInput(customInput.value);
      if (!tokens) {
        customError.textContent = `请输入不少于 ${formatTokens(MIN_COMPACT_THRESHOLD)} 的阈值，如 500k`;
        return;
      }
      setPreset(absolutePreset(tokens), false);
    };
    customApplyBtn.addEventListener("click", applyCustomInput);
    customInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyCustomInput();
      }
    });

    selectAllBtn.addEventListener("click", () => {
      if (saving) return;
      selected = new Set();
      autoSkipped = new Set();
      for (const info of infos.values()) {
        if (!info.canAdjust) continue;
        if (currentPreset && !restoreIds.has(info.id)) {
          const cap = computeTargetCap(currentPreset, info.trueWindow, info.maxOutputTokens);
          if (!cap.valid) {
            autoSkipped.add(info.id);
            continue;
          }
        }
        selected.add(info.id);
      }
      errorMessage = "";
      renderAll();
    });

    selectNoneBtn.addEventListener("click", () => {
      if (saving) return;
      selected.clear();
      restoreIds.clear();
      autoSkipped.clear();
      errorMessage = "";
      renderAll();
    });

    listEl.addEventListener("click", (e) => {
      if (saving) return;
      const restoreBtn = e.target.closest("[data-action='restore']");
      if (restoreBtn) {
        e.preventDefault();
        e.stopPropagation();
        const id = restoreBtn.getAttribute("data-id");
        const info = infos.get(id);
        if (!info?.record) return;
        if (restoreIds.has(id)) {
          restoreIds.delete(id);
          if (currentPreset) {
            const cap = computeTargetCap(currentPreset, info.trueWindow, info.maxOutputTokens);
            if (!cap.valid) {
              selected.delete(id);
              autoSkipped.add(id);
            }
          }
        } else {
          restoreIds.add(id);
          selected.add(id);
          autoSkipped.delete(id);
        }
        errorMessage = "";
        renderAll();
        return;
      }
      const row = e.target.closest(".zcode-context-row");
      if (!row) return;
      const id = row.getAttribute("data-id");
      const info = infos.get(id);
      if (!info?.canAdjust) return;
      const plan = planFor(info);
      if (plan.kind === "invalid") return;
      if (selected.has(id)) {
        selected.delete(id);
        restoreIds.delete(id);
      } else {
        selected.add(id);
        autoSkipped.delete(id);
      }
      errorMessage = "";
      renderAll();
    });

    searchInput.addEventListener("input", applySearch);

    restoreAllBtn.addEventListener("click", () => {
      if (saving) return;
      const withLimits = [...infos.values()]
        .filter((info) => info.canAdjust && info.record)
        .map((info) => info.id);
      if (withLimits.length === 0) return;
      currentPreset = null;
      autoSkipped = new Set();
      restoreIds = new Set(withLimits);
      selected = new Set(withLimits);
      customError.textContent = "";
      errorMessage = "";
      renderAll();
    });

    function closeModal(force = false) {
      if (saving && !force) return;
      document.removeEventListener("keydown", onKeydown);
      overlay.remove();
    }
    const onKeydown = (e) => {
      if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", onKeydown);
    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) closeModal();
    });
    closeBtn.addEventListener("click", () => closeModal());
    cancelBtn.addEventListener("click", () => closeModal());

    confirmBtn.addEventListener("click", async () => {
      if (saving) return;
      const items = [];
      for (const info of infos.values()) {
        if (!info.canAdjust || !selected.has(info.id)) continue;
        const plan = planFor(info);
        if (plan.kind === "restore") {
          items.push({ id: info.id, action: "restore", trueWindow: info.trueWindow });
        } else if (plan.kind === "apply" && plan.changed && currentPreset) {
          items.push({
            id: info.id,
            action: "apply",
            trueWindow: info.trueWindow,
            preset: { mode: currentPreset.mode, value: currentPreset.value },
            contextWindow: plan.contextWindow,
            targetThreshold: plan.targetThreshold,
          });
        }
      }
      if (items.length === 0) return;
      const skippedAtSave = autoSkipped.size;
      saving = true;
      errorMessage = "";
      renderAll();
      try {
        const outcome = await commitProviderConfig((commitCfg) => {
          const rule = getProviderRules(commitCfg).find((r) => r?.providerId === providerId);
          if (!rule) throw new Error("当前供应商已不存在，请关闭后重试");
          const commitMcr = commitCfg.config.modelConfigRules || (commitCfg.config.modelConfigRules = {});
          if (!Array.isArray(commitMcr.providerModelRules)) commitMcr.providerModelRules = [];
          const { state: workingState } = pruneLimitState(commitCfg, loadLimitState());
          const providerRecord = { ...(workingState[providerId] || {}) };
          let adjustedCount = 0;
          let restoredCount = 0;
          for (const item of items) {
            const target = commitMcr.providerModelRules.find(
              (r) => r?.providerId === providerId && r.modelId === item.id
            );
            if (!target || !target.config || typeof target.config !== "object") {
              throw new Error(`模型 ${item.id} 的规则已不存在，请关闭后重试`);
            }
            const properties = { ...(target.config.properties || {}) };
            if (item.action === "restore") {
              properties.contextWindow = item.trueWindow;
              target.config.properties = properties;
              delete providerRecord[item.id];
              restoredCount++;
            } else {
              properties.contextWindow = item.contextWindow;
              target.config.properties = properties;
              providerRecord[item.id] = {
                trueWindow: item.trueWindow,
                mode: item.preset.mode,
                value: item.preset.value,
                triggerTokens: item.targetThreshold,
              };
              adjustedCount++;
            }
          }
          if (Object.keys(providerRecord).length > 0) workingState[providerId] = providerRecord;
          else delete workingState[providerId];
          return { adjustedCount, restoredCount, nextState: workingState };
        });
        saveLimitState(outcome.nextState);
        saving = false;
        closeModal(true);
        const parts = [];
        if (outcome.adjustedCount > 0) parts.push(`调整 ${outcome.adjustedCount} 个模型的压缩阈值`);
        if (outcome.restoredCount > 0) parts.push(`恢复 ${outcome.restoredCount} 个模型的真实窗口`);
        const skipNote = skippedAtSave > 0 ? `，跳过 ${skippedAtSave} 个` : "";
        showToast(`🎉 已${parts.join("，")}${skipNote}`);
        setTimeout(() => triggerZCodeUIRefresh(), 120);
      } catch (err) {
        console.error("[ZCode Optimize] 保存压缩阈值失败:", err);
        saving = false;
        errorMessage = `❌ 保存失败: ${err.message}`;
        renderAll();
      }
    });

    document.body.appendChild(overlay);
    renderAll();
  }

  // 尺寸与圆角向官方「添加模型」按钮对齐，各版本都能自动贴合
  function syncButtonMetrics(pullBtn, addModelBtn) {
    try {
      const cs = getComputedStyle(addModelBtn);
      pullBtn.style.height = cs.height;
      pullBtn.style.padding = cs.padding;
      pullBtn.style.borderRadius = cs.borderRadius;
      pullBtn.style.fontSize = cs.fontSize;
      pullBtn.style.fontWeight = cs.fontWeight;
    } catch {
      /* 忽略：样式同步失败时退回 CSS 默认值 */
    }
  }

  // 主页面没有原生按钮或不在自定义供应商表单；文字兜底只在 Base URL 输入框可见时运行，最多每 5 秒一次。
  let lastFallbackScanAt = -Infinity;
  const FALLBACK_SCAN_MS = 5000;

  // 官方该行是 space-between，按钮会被顶到两端；用自动外边距把三个按钮收拢到右侧
  function styleButtonRow(parent, addModelBtn) {
    parent.style.display = "flex";
    parent.style.alignItems = "center";
    parent.style.gap = "8px";
    parent.style.flexWrap = "wrap";
    addModelBtn.style.marginLeft = "auto";
  }

  // 注入与官方「添加模型」并排的按钮；只挂到自定义供应商卡片，智谱 / 内置账号页不注入。
  function checkAndInject() {
    let addModelBtn = document.querySelector(NATIVE_ADD_MODEL_SELECTOR);

    // 已注入且还在文档里：只同步样式和顺序，不再找原生按钮；React 重挂后按钮会断开，自然落到下面重建。
    const injectedPull = document.getElementById("zcode-auto-pull-models-btn");
    const injectedContext = document.getElementById("zcode-context-limit-btn");
    if (
      injectedPull?.isConnected &&
      injectedContext?.isConnected &&
      addModelBtn &&
      addModelBtn.parentElement === injectedPull.parentElement &&
      injectedPull.parentElement === injectedContext.parentElement &&
      findFormScope(addModelBtn)
    ) {
      styleButtonRow(addModelBtn.parentElement, addModelBtn);
      syncButtonMetrics(injectedContext, addModelBtn);
      syncButtonMetrics(injectedPull, addModelBtn);
      if (
        addModelBtn.nextElementSibling !== injectedContext ||
        injectedContext.nextElementSibling !== injectedPull
      ) {
        addModelBtn.after(injectedContext, injectedPull);
      }
      return;
    }
    injectedContext?.remove();
    injectedPull?.remove();

    if (!addModelBtn) {
      // 主页面没有供应商表单：不做全量扫描。
      if (!document.querySelector(SETTINGS_FORM_SELECTOR)) return;
      const now = performance.now();
      if (now - lastFallbackScanAt < FALLBACK_SCAN_MS) return;
      lastFallbackScanAt = now;
      const btns = Array.from(document.querySelectorAll("button"));
      addModelBtn = btns.find(
        (b) =>
          b.textContent.includes("添加模型") &&
          b.getAttribute("id") !== "zcode-auto-pull-models-btn" &&
          b.getAttribute("id") !== "zcode-context-limit-btn"
      );
    }

    if (!addModelBtn || !findFormScope(addModelBtn)) return;

    const parent = addModelBtn.parentElement;
    if (!parent) return;

    styleButtonRow(parent, addModelBtn);

    // 顺序固定为：[+ 添加模型] [📐 压缩阈值] [⚡️ 自动拉取模型]
    parent
      .querySelectorAll("#zcode-auto-pull-models-btn, #zcode-context-limit-btn")
      .forEach((btn) => btn.remove());

    const contextBtn = document.createElement("button");
    contextBtn.id = "zcode-context-limit-btn";
    contextBtn.type = "button";
    contextBtn.setAttribute("title", "调整自动压缩阈值（实际会换算并修改模型上下文窗口）");
    syncButtonMetrics(contextBtn, addModelBtn);
    contextBtn.innerHTML = `<span>📐</span><span>压缩阈值</span>`;
    contextBtn.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const scope = findFormScope(contextBtn);
      if (!scope) {
        showToast("⚠️ 仅自定义供应商支持调整压缩阈值");
        return;
      }
      try {
        const { baseUrl, apiKey } = await resolveCredentials(scope);
        if (!baseUrl) {
          showToast("⚠️ 请先在上方填写 Base URL");
          return;
        }
        await openContextThresholdModal(baseUrl, apiKey);
      } catch (err) {
        console.error("[ZCode Optimize] 打开压缩阈值弹窗失败:", err);
        showToast(`❌ ${err.message || "打开压缩阈值弹窗失败"}`);
      }
    };

    const pullBtn = document.createElement("button");
    pullBtn.id = "zcode-auto-pull-models-btn";
    pullBtn.type = "button";
    pullBtn.setAttribute("title", "根据当前 Base URL 和 API Key 自动拉取所有可用模型");
    syncButtonMetrics(pullBtn, addModelBtn);

    pullBtn.innerHTML = `
      <svg class="zcode-pull-bolt-icon" viewBox="0 0 24 24">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
      </svg>
      <span>自动拉取模型</span>
    `;

    pullBtn.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const scope = findFormScope(pullBtn);
      if (!scope) {
        showToast("⚠️ 仅自定义供应商支持自动拉取模型");
        return;
      }
      const { baseUrl, apiKey, storedApiKey } = await resolveCredentials(scope);

      if (!baseUrl) {
        showToast("⚠️ 请先在上方填写 Base URL");
        return;
      }

      pullBtn.classList.add("loading");
      pullBtn.innerHTML = `
        <svg class="zcode-spin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width: 14px; height: 14px;">
          <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
          <path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"></path>
        </svg>
        <span>正在拉取模型...</span>
      `;

      try {
        let result = null;
        const api = getZCodeApi();
        if (api?.fetchModelsFromUrl) {
          result = await api.fetchModelsFromUrl(baseUrl, apiKey);
          if (!result?.success && storedApiKey && storedApiKey !== apiKey) {
            console.log("[ZCode Optimize] 首次拉取失败，改用配置中已保存的 Key 重试");
            result = await api.fetchModelsFromUrl(baseUrl, storedApiKey);
          }
        } else {
          try {
            const cleanUrl = baseUrl.replace(/\/+$/, "");
            const candidates = [
              cleanUrl.endsWith("/v1") ? `${cleanUrl}/models` : `${cleanUrl}/v1/models`,
              `${cleanUrl}/models`,
            ];
            const stripped = cleanUrl.replace(/\/(?:anthropic|chat\/completions|messages)$/, "");
            if (stripped !== cleanUrl) {
              if (stripped.endsWith("/v1")) {
                candidates.push(`${stripped}/models`);
                candidates.push(stripped.replace(/\/v1$/, "") + "/models");
              } else {
                candidates.push(`${stripped}/v1/models`);
                candidates.push(`${stripped}/models`);
              }
            }
            const dedupedCandidates = [...new Set(candidates)];

            for (const u of dedupedCandidates) {
              try {
                const headers = { Accept: "application/json" };
                if (apiKey) {
                  headers["Authorization"] = `Bearer ${apiKey}`;
                  headers["x-api-key"] = apiKey;
                }
                const res = await fetch(u, { headers });
                if (res.ok) {
                  const data = await res.json();
                  const list = (data.data || data.models || data)
                    .map((m) => (typeof m === "string" ? m : m.id || m.name))
                    .filter((id) => typeof id === "string" && id.trim());
                  result = { success: true, models: [...new Set(list)] };
                  break;
                }
              } catch {}
            }
          } catch (fetchErr) {
            result = { success: false, error: fetchErr.message };
          }
        }

        if (result?.success && result.models?.length > 0) {
          await openModelSelectModal(result.models, baseUrl, apiKey, result.meta);
        } else {
          showToast(`❌ 拉取失败: ${result?.error || "未获取到模型，请检查地址和 Key"}`);
        }
      } catch (err) {
        showToast(`❌ 请求异常: ${err.message}`);
      } finally {
        pullBtn.classList.remove("loading");
        pullBtn.innerHTML = `
          <svg class="zcode-pull-bolt-icon" viewBox="0 0 24 24">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
          </svg>
          <span>自动拉取模型</span>
        `;
      }
    };

    addModelBtn.after(contextBtn, pullBtn);
  }

  // 长会话流式输出时 DOM 持续变更；每次变更同步扫按钮会放大开销。
  // 300ms 合并一次：窗口内重复变更只留一个定时器，流式期间仍会周期扫描；
  // 启动时在 observer 之后先同步扫一次，保证按钮尽快出现。
  let injectTimer = null;
  const scheduleInject = () => {
    if (injectTimer) return;
    injectTimer = setTimeout(() => {
      injectTimer = null;
      checkAndInject();
    }, 300);
  };

  const observer = new MutationObserver(scheduleInject);
  observer.observe(document.body, { childList: true, subtree: true });
  checkAndInject();
})();
