import {
  enumerateDates,
  evaluateDateRequirement,
  getWeekdayLabel,
  parseDateStr,
} from '../data/cnHolidays';
import type {
  CheckOptions,
  CheckReport,
  DateMissingSummary,
  DayCheckDetail,
  MonthCheckDetail,
  ParsedDataset,
  PersonCheckResult,
  RawRecord,
  WeekCheckDetail,
} from '../types';
import { filterRecordsByDateRange, groupRecordsByPerson } from './parser';

const NON_FAILURE_VALUES = new Set(['', '无', '-', '—', '正常', '成功', 'ok', 'none', 'null']);

function isFailedRecord(rec: RawRecord): boolean {
  const val = rec.failReason.trim().toLowerCase();
  return !NON_FAILURE_VALUES.has(val);
}

function isInEvent(eventType: string): boolean {
  return eventType.includes('进');
}

function isOutEvent(eventType: string): boolean {
  return eventType.includes('出');
}

function isWithinTimeWindow(timeStr: string, startHHMM: string, endHHMM: string): boolean {
  const hhmm = timeStr.slice(0, 5);
  if (!startHHMM || !endHHMM) return true;
  if (startHHMM <= endHHMM) {
    return hhmm >= startHHMM && hhmm <= endHHMM;
  }
  // 支持跨午夜窗口，如 22:00 - 06:00
  return hhmm >= startHHMM || hhmm <= endHHMM;
}

/**
 * 将日期列表按自然周（周一至周日）分组
 */
function groupDatesByWeek(dates: string[]): { weekLabel: string; startDate: string; endDate: string; dates: string[] }[] {
  const buckets: { weekLabel: string; startDate: string; endDate: string; dates: string[] }[] = [];
  let current: string[] = [];

  for (const d of dates) {
    const dow = parseDateStr(d).getDay(); // 0=周日, 1=周一
    if (dow === 1 && current.length > 0) {
      buckets.push({
        startDate: current[0],
        endDate: current[current.length - 1],
        weekLabel: `${current[0]} ~ ${current[current.length - 1]}`,
        dates: current,
      });
      current = [];
    }
    current.push(d);
  }

  if (current.length > 0) {
    buckets.push({
      startDate: current[0],
      endDate: current[current.length - 1],
      weekLabel: `${current[0]} ~ ${current[current.length - 1]}`,
      dates: current,
    });
  }

  return buckets;
}

/**
 * 将日期列表按自然月（YYYY-MM）分组
 */
function groupDatesByMonth(dates: string[]): { monthKey: string; dates: string[] }[] {
  const map = new Map<string, string[]>();
  for (const d of dates) {
    const mk = d.slice(0, 7);
    if (!map.has(mk)) map.set(mk, []);
    map.get(mk)!.push(d);
  }
  return Array.from(map.entries()).map(([monthKey, list]) => ({ monthKey, dates: list }));
}

export function normalizeMonthlyParams(options: Pick<CheckOptions, 'minMonthlyDays' | 'monthlyDayStart' | 'monthlyDayEnd'>): {
  minMonthlyDays: number;
  monthlyDayStart: number;
  monthlyDayEnd: number;
} {
  const start = Math.max(1, Math.min(31, Math.floor(options.monthlyDayStart ?? 1)));
  const end = Math.max(start, Math.min(31, Math.floor(options.monthlyDayEnd ?? 31)));
  const minDays = Math.max(1, Math.min(31, Math.floor(options.minMonthlyDays ?? 15)));
  return {
    minMonthlyDays: minDays,
    monthlyDayStart: start,
    monthlyDayEnd: end,
  };
}

