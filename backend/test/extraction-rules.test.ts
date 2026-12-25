import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import type { RequirementDraft__Output } from '../src/worker/generated/bidscale/aiworker/v1/RequirementDraft.ts';
import { ATTRIBUTE_UNITS, isSame, parseExtraction } from '../src/modules/extraction/rules.ts';

const draft = (patch: Partial<RequirementDraft__Output> = {}): RequirementDraft__Output => ({
  text: 'RAM tối thiểu 16 GB',
  category: 'REQUIREMENT_CATEGORY_TECHNICAL',
  mandatory_status: 'MANDATORY_STATUS_MANDATORY',
  constraint: { attribute: 'ram', operator: 'CONSTRAINT_OPERATOR_GTE', value: 16, unit: 'GB' },
  page_no: 3,
  source_quote: 'RAM tối thiểu 16 GB',
  bbox: null,
  needs_review: false,
  ...patch,
});
const constraint = (patch: object) => ({ constraint: { ...draft().constraint!, ...patch } });
const parse = (drafts: RequirementDraft__Output[], submission_deadline?: string) =>
  parseExtraction({ requirements: drafts, page_count: 30, usage: null, ...(submission_deadline && { submission_deadline }) });
const one = (patch: Partial<RequirementDraft__Output>) => parse([draft(patch)]).requirements[0]!;

it('kết quả đầy đủ thì giữ nguyên', () => {
  expect(one({})).toEqual({
    category: 'TECHNICAL',
    mandatory_status: 'MANDATORY',
    requirement_text: 'RAM tối thiểu 16 GB',
    constraint: { attribute: 'ram', operator: 'GTE', value: 16, unit: 'GB' },
    page_no: 3,
    source_quote: 'RAM tối thiểu 16 GB',
    bbox: null,
    needs_review: false,
  });
});

it.each([
  ['worker tự đánh dấu', { needs_review: true }],
  ['trang ngoài file', { page_no: 31 }],
  ['không có câu gốc', { source_quote: ' ' }],
  ['không rõ mức bắt buộc', { mandatory_status: 'MANDATORY_STATUS_UNSPECIFIED' as const }],
  ['không có điều kiện', { constraint: null }],
  ['thiếu giá trị', constraint({ value: undefined })],
  ['giá trị quá lớn để lưu', constraint({ value: 1e20 })],
  ['sai đơn vị chuẩn', constraint({ value: 1, unit: 'TB' })],
])('%s thì cần người xem lại', (_name, patch) => {
  expect(one(patch).needs_review).toBe(true);
});

it('bỏ yêu cầu rỗng, bỏ câu lặp trên cùng trang, xóa ký tự NUL', () => {
  const { requirements } = parse([draft({ text: ' \0 ' }), draft(), draft({ text: 'ram  tối thiểu 16 gb' }), draft({ text: 'A\0B', ...constraint({ value: 8 }) })]);
  expect(requirements.map((r) => r.requirement_text)).toEqual(['RAM tối thiểu 16 GB', 'AB']);
});

it('hạn nộp phải có múi giờ, sai thì bỏ qua', () => {
  expect(parse([], '2027-01-15T17:00:00+07:00').deadline).toBe('2027-01-15T17:00:00+07:00');
  expect(['15/01/2027', '2027-01-15T17:00:00', undefined].map((d) => parse([], d).deadline)).toEqual([null, null, null]);
});

it('hai yêu cầu không có mã thuộc tính chỉ trùng khi cùng câu chữ', () => {
  const none = { attribute: null, operator: null, value: null, unit: null };
  expect(isSame({ requirement_text: 'A', constraint: none }, { requirement_text: 'B', constraint: none })).toBe(false);
  expect(isSame({ requirement_text: 'A', constraint: none }, { requirement_text: ' a ', constraint: none })).toBe(true);
});

it('đơn vị khớp bảng mã trong proto/README.md', async () => {
  const doc = await readFile(new URL('../../proto/README.md', import.meta.url), 'utf8');
  const units: Record<string, string> = {};
  for (const [, codes, unit] of doc.matchAll(/^\| (`.+?`) \| .+? \| `GTE` \| `(.+?)` \|$/gm)) {
    for (const [, code] of codes!.matchAll(/`(\w+)`/g)) units[code!] = unit!;
  }
  expect(ATTRIBUTE_UNITS).toEqual(units);
});
