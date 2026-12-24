import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  describeRuleSummary,
  filterChannelsByQuery,
  mergeSelectedChannels,
  runComplianceCheck,
} from '../src/core/checker';
import { buildSplitWorkbook } from '../src/core/excelExporter';
import { groupRecordsByPerson, parseWorkbookInputs } from '../src/core/parser';
import {
  __resetPersistenceForTest,
  hydratePersistentState,
  persistStateNow,
} from '../src/core/persistence';
import {
  __resetRuleStorageForTest,
  addSavedRule,
  applyRuleConfigToOptions,
  clearRuleHistory,
  createDefaultRuleConfig,
  deleteSavedRule,
  duplicateSavedRule,
  exportRulesToJson,
  importRulesFromJson,
  loadActiveRuleId,
  loadReportMeta,
  loadRuleHistory,
  loadSavedRules,
  recordRuleHistory,
  saveActiveRuleId,
  saveReportMeta,
  updateSavedRule,
} from '../src/core/ruleStorage';
import { buildPlainTextNotice, buildWordReport } from '../src/core/wordExporter';
import {
  decodeUtf8Fallback,
  encodeUtf8,
  readBlobAsArrayBuffer,
  readBlobAsText,
} from '../src/utils/fileRead';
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

  it('功能 2：每月指定日范围规则能按日号过滤并正确核算月度达标与 Word 报告', async () => {
    const dataset = parseWorkbookInputs([
      { name: '同步大华门禁机.xlsx', buffer: createDahuaSampleBuffer() },
    ]);

    // 仅统计每月 22日–23日 范围内，每月至少达标 2 天
    const report = runComplianceCheck(dataset, {
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      mode: 'monthly',
      minDailyCount: 1,
      minWeeklyDays: 5,
      minMonthlyDays: 2,
      monthlyDayStart: 22,
      monthlyDayEnd: 23,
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
      extraPersonNames: [],
    });

    // 12-21 不在每月 22–23 日范围内，应自动排除
    expect(report.requiredDates).toEqual(['2026-12-22', '2026-12-23']);
    expect(report.excludedDates.map((d) => d.date)).toEqual(['2026-12-21']);

    const shao = report.personResults.find((p) => p.displayName === '邵广阳')!;
    expect(shao.isCompliant).toBe(true); // 12-22、12-23 均达标，共 2 天满足要求
    expect(shao.monthDetails[0].activeDays).toBe(2);

    const wang1 = report.personResults.find((p) => p.displayName === '王强_SM001')!;
    expect(wang1.isCompliant).toBe(false); // 仅 12-21 刷脸，不在 22-23 日范围内，0 天达标
    expect(wang1.failedMonths.length).toBe(1);
    expect(wang1.failedMonths[0].activeDays).toBe(0);
    expect(wang1.failedMonths[0].requiredDays).toBe(2);

    expect(describeRuleSummary(report.options)).toContain('每月 22日–23日 范围内至少达标 2 天');

    const notice = buildPlainTextNotice(report, {
      title: '月度刷脸核查',
      organization: '',
      author: '',
      includeDateReverseTable: true,
      includeAllDetailTable: true,
    });
    expect(notice).toContain('1个月未达标');
    expect(notice).toContain('2026-12（22日-23日）');

    const wordRes = await buildWordReport(report, {
      title: '月度刷脸核查',
      organization: '',
      author: '',
      includeDateReverseTable: true,
      includeAllDetailTable: true,
    });
    expect(wordRes.bytes[0]).toBe(0x50);
    expect(wordRes.bytes[1]).toBe(0x4b);
  });

  it('功能 2：规则库增删改查、导入导出与历史规则记录/恢复正常工作', () => {
    __resetRuleStorageForTest();

    // 首次加载应包含内置预设规则
    const initial = loadSavedRules();
    expect(initial.length).toBeGreaterThanOrEqual(4);

    // 新增自定义每月范围规则
    const customConfig = {
      ...createDefaultRuleConfig(),
      mode: 'monthly' as const,
      monthlyDayStart: 5,
      monthlyDayEnd: 25,
      minMonthlyDays: 12,
      selectedChannels: ['西门岗人脸进1_门禁通道_1'],
    };
    const { rules: afterAdd, created } = addSavedRule(
      '安保月度5-25日考核',
      '每月5日至25日至少12天',
      customConfig,
    );
    expect(afterAdd.length).toBe(initial.length + 1);
    expect(created.name).toBe('安保月度5-25日考核');

    // 编辑、复制、导出与导入
    const afterUpdate = updateSavedRule(created.id, { name: '安保月度5-25日考核(修订)' });
    expect(afterUpdate.find((r) => r.id === created.id)?.name).toBe('安保月度5-25日考核(修订)');

    const afterDup = duplicateSavedRule(created.id);
    expect(afterDup.length).toBe(afterUpdate.length + 1);

    const exported = exportRulesToJson([afterUpdate[0]]);
    const { importedCount } = importRulesFromJson(exported);
    expect(importedCount).toBe(1);

    // 删除规则
    const beforeDelCount = loadSavedRules().length;
    const afterDel = deleteSavedRule(created.id);
    expect(afterDel.length).toBe(beforeDelCount - 1);

    // 历史规则自动记录与去重、恢复
    const baseOptions: CheckOptions = {
      ...createDefaultRuleConfig(),
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    };
    const applied = applyRuleConfigToOptions(baseOptions, customConfig);
    expect(applied.mode).toBe('monthly');
    expect(applied.monthlyDayStart).toBe(5);
    expect(applied.monthlyDayEnd).toBe(25);
    expect(applied.selectedChannels).toEqual(['西门岗人脸进1_门禁通道_1']);

    const hist1 = recordRuleHistory({
      ruleName: '安保月度5-25日考核',
      source: 'apply',
      options: applied,
    });
    expect(hist1.length).toBe(1);

    // 连续相同配置再次记录时合并为最新 1 条而非重复刷屏
    const hist2 = recordRuleHistory({
      ruleName: '安保月度5-25日考核',
      source: 'export_word',
      options: applied,
    });
    expect(hist2.length).toBe(1);
    expect(hist2[0].source).toBe('export_word');
    expect(loadRuleHistory().length).toBe(1);

    // 清空历史
    clearRuleHistory();
    expect(loadRuleHistory().length).toBe(0);
  });

  it('旧版内网浏览器兼容：缺少 Blob.arrayBuffer / Blob.text 时自动回退 FileReader 读取', async () => {
    const sampleBuf = createDahuaSampleBuffer();
    const origFileReader = globalThis.FileReader;

    // 模拟仅支持 FileReader、不支持 Blob.prototype.arrayBuffer/text 的旧版 Win7/内网浏览器
    class MockFileReader {
      result: ArrayBuffer | string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      readAsArrayBuffer(blob: { __buf?: ArrayBuffer }) {
        this.result = blob.__buf ?? new ArrayBuffer(0);
        this.onload?.();
      }
      readAsText(blob: { __text?: string }) {
        this.result = blob.__text ?? '';
        this.onload?.();
      }
    }

    (globalThis as unknown as { FileReader: unknown }).FileReader = MockFileReader;
    try {
      const legacyExcelFile = { __buf: sampleBuf } as unknown as Blob;
      const readBuf = await readBlobAsArrayBuffer(legacyExcelFile);
      expect(readBuf.byteLength).toBe(sampleBuf.byteLength);

      // 回退读取出的 buffer 可正常被大华解析引擎解析
      const parsed = parseWorkbookInputs([{ name: '内网测试.xlsx', buffer: readBuf }]);
      expect(parsed.records.length).toBe(10);

      const legacyJsonFile = { __text: '{"version":1,"rules":[]}' } as unknown as Blob;
      const readText = await readBlobAsText(legacyJsonFile);
      expect(readText).toBe('{"version":1,"rules":[]}');

      // UTF-8 编解码回退验证（含中文与特殊符号）
      const origTextEncoder = globalThis.TextEncoder;
      (globalThis as unknown as { TextEncoder: unknown }).TextEncoder = undefined;
      try {
        const bytes = encodeUtf8('门禁规则_测试123');
        expect(decodeUtf8Fallback(bytes)).toBe('门禁规则_测试123');
      } finally {
        (globalThis as unknown as { TextEncoder: unknown }).TextEncoder = origTextEncoder;
      }
    } finally {
      (globalThis as unknown as { FileReader: unknown }).FileReader = origFileReader;
    }
  });

  it('离线持久化：Windows 桌面本地 JSON 保存后，清空缓存模拟重启可完整恢复规则/历史/选中项/报告抬头', async () => {
    __resetRuleStorageForTest();
    __resetPersistenceForTest();

    // 模拟 Go 本地服务内存中的 face-check-data.json
    let diskJson: string | null = null;
    const mockDesktopFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method || 'GET').toUpperCase();
      if (method === 'GET') {
        const payload = {
          ok: true,
          storageMode: 'exe-dir',
          dataPath: 'D:\\门禁工具\\face-check-data.json',
          exists: diskJson !== null,
          data: diskJson ? JSON.parse(diskJson) : undefined,
        };
        return {
          ok: true,
          status: 200,
          headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
          json: async () => payload,
        } as unknown as Response;
      }
      if (method === 'POST') {
        diskJson = String(init?.body || '');
        return {
          ok: true,
          status: 200,
          headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
          json: async () => ({
            ok: true,
            storageMode: 'exe-dir',
            dataPath: 'D:\\门禁工具\\face-check-data.json',
            savedAt: '2026-12-24 08:30:00',
          }),
        } as unknown as Response;
      }
      throw new Error(`unexpected method ${method}`);
    }) as unknown as typeof fetch;

    // 第一次启动（磁盘文件尚不存在）
    const boot1 = await hydratePersistentState({ fetchOverride: mockDesktopFetch });
    expect(boot1.status.backend).toBe('desktop-file');
    expect(boot1.status.locationLabel).toBe('D:\\门禁工具\\face-check-data.json');
    expect(diskJson).not.toBeNull();

    // 添加自定义规则、设为当前激活、修改报告抬头并记录历史
    const { created } = addSavedRule(
      '内网安保专用规则',
      '每月1-20日至少15天',
      {
        ...createDefaultRuleConfig(),
        mode: 'monthly',
        monthlyDayStart: 1,
        monthlyDayEnd: 20,
        minMonthlyDays: 15,
        selectedChannels: ['西门岗人脸进1_门禁通道_1'],
      },
    );
    saveActiveRuleId(created.id);
    saveReportMeta({
      title: '内网安保刷脸月度核查',
      organization: '保卫科',
      author: '张科长',
      includeDateReverseTable: true,
      includeAllDetailTable: false,
    });
    recordRuleHistory({
      ruleName: created.name,
      source: 'create',
      options: {
        ...created.config,
        startDate: '2026-12-01',
        endDate: '2026-12-20',
      },
    });

    // 立即落盘写入 face-check-data.json
    const savedOk = await persistStateNow();
    expect(savedOk).toBe(true);
    expect(diskJson).toContain('内网安保专用规则');
    expect(diskJson).toContain('保卫科');

    // 彻底清空浏览器缓存，模拟重启软件（甚至换端口/换浏览器）
    __resetRuleStorageForTest();
    __resetPersistenceForTest();

    // 重新启动并从本地 JSON 恢复
    const boot2 = await hydratePersistentState({ fetchOverride: mockDesktopFetch });
    expect(boot2.status.backend).toBe('desktop-file');
    expect(loadSavedRules().some((r) => r.name === '内网安保专用规则')).toBe(true);
    expect(loadActiveRuleId()).toBe(created.id);
    expect(loadRuleHistory().length).toBe(1);
    expect(loadReportMeta().organization).toBe('保卫科');
    expect(loadReportMeta().author).toBe('张科长');
    expect(loadReportMeta().includeAllDetailTable).toBe(false);

    // 验证纯静态站点（返回 404 HTML）时安全回退为 browser-local
    __resetPersistenceForTest();
    const mockPagesFetch = (async () => ({
      ok: false,
      status: 404,
      headers: { get: () => 'text/html' },
      json: async () => {
        throw new Error('not json');
      },
    })) as unknown as typeof fetch;
    const bootWeb = await hydratePersistentState({ fetchOverride: mockPagesFetch });
    expect(bootWeb.status.backend).toBe('browser-local');
  });
});
