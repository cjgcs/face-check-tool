import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  filterChannelsByQuery,
  mergeSelectedChannels,
  runComplianceCheck,
} from '../src/core/checker';
import { buildSplitWorkbook } from '../src/core/excelExporter';
import { groupRecordsByPerson, parseWorkbookInputs } from '../src/core/parser';
import { buildPlainTextNotice, buildWordReport } from '../src/core/wordExporter';
import type { CheckOptions, ReportMeta } from '../src/types';

function createDahuaSampleBuffer(): ArrayBuffer {
  const rows = [
    [
      '时间',
      '人员姓名',
      '人员编号',
      '证件编号',
      '部门/单位',
      '身份',
      '工种',
      '门禁通道名称',
      '事件类型',
      '失败原因',
      '体温类型',
      '班车权限',
      '性别',
      '一卡通工号',
      '区域名称',
      '设备名称',
      '开门类型',
    ],
    // 邵广阳：12-23 短时间连刷 3 次 + 12-22 刷 1 次（12-21 漏刷）
    ['2026-12-23 14:28:09', '邵广阳', 'SM202610904', '331***1917', '保卫_华威核睿', '承包商', '安保人员', '西门岗人脸进1_门禁通道_1', '进门', '', '', '无', '男', '80193303', '', '西门岗人脸进1', '1'],
    ['2026-12-23 14:28:05', '邵广阳', 'SM202610904', '331***1917', '保卫_华威核睿', '承包商', '安保人员', '西门岗人脸进1_门禁通道_1', '进门', '', '', '无', '男', '80193303', '', '西门岗人脸进1', '1'],
    ['2026-12-23 14:28:04', '邵广阳', 'SM202610904', '331***1917', '保卫_华威核睿', '承包商', '安保人员', '西门岗人脸进1_门禁通道_1', '进门', '', '', '无', '男', '80193303', '', '西门岗人脸进1', '1'],
    ['2026-12-22 12:39:10', '邵广阳', 'SM202610904', '331***1917', '保卫_华威核睿', '承包商', '安保人员', '南门岗左出1_门禁通道_1', '出门', '', '', '无', '男', '80193303', '', '南门岗左出1', '1'],
    // 张恒：12-21、12-22、12-23 每天都有记录，且含 1 条失败记录
    ['2026-12-23 07:53:59', '张恒', 'SM202624105', '510***0898', '保卫_华威核睿', '承包商', '安保人员', '接待中心门岗中出2_门禁通道_1', '出门', '', '', '无', '男', '', '', '接待中心门岗中出2', '1'],
    ['2026-12-22 22:23:33', '张恒', 'SM202624105', '510***0898', '保卫_华威核睿', '承包商', '安保人员', '施工一右出2_门禁通道_1', '出门', '', '', '无', '男', '', '', '施工一右出2', '1'],
    ['2026-12-21 22:12:37', '张恒', 'SM202624105', '510***0898', '保卫_华威核睿', '承包商', '安保人员', '北门岗进2_门禁通道_1', '进门', '', '', '无', '男', '', '', '北门岗进2', '1'],
    ['2026-12-21 08:00:00', '张恒', 'SM202624105', '510***0898', '保卫_华威核睿', '承包商', '安保人员', '北门岗进2_门禁通道_1', '进门', '人脸比对失败', '', '无', '男', '', '', '北门岗进2', '1'],
    // 同名不同编号测试：两个王强
    ['2026-12-21 09:00:00', '王强', 'SM001', '331***0001', '保卫_华威核睿', '承包商', '安保人员', '北门岗进2_门禁通道_1', '进门', '', '', '无', '男', '', '', '北门岗进2', '1'],
    ['2026-12-22 09:00:00', '王强', 'SM002', '331***0002', '保卫_华威核睿', '承包商', '安保人员', '北门岗进2_门禁通道_1', '进门', '', '', '无', '男', '', '', '北门岗进2', '1'],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '同步大华 门禁机');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return out;
}

