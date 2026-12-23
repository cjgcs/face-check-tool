import ExcelJS from 'exceljs';
import type { ParsedDataset, PersonGroup, SplitOptions } from '../types';
import { filterRecordsByDateRange, groupRecordsByPerson } from './parser';

const HEADER_FILL_COLOR = 'FF4472C4';
const SUMMARY_TITLE_FILL = 'FF1E3A8A';
const ZEBRA_FILL_COLOR = 'FFF8FAFC';
const TOTAL_FILL_COLOR = 'FFEFF6FF';
const BORDER_COLOR = 'FFD1D5DB';

function estimateDisplayWidth(text: string): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    width += code > 255 ? 2.1 : 1.1;
  }
  return width;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER_COLOR } },
  left: { style: 'thin', color: { argb: BORDER_COLOR } },
  bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
  right: { style: 'thin', color: { argb: BORDER_COLOR } },
};

export interface SplitExportResult {
  bytes: Uint8Array;
  fileName: string;
  personCount: number;
  totalRows: number;
  groups: PersonGroup[];
}

export async function buildSplitWorkbook(
  dataset: ParsedDataset,
  options: SplitOptions,
): Promise<SplitExportResult> {
  const filtered = filterRecordsByDateRange(dataset.records, options.startDate, options.endDate);
  let groups = groupRecordsByPerson(filtered, options.sortOrder);

  if (options.selectedPersonKeys.length > 0) {
    const allowSet = new Set(options.selectedPersonKeys);
    groups = groups.filter((g) => allowSet.has(g.key));
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = '刷脸门禁数据清洗与核查工具';
  workbook.created = new Date();

  const headers = dataset.headers;
  const totalRows = groups.reduce((acc, g) => acc + g.records.length, 0);

  // 1. 首页「人员目录与汇总」工作表
  if (options.includeSummarySheet) {
    const summarySheet = workbook.addWorksheet('人员目录与汇总', {
      views: [{ state: 'frozen', ySplit: 3 }],
    });

    // 标题行
    summarySheet.mergeCells('A1:I1');
    const titleCell = summarySheet.getCell('A1');
    titleCell.value = '门禁刷脸数据按人拆分汇总目录';
    titleCell.font = { name: '微软雅黑', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_TITLE_FILL } };
    summarySheet.getRow(1).height = 30;

    // 副标题说明行
    summarySheet.mergeCells('A2:I2');
    const subCell = summarySheet.getCell('A2');
    const rangeLabel = `${options.startDate || dataset.minDate} 至 ${options.endDate || dataset.maxDate}`;
    const orderLabel = options.sortOrder === 'asc' ? '时间升序（从早到晚）' : '时间降序（从晚到早）';
    subCell.value = `筛选区间：${rangeLabel} ｜ 涉及人数：${groups.length} 人 ｜ 筛选记录：${totalRows} 条 ｜ 排序方式：${orderLabel}`;
    subCell.font = { name: '微软雅黑', size: 10, color: { argb: 'FF334155' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left' };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    summarySheet.getRow(2).height = 22;

    const summaryHeaders = [
      '序号',
      '人员姓名',
      '人员编号',
      '部门/单位',
      '刷脸总次数',
      '有记录天数',
      '最早记录时间',
      '最晚记录时间',
      '工作表跳转',
    ];
    const headerRow = summarySheet.addRow(summaryHeaders);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { name: '微软雅黑', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_COLOR } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    });

    groups.forEach((group, idx) => {
      const row = summarySheet.addRow([
        idx + 1,
        group.displayName,
        group.personCode || '-',
        group.department || '-',
        group.records.length,
        group.uniqueDates.length,
        group.firstTime,
        group.lastTime,
        '查看明细 →',
      ]);
      row.height = 21;

      const isEven = idx % 2 === 1;
      row.eachCell((cell, colNumber) => {
        cell.font = { name: '微软雅黑', size: 10, color: { argb: 'FF1E293B' } };
        cell.border = THIN_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 1 || colNumber === 5 || colNumber === 6 || colNumber === 9 ? 'center' : 'left',
        };
        if (isEven) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL_COLOR } };
        }
      });

      // 设置点击跳转到个人工作表的内部超链接
      const linkCell = row.getCell(9);
      const escapedSheet = group.sheetName.replace(/'/g, "''");
      linkCell.value = {
        text: `进入「${group.sheetName}」`,
        hyperlink: `#'${escapedSheet}'!A1`,
      };
      linkCell.font = { name: '微软雅黑', size: 10, color: { argb: 'FF2563EB' }, underline: true };
    });

    // 合计行
    const totalRow = summarySheet.addRow([
      '合计',
      `${groups.length} 人`,
      '',
      '',
      totalRows,
      '',
      '',
      '',
      '',
    ]);
    totalRow.height = 24;
    totalRow.eachCell((cell, colNumber) => {
      cell.font = { name: '微软雅黑', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL_COLOR } };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 || colNumber === 5 ? 'center' : 'left',
      };
    });

    const summaryWidths = [8, 16, 16, 20, 13, 13, 22, 22, 20];
    summaryWidths.forEach((w, i) => {
      summarySheet.getColumn(i + 1).width = w;
    });
  }

  // 2. 每人一个独立工作表（保留原始表头结构、蓝色表头、冻结首行、自适应列宽）
  for (const group of groups) {
    const ws = workbook.addWorksheet(group.sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const headerRow = ws.addRow(headers);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { name: '微软雅黑', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL_COLOR } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    });

    const maxWidths = headers.map((h) => Math.max(estimateDisplayWidth(h) + 4, 10));

    group.records.forEach((rec, idx) => {
      const rowValues = headers.map((h) => {
        if (h === dataset.mapping.time) {
          return rec.dateTimeStr;
        }
        return rec.rawRow[h] ?? '';
      });
      const dataRow = ws.addRow(rowValues);
      dataRow.height = 20;
      const isEven = idx % 2 === 1;

      dataRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const text = String(rowValues[colNumber - 1] ?? '');
        const w = estimateDisplayWidth(text) + 3;
        if (w > maxWidths[colNumber - 1]) {
          maxWidths[colNumber - 1] = Math.min(w, 42);
        }
        cell.font = { name: '微软雅黑', size: 10, color: { argb: 'FF0F172A' } };
        cell.border = THIN_BORDER;
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        if (isEven) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL_COLOR } };
        }
      });
    });

    // 开启表头筛选
    if (headers.length > 0) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: Math.max(group.records.length + 1, 1), column: headers.length },
      };
    }

    maxWidths.forEach((w, idx) => {
      ws.getColumn(idx + 1).width = Math.ceil(w);
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer);
  const startTag = (options.startDate || dataset.minDate || 'all').replace(/-/g, '');
  const endTag = (options.endDate || dataset.maxDate || 'all').replace(/-/g, '');
  const fileName = `刷脸记录_按人拆分_${startTag}-${endTag}.xlsx`;

  return {
    bytes,
    fileName,
    personCount: groups.length,
    totalRows,
    groups,
  };
}
