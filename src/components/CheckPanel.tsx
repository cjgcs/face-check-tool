import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Filter,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  describeRuleSummary,
  filterChannelsByQuery,
  mergeSelectedChannels,
  parseExtraNames,
  runComplianceCheck,
} from '../core/checker';
import { groupRecordsByPerson } from '../core/parser';
import { buildPlainTextNotice, buildWordReport } from '../core/wordExporter';
import type {
  CheckMode,
  CheckOptions,
  EventTypeFilter,
  ParsedDataset,
  ReportMeta,
} from '../types';
import { saveExportedFile } from '../utils/fileExport';
import { HolidayCalendar } from './HolidayCalendar';

interface CheckPanelProps {
  dataset: ParsedDataset;
  options: CheckOptions;
  meta: ReportMeta;
  onChangeOptions: (next: CheckOptions) => void;
  onChangeMeta: (next: ReportMeta) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const MODE_LIST: { value: CheckMode; title: string; desc: string }[] = [
  { value: 'daily', title: '每天至少一次/N次', desc: '区间内每一天（含周末）均需达标，可手动排除日期' },
  { value: 'workdays', title: '仅工作日检查', desc: '自动排除周末与法定节假日，自动纳入调休补班日' },
  { value: 'exclude_holidays', title: '排除法定节假日', desc: '周末仍需刷脸，仅跳过中国法定节假日与手动排除日' },
  { value: 'weekly', title: '每周至少 N 天', desc: '按自然周统计，每周累计达标天数满足要求即合格' },
];

export const CheckPanel: React.FC<CheckPanelProps> = ({
  dataset,
  options,
  meta,
  onChangeOptions,
  onChangeMeta,
  onNotify,
}) => {
  const [showCalendar, setShowCalendar] = useState(false);
  const [showAdvancedFilter, setShowAdvancedFilter] = useState(false);
  const [showPeoplePanel, setShowPeoplePanel] = useState(false);
  const [channelSearch, setChannelSearch] = useState('');
  const [extraText, setExtraText] = useState(options.extraPersonNames.join('\n'));
  const [resultTab, setResultTab] = useState<'abnormal' | 'byDate' | 'all' | 'notice'>('abnormal');
  const [exportingWord, setExportingWord] = useState(false);

  useEffect(() => {
    setChannelSearch('');
  }, [dataset]);

  const allGroups = useMemo(() => groupRecordsByPerson(dataset.records, 'asc'), [dataset.records]);

  const report = useMemo(() => runComplianceCheck(dataset, options), [dataset, options]);
  const plainNotice = useMemo(() => buildPlainTextNotice(report, meta), [report, meta]);

  const excludedPersonSet = useMemo(
    () => new Set(options.excludedPersonKeys),
    [options.excludedPersonKeys],
  );

  const selectedChannelSet = useMemo(
    () => new Set(options.selectedChannels),
    [options.selectedChannels],
  );

  const filteredChannels = useMemo(
    () => filterChannelsByQuery(dataset.channels, channelSearch),
    [dataset.channels, channelSearch],
  );

  const unselectedFilteredChannels = useMemo(
    () => filteredChannels.filter((ch) => !selectedChannelSet.has(ch)),
    [filteredChannels, selectedChannelSet],
  );

  const toggleExcludePerson = (key: string) => {
    const next = new Set(options.excludedPersonKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChangeOptions({ ...options, excludedPersonKeys: Array.from(next) });
  };

  const toggleChannel = (ch: string) => {
    const next = new Set(options.selectedChannels);
    if (next.has(ch)) next.delete(ch);
    else next.add(ch);
    onChangeOptions({ ...options, selectedChannels: Array.from(next) });
  };

  const handleExtraTextChange = (val: string) => {
    setExtraText(val);
    onChangeOptions({ ...options, extraPersonNames: parseExtraNames(val) });
  };

  const handleExportWord = async () => {
    setExportingWord(true);
    try {
      const res = await buildWordReport(report, meta);
      const saveRes = await saveExportedFile(
        res.bytes,
        res.fileName,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      onNotify(saveRes.message, saveRes.success ? 'success' : 'error');
    } catch (err) {
      onNotify(`生成 Word 报告失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setExportingWord(false);
    }
  };

  const handleCopyNotice = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(plainNotice);
      } else {
        const ta = document.createElement('textarea');
        ta.value = plainNotice;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      onNotify('通报文本已复制，可直接粘贴发送至微信/钉钉群', 'success');
    } catch {
      onNotify('复制失败，请手动选中文本框内容复制', 'error');
    }
  };

  return (
    <div>
      {/* 1. 检查规则设置卡 */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ShieldCheck size={18} color="#1e40af" />
            功能二：刷脸合规检查规则设置
          </h2>
          <span className="badge badge-info">
            应检 {report.requiredDates.length} 天 / 排除 {report.excludedDates.length} 天
          </span>
        </div>

        <div className="mode-grid">
          {MODE_LIST.map((m) => (
            <button
              key={m.value}
              type="button"
              className={`mode-card ${options.mode === m.value ? 'active' : ''}`}
              onClick={() => onChangeOptions({ ...options, mode: m.value })}
            >
              <div className="mode-card-title">{m.title}</div>
              <div className="mode-card-desc">{m.desc}</div>
            </button>
          ))}
        </div>

        <div className="form-grid">
          <label className="form-field">
            <span className="form-label">核查开始日期</span>
            <input
              type="date"
              className="input"
              value={options.startDate}
              onChange={(e) => onChangeOptions({ ...options, startDate: e.target.value })}
            />
          </label>

          <label className="form-field">
            <span className="form-label">核查结束日期</span>
            <input
              type="date"
              className="input"
              value={options.endDate}
              onChange={(e) => onChangeOptions({ ...options, endDate: e.target.value })}
            />
          </label>

          <label className="form-field">
            <span className="form-label">每日最少有效刷脸次数</span>
            <input
              type="number"
              min={1}
              max={20}
              className="input"
              value={options.minDailyCount}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  minDailyCount: Math.max(1, Number(e.target.value) || 1),
                })
              }
            />
          </label>

          {options.mode === 'weekly' && (
            <label className="form-field">
              <span className="form-label">每周最少达标天数</span>
              <input
                type="number"
                min={1}
                max={7}
                className="input"
                value={options.minWeeklyDays}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    minWeeklyDays: Math.min(7, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
              />
            </label>
          )}
        </div>

        <div className="inline-row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={options.useCnHolidays}
              onChange={(e) => onChangeOptions({ ...options, useCnHolidays: e.target.checked })}
            />
            <span>启用内置 2024–2027 中国法定节假日与调休补班日历（离线可用）</span>
          </label>

          <div className="inline-row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowCalendar((v) => !v)}
            >
              <Calendar size={14} />
              可视化日历微调
              {(options.customExcludedDates.length > 0 || options.customIncludedDates.length > 0) &&
                ` (${options.customExcludedDates.length + options.customIncludedDates.length})`}
              {showCalendar ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowAdvancedFilter((v) => !v)}
            >
              <Filter size={14} />
              清洗与通道过滤
              {options.selectedChannels.length > 0 && ` (${options.selectedChannels.length} 通道)`}
              {showAdvancedFilter ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowPeoplePanel((v) => !v)}
            >
              <Users size={14} />
              应检人员与补充名单
              {showPeoplePanel ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          </div>
        </div>

        {/* 可视化日历微调 */}
        {showCalendar && (
          <HolidayCalendar
            startDate={options.startDate}
            endDate={options.endDate}
            mode={options.mode}
            useCnHolidays={options.useCnHolidays}
            customExcludedDates={options.customExcludedDates}
            customIncludedDates={options.customIncludedDates}
            onChangeCustomDates={(excluded, included) =>
              onChangeOptions({
                ...options,
                customExcludedDates: excluded,
                customIncludedDates: included,
              })
            }
          />
        )}

        {/* 数据清洗与通道过滤（仅作用于功能 2） */}
        {showAdvancedFilter && (
          <div className="calendar-box">
            <div className="form-grid">
              <label className="form-field">
                <span className="form-label">短时间连刷去重间隔（秒）</span>
                <select
                  className="select"
                  value={options.dedupSeconds}
                  onChange={(e) =>
                    onChangeOptions({ ...options, dedupSeconds: Number(e.target.value) })
                  }
                >
                  <option value={0}>不去重（每条有效记录都计数）</option>
                  <option value={30}>30 秒内连刷计为 1 次（推荐防连拍）</option>
                  <option value={60}>60 秒内连刷计为 1 次</option>
                  <option value={180}>3 分钟内连刷计为 1 次</option>
                  <option value={300}>5 分钟内连刷计为 1 次</option>
                </select>
              </label>

              <label className="form-field">
                <span className="form-label">进/出门事件要求</span>
                <select
                  className="select"
                  value={options.eventTypeFilter}
                  onChange={(e) =>
                    onChangeOptions({
                      ...options,
                      eventTypeFilter: e.target.value as EventTypeFilter,
                    })
                  }
                >
                  <option value="all">不限（进门/出门均计有效）</option>
                  <option value="in">仅计「进门」记录</option>
                  <option value="out">仅计「出门」记录</option>
                  <option value="pair">要求每日「进门 + 出门」成对各至少 1 次</option>
                </select>
              </label>

              <div className="form-field" style={{ justifyContent: 'center' }}>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={options.excludeFailed}
                    onChange={(e) =>
                      onChangeOptions({ ...options, excludeFailed: e.target.checked })
                    }
                  />
                  <span>自动排除含「失败原因」的无效记录</span>
                </label>
                <label className="checkbox-row" style={{ marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={options.timeWindowEnabled}
                    onChange={(e) =>
                      onChangeOptions({ ...options, timeWindowEnabled: e.target.checked })
                    }
                  />
                  <span>仅统计指定每日时段内的刷脸</span>
                </label>
              </div>

              {options.timeWindowEnabled && (
                <div className="form-field">
                  <span className="form-label">有效时间段（支持跨夜如 22:00-06:00）</span>
                  <div className="inline-row">
                    <input
                      type="time"
                      className="input"
                      style={{ flex: 1 }}
                      value={options.timeWindowStart}
                      onChange={(e) =>
                        onChangeOptions({ ...options, timeWindowStart: e.target.value })
                      }
                    />
                    <span>至</span>
                    <input
                      type="time"
                      className="input"
                      style={{ flex: 1 }}
                      value={options.timeWindowEnd}
                      onChange={(e) =>
                        onChangeOptions({ ...options, timeWindowEnd: e.target.value })
                      }
                    />
                  </div>
                </div>
              )}
            </div>

            {dataset.channels.length > 0 && (
              <div className="channel-filter-section">
                <div className="inline-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                  <span className="form-label">
                    限定门禁通道（未选表示全部通道均有效，已选 {options.selectedChannels.length} / 共 {dataset.channels.length} 个）
                  </span>
                  <div className="inline-row" style={{ gap: 6 }}>
                    {unselectedFilteredChannels.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() =>
                          onChangeOptions({
                            ...options,
                            selectedChannels: mergeSelectedChannels(
                              options.selectedChannels,
                              filteredChannels,
                            ),
                          })
                        }
                      >
                        {channelSearch.trim()
                          ? `全选匹配项 (+${unselectedFilteredChannels.length})`
                          : `全选全部 (+${unselectedFilteredChannels.length})`}
                      </button>
                    )}
                    {options.selectedChannels.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => onChangeOptions({ ...options, selectedChannels: [] })}
                      >
                        清空已选（全通道）
                      </button>
                    )}
                  </div>
                </div>

                {/* 通道搜索框：清空搜索词不影响已勾选的通道 */}
                <div className="channel-search-row">
                  <div className="channel-search-box">
                    <Search size={15} className="channel-search-icon" />
                    <input
                      type="text"
                      className="input channel-search-input"
                      value={channelSearch}
                      onChange={(e) => setChannelSearch(e.target.value)}
                      placeholder="输入关键词搜索门禁通道名称（支持空格分隔多词），选好后清空搜索仍保留已选项"
                      aria-label="搜索门禁通道名称"
                    />
                    {channelSearch.length > 0 && (
                      <button
                        type="button"
                        className="channel-search-clear"
                        title="清空搜索框（保留已选通道）"
                        aria-label="清空搜索框"
                        onClick={() => setChannelSearch('')}
                      >
                        <X size={14} />
                        <span>清空搜索</span>
                      </button>
                    )}
                  </div>
                  <span className="channel-search-count">
                    {channelSearch.trim()
                      ? `匹配 ${filteredChannels.length} / ${dataset.channels.length} 个`
                      : `共 ${dataset.channels.length} 个通道`}
                  </span>
                </div>

                {/* 已选通道汇总条（始终可见，清空搜索后仍清晰保留） */}
                {options.selectedChannels.length > 0 && (
                  <div className="selected-channels-bar">
                    <span className="selected-channels-label">
                      已选通道（{options.selectedChannels.length}，清空搜索后仍保留）：
                    </span>
                    <div className="selected-channels-tags">
                      {options.selectedChannels.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          className="selected-channel-tag"
                          title="点击取消选择此通道"
                          onClick={() => toggleChannel(ch)}
                        >
                          <span>{ch}</span>
                          <X size={12} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 搜索匹配后的通道名称多选列表 */}
                {filteredChannels.length > 0 ? (
                  <div className="chip-list channel-option-list" role="group" aria-label="门禁通道多选列表">
                    {filteredChannels.map((ch) => {
                      const active = selectedChannelSet.has(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          aria-pressed={active}
                          className={`chip-btn channel-option-btn ${active ? 'selected' : ''}`}
                          onClick={() => toggleChannel(ch)}
                        >
                          <span className={`channel-checkbox-box ${active ? 'checked' : ''}`}>
                            {active && <Check size={11} strokeWidth={3} />}
                          </span>
                          <span>{ch}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="channel-empty-tip">
                    <span>未找到包含「{channelSearch.trim()}」的门禁通道</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setChannelSearch('')}
                    >
                      清空搜索（保留已选）
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 人员排除与补充应检名单 */}
        {showPeoplePanel && (
          <div className="calendar-box">
            <div style={{ marginBottom: 12 }}>
              <div className="inline-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <span className="form-label">
                  点击人员可将其从本次核查中排除（已排除 {options.excludedPersonKeys.length} 人）
                </span>
                {options.excludedPersonKeys.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => onChangeOptions({ ...options, excludedPersonKeys: [] })}
                  >
                    恢复全员
                  </button>
                )}
              </div>
              <div className="chip-list">
                {allGroups.map((g) => {
                  const isExcluded = excludedPersonSet.has(g.key);
                  return (
                    <button
                      key={g.key}
                      type="button"
                      className={`chip-btn ${isExcluded ? 'excluded' : ''}`}
                      onClick={() => toggleExcludePerson(g.key)}
                    >
                      {g.displayName}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="form-field">
              <span className="form-label">
                补充应检人员名单（可选，每行一个姓名或用逗号/空格分隔）
              </span>
              <textarea
                className="textarea"
                placeholder="例如：张三、李四、王五&#10;名单中未出现在 Excel 里的人员将自动标为全程未刷脸"
                value={extraText}
                onChange={(e) => handleExtraTextChange(e.target.value)}
              />
            </label>
          </div>
        )}

        <p className="helper-text" style={{ marginTop: 10 }}>
          当前生效规则：{describeRuleSummary(options)}
        </p>
      </section>

      {/* 2. 核查结果预览与 Word 导出卡 */}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            {report.abnormalPeopleCount === 0 ? (
              <CheckCircle2 size={18} color="#059669" />
            ) : (
              <AlertTriangle size={18} color="#dc2626" />
            )}
            核查结果预览与 Word 报告导出
          </h2>
          <div className="inline-row">
            <button type="button" className="btn" onClick={handleCopyNotice}>
              <Copy size={15} />
              复制通报文本
            </button>
            <button
              type="button"
              className="btn btn-success"
              disabled={exportingWord}
              onClick={handleExportWord}
            >
              <FileText size={16} />
              {exportingWord ? '正在生成 Word...' : '导出 Word 核查报告 (.docx)'}
            </button>
          </div>
        </div>

        {/* 概况 KPI */}
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">应检总人数</div>
            <div className="kpi-value">{report.totalPeople} 人</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">达标人数</div>
            <div className="kpi-value ok">{report.compliantPeopleCount} 人</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">异常 / 缺刷人数</div>
            <div className={`kpi-value ${report.abnormalPeopleCount > 0 ? 'bad' : 'ok'}`}>
              {report.abnormalPeopleCount} 人
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">整体达标率</div>
            <div className="kpi-value primary">{report.overallComplianceRate}%</div>
          </div>
        </div>

        {/* Word 报告版式自定义 */}
        <div className="calendar-box" style={{ marginTop: 0, marginBottom: 14 }}>
          <div className="form-grid">
            <label className="form-field">
              <span className="form-label">Word 报告标题</span>
              <input
                type="text"
                className="input"
                value={meta.title}
                onChange={(e) => onChangeMeta({ ...meta, title: e.target.value })}
              />
            </label>
            <label className="form-field">
              <span className="form-label">核查单位（可选）</span>
              <input
                type="text"
                className="input"
                placeholder="如：保卫部 / 华威核睿项目部"
                value={meta.organization}
                onChange={(e) => onChangeMeta({ ...meta, organization: e.target.value })}
              />
            </label>
            <label className="form-field">
              <span className="form-label">核查人 / 落款（可选）</span>
              <input
                type="text"
                className="input"
                placeholder="如：值班主管"
                value={meta.author}
                onChange={(e) => onChangeMeta({ ...meta, author: e.target.value })}
              />
            </label>
          </div>
          <div className="inline-row" style={{ marginTop: 10 }}>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={meta.includeDateReverseTable}
                onChange={(e) =>
                  onChangeMeta({ ...meta, includeDateReverseTable: e.target.checked })
                }
              />
              <span>附「按日期反查表」（每日缺刷人员名单）</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={meta.includeAllDetailTable}
                onChange={(e) =>
                  onChangeMeta({ ...meta, includeAllDetailTable: e.target.checked })
                }
              />
              <span>附「全员核查明细表」（含达标人员）</span>
            </label>
          </div>
        </div>

        {/* 结果多视图切换 */}
        <div className="sub-tabs">
          <button
            type="button"
            className={`sub-tab-btn ${resultTab === 'abnormal' ? 'active' : ''}`}
            onClick={() => setResultTab('abnormal')}
          >
            异常人员汇总 ({report.abnormalPeopleCount})
          </button>
          {options.mode !== 'weekly' && (
            <button
              type="button"
              className={`sub-tab-btn ${resultTab === 'byDate' ? 'active' : ''}`}
              onClick={() => setResultTab('byDate')}
            >
              按日期反查 ({report.dateSummaries.length} 天有异常)
            </button>
          )}
          <button
            type="button"
            className={`sub-tab-btn ${resultTab === 'all' ? 'active' : ''}`}
            onClick={() => setResultTab('all')}
          >
            全员明细 ({report.totalPeople})
          </button>
          <button
            type="button"
            className={`sub-tab-btn ${resultTab === 'notice' ? 'active' : ''}`}
            onClick={() => setResultTab('notice')}
          >
            微信/钉钉文本通报
          </button>
        </div>

        {resultTab === 'abnormal' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>序号</th>
                  <th>姓名</th>
                  <th>人员编号</th>
                  <th>部门/单位</th>
                  <th>{options.mode === 'weekly' ? '不达标周数' : '缺刷/异常天数'}</th>
                  <th>具体缺刷日期与原因</th>
                </tr>
              </thead>
              <tbody>
                {report.abnormalPeople.map((p, idx) => (
                  <tr key={p.key}>
                    <td>{idx + 1}</td>
                    <td>
                      <strong>{p.displayName}</strong>
                      {p.isExtraOnly && (
                        <span className="badge badge-warn" style={{ marginLeft: 6 }}>
                          补充名单
                        </span>
                      )}
                    </td>
                    <td>{p.personCode || '-'}</td>
                    <td>{p.department || '-'}</td>
                    <td>
                      <span className="badge badge-bad">
                        {options.mode === 'weekly'
                          ? `${p.failedWeeks.length}/${p.weekDetails.length} 周`
                          : `${p.missingDaysCount}/${p.requiredDaysCount} 天`}
                      </span>
                    </td>
                    <td style={{ color: '#991b1b' }}>
                      {options.mode === 'weekly'
                        ? p.failedWeeks
                            .map((w) => `${w.weekLabel}（实刷${w.activeDays}天/需${w.requiredDays}天）`)
                            .join('；')
                        : p.missingDaysCount === p.requiredDaysCount && p.requiredDaysCount > 1
                          ? `全程未达标（共 ${p.requiredDaysCount} 天）`
                          : p.missingDetails
                              .map((d) =>
                                d.reason === '未刷脸'
                                  ? d.date.slice(5)
                                  : `${d.date.slice(5)}(${d.reason})`,
                              )
                              .join('、')}
                    </td>
                  </tr>
                ))}
                {report.abnormalPeople.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: '#059669', padding: 26 }}>
                      全员均已达标，本次核查无异常/漏刷人员！
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {resultTab === 'byDate' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>星期</th>
                  <th>异常人数</th>
                  <th>未达标人员名单</th>
                </tr>
              </thead>
              <tbody>
                {report.dateSummaries.map((ds) => (
                  <tr key={ds.date}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <strong>{ds.date}</strong>
                    </td>
                    <td>{ds.weekdayLabel}</td>
                    <td>
                      <span className="badge badge-bad">{ds.missingCount} 人</span>
                    </td>
                    <td>
                      {ds.missingPeople
                        .map((m) =>
                          m.reason === '未刷脸' ? m.displayName : `${m.displayName}(${m.reason})`,
                        )
                        .join('、')}
                    </td>
                  </tr>
                ))}
                {report.dateSummaries.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: '#059669', padding: 26 }}>
                      所有应检日期均无漏刷人员！
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {resultTab === 'all' && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>序号</th>
                  <th>姓名</th>
                  <th>人员编号</th>
                  <th>部门/单位</th>
                  <th>有效刷脸次数</th>
                  <th>达标/应检天数</th>
                  <th>达标率</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {report.personResults.map((p, idx) => (
                  <tr key={p.key}>
                    <td>{idx + 1}</td>
                    <td>
                      <strong>{p.displayName}</strong>
                    </td>
                    <td>{p.personCode || '-'}</td>
                    <td>{p.department || '-'}</td>
                    <td>{p.totalValidSwipes}</td>
                    <td>
                      {p.passedDaysCount} / {p.requiredDaysCount}
                    </td>
                    <td>{p.complianceRate}%</td>
                    <td>
                      <span className={`badge ${p.isCompliant ? 'badge-ok' : 'badge-bad'}`}>
                        {p.isCompliant ? '达标' : '异常'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {resultTab === 'notice' && <pre className="notice-pre">{plainNotice}</pre>}
      </section>
    </div>
  );
};