describe('核心门禁数据清洗、拆分与核查引擎', () => {
  it('能自动识别大华表头、正确解析时间并区分同名不同人员编号', () => {
    const dataset = parseWorkbookInputs([
      { name: '同步大华门禁机.xlsx', buffer: createDahuaSampleBuffer() },
    ]);

    expect(dataset.records.length).toBe(10);
    expect(dataset.minDate).toBe('2026-12-21');
    expect(dataset.maxDate).toBe('2026-12-23');
    expect(dataset.mapping.time).toBe('时间');
    expect(dataset.mapping.name).toBe('人员姓名');
    expect(dataset.mapping.personCode).toBe('人员编号');

    const groups = groupRecordsByPerson(dataset.records, 'asc');
    expect(groups.length).toBe(4);
    expect(groups.map((g) => g.key)).toContain('邵广阳');
    expect(groups.map((g) => g.key)).toContain('张恒');
    expect(groups.map((g) => g.key)).toContain('王强_SM001');
    expect(groups.map((g) => g.key)).toContain('王强_SM002');
  });

  it('功能 1：按人拆分 Excel 生成首页目录汇总与每人独立工作表，且保留完整原始行并按升序排列', async () => {
    const dataset = parseWorkbookInputs([
      { name: '同步大华门禁机.xlsx', buffer: createDahuaSampleBuffer() },
    ]);

    const res = await buildSplitWorkbook(dataset, {
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      includeSummarySheet: true,
      sortOrder: 'asc',
      selectedPersonKeys: [],
    });

    expect(res.personCount).toBe(4);
    expect(res.totalRows).toBe(10);
    expect(res.bytes.length).toBeGreaterThan(1000);

    // 用 ExcelJS 读回验证工作表与排序
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength) as ArrayBuffer,
    );
    expect(wb.worksheets.length).toBe(5); // 1 汇总 + 4 个人
    expect(wb.worksheets[0].name).toBe('人员目录与汇总');

    const shaoSheet = wb.getWorksheet('邵广阳');
    expect(shaoSheet).toBeDefined();
    expect(shaoSheet!.rowCount).toBe(5); // 1 表头 + 4 条原始记录（含连刷不删行）
    // 第一条数据应是最早的 2026-12-22 12:39:10
    expect(shaoSheet!.getRow(2).getCell(1).value).toBe('2026-12-22 12:39:10');
    expect(shaoSheet!.getRow(5).getCell(1).value).toBe('2026-12-23 14:28:09');
  });

  it('功能 2：正确执行失败记录排除、短时间连刷去重、补充名单全程未刷检测并输出合法 Word (.docx)', async () => {
    const dataset = parseWorkbookInputs([
      { name: '同步大华门禁机.xlsx', buffer: createDahuaSampleBuffer() },
    ]);

    const checkOptions: CheckOptions = {
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      mode: 'daily',
      minDailyCount: 1,
      minWeeklyDays: 5,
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
      extraPersonNames: ['李四'], // 不在表中，应被判为全程未刷
    };

    const report = runComplianceCheck(dataset, checkOptions);

    expect(report.totalPeople).toBe(5);
    expect(report.removedFailedCount).toBe(1); // 张恒那条“人脸比对失败”被排除
    expect(report.removedDedupCount).toBe(2);  // 邵广阳 14:28:04/05/09 合并为 1 次，去重 2 条

    const zhang = report.personResults.find((p) => p.displayName === '张恒')!;
    expect(zhang.isCompliant).toBe(true);
    expect(zhang.missingDaysCount).toBe(0);

    const shao = report.personResults.find((p) => p.displayName === '邵广阳')!;
    expect(shao.isCompliant).toBe(false);
    expect(shao.missingDates).toEqual(['2026-12-21']);

    const lisi = report.personResults.find((p) => p.displayName === '李四')!;
    expect(lisi.isExtraOnly).toBe(true);
    expect(lisi.missingDaysCount).toBe(3);

    const meta: ReportMeta = {
      title: '安保门禁刷脸核查报告',
      organization: '保卫_华威核睿',
      author: '值班主管',
      includeDateReverseTable: true,
      includeAllDetailTable: true,
    };

    const notice = buildPlainTextNotice(report, meta);
    expect(notice).toContain('邵广阳');
    expect(notice).toContain('李四');

    const wordRes = await buildWordReport(report, meta);
    expect(wordRes.bytes.length).toBeGreaterThan(2000);
    // ZIP/DOCX 魔数 PK (0x50, 0x4B)
    expect(wordRes.bytes[0]).toBe(0x50);
    expect(wordRes.bytes[1]).toBe(0x4b);
  });

  it('功能 2：工作日模式能准确排除 2026 法定节假日并纳入调休补班日', () => {
    const dataset = parseWorkbookInputs([
      { name: '同步大华门禁机.xlsx', buffer: createDahuaSampleBuffer() },
    ]);

    const report = runComplianceCheck(dataset, {
      startDate: '2026-01-01',
      endDate: '2026-01-05',
      mode: 'workdays',
      minDailyCount: 1,
      minWeeklyDays: 5,
      useCnHolidays: true,
      customExcludedDates: [],
      customIncludedDates: [],
      excludeFailed: true,
      dedupSeconds: 0,
      eventTypeFilter: 'all',
      selectedChannels: [],
      timeWindowEnabled: false,
      timeWindowStart: '06:00',
      timeWindowEnd: '22:00',
      excludedPersonKeys: [],
      extraPersonNames: [],
    });

    // 2026 元旦：1/1-1/3 放假，1/4（周日）调休补班，1/5（周一）正常上班
    expect(report.requiredDates).toEqual(['2026-01-04', '2026-01-05']);
    expect(report.excludedDates.map((e) => e.date)).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ]);
  });

  it('功能 2：通道搜索可按关键词筛选，多次搜索多选并清空搜索框后仍保留已选通道且过滤生效', () => {
    const dataset = parseWorkbookInputs([
      { name: '同步大华门禁机.xlsx', buffer: createDahuaSampleBuffer() },
    ]);

    // 第一次搜索「西门」并多选
    const westMatches = filterChannelsByQuery(dataset.channels, '西门');
    expect(westMatches).toEqual(['西门岗人脸进1_门禁通道_1']);
    let selected = mergeSelectedChannels([], westMatches);

    // 第二次搜索「南门 通道」并追加多选
    const southMatches = filterChannelsByQuery(dataset.channels, '南门 通道');
    expect(southMatches).toEqual(['南门岗左出1_门禁通道_1']);
    selected = mergeSelectedChannels(selected, southMatches);

    // 清空搜索框后应显示全部通道，且之前选择的 2 个通道完整保留
    expect(filterChannelsByQuery(dataset.channels, '')).toEqual(dataset.channels);
    expect(selected).toEqual(['西门岗人脸进1_门禁通道_1', '南门岗左出1_门禁通道_1']);

    // 将多选通道应用于合规检查：仅统计所选两个通道的记录
    const report = runComplianceCheck(dataset, {
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      mode: 'daily',
      minDailyCount: 1,
      minWeeklyDays: 5,
      useCnHolidays: true,
      customExcludedDates: [],
      customIncludedDates: [],
      excludeFailed: true,
      dedupSeconds: 30,
      eventTypeFilter: 'all',
      selectedChannels: selected,
      timeWindowEnabled: false,
      timeWindowStart: '06:00',
      timeWindowEnd: '22:00',
      excludedPersonKeys: [],
      extraPersonNames: [],
    });

    const shao = report.personResults.find((p) => p.displayName === '邵广阳')!;
    expect(shao.passedDaysCount).toBe(2); // 12-22(南门) 与 12-23(西门) 均被保留
    const zhang = report.personResults.find((p) => p.displayName === '张恒')!;
    expect(zhang.passedDaysCount).toBe(0); // 张恒仅在北门/施工/接待中心刷脸，已被通道过滤排除
  });
});
