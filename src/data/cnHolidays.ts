/**
 * 2024-2027 中国国务院法定节假日与调休补班离线日历表
 * 完全离线内置，无网络依赖；用户仍可通过界面可视化日历对任意日期进行手动排除/补检微调。
 */

export interface HolidayEntry {
  name: string;
  type: 'holiday' | 'workday'; // holiday=法定放假, workday=调休补班
}

const HOLIDAY_MAP: Record<string, HolidayEntry> = {
  // ==================== 2024 年 ====================
  '2024-01-01': { name: '元旦', type: 'holiday' },
  '2024-02-04': { name: '春节调休补班', type: 'workday' },
  '2024-02-10': { name: '春节', type: 'holiday' },
  '2024-02-11': { name: '春节', type: 'holiday' },
  '2024-02-12': { name: '春节', type: 'holiday' },
  '2024-02-13': { name: '春节', type: 'holiday' },
  '2024-02-14': { name: '春节', type: 'holiday' },
  '2024-02-15': { name: '春节', type: 'holiday' },
  '2024-02-16': { name: '春节', type: 'holiday' },
  '2024-02-17': { name: '春节', type: 'holiday' },
  '2024-02-18': { name: '春节调休补班', type: 'workday' },
  '2024-04-04': { name: '清明节', type: 'holiday' },
  '2024-04-05': { name: '清明节', type: 'holiday' },
  '2024-04-06': { name: '清明节', type: 'holiday' },
  '2024-04-07': { name: '清明调休补班', type: 'workday' },
  '2024-04-28': { name: '五一调休补班', type: 'workday' },
  '2024-05-01': { name: '劳动节', type: 'holiday' },
  '2024-05-02': { name: '劳动节', type: 'holiday' },
  '2024-05-03': { name: '劳动节', type: 'holiday' },
  '2024-05-04': { name: '劳动节', type: 'holiday' },
  '2024-05-05': { name: '劳动节', type: 'holiday' },
  '2024-05-11': { name: '五一调休补班', type: 'workday' },
  '2024-06-08': { name: '端午节', type: 'holiday' },
  '2024-06-09': { name: '端午节', type: 'holiday' },
  '2024-06-10': { name: '端午节', type: 'holiday' },
  '2024-09-14': { name: '中秋调休补班', type: 'workday' },
  '2024-09-15': { name: '中秋节', type: 'holiday' },
  '2024-09-16': { name: '中秋节', type: 'holiday' },
  '2024-09-17': { name: '中秋节', type: 'holiday' },
  '2024-09-29': { name: '国庆调休补班', type: 'workday' },
  '2024-10-01': { name: '国庆节', type: 'holiday' },
  '2024-10-02': { name: '国庆节', type: 'holiday' },
  '2024-10-03': { name: '国庆节', type: 'holiday' },
  '2024-10-04': { name: '国庆节', type: 'holiday' },
  '2024-10-05': { name: '国庆节', type: 'holiday' },
  '2024-10-06': { name: '国庆节', type: 'holiday' },
  '2024-10-07': { name: '国庆节', type: 'holiday' },
  '2024-10-12': { name: '国庆调休补班', type: 'workday' },

  // ==================== 2025 年 ====================
  '2025-01-01': { name: '元旦', type: 'holiday' },
  '2025-01-26': { name: '春节调休补班', type: 'workday' },
  '2025-01-28': { name: '春节', type: 'holiday' },
  '2025-01-29': { name: '春节', type: 'holiday' },
  '2025-01-30': { name: '春节', type: 'holiday' },
  '2025-01-31': { name: '春节', type: 'holiday' },
  '2025-02-01': { name: '春节', type: 'holiday' },
  '2025-02-02': { name: '春节', type: 'holiday' },
  '2025-02-03': { name: '春节', type: 'holiday' },
  '2025-02-04': { name: '春节', type: 'holiday' },
  '2025-02-08': { name: '春节调休补班', type: 'workday' },
  '2025-04-04': { name: '清明节', type: 'holiday' },
  '2025-04-05': { name: '清明节', type: 'holiday' },
  '2025-04-06': { name: '清明节', type: 'holiday' },
  '2025-04-27': { name: '五一调休补班', type: 'workday' },
  '2025-05-01': { name: '劳动节', type: 'holiday' },
  '2025-05-02': { name: '劳动节', type: 'holiday' },
  '2025-05-03': { name: '劳动节', type: 'holiday' },
  '2025-05-04': { name: '劳动节', type: 'holiday' },
  '2025-05-05': { name: '劳动节', type: 'holiday' },
  '2025-05-31': { name: '端午节', type: 'holiday' },
  '2025-06-01': { name: '端午节', type: 'holiday' },
  '2025-06-02': { name: '端午节', type: 'holiday' },
  '2025-09-28': { name: '国庆调休补班', type: 'workday' },
  '2025-10-01': { name: '国庆节', type: 'holiday' },
  '2025-10-02': { name: '国庆节', type: 'holiday' },
  '2025-10-03': { name: '国庆节', type: 'holiday' },
  '2025-10-04': { name: '国庆节', type: 'holiday' },
  '2025-10-05': { name: '国庆节', type: 'holiday' },
  '2025-10-06': { name: '中秋/国庆', type: 'holiday' },
  '2025-10-07': { name: '国庆节', type: 'holiday' },
  '2025-10-08': { name: '国庆节', type: 'holiday' },
  '2025-10-11': { name: '国庆调休补班', type: 'workday' },

  // ==================== 2026 年（国务院办公厅 2026 放假安排） ====================
  '2026-01-01': { name: '元旦', type: 'holiday' },
  '2026-01-02': { name: '元旦', type: 'holiday' },
  '2026-01-03': { name: '元旦', type: 'holiday' },
  '2026-01-04': { name: '元旦调休补班', type: 'workday' },
  '2026-02-14': { name: '春节调休补班', type: 'workday' },
  '2026-02-15': { name: '春节', type: 'holiday' },
  '2026-02-16': { name: '春节', type: 'holiday' },
  '2026-02-17': { name: '春节', type: 'holiday' },
  '2026-02-18': { name: '春节', type: 'holiday' },
  '2026-02-19': { name: '春节', type: 'holiday' },
  '2026-02-20': { name: '春节', type: 'holiday' },
  '2026-02-21': { name: '春节', type: 'holiday' },
  '2026-02-22': { name: '春节', type: 'holiday' },
  '2026-02-23': { name: '春节', type: 'holiday' },
  '2026-02-28': { name: '春节调休补班', type: 'workday' },
  '2026-04-04': { name: '清明节', type: 'holiday' },
  '2026-04-05': { name: '清明节', type: 'holiday' },
  '2026-04-06': { name: '清明节', type: 'holiday' },
  '2026-05-01': { name: '劳动节', type: 'holiday' },
  '2026-05-02': { name: '劳动节', type: 'holiday' },
  '2026-05-03': { name: '劳动节', type: 'holiday' },
  '2026-05-04': { name: '劳动节', type: 'holiday' },
  '2026-05-05': { name: '劳动节', type: 'holiday' },
  '2026-05-09': { name: '五一调休补班', type: 'workday' },
  '2026-06-19': { name: '端午节', type: 'holiday' },
  '2026-06-20': { name: '端午节', type: 'holiday' },
  '2026-06-21': { name: '端午节', type: 'holiday' },
  '2026-09-20': { name: '国庆调休补班', type: 'workday' },
  '2026-09-25': { name: '中秋节', type: 'holiday' },
  '2026-09-26': { name: '中秋节', type: 'holiday' },
  '2026-09-27': { name: '中秋节', type: 'holiday' },
  '2026-10-01': { name: '国庆节', type: 'holiday' },
  '2026-10-02': { name: '国庆节', type: 'holiday' },
  '2026-10-03': { name: '国庆节', type: 'holiday' },
  '2026-10-04': { name: '国庆节', type: 'holiday' },
  '2026-10-05': { name: '国庆节', type: 'holiday' },
  '2026-10-06': { name: '国庆节', type: 'holiday' },
  '2026-10-07': { name: '国庆节', type: 'holiday' },
  '2026-10-10': { name: '国庆调休补班', type: 'workday' },

  // ==================== 2027 年（基准法定假日，调休可在日历中微调） ====================
  '2027-01-01': { name: '元旦', type: 'holiday' },
  '2027-01-02': { name: '元旦', type: 'holiday' },
  '2027-01-03': { name: '元旦', type: 'holiday' },
  '2027-02-05': { name: '春节', type: 'holiday' },
  '2027-02-06': { name: '春节', type: 'holiday' },
  '2027-02-07': { name: '春节', type: 'holiday' },
  '2027-02-08': { name: '春节', type: 'holiday' },
  '2027-02-09': { name: '春节', type: 'holiday' },
  '2027-02-10': { name: '春节', type: 'holiday' },
  '2027-02-11': { name: '春节', type: 'holiday' },
  '2027-02-12': { name: '春节', type: 'holiday' },
  '2027-04-03': { name: '清明节', type: 'holiday' },
  '2027-04-04': { name: '清明节', type: 'holiday' },
  '2027-04-05': { name: '清明节', type: 'holiday' },
  '2027-05-01': { name: '劳动节', type: 'holiday' },
  '2027-05-02': { name: '劳动节', type: 'holiday' },
  '2027-05-03': { name: '劳动节', type: 'holiday' },
  '2027-05-04': { name: '劳动节', type: 'holiday' },
  '2027-05-05': { name: '劳动节', type: 'holiday' },
  '2027-06-09': { name: '端午节', type: 'holiday' },
  '2027-09-15': { name: '中秋节', type: 'holiday' },
  '2027-10-01': { name: '国庆节', type: 'holiday' },
  '2027-10-02': { name: '国庆节', type: 'holiday' },
  '2027-10-03': { name: '国庆节', type: 'holiday' },
  '2027-10-04': { name: '国庆节', type: 'holiday' },
  '2027-10-05': { name: '国庆节', type: 'holiday' },
  '2027-10-06': { name: '国庆节', type: 'holiday' },
  '2027-10-07': { name: '国庆节', type: 'holiday' },
};

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekdayLabel(dateStr: string): string {
  const dt = parseDateStr(dateStr);
  return WEEKDAY_NAMES[dt.getDay()] || '';
}

