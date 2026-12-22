#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ZCode 界面注入与还原（Windows）

- 在 main 进程注入 provider_config 读写、模型拉取与记忆白名单 IPC
- 在 preload 进程扩展 window.zcode API
- 在 renderer 进程注入「⚡️ 自动拉取模型」按钮、压缩阈值弹窗、记忆白名单卡片与长会话卡顿缓解核心
- 在 Agent 运行时 zcode.cjs 注入按工作区白名单控制记忆的补丁
- 注入前完整备份 app.asar / app.asar.unpacked / zcode.cjs，随时可一键还原

用法：
  python inject_tool.py             # 注入
  python inject_tool.py --restore   # 还原
"""

import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

IS_WINDOWS = os.name == "nt"
INJECTION_MARKER = "zcode-model-puller.js"
IPC_READ = "zcode:puller:read-provider-config"
IPC_WRITE = "zcode:puller:write-provider-config"
IPC_FETCH = "zcode:puller:fetch-models-from-url"
IPC_MEMORY_GET = "zcode:memory:get-whitelist"
IPC_MEMORY_SET = "zcode:memory:set-whitelist"

# 注入到 Agent 运行时 zcode.cjs 的标记
ZCODE_RUNTIME_MARKER = "/*zcode-memory-whitelist-runtime*/"

# Windows 版 app.asar 里必须保持解包的文件：.node 原生模块、.dll、.exe（node-pty 等）。
# asar CLI 重复传 --unpack 只会保留最后一个，所以必须合并成一个 glob。
UNPACK_GLOB = "**/{*.node,*.dll,*.exe}"

SCRIPT_DIR = Path(__file__).resolve().parent
PULLER_JS_FILE = SCRIPT_DIR / "zcode-model-puller.js"
CORE_JS_FILE = SCRIPT_DIR / "zcode-optimize-core.js"
MEMORY_JS_FILE = SCRIPT_DIR / "zcode-memory-whitelist.js"

# (源文件, asar 内 renderer 文件名, 说明)
RENDERER_ASSETS = (
    (PULLER_JS_FILE, "zcode-model-puller.js", "模型拉取按钮"),
    (CORE_JS_FILE, "zcode-optimize-core.js", "卡顿缓解核心"),
    (MEMORY_JS_FILE, "zcode-memory-whitelist.js", "记忆白名单"),
)
# 经典脚本先执行，module 延后，两者互不依赖。
SCRIPT_TAGS = (
    '<script src="./zcode-optimize-core.js"></script>',
    '<script type="module" src="./zcode-model-puller.js"></script>',
    '<script type="module" src="./zcode-memory-whitelist.js"></script>',
)

TMP_DIR = Path(tempfile.gettempdir()) / "zcode_model_puller"
WORK_DIR = TMP_DIR / "extract"
TEMP_ASAR = TMP_DIR / "app.repacked.asar"


def find_app_dir(environ=None):
    """定位包含 resources/app.asar 的 ZCode 安装目录。"""
    env = os.environ if environ is None else environ
    candidates = []
    override = env.get("ZCODE_APP")
    if override:
        candidates.append(Path(override))
    for base in (env.get("LOCALAPPDATA"), env.get("ProgramFiles"), env.get("ProgramFiles(x86)")):
        if not base:
            continue
        for sub in ("Programs/Zcode", "Programs/ZCode", "Zcode", "ZCode"):
            candidates.append(Path(base) / sub)
    for candidate in candidates:
        if (candidate / "resources" / "app.asar").is_file():
            return candidate
    return None


APP_DIR = find_app_dir()
RESOURCES_DIR = APP_DIR / "resources" if APP_DIR else None
ASAR_FILE = RESOURCES_DIR / "app.asar" if RESOURCES_DIR else None
UNPACKED_DIR = RESOURCES_DIR / "app.asar.unpacked" if RESOURCES_DIR else None
ZCODE_CJS_FILE = RESOURCES_DIR / "glm" / "zcode.cjs" if RESOURCES_DIR else None

# 备份放在工具目录下的 .backup，不写进 ZCode 安装目录
BACKUP_DIR = SCRIPT_DIR / ".backup"
ASAR_BAK_FILE = BACKUP_DIR / "app.asar.original.bak"
UNPACKED_BAK_DIR = BACKUP_DIR / "app.asar.unpacked.original.bak"
ZCODE_CJS_BAK_FILE = BACKUP_DIR / "zcode.cjs.original.bak"


def run(cmd):
    res = subprocess.run(cmd, capture_output=True, text=True,
                         encoding="utf-8", errors="replace")
    if res.returncode != 0:
        print(f"❌ 命令执行失败: {' '.join(str(c) for c in cmd)}")
        print((res.stderr or res.stdout).strip()[:1500])
    return res


def check_prerequisites():
    if not APP_DIR:
        print("❌ 未找到 ZCode 安装目录；可用环境变量 ZCODE_APP 指定")
        return False
    if not ASAR_FILE.is_file():
        print(f"❌ 找不到 ZCode 核心资源: {ASAR_FILE}")
        return False
    if not PULLER_JS_FILE.is_file():
        print(f"❌ 找不到注入脚本: {PULLER_JS_FILE}")
        return False
    if not CORE_JS_FILE.is_file():
        print(f"❌ 找不到卡顿缓解脚本: {CORE_JS_FILE}")
        return False
    if not MEMORY_JS_FILE.is_file():
        print(f"❌ 找不到记忆白名单脚本: {MEMORY_JS_FILE}")
        return False
    if not ZCODE_CJS_FILE or not ZCODE_CJS_FILE.is_file():
        print(f"❌ 找不到 ZCode Agent 运行时: {ZCODE_CJS_FILE}")
        return False
    for exe in ("node", "npx"):
        if not shutil.which(exe):
            print(f"❌ 未找到 {exe}，请先安装 Node.js 并确保在 PATH 中")
            return False
    return True


def zcode_running():
    if not IS_WINDOWS:
        return False
    try:
        out = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq ZCode.exe", "/NH"],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15,
        ).stdout
    except Exception:
        return False
    return "zcode.exe" in out.lower()


# --------------------------------------------------------------------------
# asar 读写：兼容「头部直接是 JSON」与「头部是 Pickle 包装」两种布局
# --------------------------------------------------------------------------

def _parse_header(fh):
    """返回 (header dict, 内容区起始偏移)。"""
    prefix = fh.read(8)
    if len(prefix) < 8:
        raise ValueError("asar 头部不完整")
    header_len = struct.unpack("<I", prefix[4:8])[0]
    if not 0 < header_len < 64 * 1024 * 1024:
        raise ValueError("asar 头部长度异常")
    block = fh.read(header_len)
    if len(block) != header_len:
        raise ValueError("asar 头部读取不完整")

    if block.lstrip()[:1] == b"{":
        raw = block
    else:
        json_len = struct.unpack("<I", block[4:8])[0]
        if not 0 < json_len <= len(block) - 8:
            raise ValueError("asar 头部 JSON 长度异常")
        raw = block[8:8 + json_len]
    # 头部 JSON 后可能有 4 字节对齐填充，raw_decode 可忽略尾部内容
    return json.JSONDecoder().raw_decode(raw.decode("utf-8"))[0], 8 + header_len


def read_asar_header(asar_path):
    with open(asar_path, "rb") as fh:
        return _parse_header(fh)


def collect_asar_files(header):
    """把 asar 头部展开成 {相对路径: 条目} 的扁平字典。"""

    def walk(node, prefix=""):
        for name, entry in node.items():
            path = f"{prefix}/{name}" if prefix else name
            if "files" in entry:
                yield from walk(entry["files"], path)
            else:
                yield path, entry

    return dict(walk(header.get("files", {})))


def read_file_from_asar(asar_path, rel_path):
    """从 asar 二进制中直接读取单个文件。"""
    try:
        with open(asar_path, "rb") as fh:
            header, base = _parse_header(fh)
            parts = rel_path.strip("/").split("/")
            cur = header.get("files", {})
            for idx, part in enumerate(parts):
                if part not in cur:
                    return ""
                if idx == len(parts) - 1:
                    entry = cur[part]
                    if "offset" not in entry or "size" not in entry:
                        return ""
                    fh.seek(base + int(entry["offset"]))
                    return fh.read(int(entry["size"])).decode("utf-8", "replace")
                cur = cur[part].get("files", {})
    except Exception:
        return ""
    return ""


def asar_has_marker(asar_path):
    try:
        header, _ = read_asar_header(asar_path)
        return any(INJECTION_MARKER in path for path in collect_asar_files(header))
    except Exception:
        return False


# --------------------------------------------------------------------------
# 备份与还原
# --------------------------------------------------------------------------

def backup_unpacked():
    if not UNPACKED_DIR.is_dir():
        return
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    if UNPACKED_BAK_DIR.exists():
        shutil.rmtree(UNPACKED_BAK_DIR)
    shutil.copytree(UNPACKED_DIR, UNPACKED_BAK_DIR)


def backup_asar():
    injected = asar_has_marker(ASAR_FILE)
    try:
        if not ASAR_BAK_FILE.exists():
            if injected:
                print("❌ 当前 app.asar 已被注入，但找不到原版备份。")
                print(f"   备份目录: {BACKUP_DIR}")
                print("   请先重装或修复 ZCode，再重新注入。")
                return False
            print("📦 正在创建原版备份（首次执行）...")
            BACKUP_DIR.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ASAR_FILE, ASAR_BAK_FILE)
            backup_unpacked()
            print(f"  ✅ 备份已保存: {ASAR_BAK_FILE}")
            return True

        if injected:
            if asar_has_marker(ASAR_BAK_FILE):
                print("❌ 原版备份无效（备份本身已被注入），请重装或修复 ZCode。")
                return False
            if not UNPACKED_BAK_DIR.exists():
                print("  ⚠️ 缺少 app.asar.unpacked 备份，还原时只会恢复 app.asar")
            print(f"  ℹ️ 使用已有备份: {ASAR_BAK_FILE}")
            return True

        # 当前是官方原版：大小与备份不同说明 ZCode 升级过，刷新备份
        if ASAR_FILE.stat().st_size != ASAR_BAK_FILE.stat().st_size:
            print("📦 检测到 ZCode 已升级，正在刷新原版备份...")
            shutil.copy2(ASAR_FILE, ASAR_BAK_FILE)
            backup_unpacked()
        else:
            if UNPACKED_DIR.is_dir() and not UNPACKED_BAK_DIR.exists():
                backup_unpacked()
            print(f"  ℹ️ 使用已有备份: {ASAR_BAK_FILE}")
        return True
    except OSError as exc:
        print(f"❌ 备份失败（可能需要管理员权限）: {exc}")
        return False


def zcode_cjs_patched():
    if not ZCODE_CJS_FILE or not ZCODE_CJS_FILE.is_file():
        return False
    try:
        return ZCODE_RUNTIME_MARKER in ZCODE_CJS_FILE.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False


def backup_zcode_cjs():
    """单独备份 Agent 运行时；升级时以未注入文件刷新备份。"""
    if not ZCODE_CJS_FILE or not ZCODE_CJS_FILE.is_file():
        print(f"❌ 找不到 ZCode Agent 运行时: {ZCODE_CJS_FILE}")
        return False
    try:
        patched = zcode_cjs_patched()
        if not ZCODE_CJS_BAK_FILE.exists():
            if patched:
                print("❌ 当前 zcode.cjs 已被注入，但找不到原版备份。")
                print(f"   备份目录: {BACKUP_DIR}")
                print("   请先重装或修复 ZCode，再重新注入。")
                return False
            BACKUP_DIR.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ZCODE_CJS_FILE, ZCODE_CJS_BAK_FILE)
            print(f"  ✅ Agent 运行时备份已保存: {ZCODE_CJS_BAK_FILE}")
            return True

        if patched:
            if ZCODE_RUNTIME_MARKER in ZCODE_CJS_BAK_FILE.read_text(encoding="utf-8", errors="replace"):
                print("❌ Agent 运行时备份无效（备份本身已被注入），请重装或修复 ZCode。")
                return False
            print(f"  ℹ️ 使用已有 Agent 运行时备份: {ZCODE_CJS_BAK_FILE}")
            return True

        # 当前是官方原版：大小变化说明 ZCode 升级过，刷新备份
        if ZCODE_CJS_FILE.stat().st_size != ZCODE_CJS_BAK_FILE.stat().st_size:
            print("📦 检测到 Agent 运行时已更新，正在刷新原版备份...")
            shutil.copy2(ZCODE_CJS_FILE, ZCODE_CJS_BAK_FILE)
        else:
            print(f"  ℹ️ 使用已有 Agent 运行时备份: {ZCODE_CJS_BAK_FILE}")
        return True
    except OSError as exc:
        print(f"❌ Agent 运行时备份失败（可能需要管理员权限）: {exc}")
        return False


def _copy_atomic(src, dst):
    tmp = dst.with_name(dst.name + ".puller.tmp")
    shutil.copy2(src, tmp)
    os.replace(tmp, dst)


def _replace_file(src, dst):
    """优先同盘原子替换；跨盘时先复制到目标目录再替换。"""
    try:
        os.replace(src, dst)
        return
    except OSError:
        pass
    tmp = dst.with_name(dst.name + ".puller.tmp")
    shutil.copy2(src, tmp)
    os.replace(tmp, dst)


def restore_asar():
    if not APP_DIR:
        print("❌ 未找到 ZCode 安装目录；可用环境变量 ZCODE_APP 指定")
        return False
    if not ASAR_BAK_FILE.exists():
        print(f"❌ 找不到原版备份: {ASAR_BAK_FILE}")
        return False
    if not ASAR_FILE.is_file():
        print(f"❌ 找不到当前 app.asar: {ASAR_FILE}")
        return False
    if zcode_running():
        print("❌ ZCode 正在运行，请完全退出后再还原")
        return False
    if not asar_has_marker(ASAR_FILE) and ASAR_FILE.stat().st_size != ASAR_BAK_FILE.stat().st_size:
        print("❌ 当前 app.asar 与备份不一致（可能 ZCode 已升级）。")
        print("   请先重装或修复 ZCode，避免还原成旧版本。")
        return False
    # 预检查：zcode.cjs 已打补丁却没有原版备份时提前报错，避免只还原了一半就中断。
    if ZCODE_CJS_FILE and ZCODE_CJS_FILE.is_file() and not ZCODE_CJS_BAK_FILE.exists() and zcode_cjs_patched():
        print("❌ 找不到 Agent 运行时原版备份，无法撤销 zcode.cjs 补丁。")
        print("   请重装或修复 ZCode，或从其它原版安装复制 resources/glm/zcode.cjs。")
        return False

    print("🔄 正在还原 ZCode 核心包至原版...")
    try:
        _copy_atomic(ASAR_BAK_FILE, ASAR_FILE)
        if UNPACKED_BAK_DIR.is_dir():
            if UNPACKED_DIR.exists():
                shutil.rmtree(UNPACKED_DIR)
            shutil.copytree(UNPACKED_BAK_DIR, UNPACKED_DIR)
        else:
            print("  ℹ️ 未找到 app.asar.unpacked 备份，仅还原了 app.asar")
        if ZCODE_CJS_FILE and ZCODE_CJS_FILE.is_file() and ZCODE_CJS_BAK_FILE.exists():
            _copy_atomic(ZCODE_CJS_BAK_FILE, ZCODE_CJS_FILE)
            print("  ✅ 已还原 Agent 运行时 zcode.cjs")
    except OSError as exc:
        print(f"❌ 还原失败: {exc}")
        return False

    print("🎉 还原成功，请重新打开 ZCode。")
    return True


# --------------------------------------------------------------------------
# 注入锚点：压缩后的变量名随版本变化，这里动态推导
# --------------------------------------------------------------------------

def derive_main_anchor(content):
    match = re.search(r'([A-Za-z_$][\w$]*)\.handle\(([A-Za-z_$][\w$]*)\.SaveMcpToUserDirectory', content)
    if not match:
        return None, None
    return match.group(1), match.group(0)


def derive_preload_anchor(content):
    match = re.search(r'([A-Za-z_$][\w$]*)\.contextBridge\.exposeInMainWorld\("zcode",\{', content)
    if not match:
        return None, None, None
    bridge_var = match.group(1)
    counter = {}
    for var in re.findall(r'([A-Za-z_$][\w$]*)\.ipcRenderer\.invoke', content):
        counter[var] = counter.get(var, 0) + 1
    if not counter:
        return None, None, None
    ipc_var = max(counter.items(), key=lambda kv: kv[1])[0]
    return bridge_var, ipc_var, match.group(0)


# --------------------------------------------------------------------------
# zcode.cjs 运行时补丁：按工作区白名单决定是否向记忆运行时传 enabled:false
# --------------------------------------------------------------------------

ZCODE_RUNTIME_BLOCK_START = "/*zcode-memory-whitelist-runtime-start*/"
ZCODE_RUNTIME_BLOCK_END = "/*zcode-memory-whitelist-runtime-end*/"

ZCODE_RUNTIME_HELPER = r"""
function __zcodeMemoryWhitelistAllows(workspacePath){
try{
var fs=require("node:fs"),path=require("node:path"),os=require("node:os");
var file=path.join(os.homedir(),".zcode","cli","memory-whitelist.json");
var raw;
try{raw=fs.readFileSync(file,"utf8")}catch(e){return true}
var state;
try{state=JSON.parse(raw)}catch(e){return false}
if(!state||state.enabled!==true)return true;
var target=String(workspacePath||"").trim();
if(!target)return false;
target=path.resolve(target).toLowerCase();
var roots=Array.isArray(state.projects)?state.projects:[];
for(var i=0;i<roots.length;i++){
var root=String(roots[i]||"").trim();
if(!root)continue;
root=path.resolve(root).toLowerCase();
if(target===root||target.indexOf(root+path.sep)===0)return true;
}
return false;
}catch(e){return true}
}
"""

ZCODE_MEMORY_CONDITION_RE = re.compile(
    r'([A-Za-z_$][\w$]*)\.memoryEnabled\?\{\}:\{memory:\{enabled:!1\}\}'
)


def build_zcode_runtime_block():
    return (
        ZCODE_RUNTIME_BLOCK_START
        + ZCODE_RUNTIME_MARKER
        + ZCODE_RUNTIME_HELPER.strip()
        + ZCODE_RUNTIME_BLOCK_END
    )


def patch_zcode_content(content):
    """给 zcode.cjs 注入白名单函数，并把 memoryEnabled 判断接上工作区路径。"""
    block = build_zcode_runtime_block()
    block_re = re.compile(
        re.escape(ZCODE_RUNTIME_BLOCK_START) + r".*?" + re.escape(ZCODE_RUNTIME_BLOCK_END),
        re.S,
    )
    if block_re.search(content):
        content = block_re.sub(lambda _: block, content, count=1)
    else:
        anchor = '"use strict";'
        idx = content.find(anchor)
        if idx >= 0:
            pos = idx + len(anchor)
        else:
            first_nl = content.find("\n")
            pos = first_nl + 1 if first_nl >= 0 else 0
        content = content[:pos] + block + content[pos:]

    if "__zcodeMemoryWhitelistAllows(c.workspacePath)" in content:
        return content

    matches = ZCODE_MEMORY_CONDITION_RE.findall(content)
    if len(matches) != 1:
        raise ValueError(
            f"zcode.cjs 中记忆开关锚点数量异常（找到 {len(matches)} 处），请先 --restore 或适配新版本"
        )
    content = ZCODE_MEMORY_CONDITION_RE.sub(
        lambda m: (
            m.group(1)
            + ".memoryEnabled&&__zcodeMemoryWhitelistAllows(c.workspacePath)?{}:{memory:{enabled:!1}}"
        ),
        content,
        count=1,
    )
    return content


def verify_zcode_patch(content):
    checks = {
        "运行时白名单标记": ZCODE_RUNTIME_MARKER in content,
        "白名单判断已接入": "__zcodeMemoryWhitelistAllows(c.workspacePath)" in content,
    }
    for name, passed in checks.items():
        print(f"  {'✅' if passed else '❌'} {name}")
    return all(checks.values())


# --------------------------------------------------------------------------
# 被注入的代码片段
# --------------------------------------------------------------------------

MAIN_PATCH_MARKER = "/*zcode-puller:main*/"
PRELOAD_PATCH_MARKER = "/*zcode-puller:preload*/"

MAIN_FETCH_TEMPLATE = r"""
@IPC@.handle("@CHANNEL@",async(e,{baseUrl:u,apiKey:k})=>{try{
let{default:ht}=await import("node:https"),{default:h}=await import("node:http");
let clean=(u||"").trim().replace(/\/+$/,""),key=(k||"").trim(),candidates=[];
if(/[^\x20-\x7e]/.test(key))return{success:!1,error:"界面上的 API Key 是掩码回显，不是真实密钥；请确认该供应商已保存后重试"};
let add=b=>{if(b.endsWith("/v1")){candidates.push(b+"/models");candidates.push(b.replace(/\/v1$/,"")+"/models")}else{candidates.push(b+"/v1/models");candidates.push(b+"/models")}};
add(clean);
let stripped=clean.replace(/\/(?:anthropic|chat\/completions|messages)$/,"");
if(stripped!==clean)add(stripped);
candidates=[...new Set(candidates)];
let diag=[];
for(let cur of candidates){
let out=await new Promise(resolve=>{
let mod=cur.startsWith("https:")?ht:h;
let req=mod.request(cur,{method:"GET",headers:{"User-Agent":"ZCode","Accept":"application/json",...key?{Authorization:"Bearer "+key,"x-api-key":key}:{}},timeout:8000},r=>{
let b="";r.on("data",c=>b+=c);r.on("end",()=>{
if(r.statusCode>=200&&r.statusCode<300){
try{let j=JSON.parse(b),l=Array.isArray(j)?j:Array.isArray(j.data)?j.data:Array.isArray(j.models)?j.models:[],ids=[],meta=Object.create(null);
for(let it of l){
let id=typeof it=="string"?it.trim():((it&&(it.id||it.name))||"").trim();
if(!id||ids.includes(id))continue;
ids.push(id);
if(it&&typeof it=="object"){
let inp=it.modalities&&Array.isArray(it.modalities.input)?it.modalities.input:(it.architecture&&Array.isArray(it.architecture.input_modalities)?it.architecture.input_modalities:[]);
let par=Array.isArray(it.supported_parameters)?it.supported_parameters:[];
let lv=Array.isArray(it.reasoning_levels)?it.reasoning_levels:(Array.isArray(it.supported_reasoning_levels)?it.supported_reasoning_levels.map(x=>x&&x.effort).filter(Boolean):null);
meta[id]={contextWindow:Number(it.context_window||it.context_length||it.max_input_tokens||((it.meta&&it.meta.n_ctx)||0))||0,maxOutputTokens:Number(it.max_output_tokens)||0,reasoningLevels:Array.isArray(lv)?lv.filter(x=>typeof x=="string"):null,input:inp.filter(x=>typeof x=="string"),toolCall:typeof it.tool_call=="boolean"?it.tool_call:(par.indexOf("tools")>=0?true:null),jsonSchema:typeof it.supports_json_schema=="boolean"?it.supports_json_schema:(par.indexOf("response_format")>=0||par.indexOf("json_schema")>=0||par.indexOf("structured_outputs")>=0?true:null)}
}}
return resolve(ids.length>0?{success:!0,models:ids,meta:meta}:{fail:"HTTP "+r.statusCode+" 但未解析到模型"})}
catch(err){return resolve({fail:"HTTP "+r.statusCode+" 响应不是 JSON"})}}
let msg="";
try{let j=JSON.parse(b);msg=(j&&((j.error&&(j.error.message||j.error))||j.message))||""}catch(err){msg=b.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()}
return resolve({fail:"HTTP "+r.statusCode+(msg?" "+String(msg).slice(0,120):"")})})});
req.on("error",err=>resolve({fail:String((err&&(err.code||err.message))||err)}));
req.on("timeout",()=>{req.destroy();resolve({fail:"请求超时(8s)"})});
req.end()});
if(out&&out.success)return out;
diag.push(cur.replace(/^https?:\/\//,"")+" → "+((out&&out.fail)||"未知失败"))}
let extra="";
if(/deepseek\.com/i.test(clean)&&/\/anthropic/i.test(clean)){extra="\n💡 提示：DeepSeek 官方 API 为 OpenAI 兼容格式，Base URL 请填写 https://api.deepseek.com（无需 /anthropic 后缀）"}
return{success:!1,error:"未能获取到模型列表（Base URL: "+clean+"，API Key: "+(key?key.length+" 字符":"未读取到")+"）\n"+diag.join("\n")+extra}
}catch(e){return{success:!1,error:String(e)}}}),
"""

# 主进程补丁整体包在 IIFE 内，不向压缩后的 main 模块泄漏任何顶层变量名。
# 读写配置复用宿主 4.2.x 的 provider_config.json.lock 目录锁协议，并带 Windows 重命名重试、备份与回读校验。
MAIN_PATCH_TEMPLATE = r"""
@MARKER@(()=>{
const __zpullSleep=ms=>new Promise(r=>setTimeout(r,ms));
const __zpullLoad=async()=>{
let{default:fs}=await import("node:fs"),{default:path}=await import("node:path"),{default:os}=await import("node:os"),{createHash}=await import("node:crypto");
let file=path.join(os.homedir(),".zcode","v2","provider_config.json");
let hash=s=>createHash("sha1").update(s).digest("hex");
let readText=()=>fs.readFileSync(file,"utf-8");
let lock=async()=>{
let dir=file+".lock",token=process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2),owner=path.join(dir,"owner-"+token+".json"),deadline=Date.now()+4000;
for(;;){
try{
fs.mkdirSync(dir);
fs.writeFileSync(owner,JSON.stringify({pid:process.pid,createdAt:Date.now(),token})+" ","utf8");
return()=>{try{fs.unlinkSync(owner)}catch{}try{fs.rmdirSync(dir)}catch{}};
}catch(e){if(!e||["EEXIST","EPERM","EACCES"].indexOf(e.code)<0)throw e}
try{
let owners=fs.readdirSync(dir).filter(n=>n.startsWith("owner-")&&n.endsWith(".json"));
if(owners.length===0){if(Date.now()-fs.statSync(dir).mtimeMs>200){try{fs.rmdirSync(dir)}catch{}}}
else{
let stale=!1;
for(let n of owners){
try{
let o=JSON.parse(fs.readFileSync(path.join(dir,n),"utf8")),age=Date.now()-(Number(o.createdAt)||0);
if(age>30000)stale=!0;
else if(Number.isInteger(o.pid)&&o.pid>0){try{process.kill(o.pid,0)}catch(err){if(err&&err.code==="ESRCH")stale=!0}}
}catch{stale=!0}
}
if(stale){for(let n of owners){try{fs.unlinkSync(path.join(dir,n))}catch{}}try{fs.rmdirSync(dir)}catch{}}
}
}catch{}
if(Date.now()>=deadline)throw new Error("等待 ZCode 配置文件锁超时");
await __zpullSleep(25+Math.floor(Math.random()*50));
}
};
return{fs,file,hash,readText,lock};
};
@IPC@.handle("@IPC_READ@",async()=>{try{let{fs,file,hash}=await __zpullLoad(),raw=fs.readFileSync(file,"utf-8");return{success:!0,data:JSON.parse(raw),revision:hash(raw)}}catch(e){return{success:!1,error:String(e)}}}),
@IPC@.handle("@IPC_WRITE@",async(e,payload)=>{try{
let data=payload&&typeof payload==="object"&&"data" in payload?payload.data:payload,expected=payload&&typeof payload==="object"&&typeof payload.revision==="string"?payload.revision:"";
let{fs,file,hash,readText,lock}=await __zpullLoad(),release=await lock();
try{
let before=null;try{before=readText()}catch(err){if(!err||err.code!=="ENOENT")throw err}
let current=before===null?"":hash(before);
if(expected&&expected!==current)return{success:!1,conflict:!0,revision:current,error:"配置文件已被其它操作修改"};
let out=JSON.stringify(data,null,2),tmp=file+".puller.tmp";
try{
if(before!==null){try{fs.writeFileSync(file+".puller.bak",before,"utf8")}catch{}}
fs.writeFileSync(tmp,out,"utf8");
let delays=[50,100,200,400,800,1500],done=!1,last=null;
for(let i=0;i<=delays.length;i++){try{fs.renameSync(tmp,file);done=!0;break}catch(err){last=err;let code=err&&err.code;if(i>=delays.length||["EPERM","EACCES","EBUSY"].indexOf(code)<0)break;await __zpullSleep(delays[i])}}
if(!done)throw last||new Error("重命名配置文件失败");
}catch(err){try{fs.unlinkSync(tmp)}catch{}throw err}
let after=readText();
if(after!==out)throw new Error("配置文件写入校验失败");
return{success:!0,revision:hash(after)};
}finally{release()}
}catch(e){return{success:!1,error:String((e&&e.message)||e)}}}),
@FETCH@
@MEMORY@
})(),
"""

MAIN_MEMORY_TEMPLATE = r"""
const __zmemLoad=async()=>{
let{default:fs}=await import("node:fs"),{default:path}=await import("node:path"),{default:os}=await import("node:os"),{createHash}=await import("node:crypto");
let settingsFile=path.join(os.homedir(),".zcode","v2","setting.json");
let stateFile=path.join(os.homedir(),".zcode","cli","memory-whitelist.json");
let projectsIndex=path.join(os.homedir(),".zcode","v2","tasks-index.sqlite");
let projectsRoot=path.join(os.homedir(),".zcode","cli","memories","projects");
let workspaceRoot=path.join(os.homedir(),".zcode","workspace");
let readJson=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,"utf8"))}catch(e){return d}};
let isEphemeral=p=>{try{let rel=path.relative(workspaceRoot,path.resolve(String(p)));return !!rel&&!rel.startsWith("..")&&!path.isAbsolute(rel)}catch(e){return!1}};
let slugFor=p=>{let base=path.basename(String(p).replace(/[\\/]+$/,"")).toLowerCase();let t=base.replace(/[^a-z0-9._-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48);return t||"project"};
let hashPath=p=>createHash("sha256").update(String(p).toLowerCase()).digest("hex").slice(0,16);
let hasMemory=p=>{try{return fs.existsSync(path.join(projectsRoot,slugFor(p)+"-"+hashPath(p),"memory"))}catch(e){return!1}};
let readIndexProjects=async()=>{
let out=[];
try{
if(!fs.existsSync(projectsIndex))return out;
let{DatabaseSync}=await import("node:sqlite");
let db;
try{db=new DatabaseSync(projectsIndex,{readOnly:!0})}catch(e){db=new DatabaseSync(projectsIndex)}
try{
let rows=db.prepare("select p.name,pr.root_path from projects p join project_roots pr on pr.project_id=p.project_id where p.deleted=0").all();
for(let row of rows){
let root=row&&typeof row.root_path==="string"?row.root_path.trim():"";
if(!root)continue;
let name=row&&typeof row.name==="string"&&row.name.trim()?row.name.trim():path.basename(root);
out.push({path:root,name});
}
}finally{db.close()}
}catch(e){}
return out;
};
return{fs,path,os,settingsFile,stateFile,readJson,slugFor,hashPath,hasMemory,isEphemeral,readIndexProjects};
};
@IPC@.handle("@IPC_MEMORY_GET@",async()=>{try{
let{fs,path,settingsFile,stateFile,readJson,hasMemory,isEphemeral,readIndexProjects}=await __zmemLoad();
let setting=readJson(settingsFile,{})||{};
let stateExists=fs.existsSync(stateFile);
let state=readJson(stateFile,{version:1,enabled:!1,projects:[]})||{};
let initialized=stateExists&&state.initialized===true;
let selected=Array.isArray(state.projects)?state.projects.map(String):[];
let selectedSet=Object.create(null);
for(let x of selected)selectedSet[path.resolve(String(x)).toLowerCase()]=!0;
let indexProjects=await readIndexProjects();
let paths=[],labels=Object.create(null),seen=Object.create(null);
let add=(p,label,allowEphemeral)=>{
if(typeof p!=="string")return;
let v=p.trim();if(!v)return;
if(!allowEphemeral&&isEphemeral(v))return;
let abs=path.resolve(v),key=abs.toLowerCase();
if(seen[key])return;
seen[key]=!0;paths.push(abs);
if(label)labels[key]=label;
};
for(let item of indexProjects)add(item.path,item.name,!0);
if(Array.isArray(setting.recentProjects))setting.recentProjects.forEach(p=>add(p));
if(Array.isArray(setting.lastWorkspaceSession))setting.lastWorkspaceSession.forEach(x=>{if(x&&x.kind==="local"&&typeof x.workspacePath==="string")add(x.workspacePath)});
if(setting.lastActiveWorkspace&&typeof setting.lastActiveWorkspace.workspacePath==="string")add(setting.lastActiveWorkspace.workspacePath);
selected.forEach(p=>add(p));
let projects=paths.map(p=>{
let key=p.toLowerCase();
let label=labels[key]||p.split(/[\\/]/).filter(Boolean).pop()||p;
let hasMem=hasMemory(p);
let selectedNow=!!selectedSet[key]||(!initialized&&hasMem);
return{path:p,label,hasMemory:hasMem,selected:selectedNow};
});
return{success:!0,data:{memoryEnabled:setting.memoryEnabled===!0,whitelistEnabled:state.enabled===!0,projects}};
}catch(e){return{success:!1,error:String(e)}}}),
@IPC@.handle("@IPC_MEMORY_SET@",async(e,payload)=>{try{
let{fs,path,stateFile}=await __zmemLoad();
let input=payload&&typeof payload==="object"?payload:{};
let enabled=input.enabled===!0;
let rawProjects=Array.isArray(input.projects)?input.projects:[];
let projects=[],seen=Object.create(null);
for(let raw of rawProjects){if(typeof raw!=="string")continue;let s=raw.trim();if(!s)continue;let abs=path.resolve(s),key=abs.toLowerCase();if(seen[key])continue;seen[key]=!0;projects.push(abs)}
let next={version:1,enabled,projects,initialized:!0,updatedAt:Date.now()};
try{if(fs.existsSync(stateFile))fs.copyFileSync(stateFile,stateFile+".bak")}catch(e){}
fs.mkdirSync(path.dirname(stateFile),{recursive:!0});
let tmp=stateFile+"."+process.pid+"-"+Date.now()+"-"+Math.random().toString(36).slice(2)+".tmp";
fs.writeFileSync(tmp,JSON.stringify(next,null,2),"utf8");
let delays=[20,50,100,200],done=!1,last=null;
for(let i=0;i<=delays.length;i++){try{fs.renameSync(tmp,stateFile);done=!0;break}catch(err){last=err;if(i>=delays.length||!err||["EPERM","EACCES","EBUSY"].indexOf(err.code)<0)break;await new Promise(r=>setTimeout(r,delays[i]))}}
if(!done){try{fs.unlinkSync(tmp)}catch(e){}throw last||new Error("保存记忆白名单失败")}
return{success:!0,data:next};
}catch(e){return{success:!1,error:String(e)}}}),
"""


def build_main_patch(ipc_var):
    fetch = (
        MAIN_FETCH_TEMPLATE
        .replace("@IPC@", ipc_var)
        .replace("@CHANNEL@", IPC_FETCH)
        .strip()
        .rstrip(",")
    )
    memory = (
        MAIN_MEMORY_TEMPLATE
        .strip()
        .replace("@IPC@", ipc_var)
        .replace("@IPC_MEMORY_GET@", IPC_MEMORY_GET)
        .replace("@IPC_MEMORY_SET@", IPC_MEMORY_SET)
        .rstrip(",")
    )
    return (
        MAIN_PATCH_TEMPLATE
        .strip()
        .replace("@MARKER@", MAIN_PATCH_MARKER)
        .replace("@IPC@", ipc_var)
        .replace("@IPC_READ@", IPC_READ)
        .replace("@IPC_WRITE@", IPC_WRITE)
        .replace("@FETCH@", fetch)
        .replace("@MEMORY@", memory)
    )


def build_preload_patch(ipc_var):
    return (
        PRELOAD_PATCH_MARKER
        + f'readProviderConfigFile:s(()=>{ipc_var}.ipcRenderer.invoke("{IPC_READ}"),"readProviderConfigFile"),'
        + f'writeProviderConfigFile:s((t,n)=>{ipc_var}.ipcRenderer.invoke("{IPC_WRITE}",{{data:t,revision:n}}),"writeProviderConfigFile"),'
        + f'fetchModelsFromUrl:s((t,n)=>{ipc_var}.ipcRenderer.invoke("{IPC_FETCH}",{{baseUrl:t,apiKey:n}}),"fetchModelsFromUrl"),'
        + f'getMemoryWhitelist:s(()=>{ipc_var}.ipcRenderer.invoke("{IPC_MEMORY_GET}"),"getMemoryWhitelist"),'
        + f'setMemoryWhitelist:s(t=>{ipc_var}.ipcRenderer.invoke("{IPC_MEMORY_SET}",t),"setMemoryWhitelist"),'
    )


PRELOAD_PATCH_RE = re.compile(
    r'(?:' + re.escape(PRELOAD_PATCH_MARKER) + r')?readProviderConfigFile:s\(.*?"fetchModelsFromUrl"\),'
    r'(?:getMemoryWhitelist:s\(.*?"getMemoryWhitelist"\),setMemoryWhitelist:s\(.*?"setMemoryWhitelist"\),)?',
    re.S,
)
MAIN_LEGACY_PATCH_RE = re.compile(
    r'[A-Za-z_$][\w$]*\.handle\("' + re.escape(IPC_READ) + r'"'
)


def patch_preload_content(content):
    """返回 (新内容, ipc_var)。已注入旧版时原地替换本工具的补丁，便于不还原直接升级。"""
    _, ipc_var, anchor = derive_preload_anchor(content)
    if not anchor or not ipc_var:
        raise ValueError('未找到 preload 锚点 contextBridge.exposeInMainWorld("zcode")')
    patch = build_preload_patch(ipc_var)
    if "readProviderConfigFile" in content:
        updated, count = PRELOAD_PATCH_RE.subn(lambda _: patch, content, count=1)
        if count != 1:
            raise ValueError("preload 中检测到旧版补丁但无法定位替换范围，请先 --restore 再注入")
        return updated, ipc_var
    return content.replace(anchor, anchor + patch, 1), ipc_var


def patch_main_content(content):
    """返回新内容。已注入旧版时原地替换本工具的补丁，便于不还原直接升级。"""
    ipc_var, anchor = derive_main_anchor(content)
    if not anchor or not ipc_var:
        raise ValueError("未找到 main 锚点 SaveMcpToUserDirectory，ZCode 结构可能已变化")
    patch = build_main_patch(ipc_var)
    if IPC_READ not in content:
        return content.replace(anchor, patch + anchor, 1)

    start = content.find(MAIN_PATCH_MARKER)
    if start < 0:
        legacy = MAIN_LEGACY_PATCH_RE.search(content)
        start = legacy.start() if legacy else -1
    end = content.find(anchor, start) if start >= 0 else -1
    if start < 0 or end < 0:
        raise ValueError("main 中检测到旧版补丁但无法定位替换范围，请先 --restore 再注入")
    return content[:start] + patch + content[end:]


# --------------------------------------------------------------------------
# 打包校验
# --------------------------------------------------------------------------

def official_unpacked_files():
    target = ASAR_BAK_FILE if ASAR_BAK_FILE.exists() else ASAR_FILE
    if not target or not target.exists():
        return set()
    try:
        header, _ = read_asar_header(target)
        return {path for path, entry in collect_asar_files(header).items() if entry.get("unpacked")}
    except Exception:
        return set()


def verify_packed_asar(asar_path):
    header, _ = read_asar_header(asar_path)
    entries = collect_asar_files(header)
    unpacked_now = {path for path, entry in entries.items() if entry.get("unpacked")}
    missing_unpack = sorted(official_unpacked_files() - unpacked_now)
    index_html = read_file_from_asar(asar_path, "out/renderer/index.html")
    preload_text = read_file_from_asar(asar_path, "out/preload/index.cjs")
    main_text = read_file_from_asar(asar_path, "out/main/index.js")

    checks = {
        "renderer 模型拉取脚本": "out/renderer/zcode-model-puller.js" in entries,
        "renderer 卡顿缓解脚本": "out/renderer/zcode-optimize-core.js" in entries,
        "renderer 记忆白名单脚本": "out/renderer/zcode-memory-whitelist.js" in entries,
        "原生模块保持 unpacked": not missing_unpack,
        "preload 桥接": "readProviderConfigFile" in preload_text and "getMemoryWhitelist" in preload_text,
        "main IPC": IPC_READ in main_text and IPC_MEMORY_GET in main_text,
        # 入口名与注入资源表同源，避免两处文件名漂移
        "index.html 入口": all(name in index_html for _, name, _ in RENDERER_ASSETS),
    }
    for path in missing_unpack:
        print(f"  ❌ 原生文件未被解包: {path}")
    for name, passed in checks.items():
        print(f"  {'✅' if passed else '❌'} {name}")
    return all(checks.values())


def syntax_check(path, label):
    node = shutil.which("node")
    probe_dir = TMP_DIR / "syntax"
    probe_dir.mkdir(parents=True, exist_ok=True)
    probe = probe_dir / (path.stem + (".mjs" if path.suffix == ".js" else path.suffix))
    shutil.copy2(path, probe)
    res = subprocess.run([node, "--check", str(probe)], capture_output=True, text=True,
                         encoding="utf-8", errors="replace")
    if res.returncode != 0:
        print(f" ❌ {label} 语法校验未通过:\n{res.stderr.strip()[:800]}")
        return False
    print(f"  ✅ {label} 语法校验通过")
    return True


# --------------------------------------------------------------------------
# 主流程
# --------------------------------------------------------------------------

def cleanup_temp():
    if TMP_DIR.exists():
        shutil.rmtree(TMP_DIR, ignore_errors=True)
        print(f"  🧹 已清理临时目录: {TMP_DIR}")


def install_injection():
    try:
        return _install_injection()
    finally:
        cleanup_temp()


def _install_injection():
    if not check_prerequisites():
        return False
    if zcode_running():
        print("❌ ZCode 正在运行。请从托盘/任务管理器完全退出 ZCode.exe 后再注入。")
        return False
    if not backup_asar():
        return False
    if not backup_zcode_cjs():
        return False

    TMP_DIR.mkdir(parents=True, exist_ok=True)
    if WORK_DIR.exists():
        shutil.rmtree(WORK_DIR)

    print("🚀 正在解包 app.asar（需要几分钟）...")
    npx = shutil.which("npx")
    if run([npx, "--yes", "@electron/asar", "extract", str(ASAR_FILE), str(WORK_DIR)]).returncode != 0:
        return False

    renderer_dir = WORK_DIR / "out" / "renderer"
    preload_cjs = WORK_DIR / "out" / "preload" / "index.cjs"
    main_js = WORK_DIR / "out" / "main" / "index.js"
    index_html = renderer_dir / "index.html"
    for required in (preload_cjs, main_js, index_html):
        if not required.exists():
            print(f"❌ 解包结果缺少关键文件: {required}")
            return False

    # 1. renderer：注入脚本 + 入口
    for src, name, label in RENDERER_ASSETS:
        shutil.copy2(src, renderer_dir / name)
        if not syntax_check(renderer_dir / name, label):
            return False
    html_content = index_html.read_text(encoding="utf-8")
    missing_tags = [tag for tag in SCRIPT_TAGS if tag not in html_content]
    if missing_tags:
        if "</body>" not in html_content:
            print("❌ index.html 中找不到 </body>")
            return False
        block = "\n  ".join(missing_tags)
        index_html.write_text(
            html_content.replace("</body>", f"  {block}\n  </body>"),
            encoding="utf-8",
        )
    print("  ✅ 已挂载前端脚本（模型拉取 + 压缩阈值 + 记忆白名单 + 卡顿缓解）")

    # 2. preload：扩展 window.zcode（已注入旧版时替换本工具补丁）
    preload_content = preload_cjs.read_text(encoding="utf-8")
    try:
        preload_content, ipc_var = patch_preload_content(preload_content)
    except ValueError as exc:
        print(f"❌ {exc}")
        return False
    preload_cjs.write_text(preload_content, encoding="utf-8")
    if not syntax_check(preload_cjs, "preload"):
        return False
    print(f"  ✅ 已扩展 window.zcode API（ipcRenderer → {ipc_var}）")

    # 3. main：注册 IPC（已注入旧版时替换本工具补丁）
    main_content = main_js.read_text(encoding="utf-8")
    try:
        main_content = patch_main_content(main_content)
    except ValueError as exc:
        print(f"❌ {exc}")
        return False
    main_js.write_text(main_content, encoding="utf-8")
    if not syntax_check(main_js, "main"):
        return False
    print("  ✅ 已注册主进程 IPC（配置读写带文件锁、重试与校验）")

    # 4. Agent 运行时：先准备好补丁并做语法校验，等 app.asar 成功落盘后再写入，避免半注入
    zcode_content = ZCODE_CJS_FILE.read_text(encoding="utf-8")
    try:
        zcode_content = patch_zcode_content(zcode_content)
    except ValueError as exc:
        print(f"❌ {exc}")
        return False
    if not verify_zcode_patch(zcode_content):
        return False
    zcode_tmp = TMP_DIR / "zcode-memory.cjs"
    zcode_tmp.write_text(zcode_content, encoding="utf-8")
    if not syntax_check(zcode_tmp, "Agent 运行时"):
        return False

    # 5. 重新打包
    print("📦 正在重新打包 app.asar...")
    if TEMP_ASAR.exists():
        TEMP_ASAR.unlink()
    temp_unpacked = Path(str(TEMP_ASAR) + ".unpacked")
    if temp_unpacked.exists():
        shutil.rmtree(temp_unpacked)
    if run([npx, "--yes", "@electron/asar", "pack", str(WORK_DIR), str(TEMP_ASAR),
            "--unpack", UNPACK_GLOB]).returncode != 0:
        return False

    print("🔍 正在校验打包结果...")
    try:
        ok = verify_packed_asar(TEMP_ASAR)
    except Exception as exc:
        print(f"❌ 校验失败: {exc}")
        ok = False
    if not ok:
        print("❌ 打包结果校验失败，已放弃替换（原 app.asar 未被修改）")
        return False

    if zcode_running():
        print("❌ 注入过程中 ZCode 被启动了，请完全退出后重试（原 app.asar 未被修改）")
        return False

    # 6. 落盘：先 asar，再 unpacked 目录
    try:
        _replace_file(TEMP_ASAR, ASAR_FILE)
    except OSError as exc:
        print(f"❌ 替换 app.asar 失败: {exc}")
        return False

    repacked_unpacked = Path(str(TEMP_ASAR) + ".unpacked")
    if repacked_unpacked.is_dir():
        try:
            if UNPACKED_DIR.exists():
                shutil.rmtree(UNPACKED_DIR)
            shutil.move(str(repacked_unpacked), str(UNPACKED_DIR))
        except OSError as exc:
            print(f"❌ 替换 app.asar.unpacked 失败: {exc}")
            print("   可运行 python inject_tool.py --restore 还原")
            return False

    # 7. 落盘 Agent 运行时补丁（app.asar 已就绪，最后写，失败可重跑；原子替换）
    try:
        _copy_atomic(zcode_tmp, ZCODE_CJS_FILE)
    except OSError as exc:
        print(f"❌ 写入 Agent 运行时失败（可能需要管理员权限）: {exc}")
        return False
    print("  ✅ 已写入 Agent 运行时记忆白名单判断")

    print("\n🎉 注入成功！")
    print("💡 请完全退出 ZCode 后重新打开，进入「设置 → 模型设置 → 自定义供应商」查看新按钮。")
    print("💡 记忆白名单在「设置 → 记忆」页；临时对话默认不启用记忆。")
    print("💡 卡顿缓解默认开启；Ctrl+Shift+I → Console 里用 __zcodeOptimizeStatus() 查看。")
    return True


if __name__ == "__main__":
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    if action in ("--restore", "--uninstall", "-r"):
        sys.exit(0 if restore_asar() else 1)
    sys.exit(0 if install_injection() else 1)
