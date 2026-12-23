import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import {
  evaluateDateRequirement,
  formatDateStr,
  parseDateStr,
} from '../data/cnHolidays';
import type { CheckMode } from '../types';

interface HolidayCalendarProps {
  startDate: string;
  endDate: string;
  mode: CheckMode;
  useCnHolidays: boolean;
  monthlyDayStart?: number;
  monthlyDayEnd?: number;
  customExcludedDates: string[];
  customIncludedDates: string[];
  onChangeCustomDates: (excluded: string[], included: string[]) => void;
}

const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];

export const HolidayCalendar: React.FC<HolidayCalendarProps> = ({
  startDate,
  endDate,
  mode,
  useCnHolidays,
  monthlyDayStart,
  monthlyDayEnd,
  customExcludedDates,
  customIncludedDates,
  onChangeCustomDates,
}) => {
  const initialDate = startDate ? parseDateStr(startDate) : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth()); // 0-11

  const excludedSet = useMemo(() => new Set(customExcludedDates), [customExcludedDates]);
  const includedSet = useMemo(() => new Set(customIncludedDates), [customIncludedDates]);

  const monthCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // 转成周一为第 0 列
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells: (string | null)[] = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(formatDateStr(new Date(viewYear, viewMonth, d)));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const handleToggleDate = (dateStr: string) => {
    if ((startDate && dateStr < startDate) || (endDate && dateStr > endDate)) {
      return;
    }

    const nextExcluded = new Set(customExcludedDates);
    const nextIncluded = new Set(customIncludedDates);

    // 算出“不带手动覆盖”时的默认状态
    const defaultEval = evaluateDateRequirement(
      dateStr,
      mode,
      useCnHolidays,
      new Set(),
      new Set(),
      mode === 'monthly'
        ? { startDay: monthlyDayStart ?? 1, endDay: monthlyDayEnd ?? 31 }
        : undefined,
    );

    if (nextExcluded.has(dateStr)) {
      nextExcluded.delete(dateStr);
      if (!defaultEval.required) {
        nextIncluded.add(dateStr);
      }
    } else if (nextIncluded.has(dateStr)) {
      nextIncluded.delete(dateStr);
    } else {
      if (defaultEval.required) {
        nextExcluded.add(dateStr);
      } else {
        nextIncluded.add(dateStr);
      }
    }

    onChangeCustomDates(Array.from(nextExcluded).sort(), Array.from(nextIncluded).sort());
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <div className="calendar-box">
      <div className="calendar-nav">
        <div className="inline-row">
          <CalendarIcon size={15} color="#1e40af" />
          <strong>
            {viewYear} 年 {viewMonth + 1} 月
          </strong>
          <button type="button" className="btn btn-sm" onClick={prevMonth}>
            <ChevronLeft size={14} />
          </button>
          <button type="button" className="btn btn-sm" onClick={nextMonth}>
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="inline-row" style={{ fontSize: 12 }}>
          <span className="badge badge-info">蓝框=应检</span>
          <span className="badge" style={{ background: '#e2e8f0', color: '#475569' }}>
            灰=自动排除
          </span>
          <span className="badge badge-bad">红虚线=手动排除</span>
          <span className="badge badge-ok">绿框=手动补检</span>
          {(customExcludedDates.length > 0 || customIncludedDates.length > 0) && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onChangeCustomDates([], [])}
            >
              <RotateCcw size={12} />
              清空微调
            </button>
          )}
        </div>
      </div>

      <div className="calendar-weekdays">
        {WEEK_HEADERS.map((w) => (
          <div key={w} className="calendar-weekday">
            {w}
          </div>
        ))}
      </div>

      <div className="calendar-days">
        {monthCells.map((dateStr, idx) => {
          if (!dateStr) {
            return <div key={`empty-${idx}`} className="cal-day outside" />;
          }
          const inRange =
            (!startDate || dateStr >= startDate) && (!endDate || dateStr <= endDate);
          const status = evaluateDateRequirement(
            dateStr,
            mode,
            useCnHolidays,
            excludedSet,
            includedSet,
            mode === 'monthly'
              ? { startDay: monthlyDayStart ?? 1, endDay: monthlyDayEnd ?? 31 }
              : undefined,
          );

          let cls = 'cal-day';
          if (!inRange) {
            cls += ' outside';
          } else if (status.override === 'excluded') {
            cls += ' excluded-custom';
          } else if (status.override === 'included') {
            cls += ' included-custom';
          } else if (status.required) {
            cls += ' required';
          } else {
            cls += ' excluded-auto';
          }

          let tag = '';
          if (status.override === 'excluded') tag = '手排';
          else if (status.override === 'included') tag = '补检';
          else if (status.holidayEntry?.type === 'holiday') tag = status.holidayEntry.name.slice(0, 3);
          else if (status.holidayEntry?.type === 'workday') tag = '调休班';
          else if (!status.required && status.isWeekend) tag = '休';

          return (
            <button
              key={dateStr}
              type="button"
              className={cls}
              disabled={!inRange}
              title={
                inRange
                  ? `${dateStr}（${status.weekdayLabel}）${status.required ? '应检日' : `排除：${status.excludeReason}`}，点击切换`
                  : `${dateStr} 不在当前检查日期范围内`
              }
              onClick={() => handleToggleDate(dateStr)}
            >
              <span className="cal-day-num">{Number(dateStr.slice(8))}</span>
              {tag && <span className="cal-day-tag">{tag}</span>}
            </button>
          );
        })}
      </div>

      <p className="helper-text">
        点击检查区间内的任意日期，即可将其手动切换为「排除」或「补检」（内置 2024–2027 中国法定节假日与调休补班）。
      </p>
    </div>
  );
};
