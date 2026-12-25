import type { z } from 'zod';
import type { Constraint, Requirement } from '../../contracts/bidexpand.ts';
import { timestamp } from '../../contracts/common.ts';
import type { ExtractRequirementsResponse__Output } from '../../worker/generated/bidscale/aiworker/v1/ExtractRequirementsResponse.ts';
import type { RequirementDraft__Output } from '../../worker/generated/bidscale/aiworker/v1/RequirementDraft.ts';

/** Kiểm tra kết quả của worker trước khi lưu. Chỗ nào không chắc thì đánh dấu cần người xem lại. */

type RequirementRow = z.output<typeof Requirement>;

export interface NewRequirement extends Pick<RequirementRow, 'category' | 'mandatory_status' | 'requirement_text'> {
  constraint: z.output<typeof Constraint>;
  page_no: number | null;
  source_quote: string | null;
  bbox: { x1: number; y1: number; x2: number; y2: number } | null;
  needs_review: boolean;
}

/** Đơn vị của các mã phải so giá trị, theo bảng trong proto/README.md. */
export const ATTRIBUTE_UNITS: Record<string, string> = {
  annual_revenue: 'tỷ VND', similar_contract: 'tỷ VND', ram: 'GB', ssd: 'GB', warranty: 'tháng',
};

const MAX_VALUE = 1e13; // Cột numeric(18,4)

// Postgres không lưu được ký tự NUL, mà PDF hỏng font hay sinh ra ký tự này.
const clean = (text: string) => text.replaceAll('\0', '').trim();
const enumValue = (value: string, prefix: string) => {
  const name = value.replace(prefix, '');
  return name === 'UNSPECIFIED' ? null : name;
};

function parseDraft(d: RequirementDraft__Output, pageCount: number): NewRequirement | null {
  const requirement_text = clean(d.text);
  if (!requirement_text) return null;

  const attribute = clean(d.constraint?.attribute ?? '') || null;
  const operator = enumValue(d.constraint?.operator ?? 'UNSPECIFIED', 'CONSTRAINT_OPERATOR_') as
    | NewRequirement['constraint']['operator'];
  const raw = d.constraint?.value;
  const value = raw !== undefined && Number.isFinite(raw) && Math.abs(raw) < MAX_VALUE ? raw : null;
  const unit = clean(d.constraint?.unit ?? '') || null;
  const comparable =
    attribute !== null && operator !== null &&
    (operator === 'EXISTS' || (value !== null && unit === (ATTRIBUTE_UNITS[attribute] ?? unit)));

  const page_no = d.page_no >= 1 && d.page_no <= pageCount ? d.page_no : null;
  const source_quote = clean(d.source_quote) || null;
  const mandatory = enumValue(d.mandatory_status, 'MANDATORY_STATUS_') as RequirementRow['mandatory_status'] | null;
  const { x1, y1, x2, y2 } = d.bbox ?? { x1: 0, y1: 0, x2: 0, y2: 0 };
  return {
    category: (enumValue(d.category, 'REQUIREMENT_CATEGORY_') ?? 'OTHER') as RequirementRow['category'],
    mandatory_status: mandatory ?? 'UNKNOWN',
    requirement_text,
    constraint: { attribute, operator, value, unit },
    page_no,
    source_quote,
    bbox: x2 > x1 && y2 > y1 ? { x1, y1, x2, y2 } : null,
    needs_review: d.needs_review || !comparable || !page_no || !source_quote || !mandatory,
  };
}

/** Hai yêu cầu là một khi cùng câu chữ, hoặc cùng điều kiện so sánh. */
export function isSame(
  a: Pick<NewRequirement, 'requirement_text' | 'constraint'>, b: Pick<NewRequirement, 'requirement_text' | 'constraint'>,
): boolean {
  const text = (r: typeof a) => r.requirement_text.toLowerCase().replace(/\s+/g, ' ').trim();
  const key = ({ constraint: c }: typeof a) => JSON.stringify([c.attribute, c.operator, c.value, c.unit]);
  return text(a) === text(b) || (a.constraint.attribute !== null && key(a) === key(b));
}

export function parseExtraction(res: ExtractRequirementsResponse__Output): {
  requirements: NewRequirement[];
  deadline: string | null;
} {
  const requirements: NewRequirement[] = [];
  for (const draft of res.requirements) {
    const parsed = parseDraft(draft, res.page_count);
    // Cùng một câu bị trích hai lần thì giữ lần đầu.
    const repeated = requirements.some((r) => parsed && r.page_no === parsed.page_no && isSame(r, parsed));
    if (parsed && !repeated) requirements.push(parsed);
  }
  const deadline = timestamp.safeParse(res.submission_deadline);
  return { requirements, deadline: deadline.data ?? null };
}
