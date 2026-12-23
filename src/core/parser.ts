import * as XLSX from 'xlsx';
import type {
  ColumnMapping,
  ImportedFileInfo,
  ParsedDataset,
  PersonGroup,
  RawRecord,
} from '../types';
import { decodeUtf8Fallback } from '../utils/fileRead';

const COLUMN_ALIASES: Record<keyof ColumnMapping, string[]> = {
  time: ['时间', '打卡时间', '刷卡时间', '通行时间', '刷脸时间', '记录时间', '日期时间', 'time', 'datetime'],
  name: ['人员姓名', '姓名', '员工姓名', '名字', 'name'],
  personCode: ['人员编号', '员工编号', '工号', '编号', '一卡通工号', 'code', 'id'],
  idCard: ['证件编号', '身份证号', '证件号', 'idcard'],
  department: ['部门/单位', '部门', '单位', '所属部门', '组织', 'department'],
  identity: ['身份', '人员类型', '类别'],
  jobType: ['工种', '岗位', '职位'],
  channel: ['门禁通道名称', '通道名称', '门禁通道', '通道', '门点', '打卡地点', '地点'],
  eventType: ['事件类型', '进出类型', '进出方向', '方向', '类型'],
  failReason: ['失败原因', '异常原因', '原因'],
  deviceName: ['设备名称', '设备', '门禁机', '终端名称'],
};

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const cleanHeaders = headers.map((h) => h.trim());

  const findMatch = (aliases: string[]): string => {
    // 1. 精确匹配优先
    for (const alias of aliases) {
      const exact = cleanHeaders.find((h) => h.toLowerCase() === alias.toLowerCase());
      if (exact) return exact;
    }
    // 2. 包含匹配次之
    for (const alias of aliases) {
      const partial = cleanHeaders.find((h) => h.toLowerCase().includes(alias.toLowerCase()));
      if (partial) return partial;
    }
    return '';
  };

  return {
    time: findMatch(COLUMN_ALIASES.time),
    name: findMatch(COLUMN_ALIASES.name),
    personCode: findMatch(COLUMN_ALIASES.personCode),
    idCard: findMatch(COLUMN_ALIASES.idCard),
    department: findMatch(COLUMN_ALIASES.department),
    identity: findMatch(COLUMN_ALIASES.identity),
    jobType: findMatch(COLUMN_ALIASES.jobType),
    channel: findMatch(COLUMN_ALIASES.channel),
    eventType: findMatch(COLUMN_ALIASES.eventType),
    failReason: findMatch(COLUMN_ALIASES.failReason),
    deviceName: findMatch(COLUMN_ALIASES.deviceName),
  };
}

