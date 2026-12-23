import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  History,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  describeRuleSummary,
  filterChannelsByQuery,
  mergeSelectedChannels,
  normalizeMonthlyParams,
} from '../core/checker';
import {
  createDefaultRuleConfig,
  exportRulesToJson,
  extractRuleConfig,
  normalizeRuleConfig,
} from '../core/ruleStorage';
import type {
  CheckMode,
  CheckOptions,
  EventTypeFilter,
  RuleHistoryEntry,
  SavedRule,
  SavedRuleConfig,
} from '../types';
import { saveExportedFile } from '../utils/fileExport';
import { encodeUtf8, readBlobAsText } from '../utils/fileRead';

export type RuleModalTab = 'create' | 'manage' | 'history';

interface RuleManagerModalProps {
  open: boolean;
  initialTab: RuleModalTab;
  rules: SavedRule[];
  history: RuleHistoryEntry[];
  activeRuleId: string | null;
  currentOptions: CheckOptions;
  availableChannels: string[];
  onClose: () => void;
  onCreateRule: (name: string, description: string, config: SavedRuleConfig, applyNow: boolean) => void;
  onUpdateRule: (id: string, name: string, description: string, config: SavedRuleConfig, applyNow: boolean) => void;
  onApplyRule: (rule: SavedRule) => void;
  onDuplicateRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onRestoreBuiltins: () => void;
  onImportRulesJson: (jsonText: string) => void;
  onApplyHistory: (entry: RuleHistoryEntry) => void;
  onSaveHistoryAsRule: (entry: RuleHistoryEntry) => void;
  onRecordCurrentHistory: () => void;
  onDeleteHistory: (id: string) => void;
  onClearHistory: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const MODE_LABELS: Record<CheckMode, string> = {
  daily: '每天至少N次',
  workdays: '仅工作日',
  exclude_holidays: '排除法定节假日',
  weekly: '每周至少N天',
  monthly: '每月范围至少N天',
};

const SOURCE_LABELS: Record<RuleHistoryEntry['source'], string> = {
  apply: '应用规则',
  create: '新建规则',
  export_word: '导出 Word',
  copy_notice: '复制通报',
  manual: '手动保存',
};

const MONTHLY_QUICK_PRESETS: { label: string; start: number; end: number; minDays: number }[] = [
  { label: '全月(1–31日) 20天', start: 1, end: 31, minDays: 20 },
  { label: '1–25日 15天', start: 1, end: 25, minDays: 15 },
  { label: '上半月(1–15日) 10天', start: 1, end: 15, minDays: 10 },
  { label: '下半月(16–31日) 10天', start: 16, end: 31, minDays: 10 },
];

export const RuleManagerModal: React.FC<RuleManagerModalProps> = ({
  open,
  initialTab,
  rules,
  history,
  activeRuleId,
  currentOptions,
  availableChannels,
  onClose,
  onCreateRule,
  onUpdateRule,
  onApplyRule,
  onDuplicateRule,
  onDeleteRule,
  onRestoreBuiltins,
  onImportRulesJson,
  onApplyHistory,
  onSaveHistoryAsRule,
  onRecordCurrentHistory,
  onDeleteHistory,
  onClearHistory,
  onNotify,
}) => {
  const [tab, setTab] = useState<RuleModalTab>(initialTab);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [formConfig, setFormConfig] = useState<SavedRuleConfig>(() =>
    extractRuleConfig(currentOptions),
  );
  const [modalChannelSearch, setModalChannelSearch] = useState('');
  const [manageSearch, setManageSearch] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // 每次打开弹窗时同步初始 Tab 与表单
  React.useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setEditingRuleId(null);
    setModalChannelSearch('');
    if (initialTab === 'create') {
      setRuleName('');
      setRuleDesc('');
      setFormConfig(extractRuleConfig(currentOptions));
    }
  }, [open, initialTab]);

  const filteredRules = useMemo(() => {
    const kw = manageSearch.trim().toLowerCase();
    if (!kw) return rules;
    return rules.filter(
      (r) =>
        r.name.toLowerCase().includes(kw) ||
        r.description.toLowerCase().includes(kw) ||
        MODE_LABELS[r.config.mode].toLowerCase().includes(kw),
    );
  }, [rules, manageSearch]);

  const filteredModalChannels = useMemo(
    () => filterChannelsByQuery(availableChannels, modalChannelSearch),
    [availableChannels, modalChannelSearch],
  );

  const selectedModalChannelSet = useMemo(
    () => new Set(formConfig.selectedChannels),
    [formConfig.selectedChannels],
  );

  if (!open) return null;

  const monthlyParams = normalizeMonthlyParams(formConfig);

  const startCreateNew = (fromCurrent: boolean) => {
    setEditingRuleId(null);
    setRuleName('');
    setRuleDesc('');
    setModalChannelSearch('');
    setFormConfig(fromCurrent ? extractRuleConfig(currentOptions) : createDefaultRuleConfig());
    setTab('create');
  };

  const startEditRule = (rule: SavedRule) => {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleDesc(rule.description);
    setModalChannelSearch('');
    setFormConfig(normalizeRuleConfig(rule.config));
    setTab('create');
  };

  const toggleModalChannel = (ch: string) => {
    const next = new Set(formConfig.selectedChannels);
    if (next.has(ch)) next.delete(ch);
    else next.add(ch);
    setFormConfig({ ...formConfig, selectedChannels: Array.from(next) });
  };

  const handleSubmitForm = (applyNow: boolean) => {
    const finalName = ruleName.trim() || `${MODE_LABELS[formConfig.mode]}自定义规则`;
    const normalized = normalizeRuleConfig(formConfig);
    if (editingRuleId) {
      onUpdateRule(editingRuleId, finalName, ruleDesc, normalized, applyNow);
      setEditingRuleId(null);
      if (applyNow) {
        onClose();
      } else {
        setTab('manage');
      }
    } else {
      onCreateRule(finalName, ruleDesc, normalized, applyNow);
      if (applyNow) {
        onClose();
      } else {
        setRuleName('');
        setRuleDesc('');
        setTab('manage');
      }
    }
  };

  const handleExportJson = async () => {
    try {
      const json = exportRulesToJson(rules);
      const bytes = encodeUtf8(json);
      const res = await saveExportedFile(bytes, '刷脸核查规则备份.json', 'application/json');
      onNotify(res.message, res.success ? 'success' : 'error');
    } catch (err) {
      onNotify(`导出规则失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readBlobAsText(file);
      onImportRulesJson(text);
    } catch (err) {
      onNotify(`读取导入文件失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel rule-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="inline-row" style={{ gap: 8 }}>
            <Layers size={18} color="#1e40af" />
            <h3 style={{ margin: 0, fontSize: 16 }}>核查规则中心（新增 / 管理 / 历史）</h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="关闭">
            <X size={15} />
            关闭
          </button>
        </div>

        <div className="rule-modal-tabs">
          <button
            type="button"
            className={`sub-tab-btn ${tab === 'create' ? 'active' : ''}`}
            onClick={() => setTab('create')}
          >
            <Plus size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            {editingRuleId ? '编辑规则' : '新增规则'}
          </button>
          <button
            type="button"
            className={`sub-tab-btn ${tab === 'manage' ? 'active' : ''}`}
            onClick={() => setTab('manage')}
          >
            <Layers size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            管理所有规则 ({rules.length})
          </button>
          <button
            type="button"
            className={`sub-tab-btn ${tab === 'history' ? 'active' : ''}`}
            onClick={() => setTab('history')}
          >
            <History size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            历史规则 ({history.length})
          </button>
        </div>

        <div className="modal-body">
          {/* ==================== Tab 1: 新增 / 编辑规则 ==================== */}
          {tab === 'create' && (
            <div>
              <div className="inline-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                <span className="helper-text" style={{ margin: 0 }}>
                  {editingRuleId
                    ? '正在编辑已保存的规则，修改后可保存并立即应用。'
                    : '可随意添加不同核查规则（如每月指定天数范围、工作日、指定通道等），本地离线永久保存。'}
                </span>
                {!editingRuleId && (
                  <div className="inline-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setFormConfig(extractRuleConfig(currentOptions))}
                    >
                      读取当前页面参数
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setFormConfig(createDefaultRuleConfig())}
                    >
                      重置默认参数
                    </button>
                  </div>
                )}
              </div>

              <div className="form-grid" style={{ marginBottom: 12 }}>
                <label className="form-field">
                  <span className="form-label">规则名称 *</span>
                  <input
                    type="text"
                    className="input"
                    placeholder="如：每月1-25日至少15天 / 西门安保每日必刷"
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                  />
                </label>

                <label className="form-field">
                  <span className="form-label">检查模式</span>
                  <select
                    className="select"
                    value={formConfig.mode}
                    onChange={(e) =>
                      setFormConfig({ ...formConfig, mode: e.target.value as CheckMode })
                    }
                  >
                    <option value="daily">每天至少一次 / N 次（含周末）</option>
                    <option value="workdays">仅工作日检查（自动排周末与法定节假日）</option>
                    <option value="exclude_holidays">排除法定节假日（周末仍检）</option>
                    <option value="weekly">每周至少 N 天</option>
                    <option value="monthly">每月指定日范围至少 N 天（如每月 1–25 日）</option>
                  </select>
                </label>
              </div>

              <label className="form-field" style={{ marginBottom: 12 }}>
                <span className="form-label">规则备注说明（可选）</span>
                <input
                  type="text"
                  className="input"
                  placeholder="例如：适用于外协安保月度考核，仅统计西门/南门通道"
                  value={ruleDesc}
                  onChange={(e) => setRuleDesc(e.target.value)}
                />
              </label>

              {/* 按模式动态参数 */}
              <div className="calendar-box" style={{ marginTop: 0, marginBottom: 12 }}>
                <div className="form-grid">
                  <label className="form-field">
                    <span className="form-label">每日最少有效刷脸次数</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      className="input"
                      value={formConfig.minDailyCount}
                      onChange={(e) =>
                        setFormConfig({
                          ...formConfig,
                          minDailyCount: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                    />
                  </label>

                  {formConfig.mode === 'weekly' && (
                    <label className="form-field">
                      <span className="form-label">每周最少达标天数（1–7）</span>
                      <input
                        type="number"
                        min={1}
                        max={7}
                        className="input"
                        value={formConfig.minWeeklyDays}
                        onChange={(e) =>
                          setFormConfig({
                            ...formConfig,
                            minWeeklyDays: Math.min(7, Math.max(1, Number(e.target.value) || 1)),
                          })
                        }
                      />
                    </label>
                  )}

                  {formConfig.mode === 'monthly' && (
                    <>
                      <label className="form-field">
                        <span className="form-label">每月起始日（1–31 日）</span>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          className="input"
                          value={monthlyParams.monthlyDayStart}
                          onChange={(e) => {
                            const start = Math.min(31, Math.max(1, Number(e.target.value) || 1));
                            setFormConfig({
                              ...formConfig,
                              monthlyDayStart: start,
                              monthlyDayEnd: Math.max(start, monthlyParams.monthlyDayEnd),
                            });
                          }}
                        />
                      </label>
                      <label className="form-field">
                        <span className="form-label">每月结束日（1–31 日）</span>
                        <input
                          type="number"
                          min={monthlyParams.monthlyDayStart}
                          max={31}
                          className="input"
                          value={monthlyParams.monthlyDayEnd}
                          onChange={(e) =>
                            setFormConfig({
                              ...formConfig,
                              monthlyDayEnd: Math.min(
                                31,
                                Math.max(monthlyParams.monthlyDayStart, Number(e.target.value) || 31),
                              ),
                            })
                          }
                        />
                      </label>
                      <label className="form-field">
                        <span className="form-label">每月最少达标天数</span>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          className="input"
                          value={monthlyParams.minMonthlyDays}
                          onChange={(e) =>
                            setFormConfig({
                              ...formConfig,
                              minMonthlyDays: Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                </div>

                {formConfig.mode === 'monthly' && (
                  <div className="inline-row" style={{ marginTop: 10, gap: 6 }}>
                    <span className="form-label">常用月度范围快捷填：</span>
                    {MONTHLY_QUICK_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        className="chip-btn"
                        onClick={() =>
                          setFormConfig({
                            ...formConfig,
                            monthlyDayStart: p.start,
                            monthlyDayEnd: p.end,
                            minMonthlyDays: p.minDays,
                          })
                        }
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}

                <hr className="section-divider" />

                <div className="form-grid">
                  <label className="form-field">
                    <span className="form-label">短时间连刷去重间隔</span>
                    <select
                      className="select"
                      value={formConfig.dedupSeconds}
                      onChange={(e) =>
                        setFormConfig({ ...formConfig, dedupSeconds: Number(e.target.value) })
                      }
                    >
                      <option value={0}>不去重</option>
                      <option value={30}>30 秒内计 1 次</option>
                      <option value={60}>60 秒内计 1 次</option>
                      <option value={180}>3 分钟内计 1 次</option>
                      <option value={300}>5 分钟内计 1 次</option>
                    </select>
                  </label>

                  <label className="form-field">
                    <span className="form-label">进/出门事件要求</span>
                    <select
                      className="select"
                      value={formConfig.eventTypeFilter}
                      onChange={(e) =>
                        setFormConfig({
                          ...formConfig,
                          eventTypeFilter: e.target.value as EventTypeFilter,
                        })
                      }
                    >
                      <option value="all">不限（进门/出门均有效）</option>
                      <option value="in">仅计「进门」</option>
                      <option value="out">仅计「出门」</option>
                      <option value="pair">每日「进门+出门」成对</option>
                    </select>
                  </label>

                  <div className="form-field" style={{ justifyContent: 'center' }}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={formConfig.useCnHolidays}
                        onChange={(e) =>
                          setFormConfig({ ...formConfig, useCnHolidays: e.target.checked })
                        }
                      />
                      <span>启用 2024–2027 中国法定节假日</span>
                    </label>
                    <label className="checkbox-row" style={{ marginTop: 6 }}>
                      <input
                        type="checkbox"
                        checked={formConfig.excludeFailed}
                        onChange={(e) =>
                          setFormConfig({ ...formConfig, excludeFailed: e.target.checked })
                        }
                      />
                      <span>排除含「失败原因」的记录</span>
                    </label>
                  </div>
                </div>

                <div style={{ marginTop: 10 }}>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={formConfig.timeWindowEnabled}
                      onChange={(e) =>
                        setFormConfig({ ...formConfig, timeWindowEnabled: e.target.checked })
                      }
                    />
                    <span>限定每日有效刷脸时段</span>
                  </label>
                  {formConfig.timeWindowEnabled && (
                    <div className="inline-row" style={{ marginTop: 8, maxWidth: 320 }}>
                      <input
                        type="time"
                        className="input"
                        style={{ flex: 1 }}
                        value={formConfig.timeWindowStart}
                        onChange={(e) =>
                          setFormConfig({ ...formConfig, timeWindowStart: e.target.value })
                        }
                      />
                      <span>至</span>
                      <input
                        type="time"
                        className="input"
                        style={{ flex: 1 }}
                        value={formConfig.timeWindowEnd}
                        onChange={(e) =>
                          setFormConfig({ ...formConfig, timeWindowEnd: e.target.value })
                        }
                      />
                    </div>
                  )}
                </div>

                {/* 规则绑定通道（支持搜索多选，清空搜索保留已选） */}
                {availableChannels.length > 0 && (
                  <div className="channel-filter-section">
                    <div className="inline-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <span className="form-label">
                        规则限定门禁通道（已选 {formConfig.selectedChannels.length} 个，未选表示不限）
                      </span>
                      <div className="inline-row" style={{ gap: 6 }}>
                        {filteredModalChannels.some((ch) => !selectedModalChannelSet.has(ch)) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() =>
                              setFormConfig({
                                ...formConfig,
                                selectedChannels: mergeSelectedChannels(
                                  formConfig.selectedChannels,
                                  filteredModalChannels,
                                ),
                              })
                            }
                          >
                            全选匹配项
                          </button>
                        )}
                        {formConfig.selectedChannels.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => setFormConfig({ ...formConfig, selectedChannels: [] })}
                          >
                            清空已选
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="channel-search-row">
                      <div className="channel-search-box">
                        <Search size={14} className="channel-search-icon" />
                        <input
                          type="text"
                          className="input channel-search-input"
                          value={modalChannelSearch}
                          onChange={(e) => setModalChannelSearch(e.target.value)}
                          placeholder="搜索通道名称，多选后清空搜索仍保留"
                        />
                        {modalChannelSearch.length > 0 && (
                          <button
                            type="button"
                            className="channel-search-clear"
                            onClick={() => setModalChannelSearch('')}
                          >
                            <X size={13} />
                            <span>清空</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {formConfig.selectedChannels.length > 0 && (
                      <div className="selected-channels-bar">
                        <div className="selected-channels-tags">
                          {formConfig.selectedChannels.map((ch) => (
                            <button
                              key={ch}
                              type="button"
                              className="selected-channel-tag"
                              onClick={() => toggleModalChannel(ch)}
                            >
                              <span>{ch}</span>
                              <X size={12} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="chip-list channel-option-list" style={{ maxHeight: 130 }}>
                      {filteredModalChannels.map((ch) => {
                        const active = selectedModalChannelSet.has(ch);
                        return (
                          <button
                            key={ch}
                            type="button"
                            className={`chip-btn channel-option-btn ${active ? 'selected' : ''}`}
                            onClick={() => toggleModalChannel(ch)}
                          >
                            <span className={`channel-checkbox-box ${active ? 'checked' : ''}`}>
                              {active && <Check size={11} strokeWidth={3} />}
                            </span>
                            <span>{ch}</span>
                          </button>
                        );
                      })}
                      {filteredModalChannels.length === 0 && (
                        <span className="helper-text" style={{ margin: 0 }}>
                          未匹配到包含「{modalChannelSearch}」的通道
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="rule-preview-box">
                <strong>规则预览：</strong>
                {describeRuleSummary({
                  ...formConfig,
                  startDate: currentOptions.startDate,
                  endDate: currentOptions.endDate,
                })}
              </div>

              <div className="inline-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
                {editingRuleId && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setEditingRuleId(null);
                      setTab('manage');
                    }}
                  >
                    取消编辑
                  </button>
                )}
                <button type="button" className="btn" onClick={() => handleSubmitForm(false)}>
                  {editingRuleId ? '仅保存修改' : '仅保存到规则库'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleSubmitForm(true)}
                >
                  <Check size={15} />
                  {editingRuleId ? '保存并立即应用' : '添加并立即应用'}
                </button>
              </div>
            </div>
          )}

          {/* ==================== Tab 2: 管理所有规则 ==================== */}
          {tab === 'manage' && (
            <div>
              <div className="inline-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                <div className="channel-search-box" style={{ maxWidth: 320 }}>
                  <Search size={14} className="channel-search-icon" />
                  <input
                    type="text"
                    className="input channel-search-input"
                    style={{ paddingRight: 36 }}
                    value={manageSearch}
                    onChange={(e) => setManageSearch(e.target.value)}
                    placeholder="搜索已保存的规则名称或模式..."
                  />
                </div>

                <div className="inline-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => startCreateNew(true)}
                  >
                    <Plus size={14} />
                    新增规则
                  </button>
                  <button type="button" className="btn btn-sm" onClick={handleExportJson}>
                    <Download size={14} />
                    导出 JSON
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => importInputRef.current?.click()}
                  >
                    <Upload size={14} />
                    导入 JSON
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={handleImportFileChange}
                  />
                  <button type="button" className="btn btn-sm btn-ghost" onClick={onRestoreBuiltins}>
                    <RotateCcw size={13} />
                    恢复预设
                  </button>
                </div>
              </div>

              <div className="rule-card-list">
                {filteredRules.map((rule) => {
                  const isActive = activeRuleId === rule.id;
                  const summary = describeRuleSummary({
                    ...rule.config,
                    startDate: currentOptions.startDate,
                    endDate: currentOptions.endDate,
                  });
                  return (
                    <div
                      key={rule.id}
                      className={`rule-item-card ${isActive ? 'active' : ''}`}
                    >
                      <div className="rule-item-header">
                        <div className="inline-row" style={{ gap: 6 }}>
                          <strong className="rule-item-title">{rule.name}</strong>
                          <span className="badge badge-info">{MODE_LABELS[rule.config.mode]}</span>
                          {rule.isBuiltin ? (
                            <span className="badge" style={{ background: '#e2e8f0', color: '#475569' }}>
                              内置预设
                            </span>
                          ) : (
                            <span className="badge" style={{ background: '#ede9fe', color: '#5b21b6' }}>
                              自定义
                            </span>
                          )}
                          {isActive && <span className="badge badge-ok">当前生效</span>}
                        </div>
                        <span className="helper-text" style={{ margin: 0 }}>
                          {rule.updatedAt ? `更新：${rule.updatedAt}` : ''}
                        </span>
                      </div>

                      {rule.description && (
                        <p className="rule-item-desc">{rule.description}</p>
                      )}
                      <p className="rule-item-summary">{summary}</p>

                      <div className="rule-item-actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${isActive ? '' : 'btn-primary'}`}
                          onClick={() => {
                            onApplyRule(rule);
                            onClose();
                          }}
                        >
                          <Check size={13} />
                          {isActive ? '重新应用' : '应用此规则'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => startEditRule(rule)}
                        >
                          <Edit3 size={13} />
                          编辑
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onDuplicateRule(rule.id)}
                        >
                          <Copy size={13} />
                          复制
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm rule-btn-danger"
                          onClick={() => onDeleteRule(rule.id)}
                        >
                          <Trash2 size={13} />
                          删除
                        </button>
                      </div>
                    </div>
                  );
                })}

                {filteredRules.length === 0 && (
                  <div className="channel-empty-tip" style={{ justifyContent: 'center', padding: 24 }}>
                    未找到匹配的规则，可点击上方「新增规则」创建一条自定义规则。
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== Tab 3: 历史规则 ==================== */}
          {tab === 'history' && (
            <div>
              <div className="inline-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                <span className="helper-text" style={{ margin: 0 }}>
                  自动记录每次应用规则、导出 Word 报告或复制通报时的完整规则快照（最多保留最近 50 条）。
                </span>
                <div className="inline-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={onRecordCurrentHistory}
                  >
                    <BookmarkPlus size={14} />
                    保存当前设置到历史
                  </button>
                  {history.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm rule-btn-danger"
                      onClick={onClearHistory}
                    >
                      <Trash2 size={13} />
                      清空历史
                    </button>
                  )}
                </div>
              </div>

              <div className="rule-card-list">
                {history.map((item) => (
                  <div key={item.id} className="rule-item-card">
                    <div className="rule-item-header">
                      <div className="inline-row" style={{ gap: 6 }}>
                        <strong className="rule-item-title">{item.ruleName}</strong>
                        <span className="badge badge-info">{MODE_LABELS[item.config.mode]}</span>
                        <span className="badge" style={{ background: '#f1f5f9', color: '#475569' }}>
                          {SOURCE_LABELS[item.source] || '历史记录'}
                        </span>
                      </div>
                      <span className="inline-row helper-text" style={{ margin: 0, gap: 4 }}>
                        <Clock size={12} />
                        {item.usedAt}
                      </span>
                    </div>

                    {(item.startDate || item.endDate) && (
                      <p className="rule-item-desc">
                        当时核查日期区间：{item.startDate || '-'} 至 {item.endDate || '-'}
                      </p>
                    )}
                    <p className="rule-item-summary">{item.summary}</p>

                    <div className="rule-item-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          onApplyHistory(item);
                          onClose();
                        }}
                      >
                        <RotateCcw size={13} />
                        一键恢复使用
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSaveHistoryAsRule(item)}
                      >
                        <BookmarkPlus size={13} />
                        另存为常用规则
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm rule-btn-danger"
                        onClick={() => onDeleteHistory(item.id)}
                      >
                        <Trash2 size={13} />
                        删除
                      </button>
                    </div>
                  </div>
                ))}

                {history.length === 0 && (
                  <div className="channel-empty-tip" style={{ justifyContent: 'center', padding: 24 }}>
                    暂无历史规则记录。应用任意规则、导出 Word 报告或点击上方「保存当前设置到历史」后将自动记录。
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
