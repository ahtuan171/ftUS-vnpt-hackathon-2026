import type { z } from 'zod';
import type { AssessmentRow, Capability } from '../../contracts/bidexpand.ts';
import type { Finding } from '../../contracts/bidwin.ts';
import { isMandatory, quantity } from '../assessment/rules.ts';

type Row = z.output<typeof AssessmentRow>;
export type NewFinding = Omit<z.output<typeof Finding>, 'finding_id'>;

function suggestFix({ requirement, gap, match }: Row): string {
  switch (gap?.gap_type) {
    case 'CAPABILITY':
      return gap.fixable
        ? 'Đổi cấu hình chào hoặc dùng minh chứng khác'
        : 'Dùng năng lực khác đáp ứng được, hoặc xem lại quyết định dự thầu';
    case 'INFORMATION':
      return requirement.confirmed ? 'Kiểm tra lại giá trị và đơn vị' : 'Đối chiếu HSMT rồi xác nhận yêu cầu';
    default:
      // Có minh chứng mà vẫn thiếu nghĩa là mọi minh chứng đã hết hạn.
      return match?.evidence.length ? `Cập nhật ${match.capability_name} còn hiệu lực` : 'Bổ sung minh chứng';
  }
}

/** Mỗi yêu cầu chưa Đạt thành một lỗi; yêu cầu bắt buộc thì là lỗi nghiêm trọng (BR-16). */
export function findingsOf(rows: Row[]): NewFinding[] {
  return rows
    .filter((r) => r.status !== 'VERIFIED_MET')
    .map((r): NewFinding => ({
      severity: isMandatory(r.requirement) ? 'CRITICAL' : 'WARNING',
      requirement_id: r.requirement.requirement_id,
      description: `${r.match?.capability_name ?? r.requirement.requirement_text}: ${r.reason}`,
      suggested_fix: suggestFix(r),
    }))
    .sort((a, b) => a.severity.localeCompare(b.severity)); // CRITICAL đứng trước WARNING
}

/** Giá trị chào ở thời điểm đánh giá, hoặc tên năng lực nếu không có số để ghi. */
export function proposedValue(
  attribute: string | null,
  offered: Pick<z.output<typeof Capability>, 'name' | 'attributes'> | undefined,
): string | null {
  const found = offered?.attributes.find((a) => a.attribute === attribute);
  return found && found.value !== null ? quantity(found) : (offered?.name ?? null);
}
