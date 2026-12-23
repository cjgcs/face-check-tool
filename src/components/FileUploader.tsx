import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ColumnMapping, ParsedDataset } from '../types';

interface FileUploaderProps {
  dataset: ParsedDataset | null;
  personCount: number;
  loading: boolean;
  onFilesSelected: (files: FileList | File[]) => void;
  onMappingChange: (nextMapping: ColumnMapping) => void;
  onClear: () => void;
}

const MAPPING_FIELDS: { key: keyof ColumnMapping; label: string; required?: boolean }[] = [
  { key: 'time', label: '时间列', required: true },
  { key: 'name', label: '人员姓名列', required: true },
  { key: 'personCode', label: '人员编号列' },
  { key: 'department', label: '部门/单位列' },
  { key: 'channel', label: '门禁通道列' },
  { key: 'eventType', label: '事件类型列（进/出）' },
  { key: 'failReason', label: '失败原因列' },
  { key: 'deviceName', label: '设备名称列' },
];

export const FileUploader: React.FC<FileUploaderProps> = ({
  dataset,
  personCount,
  loading,
  onFilesSelected,
  onMappingChange,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [showMapping, setShowMapping] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">
          <FileSpreadsheet size={18} color="#1e40af" />
          第一步：导入门禁刷脸数据表
        </h2>
        <div className="inline-row">
          {dataset && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowMapping((v) => !v)}
              >
                <SlidersHorizontal size={14} />
                列映射微调
                {showMapping ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              <button type="button" className="btn btn-sm" onClick={onClear}>
                <Trash2 size={14} />
                清空重选
              </button>
            </>
          )}
        </div>
      </div>

      <div
        className={`upload-zone ${dragging ? 'dragging' : ''}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onFilesSelected(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <Upload size={28} color="#1e40af" />
        <p className="upload-zone-title">
          {loading
            ? '正在本地解析 Excel 数据，请稍候...'
            : dataset
              ? '点击或拖拽继续追加 / 替换文件（支持多文件合并）'
              : '点击选择或拖拽大华门禁 Excel 文件到这里'}
        </p>
        <p className="upload-zone-hint">
          支持 .xlsx / .xls / .csv 格式，支持多文件合并；所有数据仅在本机离线处理，不会上传网络
        </p>
      </div>

      {dataset && (
        <>
          <div className="file-tags">
            {dataset.files.map((f, idx) => (
              <span className="file-tag" key={`${f.name}-${idx}`}>
                <FileSpreadsheet size={13} color="#059669" />
                <strong>{f.name}</strong>
                <span>
                  ({f.sheetName} · {f.validCount}/{f.rowCount} 条有效)
                </span>
              </span>
            ))}
          </div>

          <div className="dataset-summary-bar">
            <span className="summary-chip">
              有效记录：<strong>{dataset.records.length}</strong> 条
            </span>
            <span className="summary-chip">
              识别人数：<strong>{personCount}</strong> 人
            </span>
            <span className="summary-chip">
              时间跨度：
              <strong>
                {dataset.minDate || '-'} 至 {dataset.maxDate || '-'}
              </strong>
            </span>
            <span className="summary-chip">
              门禁通道：<strong>{dataset.channels.length}</strong> 个
            </span>
            {dataset.invalidTimeRows > 0 && (
              <span className="badge badge-warn">
                已跳过 {dataset.invalidTimeRows} 行无效时间记录
              </span>
            )}
          </div>

          {showMapping && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
              <div className="form-grid">
                {MAPPING_FIELDS.map((field) => (
                  <label className="form-field" key={field.key}>
                    <span className="form-label">
                      {field.label}
                      {field.required ? ' *' : ''}
                    </span>
                    <select
                      className="select"
                      value={dataset.mapping[field.key]}
                      onChange={(e) =>
                        onMappingChange({
                          ...dataset.mapping,
                          [field.key]: e.target.value,
                        })
                      }
                    >
                      <option value="">（未指定 / 留空）</option>
                      {dataset.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p className="helper-text">
                已自动识别大华门禁机默认字段；如导入其他系统表格，可在此手动切换对应列，修改后即时生效。
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
};
