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

      /* 暗黑模式：与官方「添加模型」同族的次级按钮 */
      --zpull-trigger-bg: rgba(255, 255, 255, 0.08);
      --zpull-trigger-fg: #ededed;
      --zpull-trigger-border: transparent;
      --zpull-trigger-hover-bg: rgba(255, 255, 255, 0.14);
      --zpull-trigger-icon: #60a5fa;
    }

    /* 与官方按钮同族的次级按钮样式（尺寸在注入时向官方按钮同步） */
    #zcode-auto-pull-models-btn {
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
    #zcode-auto-pull-models-btn:hover {
      background: var(--zpull-trigger-hover-bg);
    }
    #zcode-auto-pull-models-btn:active {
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
        if (b.id === "zcode-auto-pull-models-btn") continue;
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
          const locked = !isSelectable(info);
          const safeId = escapeHtml(id);
          return `
              <div class="zcode-pull-item${locked ? " zcode-pull-item-disabled" : ""}" data-id="${safeId}">
                <input type="checkbox" ${locked ? "disabled" : ""} data-id="${safeId}" />
                <span class="zcode-pull-item-name">${safeId}</span>
                <span class="zcode-pull-badge ${badge.cls}">${badge.text}</span>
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
          const { updated, created } = await commitProviderConfig((cfg) => {
            const { rule, mcr } = prepareConfig(cfg);

            let updatedCount = 0;
            let createdCount = 0;
            for (const id of ids) {
              const modelMeta = metaMap[id];
              if (!hasMeta(modelMeta)) continue;
              const target = mcr.providerModelRules.find(
                (r) => r?.providerId === rule.providerId && r.modelId === id
              );
              if (target) {
                target.config = buildModelConfig(modelMeta, target.config || {});
                updatedCount++;
              } else {
                mcr.providerModelRules.push({
                  modelId: id,
                  providerId: rule.providerId,
                  config: buildModelConfig(modelMeta, null),
                });
                createdCount++;
              }
            }
            if (updatedCount + createdCount === 0) throw new Error("没有可刷新的模型参数");
            return { updated: updatedCount, created: createdCount };
          });
          const extra = created > 0 ? `，补建 ${created} 条规则` : "";
          showToast(`🎉 已刷新 ${updated} 个模型的参数${extra}`);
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

  // 官方该行是 space-between，按钮会被顶到两端；用自动外边距把两个按钮收拢到右侧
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

    // 已注入且还在文档里：只同步样式，不再找原生按钮；React 重挂后按钮会断开，自然落到下面重建。
    const injected = document.getElementById("zcode-auto-pull-models-btn");
    if (injected && injected.isConnected) {
      if (
        addModelBtn &&
        addModelBtn.parentElement === injected.parentElement &&
        findFormScope(addModelBtn)
      ) {
        styleButtonRow(addModelBtn.parentElement, addModelBtn);
        syncButtonMetrics(injected, addModelBtn);
        return;
      }
      injected.remove();
    }

    if (!addModelBtn) {
      // 主页面没有供应商表单：不做全量扫描。
      if (!document.querySelector(SETTINGS_FORM_SELECTOR)) return;
      const now = performance.now();
      if (now - lastFallbackScanAt < FALLBACK_SCAN_MS) return;
      lastFallbackScanAt = now;
      const btns = Array.from(document.querySelectorAll("button"));
      addModelBtn = btns.find(
        (b) => b.textContent.includes("添加模型") && b.getAttribute("id") !== "zcode-auto-pull-models-btn"
      );
    }

    if (!addModelBtn || !findFormScope(addModelBtn)) return;

    const parent = addModelBtn.parentElement;
    if (!parent) return;

    styleButtonRow(parent, addModelBtn);

    const existing = parent.querySelector("#zcode-auto-pull-models-btn");
    if (existing) {
      syncButtonMetrics(existing, addModelBtn);
      return;
    }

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

    addModelBtn.after(pullBtn);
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
