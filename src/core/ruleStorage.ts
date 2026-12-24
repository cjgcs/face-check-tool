import type { CheckOptions, ReportMeta, RuleHistoryEntry, SavedRule, SavedRuleConfig } from '../types';
import { describeRuleSummary, normalizeMonthlyParams } from './checker';

const RULES_STORAGE_KEY = 'face_check_tool_saved_rules_v1';
const HISTORY_STORAGE_KEY = 'face_check_tool_rule_history_v1';
const ACTIVE_RULE_STORAGE_KEY = 'face_check_tool_active_rule_id_v1';
const REPORT_META_STORAGE_KEY = 'face_check_tool_report_meta_v1';
const MAX_HISTORY_ITEMS = 50;

export const DEFAULT_REPORT_META: ReportMeta = {
  title: '门禁刷脸数据核查报告',
  organization: '',
  author: '',
  includeDateReverseTable: true,
  includeAllDetailTable: true,
};

export interface PersistedAppState {
  version: 1;
  updatedAt: string;
  rules: SavedRule[];
  history: RuleHistoryEntry[];
  activeRuleId: string | null;
  reportMeta: ReportMeta;
}

const memoryFallback = new Map<string, string>();
const changeListeners = new Set<() => void>();
let suppressChangeNotify = false;

export function subscribeRuleStorageChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

function notifyStorageChanged(): void {
  if (suppressChangeNotify) return;
  changeListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // 某些隐私模式或受限 WebView 可能抛出 SecurityError，自动降级到内存
  }
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string, shouldNotify = true): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      if (shouldNotify) notifyStorageChanged();
      return;
    }
  } catch {
    // 降级到内存存储
  }
  memoryFallback.set(key, value);
  if (shouldNotify) notifyStorageChanged();
}

function removeStorage(key: string, shouldNotify = true): void {
  memoryFallback.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
  if (shouldNotify) notifyStorageChanged();
}