export function getHolidayEntry(dateStr: string): HolidayEntry | undefined {
  return HOLIDAY_MAP[dateStr];
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const res: string[] = [];
  const cur = parseDateStr(startDate);
  const end = parseDateStr(endDate);
  // 防御上限：最多枚举 5 年（约 1830 天）避免错误输入卡死
  let guard = 0;
  while (cur <= end && guard < 1830) {
    res.push(formatDateStr(cur));
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return res;
}

export interface EvaluatedDayStatus {
  date: string;
  weekdayLabel: string;
  isWeekend: boolean;
  holidayEntry?: HolidayEntry;
  required: boolean;
  excludeReason?: string;
  override?: 'excluded' | 'included';
}

export function evaluateDateRequirement(
  dateStr: string,
  mode: 'daily' | 'workdays' | 'exclude_holidays' | 'weekly' | 'monthly',
  useCnHolidays: boolean,
  customExcludedSet: Set<string>,
  customIncludedSet: Set<string>,
  monthlyRange?: { startDay: number; endDay: number },
): EvaluatedDayStatus {
  const dt = parseDateStr(dateStr);
  const dow = dt.getDay();
  const isWeekend = dow === 0 || dow === 6;
  const weekdayLabel = WEEKDAY_NAMES[dow];
  const holidayEntry = useCnHolidays ? HOLIDAY_MAP[dateStr] : undefined;

  if (customExcludedSet.has(dateStr)) {
    return {
      date: dateStr,
      weekdayLabel,
      isWeekend,
      holidayEntry,
      required: false,
      excludeReason: '手动排除',
      override: 'excluded',
    };
  }

  if (customIncludedSet.has(dateStr)) {
    return {
      date: dateStr,
      weekdayLabel,
      isWeekend,
      holidayEntry,
      required: true,
      override: 'included',
    };
  }

  if (mode === 'monthly') {
    const startDay = Math.max(1, Math.min(31, monthlyRange?.startDay ?? 1));
    const endDay = Math.max(startDay, Math.min(31, monthlyRange?.endDay ?? 31));
    const dom = dt.getDate();
    if (dom < startDay || dom > endDay) {
      return {
        date: dateStr,
        weekdayLabel,
        isWeekend,
        holidayEntry,
        required: false,
        excludeReason: `不在每月检查日范围（${startDay}–${endDay}日）`,
      };
    }
    if (useCnHolidays && holidayEntry?.type === 'holiday') {
      return {
        date: dateStr,
        weekdayLabel,
        isWeekend,
        holidayEntry,
        required: false,
        excludeReason: `法定节假日（${holidayEntry.name}）`,
      };
    }
    return {
      date: dateStr,
      weekdayLabel,
      isWeekend,
      holidayEntry,
      required: true,
    };
  }

  if (mode === 'workdays') {
    if (holidayEntry?.type === 'holiday') {
      return {
        date: dateStr,
        weekdayLabel,
        isWeekend,
        holidayEntry,
        required: false,
        excludeReason: `法定节假日（${holidayEntry.name}）`,
      };
    }
    if (holidayEntry?.type === 'workday') {
      return {
        date: dateStr,
        weekdayLabel,
        isWeekend,
        holidayEntry,
        required: true,
      };
    }
    if (isWeekend) {
      return {
        date: dateStr,
        weekdayLabel,
        isWeekend,
        holidayEntry,
        required: false,
        excludeReason: `周末（${weekdayLabel}）`,
      };
    }
    return {
      date: dateStr,
      weekdayLabel,
      isWeekend,
      holidayEntry,
      required: true,
    };
  }

  if (mode === 'exclude_holidays') {
    if (holidayEntry?.type === 'holiday') {
      return {
        date: dateStr,
        weekdayLabel,
        isWeekend,
        holidayEntry,
        required: false,
        excludeReason: `法定节假日（${holidayEntry.name}）`,
      };
    }
    return {
      date: dateStr,
      weekdayLabel,
      isWeekend,
      holidayEntry,
      required: true,
    };
  }

  // daily / weekly 模式下默认每一天都在统计范围内（除非手动排除）
  return {
    date: dateStr,
    weekdayLabel,
    isWeekend,
    holidayEntry,
    required: true,
  };
}
