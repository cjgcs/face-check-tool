import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { CheckReport, PersonCheckResult, ReportMeta } from '../types';
import { readBlobAsArrayBuffer } from '../utils/fileRead';
import { describeRuleSummary } from './checker';

const FONT_FAMILY = '微软雅黑';
const HEADER_BG = '1E40AF';
const SUB_HEADER_BG = 'EFF6FF';
const STRIPE_BG = 'F8FAFC';
const WARN_BG = 'FEF2F2';
const BORDER_HEX = 'CBD5E1';

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
};

const CELL_MARGINS = {
  top: 80,
  bottom: 80,
  left: 110,
  right: 110,
};

function makeCell(
  text: string,
  opts?: {
    bold?: boolean;
    color?: string;
    bg?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    widthPct?: number;
    size?: number;
  },
): TableCell {
  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: opts?.bg
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.bg }
      : undefined,
    borders: CELL_BORDERS,
    margins: CELL_MARGINS,
    verticalAlign: VerticalAlign.CENTER,
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.LEFT,
        spacing: { before: 0, after: 0, line: 280 },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            bold: opts?.bold ?? false,
            size: opts?.size ?? 19, // 9.5pt
            color: opts?.color ?? '1E293B',
          }),
        ],
      }),
    ],
  });
}

function makeSectionTitle(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        bold: true,
        size: 26, // 13pt
        color: '1E3A8A',
      }),
    ],
  });
}

function formatMissingListForPerson(p: PersonCheckResult, mode: CheckReport['options']['mode']): string {
  if (mode === 'weekly') {
    if (p.failedWeeks.length === 0) return '无';
    return p.failedWeeks
      .map((w) => `${w.weekLabel}（实刷${w.activeDays}天/需${w.requiredDays}天）`)
      .join('；');
  }
  if (mode === 'monthly') {
    if (p.failedMonths.length === 0) return '无';
    return p.failedMonths
      .map((m) => `${m.monthLabel}（实刷${m.activeDays}天/需${m.requiredDays}天）`)
      .join('；');
  }
  if (p.missingDetails.length === 0) return '无';
  if (p.missingDaysCount === p.requiredDaysCount && p.requiredDaysCount > 1) {
    return `全程未达标（共 ${p.requiredDaysCount} 天${p.isExtraOnly ? '，表中无记录' : ''}）`;
  }
  return p.missingDetails
    .map((d) => {
      const shortDate = d.date.slice(5); // MM-DD
      return d.reason === '未刷脸' ? shortDate : `${shortDate}(${d.reason})`;
    })
    .join('、');
}

export function buildPlainTextNotice(report: CheckReport, meta: ReportMeta): string {
  const lines: string[] = [];
  lines.push(`【${meta.title || '门禁刷脸核查通报'}】`);
  lines.push(`核查周期：${report.options.startDate} 至 ${report.options.endDate}（应检 ${report.requiredDates.length} 天）`);
  lines.push(`检查规则：${describeRuleSummary(report.options)}`);
  lines.push(
    `核查结果：应检 ${report.totalPeople} 人，达标 ${report.compliantPeopleCount} 人，异常 ${report.abnormalPeopleCount} 人（达标率 ${report.overallComplianceRate}%）`,
  );

  if (report.abnormalPeople.length === 0) {
    lines.push('全员均按要求完成刷脸，无缺刷/异常情况。');
  } else {
    lines.push('');
    lines.push('异常人员明细：');
    report.abnormalPeople.forEach((p, idx) => {
      const detail = formatMissingListForPerson(p, report.options.mode);
      const countText =
        report.options.mode === 'weekly'
          ? `${p.failedWeeks.length}周未达标`
          : report.options.mode === 'monthly'
            ? `${p.failedMonths.length}个月未达标`
            : `缺刷${p.missingDaysCount}天`;
      lines.push(`${idx + 1}. ${p.displayName}（${countText}）：${detail}`);
    });
  }

  if (meta.organization) {
    lines.push('');
    lines.push(`核查单位：${meta.organization}（${report.generatedAt}）`);
  }
  return lines.join('\n');
}