export function parseExtraNames(rawText: string): string[] {
  return Array.from(
    new Set(
      rawText
        .split(/[\r\n,，、;\t\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export function runComplianceCheck(dataset: ParsedDataset, options: CheckOptions): CheckReport {
  const allDates = enumerateDates(options.startDate, options.endDate);
  const customExcludedSet = new Set(options.customExcludedDates);
  const customIncludedSet = new Set(options.customIncludedDates);

  const monthlyParams = normalizeMonthlyParams(options);
  const evaluatedDays = allDates.map((dateStr) =>
    evaluateDateRequirement(
      dateStr,
      options.mode,
      options.useCnHolidays,
      customExcludedSet,
      customIncludedSet,
      options.mode === 'monthly'
        ? { startDay: monthlyParams.monthlyDayStart, endDay: monthlyParams.monthlyDayEnd }
        : undefined,
    ),
  );

  const requiredDates = evaluatedDays.filter((d) => d.required).map((d) => d.date);
  const requiredDateSet = new Set(requiredDates);
  const excludedDates = evaluatedDays
    .filter((d) => !d.required)
    .map((d) => ({ date: d.date, reason: d.excludeReason || '已排除' }));

  // 1. 确定应检人员名单（基于全量数据集分组，这样即使用户过滤了特定通道或时间段，也不会把表中已有人员漏掉）
  const allGroups = groupRecordsByPerson(dataset.records, 'asc');
  const excludedPersonSet = new Set(options.excludedPersonKeys);

  interface CheckTarget {
    key: string;
    displayName: string;
    name: string;
    personCode: string;
    department: string;
    isExtraOnly: boolean;
  }

  const targets: CheckTarget[] = [];
  const existingNames = new Set<string>();
  const existingKeys = new Set<string>();

  for (const g of allGroups) {
    if (excludedPersonSet.has(g.key)) continue;
    targets.push({
      key: g.key,
      displayName: g.displayName,
      name: g.name,
      personCode: g.personCode,
      department: g.department,
      isExtraOnly: false,
    });
    existingNames.add(g.name);
    existingKeys.add(g.key);
  }

  // 合并补充应检名单（若表中未出现则作为全程未刷人员加入）
  for (const extraName of options.extraPersonNames) {
    const trimmed = extraName.trim();
    if (!trimmed) continue;
    if (existingNames.has(trimmed) || existingKeys.has(trimmed)) continue;
    targets.push({
      key: `__extra__${trimmed}`,
      displayName: trimmed,
      name: trimmed,
      personCode: '',
      department: '补充名单',
      isExtraOnly: true,
    });
    existingNames.add(trimmed);
  }

  // 2. 日期范围与条件过滤（仅作用于功能 2，不修改原数据集）
  const rangedRecords = filterRecordsByDateRange(dataset.records, options.startDate, options.endDate);
  const filteredRawCount = rangedRecords.length;

  let removedFailedCount = 0;
  const channelAllowSet = new Set(options.selectedChannels);

  const stage1Records: RawRecord[] = [];
  for (const rec of rangedRecords) {
    if (options.excludeFailed && isFailedRecord(rec)) {
      removedFailedCount++;
      continue;
    }
    if (channelAllowSet.size > 0 && !channelAllowSet.has(rec.channel) && !channelAllowSet.has(rec.deviceName)) {
      continue;
    }
    if (options.eventTypeFilter === 'in' && !isInEvent(rec.eventType)) {
      continue;
    }
    if (options.eventTypeFilter === 'out' && !isOutEvent(rec.eventType)) {
      continue;
    }
    if (
      options.timeWindowEnabled &&
      !isWithinTimeWindow(rec.timeStr, options.timeWindowStart, options.timeWindowEnd)
    ) {
      continue;
    }
    stage1Records.push(rec);
  }

  // 将清洗后的记录映射到人员 key（沿用全量数据的同名判定逻辑）
  const dupNameMap = new Map<string, Set<string>>();
  for (const g of allGroups) {
    if (!dupNameMap.has(g.name)) dupNameMap.set(g.name, new Set());
    if (g.personCode) dupNameMap.get(g.name)!.add(g.personCode);
  }

  const recordsByPersonKey = new Map<string, RawRecord[]>();
  for (const rec of stage1Records) {
    const isDup = (dupNameMap.get(rec.name)?.size || 0) > 1;
    const key = isDup && rec.personCode ? `${rec.name}_${rec.personCode}` : rec.name;
    if (!recordsByPersonKey.has(key)) recordsByPersonKey.set(key, []);
    recordsByPersonKey.get(key)!.push(rec);
  }

  // 3. 短时间连刷去重（按人独立计算）
  let removedDedupCount = 0;
  let afterCleanCount = 0;

  const cleanedByPersonKey = new Map<string, RawRecord[]>();
  const dedupMs = Math.max(0, options.dedupSeconds) * 1000;

  for (const [key, recs] of recordsByPersonKey.entries()) {
    const asc = [...recs].sort((a, b) => a.timestamp - b.timestamp);
    if (dedupMs <= 0) {
      cleanedByPersonKey.set(key, asc);
      afterCleanCount += asc.length;
      continue;
    }
    const kept: RawRecord[] = [];
    for (const r of asc) {
      const prev = kept[kept.length - 1];
      if (prev) {
        const diff = r.timestamp - prev.timestamp;
        // 进出成对模式下，仅当相邻事件类型相同才去重，避免把同一分钟内进+出误删
        const sameEventOrNotPair =
          options.eventTypeFilter !== 'pair' || prev.eventType === r.eventType;
        if (diff <= dedupMs && sameEventOrNotPair) {
          removedDedupCount++;
          continue;
        }
      }
      kept.push(r);
    }
    cleanedByPersonKey.set(key, kept);
    afterCleanCount += kept.length;
  }

  // 4. 逐人核查
  const minDaily = Math.max(1, options.minDailyCount);
  const weekBuckets = options.mode === 'weekly' ? groupDatesByWeek(allDates) : [];
  const monthBuckets = options.mode === 'monthly' ? groupDatesByMonth(allDates) : [];

  const personResults: PersonCheckResult[] = [];
  const missingByDate = new Map<string, { displayName: string; department: string; reason: string }[]>();

  for (const d of requiredDates) {
    missingByDate.set(d, []);
  }

  for (const target of targets) {
    const recs = cleanedByPersonKey.get(target.key) || [];
    const byDate = new Map<string, RawRecord[]>();
    for (const r of recs) {
      if (!byDate.has(r.dateStr)) byDate.set(r.dateStr, []);
      byDate.get(r.dateStr)!.push(r);
    }

    const dayMap: Record<string, DayCheckDetail> = {};
    const missingDates: string[] = [];
    const missingDetails: { date: string; reason: string }[] = [];
    let passedDaysCount = 0;

    for (const dateStr of allDates) {
      const dayRecs = byDate.get(dateStr) || [];
      const count = dayRecs.length;
      let inCount = 0;
      let outCount = 0;
      for (const r of dayRecs) {
        if (isInEvent(r.eventType)) inCount++;
        if (isOutEvent(r.eventType)) outCount++;
      }

      const required = requiredDateSet.has(dateStr);
      let passed = true;
      let reason: string | undefined;

      if (required) {
        if (count === 0) {
          passed = false;
          reason = '未刷脸';
        } else if (options.eventTypeFilter === 'pair' && (inCount === 0 || outCount === 0)) {
          passed = false;
          reason = inCount === 0 ? '缺进门记录' : '缺出门记录';
        } else if (count < minDaily) {
          passed = false;
          reason = `仅刷${count}次(需≥${minDaily}次)`;
        }
      }

      dayMap[dateStr] = {
        date: dateStr,
        required,
        count,
        inCount,
        outCount,
        passed,
        reason,
      };

      if (required) {
        if (passed) {
          passedDaysCount++;
        } else {
          missingDates.push(dateStr);
          missingDetails.push({ date: dateStr, reason: reason || '未达标' });
          if (options.mode !== 'weekly' && options.mode !== 'monthly') {
            missingByDate.get(dateStr)?.push({
              displayName: target.displayName,
              department: target.department || '-',
              reason: reason || '未达标',
            });
          }
        }
      }
    }

    // 每周模式独立核查
    const weekDetails: WeekCheckDetail[] = [];
    const failedWeeks: WeekCheckDetail[] = [];

    if (options.mode === 'weekly') {
      for (const wb of weekBuckets) {
        const weekReqDates = wb.dates.filter((d) => requiredDateSet.has(d));
        if (weekReqDates.length === 0) continue;
        const activeDays = weekReqDates.filter((d) => dayMap[d]?.passed).length;
        const targetDays = Math.min(Math.max(1, options.minWeeklyDays), weekReqDates.length);
        const passed = activeDays >= targetDays;
        const item: WeekCheckDetail = {
          weekLabel: wb.weekLabel,
          startDate: wb.startDate,
          endDate: wb.endDate,
          activeDays,
          requiredDays: targetDays,
          passed,
        };
        weekDetails.push(item);
        if (!passed) failedWeeks.push(item);
      }
    }

    // 每月指定日范围模式独立核查
    const monthDetails: MonthCheckDetail[] = [];
    const failedMonths: MonthCheckDetail[] = [];

    if (options.mode === 'monthly') {
      for (const mb of monthBuckets) {
        const monthReqDates = mb.dates.filter((d) => requiredDateSet.has(d));
        if (monthReqDates.length === 0) continue;
        const activeDays = monthReqDates.filter((d) => dayMap[d]?.passed).length;
        const targetDays = Math.min(monthlyParams.minMonthlyDays, monthReqDates.length);
        const passed = activeDays >= targetDays;
        const item: MonthCheckDetail = {
          monthKey: mb.monthKey,
          monthLabel: `${mb.monthKey}（${monthlyParams.monthlyDayStart}日-${monthlyParams.monthlyDayEnd}日）`,
          dayStart: monthlyParams.monthlyDayStart,
          dayEnd: monthlyParams.monthlyDayEnd,
          activeDays,
          requiredDays: targetDays,
          availableDays: monthReqDates.length,
          passed,
        };
        monthDetails.push(item);
        if (!passed) failedMonths.push(item);
      }
    }

    const requiredDaysCount = requiredDates.length;
    const missingDaysCount = missingDates.length;
    const isCompliant =
      options.mode === 'weekly'
        ? failedWeeks.length === 0
        : options.mode === 'monthly'
          ? failedMonths.length === 0
          : missingDaysCount === 0;

    const complianceRate =
      options.mode === 'weekly'
        ? weekDetails.length === 0
          ? 100
          : Math.round(((weekDetails.length - failedWeeks.length) / weekDetails.length) * 1000) / 10
        : options.mode === 'monthly'
          ? monthDetails.length === 0
            ? 100
            : Math.round(((monthDetails.length - failedMonths.length) / monthDetails.length) * 1000) / 10
          : requiredDaysCount === 0
            ? 100
            : Math.round((passedDaysCount / requiredDaysCount) * 1000) / 10;

    personResults.push({
      key: target.key,
      displayName: target.displayName,
      name: target.name,
      personCode: target.personCode,
      department: target.department,
      isExtraOnly: target.isExtraOnly,
      requiredDaysCount,
      passedDaysCount,
      missingDaysCount,
      totalValidSwipes: recs.length,
      missingDates,
      missingDetails,
      weekDetails,
      failedWeeks,
      monthDetails,
      failedMonths,
      isCompliant,
      complianceRate,
      dayMap,
    });
  }

  // 异常人员排在前面，按缺刷天数倒序、姓名升序
  const abnormalPeople = personResults
    .filter((p) => !p.isCompliant)
    .sort((a, b) => {
      if (b.missingDaysCount !== a.missingDaysCount) {
        return b.missingDaysCount - a.missingDaysCount;
      }
      return a.displayName.localeCompare(b.displayName, 'zh-CN');
    });

  const dateSummaries: DateMissingSummary[] = requiredDates
    .map((date) => {
      const list = missingByDate.get(date) || [];
      return {
        date,
        weekdayLabel: getWeekdayLabel(date),
        missingCount: list.length,
        missingPeople: list,
      };
    })
    .filter((item) => item.missingCount > 0);

  const totalPeople = personResults.length;
  const abnormalPeopleCount = abnormalPeople.length;
  const compliantPeopleCount = totalPeople - abnormalPeopleCount;
  const overallComplianceRate =
    totalPeople === 0 ? 100 : Math.round((compliantPeopleCount / totalPeople) * 1000) / 10;

  const now = new Date();
  const generatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
    2,
    '0',
  )}`;

  return {
    generatedAt,
    options,
    totalCalendarDays: allDates.length,
    requiredDates,
    excludedDates,
    totalPeople,
    compliantPeopleCount,
    abnormalPeopleCount,
    overallComplianceRate,
    filteredRawCount,
    afterCleanCount,
    removedFailedCount,
    removedDedupCount,
    personResults,
    abnormalPeople,
    dateSummaries,
  };
}

export function describeRuleSummary(options: CheckOptions): string {
  const parts: string[] = [];
  if (options.mode === 'daily') {
    parts.push(`每天至少刷脸 ${options.minDailyCount} 次（含周末）`);
  } else if (options.mode === 'workdays') {
    parts.push(
      `仅工作日检查，每天至少刷脸 ${options.minDailyCount} 次${
        options.useCnHolidays ? '（自动排除周末与法定节假日、含调休补班）' : '（仅按周一至周五）'
      }`,
    );
  } else if (options.mode === 'exclude_holidays') {
    parts.push(
      `每天至少刷脸 ${options.minDailyCount} 次（排除法定节假日，周末正常检查）`,
    );
  } else if (options.mode === 'weekly') {
    parts.push(`每周至少有 ${options.minWeeklyDays} 天达标（达标日至少刷脸 ${options.minDailyCount} 次）`);
  } else {
    const mp = normalizeMonthlyParams(options);
    parts.push(
      `每月 ${mp.monthlyDayStart}日–${mp.monthlyDayEnd}日 范围内至少达标 ${mp.minMonthlyDays} 天（达标日至少刷脸 ${options.minDailyCount} 次${
        options.useCnHolidays ? '，排除法定节假日' : ''
      }）`,
    );
  }

  if (options.eventTypeFilter === 'in') parts.push('仅计进门记录');
  else if (options.eventTypeFilter === 'out') parts.push('仅计出门记录');
  else if (options.eventTypeFilter === 'pair') parts.push('要求每日进门与出门各至少 1 次');

  if (options.timeWindowEnabled) {
    parts.push(`有效时段 ${options.timeWindowStart}-${options.timeWindowEnd}`);
  }
  if (options.excludeFailed) parts.push('已排除失败记录');
  if (options.dedupSeconds > 0) parts.push(`${options.dedupSeconds} 秒内连刷去重`);
  if (options.selectedChannels.length > 0) {
    parts.push(`限定通道（${options.selectedChannels.length} 个）`);
  }
  return parts.join('；');
}

/**
 * 按关键词过滤门禁通道名称（忽略大小写，支持空格/逗号分隔多关键词）
 */
export function filterChannelsByQuery(channels: string[], query: string): string[] {
  const keywords = query
    .trim()
    .toLowerCase()
    .split(/[\s,，、]+/)
    .filter(Boolean);
  if (keywords.length === 0) return channels;
  return channels.filter((ch) => {
    const lower = ch.toLowerCase();
    return keywords.every((kw) => lower.includes(kw));
  });
}

/**
 * 将新勾选的通道合并到已选通道列表中（保留原有选择并去重）
 */
export function mergeSelectedChannels(
  currentSelected: string[],
  channelsToAdd: string[],
): string[] {
  const next = new Set(currentSelected);
  for (const ch of channelsToAdd) {
    next.add(ch);
  }
  return Array.from(next);
}