export function __resetRuleStorageForTest(): void {
  memoryFallback.clear();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(RULES_STORAGE_KEY);
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
      window.localStorage.removeItem(ACTIVE_RULE_STORAGE_KEY);
      window.localStorage.removeItem(REPORT_META_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function formatNow(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultRuleConfig(): SavedRuleConfig {
  return {
    mode: 'daily',
    minDailyCount: 1,
    minWeeklyDays: 5,
    minMonthlyDays: 15,
    monthlyDayStart: 1,
    monthlyDayEnd: 31,
    useCnHolidays: true,
    customExcludedDates: [],
    customIncludedDates: [],
    excludeFailed: true,
    dedupSeconds: 30,
    eventTypeFilter: 'all',
    selectedChannels: [],
    timeWindowEnabled: false,
    timeWindowStart: '06:00',
    timeWindowEnd: '22:00',
    excludedPersonKeys: [],
    extraPersonNames: [],
  };
}

export function normalizeRuleConfig(partial?: Partial<SavedRuleConfig>): SavedRuleConfig {
  const base = createDefaultRuleConfig();
  const merged = { ...base, ...(partial || {}) };
  const mp = normalizeMonthlyParams(merged);
  return {
    mode:
      merged.mode === 'daily' ||
      merged.mode === 'workdays' ||
      merged.mode === 'exclude_holidays' ||
      merged.mode === 'weekly' ||
      merged.mode === 'monthly'
        ? merged.mode
        : 'daily',
    minDailyCount: Math.max(1, Math.min(20, Math.floor(Number(merged.minDailyCount) || 1))),
    minWeeklyDays: Math.max(1, Math.min(7, Math.floor(Number(merged.minWeeklyDays) || 5))),
    minMonthlyDays: mp.minMonthlyDays,
    monthlyDayStart: mp.monthlyDayStart,
    monthlyDayEnd: mp.monthlyDayEnd,
    useCnHolidays: Boolean(merged.useCnHolidays),
    customExcludedDates: Array.isArray(merged.customExcludedDates)
      ? Array.from(new Set(merged.customExcludedDates.map(String)))
      : [],
    customIncludedDates: Array.isArray(merged.customIncludedDates)
      ? Array.from(new Set(merged.customIncludedDates.map(String)))
      : [],
    excludeFailed: Boolean(merged.excludeFailed),
    dedupSeconds: Math.max(0, Math.floor(Number(merged.dedupSeconds) || 0)),
    eventTypeFilter:
      merged.eventTypeFilter === 'all' ||
      merged.eventTypeFilter === 'in' ||
      merged.eventTypeFilter === 'out' ||
      merged.eventTypeFilter === 'pair'
        ? merged.eventTypeFilter
        : 'all',
    selectedChannels: Array.isArray(merged.selectedChannels)
      ? Array.from(new Set(merged.selectedChannels.map(String)))
      : [],
    timeWindowEnabled: Boolean(merged.timeWindowEnabled),
    timeWindowStart: typeof merged.timeWindowStart === 'string' && merged.timeWindowStart ? merged.timeWindowStart : '06:00',
    timeWindowEnd: typeof merged.timeWindowEnd === 'string' && merged.timeWindowEnd ? merged.timeWindowEnd : '22:00',
    excludedPersonKeys: Array.isArray(merged.excludedPersonKeys)
      ? Array.from(new Set(merged.excludedPersonKeys.map(String)))
      : [],
    extraPersonNames: Array.isArray(merged.extraPersonNames)
      ? Array.from(new Set(merged.extraPersonNames.map(String)))
      : [],
  };
}

export function extractRuleConfig(options: CheckOptions): SavedRuleConfig {
  const { startDate: _s, endDate: _e, ...rest } = options;
  return normalizeRuleConfig(rest);
}

export function applyRuleConfigToOptions(
  current: CheckOptions,
  config: SavedRuleConfig,
): CheckOptions {
  const clean = normalizeRuleConfig(config);
  return {
    ...clean,
    startDate: current.startDate,
    endDate: current.endDate,
  };
}

export function getBuiltinRules(): SavedRule[] {
  const ts = '内置预设';
  return [
    {
      id: 'builtin_daily_once',
      name: '每日必刷（每天至少1次）',
      description: '适用于安保值班、全天候在岗人员，区间内每天至少有效刷脸 1 次。',
      isBuiltin: true,
      config: normalizeRuleConfig({
        mode: 'daily',
        minDailyCount: 1,
        dedupSeconds: 30,
        excludeFailed: true,
      }),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'builtin_workdays_cn',
      name: '工作日标准核查（含法定节假日）',
      description: '自动跳过周末与 2024–2027 中国法定节假日，自动纳入调休补班日。',
      isBuiltin: true,
      config: normalizeRuleConfig({
        mode: 'workdays',
        minDailyCount: 1,
        useCnHolidays: true,
        dedupSeconds: 30,
        excludeFailed: true,
      }),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'builtin_exclude_holidays',
      name: '排除法定节假日（周末仍检）',
      description: '周末正常要求刷脸，仅自动跳过中国法定节假日与手动排除日。',
      isBuiltin: true,
      config: normalizeRuleConfig({
        mode: 'exclude_holidays',
        minDailyCount: 1,
        useCnHolidays: true,
        dedupSeconds: 30,
        excludeFailed: true,
      }),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'builtin_monthly_range',
      name: '月度区间核查（每月1日-25日至少15天）',
      description: '按每个自然月 1 日至 25 日统计，累计达标天数不少于 15 天即合格（可自由修改日范围与天数）。',
      isBuiltin: true,
      config: normalizeRuleConfig({
        mode: 'monthly',
        minDailyCount: 1,
        minMonthlyDays: 15,
        monthlyDayStart: 1,
        monthlyDayEnd: 25,
        useCnHolidays: true,
        dedupSeconds: 30,
        excludeFailed: true,
      }),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'builtin_weekly_5days',
      name: '周度出勤核查（每周至少5天）',
      description: '按自然周统计，每周累计至少 5 天有效刷脸即达标。',
      isBuiltin: true,
      config: normalizeRuleConfig({
        mode: 'weekly',
        minDailyCount: 1,
        minWeeklyDays: 5,
        dedupSeconds: 30,
        excludeFailed: true,
      }),
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export function loadSavedRules(): SavedRule[] {
  const raw = readStorage(RULES_STORAGE_KEY);
  if (!raw) {
    const builtins = getBuiltinRules();
    writeStorage(RULES_STORAGE_KEY, JSON.stringify(builtins), false);
    return builtins;
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return getBuiltinRules();
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .map((item) => ({
        id: String(item.id),
        name: String(item.name),
        description: typeof item.description === 'string' ? item.description : '',
        isBuiltin: Boolean(item.isBuiltin),
        config: normalizeRuleConfig(item.config),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
      }));
  } catch {
    return getBuiltinRules();
  }
}

export function saveSavedRules(rules: SavedRule[]): void {
  writeStorage(RULES_STORAGE_KEY, JSON.stringify(rules));
}

export function addSavedRule(
  name: string,
  description: string,
  config: SavedRuleConfig,
): { rules: SavedRule[]; created: SavedRule } {
  const rules = loadSavedRules();
  const now = formatNow();
  const created: SavedRule = {
    id: genId('rule'),
    name: name.trim() || '自定义规则',
    description: description.trim(),
    isBuiltin: false,
    config: normalizeRuleConfig(config),
    createdAt: now,
    updatedAt: now,
  };
  const next = [created, ...rules];
  saveSavedRules(next);
  return { rules: next, created };
}

export function updateSavedRule(
  id: string,
  patch: { name?: string; description?: string; config?: SavedRuleConfig },
): SavedRule[] {
  const rules = loadSavedRules();
  const now = formatNow();
  const next = rules.map((r) => {
    if (r.id !== id) return r;
    return {
      ...r,
      name: patch.name !== undefined ? patch.name.trim() || r.name : r.name,
      description: patch.description !== undefined ? patch.description.trim() : r.description,
      config: patch.config !== undefined ? normalizeRuleConfig(patch.config) : r.config,
      updatedAt: now,
    };
  });
  saveSavedRules(next);
  return next;
}

export function duplicateSavedRule(id: string): SavedRule[] {
  const rules = loadSavedRules();
  const src = rules.find((r) => r.id === id);
  if (!src) return rules;
  const now = formatNow();
  const copy: SavedRule = {
    ...src,
    id: genId('rule'),
    name: `${src.name}（副本）`,
    isBuiltin: false,
    config: normalizeRuleConfig(src.config),
    createdAt: now,
    updatedAt: now,
  };
  const next = [copy, ...rules];
  saveSavedRules(next);
  return next;
}

export function deleteSavedRule(id: string): SavedRule[] {
  const rules = loadSavedRules();
  const next = rules.filter((r) => r.id !== id);
  saveSavedRules(next);
  return next;
}

export function restoreBuiltinRules(): SavedRule[] {
  const current = loadSavedRules();
  const existingIds = new Set(current.map((r) => r.id));
  const missingBuiltins = getBuiltinRules().filter((b) => !existingIds.has(b.id));
  const next = [...current, ...missingBuiltins];
  saveSavedRules(next);
  return next;
}

export function exportRulesToJson(rules: SavedRule[]): string {
  return JSON.stringify(
    {
      schema: 'face-check-tool-rules-v1',
      exportedAt: formatNow(),
      rules,
    },
    null,
    2,
  );
}

export function importRulesFromJson(jsonText: string): { rules: SavedRule[]; importedCount: number } {
  const parsed = JSON.parse(jsonText);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rules) ? parsed.rules : null;
  if (!list) {
    throw new Error('JSON 格式不正确，未找到规则数组');
  }
  const current = loadSavedRules();
  const now = formatNow();
  const added: SavedRule[] = [];
  for (const item of list) {
    if (!item || typeof item.name !== 'string' || !item.config) continue;
    added.push({
      id: genId('rule'),
      name: item.name.trim() || '导入规则',
      description: typeof item.description === 'string' ? item.description : '',
      isBuiltin: false,
      config: normalizeRuleConfig(item.config),
      createdAt: now,
      updatedAt: now,
    });
  }
  if (added.length === 0) {
    throw new Error('导入文件中没有有效的规则项');
  }
  const next = [...added, ...current];
  saveSavedRules(next);
  return { rules: next, importedCount: added.length };
}

// ==================== 历史规则记录 ====================

export function loadRuleHistory(): RuleHistoryEntry[] {
  const raw = readStorage(HISTORY_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && item.config)
      .map((item) => ({
        id: String(item.id),
        ruleName: typeof item.ruleName === 'string' ? item.ruleName : '临时规则',
        source: item.source || 'manual',
        usedAt: typeof item.usedAt === 'string' ? item.usedAt : '',
        startDate: typeof item.startDate === 'string' ? item.startDate : '',
        endDate: typeof item.endDate === 'string' ? item.endDate : '',
        summary: typeof item.summary === 'string' ? item.summary : '',
        config: normalizeRuleConfig(item.config),
      }));
  } catch {
    return [];
  }
}

function saveRuleHistory(list: RuleHistoryEntry[]): void {
  writeStorage(HISTORY_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_HISTORY_ITEMS)));
}

function buildConfigFingerprint(
  ruleName: string,
  startDate: string,
  endDate: string,
  config: SavedRuleConfig,
): string {
  return JSON.stringify({ ruleName, startDate, endDate, config });
}

export function recordRuleHistory(params: {
  ruleName: string;
  source: RuleHistoryEntry['source'];
  options: CheckOptions;
}): RuleHistoryEntry[] {
  const list = loadRuleHistory();
  const config = extractRuleConfig(params.options);
  const ruleName = params.ruleName.trim() || '自定义临时规则';
  const summary = describeRuleSummary({
    ...config,
    startDate: params.options.startDate,
    endDate: params.options.endDate,
  });
  const now = formatNow();
  const fp = buildConfigFingerprint(ruleName, params.options.startDate, params.options.endDate, config);

  // 若最近一条配置完全一致，仅更新时间与来源避免重复刷屏
  if (list.length > 0) {
    const head = list[0];
    const headFp = buildConfigFingerprint(head.ruleName, head.startDate, head.endDate, head.config);
    if (headFp === fp) {
      const updatedHead: RuleHistoryEntry = {
        ...head,
        source: params.source,
        usedAt: now,
        summary,
      };
      const next = [updatedHead, ...list.slice(1)];
      saveRuleHistory(next);
      return next;
    }
  }

  const entry: RuleHistoryEntry = {
    id: genId('hist'),
    ruleName,
    source: params.source,
    usedAt: now,
    startDate: params.options.startDate,
    endDate: params.options.endDate,
    summary,
    config,
  };
  const next = [entry, ...list].slice(0, MAX_HISTORY_ITEMS);
  saveRuleHistory(next);
  return next;
}

export function deleteRuleHistoryItem(id: string): RuleHistoryEntry[] {
  const list = loadRuleHistory();
  const next = list.filter((item) => item.id !== id);
  saveRuleHistory(next);
  return next;
}

export function clearRuleHistory(): RuleHistoryEntry[] {
  saveRuleHistory([]);
  return [];
}

// ==================== 当前选中规则与 Word 报告抬头记忆 ====================

export function normalizeReportMeta(partial?: Partial<ReportMeta> | null): ReportMeta {
  return {
    title:
      typeof partial?.title === 'string' && partial.title.trim()
        ? partial.title
        : DEFAULT_REPORT_META.title,
    organization: typeof partial?.organization === 'string' ? partial.organization : '',
    author: typeof partial?.author === 'string' ? partial.author : '',
    includeDateReverseTable:
      typeof partial?.includeDateReverseTable === 'boolean'
        ? partial.includeDateReverseTable
        : DEFAULT_REPORT_META.includeDateReverseTable,
    includeAllDetailTable:
      typeof partial?.includeAllDetailTable === 'boolean'
        ? partial.includeAllDetailTable
        : DEFAULT_REPORT_META.includeAllDetailTable,
  };
}

export function loadActiveRuleId(): string | null {
  const raw = readStorage(ACTIVE_RULE_STORAGE_KEY);
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed || null;
}

export function saveActiveRuleId(id: string | null): void {
  if (id && id.trim()) {
    writeStorage(ACTIVE_RULE_STORAGE_KEY, id.trim());
  } else {
    removeStorage(ACTIVE_RULE_STORAGE_KEY);
  }
}

export function loadReportMeta(): ReportMeta {
  const raw = readStorage(REPORT_META_STORAGE_KEY);
  if (!raw) return { ...DEFAULT_REPORT_META };
  try {
    const parsed = JSON.parse(raw);
    return normalizeReportMeta(parsed);
  } catch {
    return { ...DEFAULT_REPORT_META };
  }
}

export function saveReportMeta(meta: ReportMeta): void {
  writeStorage(REPORT_META_STORAGE_KEY, JSON.stringify(normalizeReportMeta(meta)));
}

export function hasLocalPersistedData(): boolean {
  return Boolean(
    readStorage(RULES_STORAGE_KEY) ||
      readStorage(HISTORY_STORAGE_KEY) ||
      readStorage(ACTIVE_RULE_STORAGE_KEY) ||
      readStorage(REPORT_META_STORAGE_KEY),
  );
}

export function exportPersistedAppState(): PersistedAppState {
  return {
    version: 1,
    updatedAt: formatNow(),
    rules: loadSavedRules(),
    history: loadRuleHistory(),
    activeRuleId: loadActiveRuleId(),
    reportMeta: loadReportMeta(),
  };
}

function sanitizeRulesArray(input: unknown): SavedRule[] {
  if (!Array.isArray(input)) return getBuiltinRules();
  const list = input
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string' && typeof (item as Record<string, unknown>).name === 'string',
    )
    .map((item) => ({
      id: String(item.id),
      name: String(item.name),
      description: typeof item.description === 'string' ? item.description : '',
      isBuiltin: Boolean(item.isBuiltin),
      config: normalizeRuleConfig(item.config as Partial<SavedRuleConfig>),
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
    }));
  return list.length > 0 ? list : getBuiltinRules();
}

function sanitizeHistoryArray(input: unknown): RuleHistoryEntry[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string' && Boolean((item as Record<string, unknown>).config),
    )
    .slice(0, MAX_HISTORY_ITEMS)
    .map((item) => ({
      id: String(item.id),
      ruleName: typeof item.ruleName === 'string' ? item.ruleName : '临时规则',
      source: (item.source as RuleHistoryEntry['source']) || 'manual',
      usedAt: typeof item.usedAt === 'string' ? item.usedAt : '',
      startDate: typeof item.startDate === 'string' ? item.startDate : '',
      endDate: typeof item.endDate === 'string' ? item.endDate : '',
      summary: typeof item.summary === 'string' ? item.summary : '',
      config: normalizeRuleConfig(item.config as Partial<SavedRuleConfig>),
    }));
}

