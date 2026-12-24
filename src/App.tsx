import React, { useEffect, useMemo, useState } from 'react';
import { FileCheck2, HardDrive, Lock, ScanFace, Table2 } from 'lucide-react';
import { CheckPanel } from './components/CheckPanel';
import { FileUploader } from './components/FileUploader';
import { PersonDetailModal } from './components/PersonDetailModal';
import { SplitPanel } from './components/SplitPanel';
import {
  groupRecordsByPerson,
  parseWorkbookInputs,
  rebuildDatasetWithMapping,
} from './core/parser';
import {
  getStorageStatus,
  hydratePersistentState,
  subscribeStorageStatus,
  type StorageStatusInfo,
} from './core/persistence';
import {
  applyRuleConfigToOptions,
  loadActiveRuleId,
  loadReportMeta,
  loadSavedRules,
  saveReportMeta,
} from './core/ruleStorage';
import { readBlobAsArrayBuffer } from './utils/fileRead';
import type {
  CheckOptions,
  ColumnMapping,
  ParsedDataset,
  PersonGroup,
  ReportMeta,
  SplitOptions,
} from './types';

function createDefaultSplitOptions(minDate = '', maxDate = ''): SplitOptions {
  return {
    startDate: minDate,
    endDate: maxDate,
    includeSummarySheet: true,
    sortOrder: 'asc',
    selectedPersonKeys: [],
  };
}

