export interface TaskTemplate {
  task_type: string;
  task_name: string;
  skill: 'manage' | 'bid' | 'tech' | 'finance';
  prep_hours: number;
  /** Giờ kiểm tra mỗi gói nếu việc này được dùng chung. */
  review_hours: number;
  /** Mã thuộc tính của các yêu cầu mà việc này phục vụ; rỗng thì không dùng chung được. */
  attributes: string[];
}

/**
 * 9 việc của một hồ sơ, tổng 30 giờ. Giờ là số giả định trong DEMO_FEATURES.md mục 3,
 * người dùng sửa được sau khi sinh.
 */
export const TASK_TEMPLATES: TaskTemplate[] = [
  { task_type: 'LEGAL_DOCS', task_name: 'Hồ sơ pháp lý, ISO 9001', skill: 'bid', prep_hours: 3, review_hours: 0.33, attributes: ['business_registration', 'iso_9001'] },
  { task_type: 'FINANCIAL_REPORT', task_name: 'Báo cáo tài chính 3 năm', skill: 'finance', prep_hours: 2, review_hours: 0.33, attributes: ['financial_report', 'annual_revenue'] },
  { task_type: 'SIMILAR_CONTRACT', task_name: 'Hợp đồng tương tự', skill: 'bid', prep_hours: 4, review_hours: 0.5, attributes: ['similar_contract'] },
  { task_type: 'PRODUCT_SURVEY', task_name: 'Khảo sát cấu hình laptop', skill: 'tech', prep_hours: 4, review_hours: 0.67, attributes: ['ram', 'ssd'] },
  { task_type: 'WARRANTY', task_name: 'Cam kết bảo hành', skill: 'tech', prep_hours: 2, review_hours: 0.33, attributes: ['warranty'] },
  { task_type: 'TECHNICAL_PLAN', task_name: 'Phương án kỹ thuật', skill: 'tech', prep_hours: 5, review_hours: 0, attributes: [] },
  { task_type: 'PRICING', task_name: 'Bảng giá', skill: 'finance', prep_hours: 2, review_hours: 0, attributes: [] },
  { task_type: 'COMPILE', task_name: 'Soạn và ghép hồ sơ', skill: 'bid', prep_hours: 6, review_hours: 0, attributes: [] },
  { task_type: 'FINAL_REVIEW', task_name: 'Rà soát cuối', skill: 'manage', prep_hours: 2, review_hours: 0, attributes: [] },
];