export interface WordExportResult {
  bytes: Uint8Array;
  fileName: string;
}

export async function buildWordReport(
  report: CheckReport,
  meta: ReportMeta,
): Promise<WordExportResult> {
  const docTitle = meta.title.trim() || '门禁刷脸数据核查报告';
  const orgName = meta.organization.trim();
  const authorName = meta.author.trim();
  const isWeekly = report.options.mode === 'weekly';
  const isMonthly = report.options.mode === 'monthly';
  const isPeriodMode = isWeekly || isMonthly;

  const children: (Paragraph | Table)[] = [];

  // 顶部标题
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 100 },
      children: [
        new TextRun({
          text: docTitle,
          font: FONT_FAMILY,
          bold: true,
          size: 36, // 18pt
          color: '0F172A',
        }),
      ],
    }),
  );

  const subParts = [`核查区间：${report.options.startDate} 至 ${report.options.endDate}`];
  if (orgName) subParts.push(`核查单位：${orgName}`);
  subParts.push(`生成时间：${report.generatedAt}`);

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 220 },
      children: [
        new TextRun({
          text: subParts.join('   ｜   '),
          font: FONT_FAMILY,
          size: 19,
          color: '475569',
        }),
      ],
    }),
  );

  // ==================== 一、检查概况 ====================
  children.push(makeSectionTitle('一、检查概况'));

  const overviewLines = [
    `1. 检查规则：${describeRuleSummary(report.options)}。`,
    `2. 日期统计：检查区间共 ${report.totalCalendarDays} 个自然日，其中应检 ${report.requiredDates.length} 天，排除 ${report.excludedDates.length} 天${
      report.excludedDates.length > 0
        ? `（${report.excludedDates
            .slice(0, 12)
            .map((e) => `${e.date.slice(5)}[${e.reason}]`)
            .join('、')}${report.excludedDates.length > 12 ? ' 等' : ''}）`
        : ''
    }。`,
    `3. 数据清洗：区间内原始刷脸记录 ${report.filteredRawCount} 条，排除失败记录 ${report.removedFailedCount} 条，连刷去重 ${report.removedDedupCount} 条，最终有效记录 ${report.afterCleanCount} 条。`,
  ];

  for (const line of overviewLines) {
    children.push(
      new Paragraph({
        spacing: { before: 40, after: 60, line: 320 },
        children: [
          new TextRun({
            text: line,
            font: FONT_FAMILY,
            size: 21, // 10.5pt
            color: '1E293B',
          }),
        ],
      }),
    );
  }

  // 概况核心指标表
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('应检总人数', { bold: true, bg: SUB_HEADER_BG, color: '1E3A8A', align: AlignmentType.CENTER, widthPct: 20 }),
            makeCell('达标人数', { bold: true, bg: SUB_HEADER_BG, color: '1E3A8A', align: AlignmentType.CENTER, widthPct: 20 }),
            makeCell('异常人数', { bold: true, bg: SUB_HEADER_BG, color: '1E3A8A', align: AlignmentType.CENTER, widthPct: 20 }),
            makeCell('整体达标率', { bold: true, bg: SUB_HEADER_BG, color: '1E3A8A', align: AlignmentType.CENTER, widthPct: 20 }),
            makeCell('应检天数', { bold: true, bg: SUB_HEADER_BG, color: '1E3A8A', align: AlignmentType.CENTER, widthPct: 20 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`${report.totalPeople} 人`, { bold: true, align: AlignmentType.CENTER, size: 22 }),
            makeCell(`${report.compliantPeopleCount} 人`, { bold: true, color: '047857', align: AlignmentType.CENTER, size: 22 }),
            makeCell(`${report.abnormalPeopleCount} 人`, {
              bold: true,
              color: report.abnormalPeopleCount > 0 ? 'B91C1C' : '047857',
              align: AlignmentType.CENTER,
              size: 22,
            }),
            makeCell(`${report.overallComplianceRate}%`, { bold: true, color: '1E40AF', align: AlignmentType.CENTER, size: 22 }),
            makeCell(`${report.requiredDates.length} 天`, { bold: true, align: AlignmentType.CENTER, size: 22 }),
          ],
        }),
      ],
    }),
  );

  // ==================== 二、异常人员汇总表 ====================
  children.push(makeSectionTitle('二、异常人员汇总'));

  if (report.abnormalPeople.length === 0) {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 140 },
        children: [
          new TextRun({
            text: '本次检查周期内，全部应检人员均满足刷脸核查要求，无缺刷或异常记录。',
            font: FONT_FAMILY,
            bold: true,
            size: 21,
            color: '047857',
          }),
        ],
      }),
    );
  } else {
    const abnormalRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('序号', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 7 }),
          makeCell('姓名', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 12 }),
          makeCell('人员编号', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 14 }),
          makeCell('部门/单位', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 15 }),
          makeCell(
            isWeekly
              ? '应检周/不达标周'
              : isMonthly
                ? '应检月/不达标月'
                : '应检/实达标/缺刷',
            {
              bold: true,
              bg: HEADER_BG,
              color: 'FFFFFF',
              align: AlignmentType.CENTER,
              widthPct: 15,
            },
          ),
          makeCell(
            isWeekly
              ? '未达标周次详情'
              : isMonthly
                ? '未达标月份详情'
                : '具体缺刷/异常日期清单',
            {
              bold: true,
              bg: HEADER_BG,
              color: 'FFFFFF',
              align: AlignmentType.LEFT,
              widthPct: 37,
            },
          ),
        ],
      }),
    ];

    report.abnormalPeople.forEach((p, idx) => {
      const bg = idx % 2 === 1 ? STRIPE_BG : undefined;
      const statStr = isWeekly
        ? `${p.weekDetails.length}周 / 缺${p.failedWeeks.length}周`
        : isMonthly
          ? `${p.monthDetails.length}月 / 缺${p.failedMonths.length}月`
          : `${p.requiredDaysCount} / ${p.passedDaysCount} / ${p.missingDaysCount}`;
      const detailStr = formatMissingListForPerson(p, report.options.mode);

      abnormalRows.push(
        new TableRow({
          children: [
            makeCell(String(idx + 1), { bg, align: AlignmentType.CENTER }),
            makeCell(p.displayName, { bold: true, bg }),
            makeCell(p.personCode || '-', { bg, align: AlignmentType.CENTER }),
            makeCell(p.department || '-', { bg }),
            makeCell(statStr, { bold: true, color: 'B91C1C', bg: WARN_BG, align: AlignmentType.CENTER }),
            makeCell(detailStr, { color: '991B1B', bg }),
          ],
        }),
      );
    });

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: abnormalRows,
      }),
    );
  }

  let sectionIndex = 3;
  const cnNumbers = ['', '一', '二', '三', '四', '五'];

  // ==================== 三、按日期反查视图（每日缺刷名单） ====================
  if (meta.includeDateReverseTable && !isPeriodMode) {
    children.push(makeSectionTitle(`${cnNumbers[sectionIndex]}、按日期反查（每日缺刷人员名单）`));
    sectionIndex++;

    if (report.dateSummaries.length === 0) {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 120 },
          children: [
            new TextRun({
              text: '所有应检日期均无人员缺刷。',
              font: FONT_FAMILY,
              size: 20,
              color: '047857',
            }),
          ],
        }),
      );
    } else {
      const dateRows: TableRow[] = [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('日期', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 18 }),
            makeCell('星期', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 10 }),
            makeCell('异常人数', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 12 }),
            makeCell('未达标人员名单', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.LEFT, widthPct: 60 }),
          ],
        }),
      ];

      report.dateSummaries.forEach((ds, idx) => {
        const bg = idx % 2 === 1 ? STRIPE_BG : undefined;
        const names = ds.missingPeople
          .map((m) => (m.reason === '未刷脸' ? m.displayName : `${m.displayName}(${m.reason})`))
          .join('、');
        dateRows.push(
          new TableRow({
            children: [
              makeCell(ds.date, { bold: true, bg, align: AlignmentType.CENTER }),
              makeCell(ds.weekdayLabel, { bg, align: AlignmentType.CENTER }),
              makeCell(`${ds.missingCount} 人`, { bold: true, color: 'B91C1C', bg, align: AlignmentType.CENTER }),
              makeCell(names, { bg }),
            ],
          }),
        );
      });

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: dateRows,
        }),
      );
    }
  }

  // ==================== 四、全员达标明细附表（可选） ====================
  if (meta.includeAllDetailTable) {
    children.push(makeSectionTitle(`${cnNumbers[sectionIndex]}、全员核查明细附表`));

    const allRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          makeCell('序号', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 8 }),
          makeCell('姓名', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 14 }),
          makeCell('人员编号', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 16 }),
          makeCell('部门/单位', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 18 }),
          makeCell('有效刷脸次数', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 12 }),
          makeCell('达标天数/应检天数', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 14 }),
          makeCell('达标率', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 9 }),
          makeCell('结论', { bold: true, bg: HEADER_BG, color: 'FFFFFF', align: AlignmentType.CENTER, widthPct: 9 }),
        ],
      }),
    ];

    report.personResults.forEach((p, idx) => {
      const bg = idx % 2 === 1 ? STRIPE_BG : undefined;
      allRows.push(
        new TableRow({
          children: [
            makeCell(String(idx + 1), { bg, align: AlignmentType.CENTER }),
            makeCell(p.displayName, { bold: true, bg }),
            makeCell(p.personCode || '-', { bg, align: AlignmentType.CENTER }),
            makeCell(p.department || '-', { bg }),
            makeCell(String(p.totalValidSwipes), { bg, align: AlignmentType.CENTER }),
            makeCell(`${p.passedDaysCount} / ${p.requiredDaysCount}`, { bg, align: AlignmentType.CENTER }),
            makeCell(`${p.complianceRate}%`, { bg, align: AlignmentType.CENTER }),
            makeCell(p.isCompliant ? '达标' : '异常', {
              bold: true,
              color: p.isCompliant ? '047857' : 'B91C1C',
              bg: p.isCompliant ? bg : WARN_BG,
              align: AlignmentType.CENTER,
            }),
          ],
        }),
      );
    });

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: allRows,
      }),
    );
  }

  // 落款
  if (orgName || authorName) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 360, after: 40 },
        children: [
          new TextRun({
            text: [orgName, authorName].filter(Boolean).join('   '),
            font: FONT_FAMILY,
            size: 21,
            color: '334155',
          }),
        ],
      }),
    );
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 0, after: 60 },
        children: [
          new TextRun({
            text: report.generatedAt.slice(0, 10),
            font: FONT_FAMILY,
            size: 20,
            color: '64748B',
          }),
        ],
      }),
    );
  }

  const doc = new Document({
    creator: '刷脸门禁数据清洗与核查工具',
    title: docTitle,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: '第 ', font: FONT_FAMILY, size: 17, color: '94A3B8' }),
                  new TextRun({ children: [PageNumber.CURRENT], font: FONT_FAMILY, size: 17, color: '94A3B8' }),
                  new TextRun({ text: ' 页 / 共 ', font: FONT_FAMILY, size: 17, color: '94A3B8' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT_FAMILY, size: 17, color: '94A3B8' }),
                  new TextRun({ text: ' 页', font: FONT_FAMILY, size: 17, color: '94A3B8' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const arrayBuffer = await readBlobAsArrayBuffer(blob);
  const bytes = new Uint8Array(arrayBuffer);
  const startTag = report.options.startDate.replace(/-/g, '');
  const endTag = report.options.endDate.replace(/-/g, '');
  const fileName = `${docTitle.replace(/[\\/:*?"<>|]/g, '_')}_${startTag}-${endTag}.docx`;

  return { bytes, fileName };
}
