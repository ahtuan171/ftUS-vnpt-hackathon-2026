import type { z } from 'zod';
import type { Constraint } from '../../contracts/bidexpand.ts';
import type { Cluster } from '../../contracts/bidscale.ts';
import { sum } from '../../lib/hours.ts';

/** Kiểm tra việc giống nhau có thật sự dùng chung được không. Hàm thuần. */

export type ReuseLevel = z.output<typeof Cluster>['reuse_level'];

export interface ReuseMember {
  bid_case_id: string;
  prep_minutes: number;
  /** Kiểm tra và điều chỉnh riêng cho gói này nếu dùng chung. */
  extra_minutes: number;
  /** Điều kiện của các yêu cầu được AI xếp là giống nhau. */
  constraints: z.output<typeof Constraint>[];
  /** Minh chứng của gói này hết hạn trước hạn nộp. */
  evidence_expired: boolean;
}

export interface MemberLevel {
  bid_case_id: string;
  level: ReuseLevel;
  reason: string;
}

/** Giờ của việc dùng chung. Chỉ một gói dùng thì không cần kiểm tra thêm (proto/README.md). */
export const sharedMinutes = (prep: number, extras: number[]): number =>
  extras.length === 0 ? 0 : prep + (extras.length === 1 ? 0 : sum(extras));

const byAttribute = (m: ReuseMember) => new Map(m.constraints.map((c) => [c.attribute, c]));

/** Cùng thuộc tính thì phải cùng phép so và đơn vị; phải có ít nhất một thuộc tính chung. */
function compatible(a: ReuseMember, b: ReuseMember): boolean {
  const other = byAttribute(b);
  const common = a.constraints.filter((c) => other.has(c.attribute));
  return (
    common.length > 0 &&
    common.every((c) => {
      const o = other.get(c.attribute)!;
      return c.operator === o.operator && c.unit === o.unit;
    })
  );
}

const signature = (m: ReuseMember) =>
  JSON.stringify(m.constraints.map((c) => [c.attribute, c.operator, c.value, c.unit]).sort());

export function classify(members: ReuseMember[]): { level: ReuseLevel; reason: string; members: MemberLevel[] } {
  const valid = members.filter((m) => !m.evidence_expired);
  // Lấy nhóm tương thích đông nhất làm nhóm dùng chung.
  const group = valid
    .map((reference) => valid.filter((m) => m === reference || compatible(m, reference)))
    .reduce<ReuseMember[]>((best, g) => (g.length > best.length ? g : best), []);

  const separate = (reason: string) => ({
    level: 'UNIQUE' as const,
    reason,
    members: members.map((m) => ({ bid_case_id: m.bid_case_id, level: 'UNIQUE' as const, reason: ownReason(m) ?? reason })),
  });
  const ownReason = (m: ReuseMember): string | null => {
    if (m.evidence_expired) return 'Minh chứng hết hạn trước hạn nộp của gói này';
    return group.includes(m) || group.length < 2 ? null : 'Khác đơn vị hoặc phạm vi so với các gói còn lại';
  };

  if (group.length < 2) return separate('Không đủ 2 gói dùng chung được');
  const prep = Math.max(...group.map((m) => m.prep_minutes));
  const saved = sum(group.map((m) => m.prep_minutes)) - sharedMinutes(prep, group.map((m) => m.extra_minutes));
  if (saved <= 0) return separate('Kiểm tra lại tốn không kém làm riêng');

  const same = new Set(group.map(signature)).size === 1;
  const level = same ? 'FULL' : 'PARTIAL';
  const reason = same ? 'Cùng yêu cầu, làm một lần cho mọi gói' : 'Cùng thuộc tính và đơn vị, khác ngưỡng nên phải kiểm tra riêng từng gói';
  return {
    level,
    reason,
    members: members.map((m) => {
      const own = ownReason(m);
      return { bid_case_id: m.bid_case_id, level: own ? 'UNIQUE' : level, reason: own ?? reason };
    }),
  };
}