function createDefaultCheckOptions(minDate = '', maxDate = ''): CheckOptions {
  const base: CheckOptions = {
    startDate: minDate,
    endDate: maxDate,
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
  const savedActiveId = loadActiveRuleId();
  if (savedActiveId) {
    const matched = loadSavedRules().find((r) => r.id === savedActiveId);
    if (matched) {
      return applyRuleConfigToOptions(base, matched.config);
    }
  }
  return base;
}

export const App: React.FC = () => {
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'split' | 'check'>('split');

  const [splitOptions, setSplitOptions] = useState<SplitOptions>(() => createDefaultSplitOptions());
  const [checkOptions, setCheckOptions] = useState<CheckOptions>(() => createDefaultCheckOptions());
  const [reportMeta, setReportMeta] = useState<ReportMeta>(() => loadReportMeta());
  const [storageRevision, setStorageRevision] = useState(0);
  const [storageStatus, setStorageStatus] = useState<StorageStatusInfo>(() => getStorageStatus());

  useEffect(() => {
    const unsub = subscribeStorageStatus(setStorageStatus);
    let cancelled = false;
    void hydratePersistentState().then(({ state }) => {
      if (cancelled) return;
      setReportMeta(state.reportMeta);
      if (state.activeRuleId) {
        const matched = state.rules.find((r) => r.id === state.activeRuleId);
        if (matched) {
          setCheckOptions((prev) => applyRuleConfigToOptions(prev, matched.config));
        }
      }
      setStorageRevision((v) => v + 1);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const handleChangeReportMeta = (next: ReportMeta) => {
    setReportMeta(next);
    saveReportMeta(next);
  };

  const [inspectGroup, setInspectGroup] = useState<PersonGroup | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(
    null,
  );

  const showNotify = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  };

  const allPersonCount = useMemo(() => {
    if (!dataset) return 0;
    return groupRecordsByPerson(dataset.records, 'asc').length;
  }, [dataset]);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setLoading(true);
    try {
      const inputs = await Promise.all(
        arr.map(async (f) => ({
          name: f.name,
          buffer: await readBlobAsArrayBuffer(f),
        })),
      );
      const parsed = parseWorkbookInputs(inputs);
      if (parsed.records.length === 0) {
        showNotify('未识别到有效的时间记录，请检查文件格式或展开「列映射微调」', 'error');
      } else {
        showNotify(
          `成功导入 ${arr.length} 个文件，共解析 ${parsed.records.length} 条记录`,
          'success',
        );
      }
      setDataset(parsed);
      setSplitOptions(createDefaultSplitOptions(parsed.minDate, parsed.maxDate));
      setCheckOptions(createDefaultCheckOptions(parsed.minDate, parsed.maxDate));
      // 自动填充默认单位名（若所有记录属于同一部门）
      if (parsed.departments.length === 1) {
        setReportMeta((prev) => ({
          ...prev,
          organization: prev.organization || parsed.departments[0],
        }));
      }
    } catch (err) {
      showNotify(`解析文件失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleMappingChange = (nextMapping: ColumnMapping) => {
    if (!dataset) return;
    const rebuilt = rebuildDatasetWithMapping(
      dataset.headers,
      dataset.rawRows,
      dataset.files,
      nextMapping,
    );
    setDataset(rebuilt);
    if (rebuilt.minDate && rebuilt.maxDate) {
      setSplitOptions((prev) => ({
        ...prev,
        startDate: rebuilt.minDate,
        endDate: rebuilt.maxDate,
      }));
      setCheckOptions((prev) => ({
        ...prev,
        startDate: rebuilt.minDate,
        endDate: rebuilt.maxDate,
      }));
    }
  };

  const handleClear = () => {
    setDataset(null);
    setInspectGroup(null);
    setSplitOptions(createDefaultSplitOptions());
    setCheckOptions(createDefaultCheckOptions());
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-icon">
              <ScanFace size={24} color="#ffffff" />
            </div>
            <div>
              <h1 className="brand-title">刷脸门禁数据清洗与核查工具</h1>
              <p className="brand-subtitle">
                按人拆分独立 Excel 工作表 · 离线节假日刷脸合规检查 · 一键生成 Word 报告
              </p>
            </div>
          </div>

          <div className="privacy-badge">
            <Lock size={13} />
            纯本地离线运行 · 数据绝不上传云端
          </div>
        </div>
      </header>

      <main className="app-main">
        <FileUploader
          dataset={dataset}
          personCount={allPersonCount}
          loading={loading}
          onFilesSelected={handleFilesSelected}
          onMappingChange={handleMappingChange}
          onClear={handleClear}
        />

        {dataset && (
          <>
            <nav className="main-tabs" aria-label="功能切换">
              <button
                type="button"
                className={`main-tab-btn ${activeTab === 'split' ? 'active' : ''}`}
                onClick={() => setActiveTab('split')}
              >
                <Table2 size={18} />
                功能一：按人拆分 Excel 工作表
              </button>
              <button
                type="button"
                className={`main-tab-btn ${activeTab === 'check' ? 'active' : ''}`}
                onClick={() => setActiveTab('check')}
              >
                <FileCheck2 size={18} />
                功能二：合规检查与 Word 报告
              </button>
            </nav>

            {activeTab === 'split' ? (
              <SplitPanel
                dataset={dataset}
                options={splitOptions}
                onChangeOptions={setSplitOptions}
                onInspectPerson={setInspectGroup}
                onNotify={showNotify}
              />
            ) : (
              <CheckPanel
                dataset={dataset}
                options={checkOptions}
                meta={reportMeta}
                storageRevision={storageRevision}
                onChangeOptions={setCheckOptions}
                onChangeMeta={handleChangeReportMeta}
                onNotify={showNotify}
              />
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <div>
          刷脸门禁数据清洗与核查工具 v1.0.4 ｜ 兼容 Windows 7+ &amp; Android 10+ ｜ 100% 本地离线引擎
        </div>
        <div className={`storage-status-bar status-${storageStatus.syncStatus}`}>
          <HardDrive size={12} />
          <span>
            {storageStatus.backend === 'desktop-file'
              ? `规则持久化文件：${storageStatus.locationLabel}`
              : storageStatus.backend === 'android-file'
                ? `规则持久化位置：${storageStatus.locationLabel}`
                : '存储模式：浏览器本地存储（可在规则中心导出 JSON 备份）'}
          </span>
          <span className="storage-status-pill">
            {storageStatus.syncStatus === 'loading'
              ? '读取中...'
              : storageStatus.syncStatus === 'saving'
                ? '正在保存...'
                : storageStatus.syncStatus === 'error'
                  ? storageStatus.errorMessage || '保存异常'
                  : storageStatus.lastSavedAt
                    ? `已自动保存 ${storageStatus.lastSavedAt}`
                    : '已自动保存'}
          </span>
        </div>
      </footer>

      <PersonDetailModal group={inspectGroup} onClose={() => setInspectGroup(null)} />

      {toast && <div className={`toast ${toast.type}`}>{toast.msg}</div>}
    </div>
  );
};

export default App;