/**
 * 将本地持久文件（Windows face-check-data.json / Android 私有文件）加载的状态写入前端缓存，
 * 过程中静默不触发回写循环。
 */
export function applyPersistedAppState(rawPayload: unknown): PersistedAppState {
  const obj = rawPayload && typeof rawPayload === 'object' ? (rawPayload as Record<string, unknown>) : {};
  const rules = sanitizeRulesArray(obj.rules);
  const history = sanitizeHistoryArray(obj.history);
  const rawActiveId = typeof obj.activeRuleId === 'string' && obj.activeRuleId.trim() ? obj.activeRuleId.trim() : null;
  const activeRuleId = rawActiveId && rules.some((r) => r.id === rawActiveId) ? rawActiveId : null;
  const reportMeta = normalizeReportMeta(obj.reportMeta as Partial<ReportMeta> | undefined);

  suppressChangeNotify = true;
  try {
    writeStorage(RULES_STORAGE_KEY, JSON.stringify(rules), false);
    writeStorage(HISTORY_STORAGE_KEY, JSON.stringify(history), false);
    if (activeRuleId) {
      writeStorage(ACTIVE_RULE_STORAGE_KEY, activeRuleId, false);
    } else {
      removeStorage(ACTIVE_RULE_STORAGE_KEY, false);
    }
    writeStorage(REPORT_META_STORAGE_KEY, JSON.stringify(reportMeta), false);
  } finally {
    suppressChangeNotify = false;
  }

  return {
    version: 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : formatNow(),
    rules,
    history,
    activeRuleId,
    reportMeta,
  };
}
