// 冒烟：校验压缩阈值换算与 ZCode 运行时公式一致，并验证上限记录清理逻辑。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(process.argv[2], "utf8");
const start = src.indexOf("function parseThresholdInput(");
const end = src.indexOf("function loadLimitState()");
assert.ok(start > 0 && end > start, "threshold helpers found");

const exportCode = `
  return {
    computeCompactPolicy, contextWindowForThreshold, computeTargetCap,
    ratioPreset, absolutePreset, presetKey, presetText, recordPreset,
    limitBadgeText, formatTokens, parseThresholdInput, normalizePositiveInt,
    normalizeNonNegativeInt, getRuleMaxOutputTokens, getRuleContextWindow,
    applyStoredLimitToConfig, MIN_COMPACT_THRESHOLD,
  };
`;
const api = new Function(src.slice(start, end) + exportCode)();

// 与 ZCode 4.2.1 zcode.cjs 的 shouldAutoCompact 公式逐项对齐
const p1 = api.computeCompactPolicy(1000000, 128000);
assert.equal(p1.outputReserve, 80000);
assert.equal(p1.thresholdTokens, 907000);
assert.equal(api.computeCompactPolicy(1048576, 65536).thresholdTokens, 970040);
assert.equal(api.computeCompactPolicy(1000000, 32000).thresholdTokens, 955000);
assert.equal(api.computeCompactPolicy(1000000, 32768).thresholdTokens, 954232);
assert.equal(api.computeCompactPolicy(512000, 32768).thresholdTokens, 466232);
// 与 ZCode Mpe/Y9n 一致：maxOutputTokens 缺失或 <=0 时回退 32000，0.5 视作非法
assert.equal(api.getRuleMaxOutputTokens({}), 32000);
assert.equal(api.getRuleMaxOutputTokens({ optionSpecs: { maxOutputTokens: { max: 0 } } }), 32000);
assert.equal(api.getRuleMaxOutputTokens({ optionSpecs: { maxOutputTokens: { max: 128000 } } }), 128000);
assert.equal(api.normalizePositiveInt(0.5, 32000), 32000);
assert.equal(api.normalizeNonNegativeInt(0, 32000), 0);

// 反算：最小窗口，且减 1 就低于目标
for (const [target, maxOut] of [
  [500000, 128000],
  [272000, 128000],
  [128000, 32000],
  [400000, 384000],
]) {
  const cw = api.contextWindowForThreshold(target, maxOut);
  assert.ok(api.computeCompactPolicy(cw, maxOut).thresholdTokens >= target);
  assert.ok(api.computeCompactPolicy(cw - 1, maxOut).thresholdTokens < target);
}

// 50% 预设作用于 1M 真实窗口：目标触发点 500k，写入窗口小于 1M
const cap50 = api.computeTargetCap(api.ratioPreset(0.5), 1000000, 128000);
assert.equal(cap50.valid, true);
assert.equal(cap50.targetThreshold, 500000);
assert.ok(cap50.contextWindow < 1000000);
assert.ok(cap50.thresholdTokens >= 500000);

// 越界与无需调整
const overWindow = api.computeTargetCap(api.absolutePreset(200000), 128000, 32000);
assert.equal(overWindow.valid, false);
assert.match(overWindow.reason, /超过原窗口/);
const noop = api.computeTargetCap(api.absolutePreset(950000), 1000000, 128000);
assert.equal(noop.valid, false);
assert.match(noop.reason, /无需调整/);
const valid272 = api.computeTargetCap(api.absolutePreset(272000), 524288, 128000);
assert.equal(valid272.valid, true);

// 记录与徽标
assert.deepEqual(api.recordPreset({ mode: "ratio", value: 0.5, triggerTokens: 500000 }), {
  mode: "ratio",
  value: 0.5,
});
assert.equal(api.limitBadgeText({ mode: "ratio", value: 0.5 }), "上限 50%");
assert.equal(api.limitBadgeText({ mode: "absolute", triggerTokens: 272000 }), "上限 272k");

// 自定义输入解析
assert.equal(api.parseThresholdInput("500k"), 500000);
assert.equal(api.parseThresholdInput("272K"), 272000);
assert.equal(api.parseThresholdInput("1m"), 1000000);
assert.equal(api.parseThresholdInput("64k"), 64000);
assert.equal(api.parseThresholdInput("63k"), null);
assert.equal(api.parseThresholdInput("500"), null);
assert.equal(api.parseThresholdInput("abc"), null);

// 刷新已有参数后自动重新套用阈值；真实窗口变小导致阈值失效时还原
const rebuilt = { properties: { contextWindow: 1000000, supportsText: true }, optionSpecs: { maxOutputTokens: { max: 128000 } } };
const kept = api.applyStoredLimitToConfig(
  rebuilt,
  { trueWindow: 1000000, mode: "ratio", value: 0.5, triggerTokens: 500000 },
  1000000,
  128000
);
assert.ok(kept.config.properties.contextWindow < 1000000);
assert.equal(kept.config.properties.supportsText, true);
assert.ok(kept.record);
assert.equal(kept.record.triggerTokens, 500000);
assert.equal(kept.removed, false);

const shrunk = { properties: { contextWindow: 200000 }, optionSpecs: { maxOutputTokens: { max: 32000 } } };
const dropped = api.applyStoredLimitToConfig(
  shrunk,
  { trueWindow: 1000000, mode: "absolute", triggerTokens: 272000 },
  200000,
  32000
);
assert.equal(dropped.removed, true);
assert.equal(dropped.record, null);
assert.equal(dropped.config.properties.contextWindow, 200000);

// 清理已删除供应商 / 模型的多余记录
const pruneStart = src.indexOf("function pruneLimitState(");
const pruneEnd = src.indexOf("function reconcileLimitState(");
assert.ok(pruneStart > 0 && pruneEnd > pruneStart, "prune helper found");
const prune = new Function(
  "getProviderRules",
  "recordPreset",
  "normalizePositiveInt",
  src.slice(pruneStart, pruneEnd) + "\nreturn pruneLimitState;"
)(
  (cfg) => cfg.config.providerConfigRules.providerRules,
  api.recordPreset,
  api.normalizePositiveInt
);
const cfg = {
  config: {
    providerConfigRules: { providerRules: [{ providerId: "p1" }] },
    modelConfigRules: { providerModelRules: [{ providerId: "p1", modelId: "m1" }] },
  },
};
const pruned = prune(cfg, {
  p1: {
    m1: { trueWindow: 1000000, mode: "ratio", value: 0.5, triggerTokens: 500000 },
    m2: { trueWindow: 1000000, mode: "absolute", triggerTokens: 272000 },
  },
  p2: { m3: { trueWindow: 500000, mode: "ratio", value: 0.4, triggerTokens: 200000 } },
});
assert.equal(pruned.changed, true);
assert.deepEqual(Object.keys(pruned.state), ["p1"]);
assert.deepEqual(Object.keys(pruned.state.p1), ["m1"]);

console.log("puller context smoke ok");
