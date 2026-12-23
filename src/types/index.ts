export interface ColumnMapping {
  time: string;
  name: string;
  personCode: string;
  idCard: string;
  department: string;
  identity: string;
  jobType: string;
  channel: string;
  eventType: string;
  failReason: string;
  deviceName: string;
}

export interface RawRecord {
  id: number;
  timestamp: number;
  dateStr: string;       // YYYY-MM-DD
  timeStr: string;       // HH:mm:ss
  dateTimeStr: string;   // YYYY-MM-DD HH:mm:ss
  name: string;
  personCode: string;
  department: string;
  identity: string;
  jobType: string;
  channel: string;
  eventType: string;
  failReason: string;
  deviceName: string;
  sourceFile: string;
  rawRow: Record<string, string>;
}

export interface ImportedFileInfo {
  name: string;
  sheetName: string;
  rowCount: number;
  validCount: number;
}

export interface ParsedDataset {
  headers: string[];
  rawRows: { row: Record<string, string>; sourceFile: string }[];
  records: RawRecord[];
  files: ImportedFileInfo[];
  mapping: ColumnMapping;
  minDate: string;
  maxDate: string;
  channels: string[];
  departments: string[];
  eventTypes: string[];
  invalidTimeRows: number;
}

export interface PersonGroup {
  key: string;          // 唯一键：无同名时为姓名，同名不同编号时为 姓名_人员编号
  displayName: string;  // 展示名
  name: string;
  personCode: string;
  department: string;
  identity: string;
  jobType: string;
  sheetName: string;    // 合法且唯一的 Excel 工作表名（<=31 字符）
  records: RawRecord[];
  uniqueDates: string[];
  firstTime: string;
  lastTime: string;
  isExtraOnly?: boolean;
}

export interface SplitOptions {
  startDate: string;
  endDate: string;
  includeSummarySheet: boolean;
  sortOrder: 'asc' | 'desc';
  selectedPersonKeys: string[]; // 空表示全部
}

export type CheckMode =
  | 'daily'            // 每天一次/N次（含周末，仅排除自定义日/可选节假日）
  | 'workdays'         // 仅工作日（自动排周末与法定假日，含调休补班）
  | 'exclude_holidays' // 每日检查但排除法定节假日（周末仍检）
  | 'weekly';          // 每周至少 N 天

export type EventTypeFilter = 'all' | 'in' | 'out' | 'pair';

export interface CheckOptions {
  startDate: string;
  endDate: string;
  mode: CheckMode;
  minDailyCount: number;
  minWeeklyDays: number;
  useCnHolidays: boolean;
  customExcludedDates: string[];
  customIncludedDates: string[];
  excludeFailed: boolean;
  dedupSeconds: number;
  eventTypeFilter: EventTypeFilter;
  selectedChannels: string[]; // 空数组表示不限通道
  timeWindowEnabled: boolean;
  timeWindowStart: string; // HH:mm
  timeWindowEnd: string;   // HH:mm
  excludedPersonKeys: string[];
  extraPersonNames: string[];
}

export interface DayCheckDetail {
  date: string;
  required: boolean;
  count: number;
  inCount: number;
  outCount: number;
  passed: boolean;
  reason?: string; // 未达标具体原因：未刷脸 / 仅刷1次(需2次) / 缺进门 / 缺出门
}

export interface WeekCheckDetail {
  weekLabel: string;   // 例如 2026-12-07 ~ 2026-12-13
  startDate: string;
  endDate: string;
  activeDays: number;
  requiredDays: number;
  passed: boolean;
}

export interface PersonCheckResult {
  key: string;
  displayName: string;
  name: string;
  personCode: string;
  department: string;
  isExtraOnly: boolean;
  requiredDaysCount: number;
  passedDaysCount: number;
  missingDaysCount: number;
  totalValidSwipes: number;
  missingDates: string[];
  missingDetails: { date: string; reason: string }[];
  weekDetails: WeekCheckDetail[];
  failedWeeks: WeekCheckDetail[];
  isCompliant: boolean;
  complianceRate: number; // 0-100
  dayMap: Record<string, DayCheckDetail>;
}

export interface DateMissingSummary {
  date: string;
  weekdayLabel: string;
  missingCount: number;
  missingPeople: { displayName: string; department: string; reason: string }[];
}

export interface CheckReport {
  generatedAt: string;
  options: CheckOptions;
  totalCalendarDays: number;
  requiredDates: string[];
  excludedDates: { date: string; reason: string }[];
  totalPeople: number;
  compliantPeopleCount: number;
  abnormalPeopleCount: number;
  overallComplianceRate: number;
  filteredRawCount: number;
  afterCleanCount: number;
  removedFailedCount: number;
  removedDedupCount: number;
  personResults: PersonCheckResult[];
  abnormalPeople: PersonCheckResult[];
  dateSummaries: DateMissingSummary[];
}

export interface ReportMeta {
  title: string;
  organization: string;
  author: string;
  includeDateReverseTable: boolean;
  includeAllDetailTable: boolean;
}
