import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  assessRequirement,
  evaluate,
  recommend,
  type RuleCapability,
  type RuleRequirement,
} from '../src/modules/assessment/rules.ts';

const DEADLINE = '2027-01-15T10:00:00Z'; // 17:00 ngày 15/01 giờ Việt Nam

const requirement = (extra: Partial<RuleRequirement> = {}): RuleRequirement => ({
  category: 'TECHNICAL',
  mandatory_status: 'MANDATORY',
  confirmed: true,
  constraint: { attribute: 'ram', operator: 'GTE', value: 16, unit: 'GB' },
  ...extra,
});
const capability = (value: number | null = 32, extra: Partial<RuleCapability> = {}): RuleCapability => ({
  capability_id: 'c',
  name: 'Laptop',
  attributes: [{ attribute: 'ram', value, unit: 'GB' }],
  evidence: [{ evidence_id: 'e', valid_until: null }],
  ...extra,
});
const expires = (...dates: (string | null)[]) => ({
  evidence: dates.map((valid_until, i) => ({ evidence_id: String(i), valid_until })),
});
const constraint = (extra: Partial<RuleRequirement['constraint']>) =>
  requirement({ constraint: { ...requirement().constraint, ...extra } });

describe('evaluate', () => {
  it.each([
    ['không có minh chứng', requirement(), capability(32, { evidence: [] }), 'UNVERIFIED', 'EVIDENCE'],
    ['hết hạn trước hạn nộp', requirement(), capability(32, expires('2027-01-14')), 'NOT_MET', 'EVIDENCE'],
    ['khác thuộc tính', constraint({ attribute: 'ssd' }), capability(), 'UNVERIFIED', 'INFORMATION'],
    ['khác đơn vị', constraint({ unit: 'TB' }), capability(), 'UNVERIFIED', 'INFORMATION'],
    ['minh chứng thiếu giá trị', requirement(), capability(null), 'UNVERIFIED', 'INFORMATION'],
    ['yêu cầu thiếu giá trị', constraint({ value: null }), capability(), 'UNVERIFIED', 'INFORMATION'],
    ['yêu cầu thiếu phép so', constraint({ operator: null }), capability(), 'UNVERIFIED', 'INFORMATION'],
    ['yêu cầu chưa xác nhận', requirement({ confirmed: false }), capability(), 'UNVERIFIED', 'INFORMATION'],
    ['không đủ ngưỡng', requirement(), capability(8), 'NOT_MET', 'CAPABILITY'],
    ['vượt mức tối đa', constraint({ operator: 'LTE' }), capability(17), 'NOT_MET', 'CAPABILITY'],
    ['đủ ngưỡng', requirement(), capability(16), 'VERIFIED_MET', undefined],
    ['chỉ cần có', constraint({ operator: 'EXISTS', value: null, unit: null }), capability(null), 'VERIFIED_MET', undefined],
  ])('%s', (_name, req, cap, status, gapType) => {
    const result = evaluate(req, cap, DEADLINE);
    expect(result.status).toBe(status);
    expect(result.gap?.gap_type).toBe(gapType);
  });

  it('hết hạn đúng ngày nộp vẫn Đạt, tính theo giờ Việt Nam', () => {
    expect(evaluate(requirement(), capability(32, expires('2027-01-15')), DEADLINE).status).toBe('VERIFIED_MET');
    // 20:00 UTC ngày 14 đã là ngày 15 ở Việt Nam.
    const early = evaluate(requirement(), capability(32, expires('2027-01-14')), '2027-01-14T20:00:00Z');
    expect(early.status).toBe('NOT_MET');
  });

  it('còn một minh chứng hiệu lực là đủ', () => {
    const cap = capability(32, expires('2026-01-01', '2028-01-01'));
    expect(evaluate(requirement(), cap, DEADLINE).status).toBe('VERIFIED_MET');
  });

  it('hết hạn được xét trước ngưỡng', () => {
    expect(evaluate(requirement(), capability(8, expires('2026-11-30')), DEADLINE)).toMatchObject({
      reason: 'Hết hạn ngày 30/11/2026',
      gap: { gap_type: 'EVIDENCE' },
    });
  });

  it('chỉ thông số kỹ thuật mới bổ sung kịp khi thiếu ngưỡng', () => {
    expect(evaluate(requirement(), capability(8), DEADLINE).gap?.fixable).toBe(true);
    const financial = requirement({ category: 'FINANCIAL' });
    expect(evaluate(financial, capability(8), DEADLINE).gap?.fixable).toBe(false);
  });
});

