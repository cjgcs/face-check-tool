import React, { useMemo, useState } from 'react';
import { Download, Eye, RotateCcw, Search, Table2 } from 'lucide-react';
import { buildSplitWorkbook } from '../core/excelExporter';
import { filterRecordsByDateRange, groupRecordsByPerson } from '../core/parser';
import type { ParsedDataset, PersonGroup, SplitOptions } from '../types';
import { saveExportedFile } from '../utils/fileExport';

interface SplitPanelProps {
  dataset: ParsedDataset;
  options: SplitOptions;
  onChangeOptions: (next: SplitOptions) => void;
  onInspectPerson: (group: PersonGroup) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const SplitPanel: React.FC<SplitPanelProps> = ({
  dataset,
  options,
  onChangeOptions,
  onInspectPerson,
  onNotify,
}) => {
  const [searchText, setSearchText] = useState('');
  const [exporting, setExporting] = useState(false);

  const groups = useMemo(() => {
    const filtered = filterRecordsByDateRange(dataset.records, options.startDate, options.endDate);
    return groupRecordsByPerson(filtered, options.sortOrder);
  }, [dataset.records, options.startDate, options.endDate, options.sortOrder]);

  const visibleGroups = useMemo(() => {
    const kw = searchText.trim().toLowerCase();
    if (!kw) return groups;
    return groups.filter(
      (g) =>
        g.displayName.toLowerCase().includes(kw) ||
        g.personCode.toLowerCase().includes(kw) ||
        g.department.toLowerCase().includes(kw),
    );
  }, [groups, searchText]);

  const selectedSet = useMemo(() => {
    if (options.selectedPersonKeys.length === 0) {
      return new Set(groups.map((g) => g.key));
    }
    return new Set(options.selectedPersonKeys);
  }, [groups, options.selectedPersonKeys]);

  const togglePerson = (key: string) => {
    const next = new Set(selectedSet);
    if (next.has(key)) next.delete(key);
    else next.add(key);

    if (next.size === groups.length) {
      onChangeOptions({ ...options, selectedPersonKeys: [] });
    } else if (next.size === 0) {
      // 保留空标记避免被误判为全选，用哨兵值
      onChangeOptions({ ...options, selectedPersonKeys: ['__NONE__'] });
    } else {
      onChangeOptions({ ...options, selectedPersonKeys: Array.from(next) });
    }
  };

  const selectedGroups = useMemo(
    () => groups.filter((g) => selectedSet.has(g.key)),
    [groups, selectedSet],
  );
  const selectedTotalRows = useMemo(
    () => selectedGroups.reduce((sum, g) => sum + g.records.length, 0),
    [selectedGroups],
  );

  const handleExport = async () => {
    if (selectedGroups.length === 0) {
      onNotify('请至少勾选 1 位人员后再导出', 'error');
      return;
    }
    setExporting(true);
    try {
      const res = await buildSplitWorkbook(dataset, {
        ...options,
        selectedPersonKeys:
          selectedGroups.length === groups.length ? [] : selectedGroups.map((g) => g.key),
      });
      const saveRes = await saveExportedFile(
        res.bytes,
        res.fileName,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      onNotify(
        saveRes.success
          ? `拆分完成（${res.personCount} 人 / ${res.totalRows} 条）：${saveRes.message}`
          : saveRes.message,
        saveRes.success ? 'success' : 'error',
      );
    } catch (err) {
      onNotify(`导出 Excel 失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Table2 size={18} color="#1e40af" />
          功能一：按人拆分独立工作表（保留原始完整记录）
        </h2>
        <button
          type="button"
          className="btn btn-primary"
          disabled={exporting || selectedGroups.length === 0}
          onClick={handleExport}
        >
          <Download size={16} />
          {exporting
            ? '正在生成 Excel...'
            : `导出拆分工作簿（${selectedGroups.length} 人 / ${selectedTotalRows} 条）`}
        </button>
      </div>

      <div className="form-grid">
        <label className="form-field">
          <span className="form-label">开始日期</span>
          <input
            type="date"
            className="input"
            value={options.startDate}
            onChange={(e) => onChangeOptions({ ...options, startDate: e.target.value })}
          />
        </label>

        <label className="form-field">
          <span className="form-label">结束日期</span>
          <input
            type="date"
            className="input"
            value={options.endDate}
            onChange={(e) => onChangeOptions({ ...options, endDate: e.target.value })}
          />
        </label>

        <label className="form-field">
          <span className="form-label">个人工作表内时间排序</span>
          <select
            className="select"
            value={options.sortOrder}
            onChange={(e) =>
              onChangeOptions({ ...options, sortOrder: e.target.value as 'asc' | 'desc' })
            }
          >
            <option value="asc">时间升序（从早到晚，推荐）</option>
            <option value="desc">时间降序（从晚到早）</option>
          </select>
        </label>

        <div className="form-field" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn"
            onClick={() =>
              onChangeOptions({
                ...options,
                startDate: dataset.minDate,
                endDate: dataset.maxDate,
                selectedPersonKeys: [],
              })
            }
          >
            <RotateCcw size={14} />
            重置为全部日期与全员
          </button>
        </div>
      </div>

      <div className="inline-row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={options.includeSummarySheet}
            onChange={(e) =>
              onChangeOptions({ ...options, includeSummarySheet: e.target.checked })
            }
          />
          <span>首页生成「人员目录与汇总」工作表（含点击直达各人 Sheet 的目录超链接）</span>
        </label>

        <div className="inline-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onChangeOptions({ ...options, selectedPersonKeys: [] })}
          >
            全选 ({groups.length})
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onChangeOptions({ ...options, selectedPersonKeys: ['__NONE__'] })}
          >
            全不选
          </button>
        </div>
      </div>

      <hr className="section-divider" />

      <div className="inline-row" style={{ marginBottom: 10, justifyContent: 'space-between' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
          <Search
            size={15}
            color="#64748b"
            style={{ position: 'absolute', left: 10, top: 10 }}
          />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: 32 }}
            placeholder="搜索姓名、人员编号或部门..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
        <span className="helper-text" style={{ margin: 0 }}>
          导出将保留原表全部 {dataset.headers.length} 列、复刻蓝色表头并自动冻结首行
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 42 }}>选</th>
              <th>工作表名 / 姓名</th>
              <th>人员编号</th>
              <th>部门/单位</th>
              <th>刷脸次数</th>
              <th>有效天数</th>
              <th>最早记录</th>
              <th>最晚记录</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {visibleGroups.map((g) => {
              const checked = selectedSet.has(g.key);
              return (
                <tr key={g.key}>
                  <td>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePerson(g.key)}
                      style={{ width: 16, height: 16, accentColor: '#1e40af', cursor: 'pointer' }}
                    />
                  </td>
                  <td>
                    <strong>{g.displayName}</strong>
                    {g.sheetName !== g.displayName && (
                      <span className="helper-text" style={{ display: 'block' }}>
                        表名：{g.sheetName}
                      </span>
                    )}
                  </td>
                  <td>{g.personCode || '-'}</td>
                  <td>{g.department || '-'}</td>
                  <td>
                    <span className="badge badge-info">{g.records.length} 次</span>
                  </td>
                  <td>{g.uniqueDates.length} 天</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{g.firstTime}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{g.lastTime}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => onInspectPerson(g)}
                    >
                      <Eye size={14} />
                      明细
                    </button>
                  </td>
                </tr>
              );
            })}
            {visibleGroups.length === 0 && (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                  当前筛选范围内没有匹配的人员记录
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
