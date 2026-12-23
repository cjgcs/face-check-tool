import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { PersonGroup } from '../types';

interface PersonDetailModalProps {
  group: PersonGroup | null;
  onClose: () => void;
}

export const PersonDetailModal: React.FC<PersonDetailModalProps> = ({ group, onClose }) => {
  const [keyword, setKeyword] = useState('');

  const filteredRecords = useMemo(() => {
    if (!group) return [];
    const kw = keyword.trim().toLowerCase();
    if (!kw) return group.records;
    return group.records.filter(
      (r) =>
        r.dateTimeStr.toLowerCase().includes(kw) ||
        r.channel.toLowerCase().includes(kw) ||
        r.eventType.toLowerCase().includes(kw) ||
        r.deviceName.toLowerCase().includes(kw),
    );
  }, [group, keyword]);

  if (!group) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <strong style={{ fontSize: 16 }}>{group.displayName} — 刷脸记录明细</strong>
            <div className="helper-text">
              编号：{group.personCode || '-'} ｜ 部门：{group.department || '-'} ｜ 共{' '}
              {group.records.length} 条记录（覆盖 {group.uniqueDates.length} 天）
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ marginBottom: 10 }}>
            <input
              type="text"
              className="input"
              placeholder="按日期、通道名称或进出门筛选..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>时间</th>
                  <th>事件类型</th>
                  <th>门禁通道名称</th>
                  <th>设备名称</th>
                  <th>失败原因</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.slice(0, 500).map((r, idx) => (
                  <tr key={`${r.id}-${idx}`}>
                    <td>{idx + 1}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{r.dateTimeStr}</td>
                    <td>
                      <span
                        className={`badge ${
                          r.eventType.includes('进') ? 'badge-info' : 'badge-warn'
                        }`}
                      >
                        {r.eventType || '-'}
                      </span>
                    </td>
                    <td>{r.channel || '-'}</td>
                    <td>{r.deviceName || '-'}</td>
                    <td>
                      {r.failReason ? (
                        <span className="badge badge-bad">{r.failReason}</span>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                ))}
                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>
                      没有匹配的记录
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredRecords.length > 500 && (
            <p className="helper-text">
              仅预览前 500 条记录（共 {filteredRecords.length} 条），导出 Excel 将包含全部记录。
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