export interface ParsedTimeResult {
  timestamp: number;
  dateStr: string;
  timeStr: string;
  dateTimeStr: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildTimeResult(year: number, month: number, day: number, hh: number, mm: number, ss: number): ParsedTimeResult | null {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(year, month - 1, day, hh, mm, ss);
  if (Number.isNaN(dt.getTime())) return null;
  const dateStr = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  const timeStr = `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
  return {
    timestamp: dt.getTime(),
    dateStr,
    timeStr,
    dateTimeStr: `${dateStr} ${timeStr}`,
  };
}

export function parseDateTimeValue(val: unknown): ParsedTimeResult | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return buildTimeResult(
      val.getFullYear(),
      val.getMonth() + 1,
      val.getDate(),
      val.getHours(),
      val.getMinutes(),
      val.getSeconds(),
    );
  }

  // Excel 序列日期数字（如 46379.60288）
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      return buildTimeResult(parsed.y, parsed.m, parsed.d, parsed.H, parsed.M, Math.round(parsed.S));
    }
  }

  const raw = String(val).trim();
  if (!raw) return null;

  // 纯数字字符串形式的 Excel 序列日期
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    const num = Number(raw);
    if (num > 20000 && num < 90000) {
      const parsed = XLSX.SSF.parse_date_code(num);
      if (parsed) {
        return buildTimeResult(parsed.y, parsed.m, parsed.d, parsed.H, parsed.M, Math.round(parsed.S));
      }
    }
  }

  // 常见标准格式：YYYY-MM-DD HH:mm:ss / YYYY/MM/DD HH:mm:ss / YYYY年MM月DD日 HH:mm:ss / 带 T / 毫秒
  const match = raw.match(
    /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[\sT]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/,
  );
  if (match) {
    return buildTimeResult(
      Number(match[1]),
      Number(match[2]),
      Number(match[3]),
      Number(match[4] || 0),
      Number(match[5] || 0),
      Number(match[6] || 0),
    );
  }

  // 兜底尝试 Date.parse
  const fallback = new Date(raw);
  if (!Number.isNaN(fallback.getTime())) {
    return buildTimeResult(
      fallback.getFullYear(),
      fallback.getMonth() + 1,
      fallback.getDate(),
      fallback.getHours(),
      fallback.getMinutes(),
      fallback.getSeconds(),
    );
  }

  return null;
}

function decodeCsvBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const payload = hasBom ? bytes.subarray(3) : bytes;

  if (typeof TextDecoder === 'undefined') {
    return decodeUtf8Fallback(payload);
  }

  // 去掉 UTF-8 BOM
  if (hasBom) {
    return new TextDecoder('utf-8').decode(payload);
  }
  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  // 若 UTF-8 解码出现替换字符 U+FFFD，则回退 GBK/GB18030
  if (utf8Text.includes('\ufffd')) {
    try {
      return new TextDecoder('gbk').decode(bytes);
    } catch {
      return utf8Text;
    }
  }
  return utf8Text;
}

export interface FileInput {
  name: string;
  buffer: ArrayBuffer;
}

export function parseWorkbookInputs(files: FileInput[]): ParsedDataset {
  const headerSet = new Set<string>();
  const allHeaders: string[] = [];
  const rawRows: { row: Record<string, string>; sourceFile: string }[] = [];
  const fileInfos: ImportedFileInfo[] = [];

  for (const file of files) {
    const isCsv = file.name.toLowerCase().endsWith('.csv');
    let wb: XLSX.WorkBook;
    if (isCsv) {
      const text = decodeCsvBuffer(file.buffer);
      wb = XLSX.read(text, { type: 'string', raw: false });
    } else {
      wb = XLSX.read(file.buffer, { type: 'array', raw: false, cellDates: false });
    }

    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) continue;
    const sheet = wb.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (matrix.length < 2) {
      fileInfos.push({ name: file.name, sheetName: firstSheetName, rowCount: 0, validCount: 0 });
      continue;
    }

    // 自动跳过可能存在于第一行之前的标题说明行，找到第一个包含至少 2 个非空单元格且像表头的行
    let headerRowIdx = 0;
    for (let i = 0; i < Math.min(matrix.length, 5); i++) {
      const nonEmpty = (matrix[i] || []).filter((c) => String(c ?? '').trim() !== '').length;
      if (nonEmpty >= 2) {
        headerRowIdx = i;
        break;
      }
    }

    const sheetHeaders = (matrix[headerRowIdx] || []).map((cell, idx) => {
      const text = String(cell ?? '').trim();
      return text || `列${idx + 1}`;
    });

    for (const h of sheetHeaders) {
      if (!headerSet.has(h)) {
        headerSet.add(h);
        allHeaders.push(h);
      }
    }

    let rowCount = 0;
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const arr = matrix[r] || [];
      const rowObj: Record<string, string> = {};
      let hasAnyValue = false;
      for (let c = 0; c < sheetHeaders.length; c++) {
        const val = arr[c] === undefined || arr[c] === null ? '' : String(arr[c]).trim();
        rowObj[sheetHeaders[c]] = val;
        if (val !== '') hasAnyValue = true;
      }
      if (!hasAnyValue) continue;
      rawRows.push({ row: rowObj, sourceFile: file.name });
      rowCount++;
    }

    fileInfos.push({
      name: file.name,
      sheetName: firstSheetName,
      rowCount,
      validCount: rowCount,
    });
  }

  const mapping = detectColumnMapping(allHeaders);
  return rebuildDatasetWithMapping(allHeaders, rawRows, fileInfos, mapping);
}

export function rebuildDatasetWithMapping(
  headers: string[],
  rawRows: { row: Record<string, string>; sourceFile: string }[],
  files: ImportedFileInfo[],
  mapping: ColumnMapping,
): ParsedDataset {
  const records: RawRecord[] = [];
  const channelSet = new Set<string>();
  const deptSet = new Set<string>();
  const eventSet = new Set<string>();
  let invalidTimeRows = 0;
  let minDate = '';
  let maxDate = '';

  const validByFile: Record<string, number> = {};

  for (let i = 0; i < rawRows.length; i++) {
    const { row, sourceFile } = rawRows[i];
    const timeVal = mapping.time ? row[mapping.time] : '';
    const parsedTime = parseDateTimeValue(timeVal);
    if (!parsedTime) {
      invalidTimeRows++;
      continue;
    }

    const name = (mapping.name ? row[mapping.name] : '').trim() || '未知人员';
    const personCode = (mapping.personCode ? row[mapping.personCode] : '').trim();
    const department = (mapping.department ? row[mapping.department] : '').trim();
    const identity = (mapping.identity ? row[mapping.identity] : '').trim();
    const jobType = (mapping.jobType ? row[mapping.jobType] : '').trim();
    const channel = (mapping.channel ? row[mapping.channel] : '').trim();
    const eventType = (mapping.eventType ? row[mapping.eventType] : '').trim();
    const failReason = (mapping.failReason ? row[mapping.failReason] : '').trim();
    const deviceName = (mapping.deviceName ? row[mapping.deviceName] : '').trim();

    if (channel) channelSet.add(channel);
    if (department) deptSet.add(department);
    if (eventType) eventSet.add(eventType);

    if (!minDate || parsedTime.dateStr < minDate) minDate = parsedTime.dateStr;
    if (!maxDate || parsedTime.dateStr > maxDate) maxDate = parsedTime.dateStr;

    validByFile[sourceFile] = (validByFile[sourceFile] || 0) + 1;

    records.push({
      id: i + 1,
      timestamp: parsedTime.timestamp,
      dateStr: parsedTime.dateStr,
      timeStr: parsedTime.timeStr,
      dateTimeStr: parsedTime.dateTimeStr,
      name,
      personCode,
      department,
      identity,
      jobType,
      channel,
      eventType,
      failReason,
      deviceName,
      sourceFile,
      rawRow: row,
    });
  }

  const updatedFiles = files.map((f) => ({
    ...f,
    validCount: validByFile[f.name] || 0,
  }));

  return {
    headers,
    rawRows,
    records,
    files: updatedFiles,
    mapping,
    minDate,
    maxDate,
    channels: Array.from(channelSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    departments: Array.from(deptSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    eventTypes: Array.from(eventSet),
    invalidTimeRows,
  };
}

/**
 * 清理并生成合法且唯一的 Excel 工作表名称（最多 31 字符，剔除非法符号）
 */
export function sanitizeSheetName(rawName: string, usedNames: Set<string>): string {
  const RESERVED = '人员目录与汇总';
  let base = rawName.replace(/[\\/*?:[\]]/g, '_').trim();
  if (!base) base = '未命名';
  if (base === RESERVED) base = `${base}_人员`;
  if (base.length > 31) base = base.slice(0, 31);

  let candidate = base;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = `_${suffix}`;
    candidate = `${base.slice(0, 31 - tag.length)}${tag}`;
    suffix++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * 将记录按人员分组：
 * 优先按「人员姓名」分组；若存在同名不同「人员编号」的情况，自动拆分为「姓名_人员编号」。
 */
export function groupRecordsByPerson(
  records: RawRecord[],
  sortOrder: 'asc' | 'desc' = 'asc',
): PersonGroup[] {
  // 第一遍扫描：检测每个姓名对应的不同非空人员编号集合
  const codesByName = new Map<string, Set<string>>();
  for (const rec of records) {
    if (!codesByName.has(rec.name)) {
      codesByName.set(rec.name, new Set());
    }
    if (rec.personCode) {
      codesByName.get(rec.name)!.add(rec.personCode);
    }
  }

  const duplicatedNames = new Set<string>();
  for (const [name, codes] of codesByName.entries()) {
    if (codes.size > 1) {
      duplicatedNames.add(name);
    }
  }

  const groupMap = new Map<string, {
    key: string;
    displayName: string;
    name: string;
    personCode: string;
    department: string;
    identity: string;
    jobType: string;
    records: RawRecord[];
  }>();

  for (const rec of records) {
    const hasDup = duplicatedNames.has(rec.name);
    const key = hasDup && rec.personCode ? `${rec.name}_${rec.personCode}` : rec.name;
    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        displayName: key,
        name: rec.name,
        personCode: rec.personCode,
        department: rec.department,
        identity: rec.identity,
        jobType: rec.jobType,
        records: [],
      };
      groupMap.set(key, group);
    } else {
      if (!group.personCode && rec.personCode) group.personCode = rec.personCode;
      if (!group.department && rec.department) group.department = rec.department;
      if (!group.identity && rec.identity) group.identity = rec.identity;
      if (!group.jobType && rec.jobType) group.jobType = rec.jobType;
    }
    group.records.push(rec);
  }

  const sortedGroups = Array.from(groupMap.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'zh-CN'),
  );

  const usedSheetNames = new Set<string>(['人员目录与汇总']);

  return sortedGroups.map((g) => {
    const sortedRecs = [...g.records].sort((a, b) =>
      sortOrder === 'asc' ? a.timestamp - b.timestamp : b.timestamp - a.timestamp,
    );
    const ascRecs = sortOrder === 'asc' ? sortedRecs : [...sortedRecs].reverse();
    const uniqueDateSet = new Set<string>();
    for (const r of ascRecs) uniqueDateSet.add(r.dateStr);

    return {
      key: g.key,
      displayName: g.displayName,
      name: g.name,
      personCode: g.personCode,
      department: g.department,
      identity: g.identity,
      jobType: g.jobType,
      sheetName: sanitizeSheetName(g.displayName, usedSheetNames),
      records: sortedRecs,
      uniqueDates: Array.from(uniqueDateSet).sort(),
      firstTime: ascRecs[0]?.dateTimeStr || '',
      lastTime: ascRecs[ascRecs.length - 1]?.dateTimeStr || '',
    };
  });
}

export function filterRecordsByDateRange(
  records: RawRecord[],
  startDate: string,
  endDate: string,
): RawRecord[] {
  return records.filter((r) => {
    if (startDate && r.dateStr < startDate) return false;
    if (endDate && r.dateStr > endDate) return false;
    return true;
  });
}
