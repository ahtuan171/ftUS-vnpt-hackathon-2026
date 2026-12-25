import type { z } from 'zod';
import type {
  Capability,
  CapabilityAttribute,
  QualificationStatus,
  Recommendation,
  Requirement,
} from '../../contracts/bidexpand.ts';

/** Rule Engine: nơi duy nhất kết luận Đạt hay Chưa đạt. Hàm thuần, không gọi AI hay database. */

export type Status = z.output<typeof QualificationStatus>;
export type RuleRequirement = Pick<
  z.output<typeof Requirement>,
  'category' | 'mandatory_status' | 'confirmed' | 'constraint'
>;
export type RuleCapability = Pick<z.output<typeof Capability>, 'capability_id' | 'name' | 'attributes'> & {
  evidence: { evidence_id: string; valid_until: string | null }[];
};
export interface Candidate {
  capability: RuleCapability;
  score: number;
}

export interface Gap {
  gap_type: 'EVIDENCE' | 'CAPABILITY' | 'INFORMATION';
  /** Bổ sung kịp trước hạn nộp hay không. */
  fixable: boolean;
}
export interface Verdict {
  status: Status;
  reason: string;
  gap: Gap | null;
}

/** Không rõ mức bắt buộc thì coi là bắt buộc, để không bỏ sót điều kiện loại. */
export const isMandatory = (r: Pick<RuleRequirement, 'mandatory_status'>) =>
  r.mandatory_status === 'MANDATORY' || r.mandatory_status === 'UNKNOWN';

const COMPARE = {
  GTE: { ok: (have: number, need: number) => have >= need, met: '≥', unmet: '<' },
  LTE: { ok: (have: number, need: number) => have <= need, met: '≤', unmet: '>' },
  EQ: { ok: (have: number, need: number) => have === need, met: '=', unmet: '≠' },
};

const dmy = (date: string) => date.split('-').reverse().join('/');
export const quantity = (a: Pick<z.output<typeof CapabilityAttribute>, 'value' | 'unit'>) =>
  `${a.value!.toLocaleString('vi-VN', { maximumFractionDigits: 4 })} ${a.unit ?? ''}`.trim();

/** Ngày theo giờ Việt Nam, dạng yyyy-mm-dd để so thẳng với ngày hết hạn. */
export const localDate = (timestamp: string) =>
  new Date(timestamp).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

const verdict = (status: Status, reason: string, gap: Gap | null = null): Verdict => ({ status, reason, gap });
const incomparable = (reason: string) =>
  verdict('UNVERIFIED', reason, { gap_type: 'INFORMATION', fixable: true });

/** Xét một ứng viên, theo đúng thứ tự trong PLAN_THANH_VIEN_A.md giai đoạn 1. */
export function evaluate(req: RuleRequirement, capability: RuleCapability, deadline: string): Verdict {
  if (!capability.evidence.length) {
    return verdict('UNVERIFIED', 'Chưa có minh chứng', { gap_type: 'EVIDENCE', fixable: true });
  }

  // Còn ít nhất một minh chứng hiệu lực là đủ. Hết hạn đúng ngày nộp vẫn tính là còn hiệu lực.
  const deadlineDate = localDate(deadline);
  const expiries = capability.evidence.map((e) => e.valid_until);
  if (expiries.every((d) => d !== null && d < deadlineDate)) {
    const latest = (expiries as string[]).sort().at(-1)!;
    return verdict('NOT_MET', `Hết hạn ngày ${dmy(latest)}`, { gap_type: 'EVIDENCE', fixable: true });
  }

  // AI có thể ghép nhầm: khác thuộc tính thì không được coi là đạt, dù điểm cao.
  const need = req.constraint;
  const have = capability.attributes.find((a) => a.attribute === need.attribute);
  if (!need.attribute || !need.operator) return incomparable('Yêu cầu chưa rõ điều kiện cần so');
  if (!have) return incomparable('Minh chứng không nói về thuộc tính này');

  let reason = capability.name;
  if (need.operator !== 'EXISTS') {
    if (need.value === null || have.value === null) return incomparable('Thiếu giá trị để so sánh');
    if (need.unit !== have.unit) {
      return incomparable(`Khác đơn vị: ${have.unit ?? 'không có'} và ${need.unit ?? 'không có'}`);
    }
    const rule = COMPARE[need.operator];
    const met = rule.ok(have.value, need.value);
    reason = `${quantity(have)} ${met ? rule.met : rule.unmet} ${quantity(need)}`;
    if (!met) {
      // Cấu hình kỹ thuật còn đổi được; doanh thu, hợp đồng, nhân sự thì không kịp.
      return verdict('NOT_MET', reason, { gap_type: 'CAPABILITY', fixable: req.category === 'TECHNICAL' });
    }
  }
  if (!req.confirmed) return incomparable('Yêu cầu chưa được người dùng xác nhận');
  return verdict('VERIFIED_MET', reason);
}

/** Có ứng viên Đạt thì dùng; không thì hiện kết luận của ứng viên điểm cao nhất. */
export function assessRequirement(req: RuleRequirement, candidates: Candidate[], deadline: string) {
  const results = [...candidates]
    .sort((a, b) => b.score - a.score)
    .map((c) => ({ ...c, verdict: evaluate(req, c.capability, deadline) }));
  const selected = results.find((r) => r.verdict.status === 'VERIFIED_MET') ?? results[0] ?? null;
  return {
    ...(selected?.verdict ??
      verdict('UNVERIFIED', 'Chưa có minh chứng', { gap_type: 'EVIDENCE', fixable: true })),
    selected,
    results,
  };
}

export function recommend(
  rows: { requirement: Pick<RuleRequirement, 'mandatory_status'>; status: Status; gap: Pick<Gap, 'fixable'> | null }[],
): z.output<typeof Recommendation> {
  const blocking = rows.filter((r) => isMandatory(r.requirement) && r.status !== 'VERIFIED_MET');
  if (!blocking.length) return 'BID';
  return blocking.every((r) => r.gap?.fixable) ? 'CONDITIONAL_BID' : 'NO_BID';
}