describe('assessRequirement', () => {
  const wrong = capability(32, { capability_id: 'wrong', attributes: [{ attribute: 'ssd', value: 512, unit: 'GB' }] });

  it('ứng viên điểm cao nhưng sai thuộc tính không được Đạt', () => {
    const result = assessRequirement(requirement(), [{ capability: wrong, score: 0.99 }], DEADLINE);
    expect(result.status).toBe('UNVERIFIED');
  });

  it('chọn ứng viên Đạt dù điểm thấp hơn', () => {
    const result = assessRequirement(
      requirement(),
      [{ capability: wrong, score: 0.99 }, { capability: capability(), score: 0.4 }],
      DEADLINE,
    );
    expect(result).toMatchObject({ status: 'VERIFIED_MET', selected: { capability: { capability_id: 'c' } } });
  });

  it('không có ứng viên là Chưa xác minh, không phải Chưa đạt', () => {
    expect(assessRequirement(requirement(), [], DEADLINE)).toMatchObject({
      status: 'UNVERIFIED',
      gap: { gap_type: 'EVIDENCE' },
      selected: null,
    });
  });
});

describe('recommend', () => {
  const row = (status: 'VERIFIED_MET' | 'NOT_MET', fixable: boolean, mandatory_status: RuleRequirement['mandatory_status'] = 'MANDATORY') => ({
    requirement: { mandatory_status },
    status,
    gap: status === 'NOT_MET' ? { fixable } : null,
  });

  it.each([
    ['mọi điều kiện bắt buộc Đạt', [row('VERIFIED_MET', true)], 'BID'],
    ['chỉ thiếu điều kiện không bắt buộc', [row('NOT_MET', false, 'SCORED')], 'BID'],
    ['thiếu nhưng bổ sung kịp', [row('NOT_MET', true)], 'CONDITIONAL_BID'],
    ['có điều kiện không bổ sung kịp', [row('NOT_MET', true), row('NOT_MET', false)], 'NO_BID'],
    ['không rõ mức bắt buộc thì coi là bắt buộc', [row('NOT_MET', false, 'UNKNOWN')], 'NO_BID'],
  ])('%s', (_name, rows, expected) => {
    expect(recommend(rows)).toBe(expected);
  });
});

describe('cùng kết luận với demo/engine/rules.py trên bộ mẫu', async () => {
  const read = async (file: string) =>
    JSON.parse(await readFile(new URL(`../../demo/data/${file}`, import.meta.url), 'utf8'));
  const [company, requirements, matches] = await Promise.all(
    ['company.json', 'requirements.json', 'matches.json'].map(read),
  );

  it.each([
    ['T1', 'BID', {}],
    ['T2', 'CONDITIONAL_BID', { 'T2-R03': 'NOT_MET', 'T2-R10': 'UNVERIFIED' }],
    ['T3', 'CONDITIONAL_BID', { 'T3-R07': 'NOT_MET', 'T3-R09': 'UNVERIFIED' }],
  ])('%s', (tender, recommendation, notMet) => {
    const rows = requirements
      .filter((r: any) => r.tender_id === tender)
      .map((r: any) => {
        const req: RuleRequirement = {
          category: r.type.toUpperCase(),
          mandatory_status: r.mandatory ? 'MANDATORY' : 'SCORED',
          confirmed: !r.needs_review,
          constraint: { attribute: r.attribute, operator: r.operator.toUpperCase(), value: r.value, unit: r.unit },
        };
        const candidates = matches
          .filter((m: any) => m.requirement_id === r.id)
          .map((m: any) => {
            const e = company.evidence.find((x: any) => x.id === m.evidence_id);
            return {
              score: m.score,
              capability: { capability_id: e.id, name: e.name, attributes: [e], evidence: [{ evidence_id: e.id, valid_until: e.valid_until }] },
            };
          });
        return { id: r.id, requirement: req, ...assessRequirement(req, candidates, DEADLINE) };
      });
    expect(recommend(rows)).toBe(recommendation);
    const others = rows.filter((r: any) => r.status !== 'VERIFIED_MET').map((r: any) => [r.id, r.status]);
    expect(Object.fromEntries(others)).toEqual(notMet);
  });
});
