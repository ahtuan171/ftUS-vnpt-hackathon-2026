import type { z } from 'zod';
import writeExcelFile from 'write-excel-file/node';
import type { Requirement } from '../../contracts/bidexpand.ts';
import { isMandatory, quantity } from '../assessment/rules.ts';
import type { findNoticeOf, PackageRow } from './repo.ts';

export const STATUS_LABEL = {
  VERIFIED_MET: 'Đạt', PARTIALLY_MET: 'Đạt một phần', NOT_MET: 'Chưa đạt', UNVERIFIED: 'Chưa xác minh',
} as const;
const REVIEW_LABEL = {
  DRAFT: 'Bản nháp, chưa duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Bị từ chối', READY_FOR_SUBMISSION: 'Sẵn sàng nộp',
} as const;
const SEVERITY_LABEL = { CRITICAL: 'Nghiêm trọng', WARNING: 'Cảnh báo', INFO: 'Thông tin' } as const;
const OPERATOR = { GTE: '≥ ', LTE: '≤ ', EQ: '= ' } as const;

const dmy = (date: string) => date.split('-').reverse().join('/');
const dateTime = (timestamp: string | null) =>
  timestamp && new Date(timestamp).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const lines = (values: (string | number | null)[]) => values.filter((v) => v !== null).join('\n');

function condition({ operator, value, unit }: z.output<typeof Requirement>['constraint']): string {
  if (!operator) return '';
  if (operator === 'EXISTS') return 'Phải có';
  return value === null ? '' : OPERATOR[operator] + quantity({ value, unit });
}

function sheet(name: string, columns: [title: string, width: number][], rows: (string | number | null)[][]) {
  return {
    sheet: name,
    columns: columns.map(([, width]) => ({ width })),
    stickyRowsCount: 1,
    data: [
      columns.map(([value]) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#DDE7F3', wrap: true })),
      // Luôn ghi dạng chữ hoặc số, nên nội dung lấy từ HSMT không thể thành công thức.
      ...rows.map((row) => row.map((value) => (value === null || value === '' ? null : { value, wrap: true, alignVertical: 'top' as const }))),
    ],
  };
}

export function toXlsx(version: PackageRow, notice: Awaited<ReturnType<typeof findNoticeOf>>): Promise<Buffer> {
  const order = new Map(version.rows.map((r, i) => [r.requirement.requirement_id, i + 1]));
  return writeExcelFile([
    sheet(
      'Bảng đáp ứng',
      [['STT', 6], ['Yêu cầu', 45], ['Bắt buộc', 10], ['Điều kiện', 16], ['Giá trị chào', 28], ['Trạng thái', 15],
        ['Minh chứng', 32], ['Hiệu lực đến', 14], ['Trang HSMT', 12], ['Câu gốc trong HSMT', 60]],
      version.rows.map(({ requirement, proposed_value, compliance_status, evidence }, i) => [
        i + 1,
        requirement.requirement_text,
        isMandatory(requirement) ? 'Có' : 'Không',
        condition(requirement.constraint),
        proposed_value,
        STATUS_LABEL[compliance_status],
        lines(evidence.map((e) => e.document_title + (e.page_no ? `, trang ${e.page_no}` : ''))),
        lines(evidence.map((e) => (e.valid_until ? dmy(e.valid_until) : 'Không thời hạn'))),
        lines(requirement.sources.map((s) => s.page_no)),
        lines(requirement.sources.map((s) => s.source_quote)),
      ]),
    ),
    sheet(
      'Lỗi cần sửa',
      [['Mức độ', 14], ['STT yêu cầu', 12], ['Mô tả', 60], ['Cách sửa', 50]],
      version.findings.map((f) => [
        SEVERITY_LABEL[f.severity], (f.requirement_id && order.get(f.requirement_id)) ?? null, f.description, f.suggested_fix,
      ]),
    ),
    sheet('Thông tin', [['Mục', 24], ['Nội dung', 70]], [
      ['Gói thầu', [notice.code, notice.title].filter(Boolean).join(' - ')],
      ['Hạn nộp', dateTime(notice.submission_deadline_at)],
      ['Phiên bản hồ sơ', version.version_no],
      ['Trạng thái', REVIEW_LABEL[version.review_status] + (version.is_latest ? '' : ' (đã có phiên bản mới hơn)')],
      ['Người quyết định', version.decision?.decided_by ?? null],
      ['Thời điểm quyết định', dateTime(version.decision?.decided_at ?? null)],
    ]),
  ]).toBuffer();
}
