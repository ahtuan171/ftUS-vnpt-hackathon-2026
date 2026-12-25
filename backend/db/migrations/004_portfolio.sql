-- Danh mục tối ưu và phân công. Theo 04_EER.md mục 6.5.
-- Thời lượng do solver trả về lưu bằng phút nguyên để kiểm tra lại không lệch số lẻ.

CREATE TABLE bid_portfolio (
  portfolio_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL UNIQUE REFERENCES organization, -- Hiện mỗi công ty có một danh mục
  portfolio_name text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, tenant_id)
);

CREATE TABLE portfolio_version (
  portfolio_version_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id         uuid NOT NULL,
  tenant_id            uuid NOT NULL,
  version_no           int NOT NULL CHECK (version_no >= 1),
  solver_status        text NOT NULL CHECK (solver_status IN ('OPTIMAL', 'FEASIBLE', 'INFEASIBLE', 'UNKNOWN')),
  solve_ms             int NOT NULL,
  use_sharing          boolean NOT NULL,
  is_trial             boolean NOT NULL,
  baseline_minutes     int NOT NULL,
  total_minutes        int NOT NULL,
  -- Băm toàn bộ đầu vào gửi solver; khác đi nghĩa là danh mục đã cũ.
  input_snapshot_hash  char(64) NOT NULL,
  approval_status      text NOT NULL DEFAULT 'PROPOSED' CHECK (approval_status IN ('PROPOSED', 'APPROVED', 'REJECTED')),
  is_active            boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, version_no),
  UNIQUE (portfolio_version_id, tenant_id),
  CHECK (NOT is_active OR approval_status = 'APPROVED'),
  CHECK (NOT is_trial OR approval_status <> 'APPROVED'),
  FOREIGN KEY (portfolio_id, tenant_id) REFERENCES bid_portfolio (portfolio_id, tenant_id)
);

CREATE UNIQUE INDEX uq_portfolio_active ON portfolio_version (portfolio_id) WHERE is_active;

CREATE TABLE portfolio_tender (
  portfolio_version_id  uuid NOT NULL,
  bid_case_id           uuid NOT NULL,
  tenant_id             uuid NOT NULL,
  selected              boolean NOT NULL,
  priority_score        int NOT NULL,
  reason                text,
  exclusion_detail_json jsonb,
  PRIMARY KEY (portfolio_version_id, bid_case_id),
  FOREIGN KEY (portfolio_version_id, tenant_id) REFERENCES portfolio_version (portfolio_version_id, tenant_id),
  FOREIGN KEY (bid_case_id, tenant_id) REFERENCES bid_case (bid_case_id, tenant_id)
);

-- Tên việc và kỹ năng được chép lại: việc dùng chung có thể bị phân tích lại sau này.
CREATE TABLE portfolio_task (
  portfolio_task_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_version_id uuid NOT NULL,
  task_id              uuid NOT NULL,
  tenant_id            uuid NOT NULL,
  task_name            text NOT NULL,
  task_kind            text NOT NULL CHECK (task_kind IN ('SHARED', 'UNIQUE')),
  skill_codes          text[] NOT NULL,
  bid_case_ids         uuid[] NOT NULL, -- Các gói được chọn đang dùng việc này
  UNIQUE (portfolio_version_id, task_id),
  UNIQUE (portfolio_task_id, tenant_id),
  FOREIGN KEY (portfolio_version_id, tenant_id) REFERENCES portfolio_version (portfolio_version_id, tenant_id),
  FOREIGN KEY (task_id, tenant_id) REFERENCES task (task_id, tenant_id)
);

-- Giờ trống tại lúc tối ưu, đã cắt theo hạn nộp.
CREATE TABLE resource_snapshot (
  snapshot_id          uuid PRIMARY KEY,
  portfolio_version_id uuid NOT NULL,
  employee_id          uuid NOT NULL,
  tenant_id            uuid NOT NULL,
  bucket_start         timestamptz NOT NULL,
  bucket_end           timestamptz NOT NULL,
  available_minutes    int NOT NULL CHECK (available_minutes >= 0),
  UNIQUE (snapshot_id, tenant_id),
  FOREIGN KEY (portfolio_version_id, tenant_id) REFERENCES portfolio_version (portfolio_version_id, tenant_id),
  FOREIGN KEY (employee_id, tenant_id) REFERENCES employee_resource (employee_id, tenant_id)
);

CREATE TABLE planned_allocation (
  allocation_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_task_id  uuid NOT NULL,
  review_bid_case_id uuid, -- NULL: phần làm chính. Có giá trị: kiểm tra riêng cho gói đó
  snapshot_id        uuid NOT NULL,
  tenant_id          uuid NOT NULL,
  allocated_minutes  int NOT NULL CHECK (allocated_minutes >= 0),
  UNIQUE NULLS NOT DISTINCT (portfolio_task_id, review_bid_case_id, snapshot_id),
  FOREIGN KEY (portfolio_task_id, tenant_id) REFERENCES portfolio_task (portfolio_task_id, tenant_id),
  FOREIGN KEY (review_bid_case_id, tenant_id) REFERENCES bid_case (bid_case_id, tenant_id),
  FOREIGN KEY (snapshot_id, tenant_id) REFERENCES resource_snapshot (snapshot_id, tenant_id)
);

-- ---------------------------------------------------------------- Phân công, chỉ có khi danh mục được duyệt

CREATE TABLE task_execution (
  execution_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_task_id  uuid NOT NULL,
  review_bid_case_id uuid,
  tenant_id          uuid NOT NULL,
  exec_status        text NOT NULL DEFAULT 'PLANNED' CHECK (exec_status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  UNIQUE NULLS NOT DISTINCT (portfolio_task_id, review_bid_case_id),
  UNIQUE (execution_id, tenant_id),
  FOREIGN KEY (portfolio_task_id, tenant_id) REFERENCES portfolio_task (portfolio_task_id, tenant_id),
  FOREIGN KEY (review_bid_case_id, tenant_id) REFERENCES bid_case (bid_case_id, tenant_id)
);

CREATE TABLE task_assignment (
  assignment_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id              uuid NOT NULL,
  employee_id               uuid NOT NULL,
  tenant_id                 uuid NOT NULL,
  assignment_mode           text NOT NULL DEFAULT 'SOLVER' CHECK (assignment_mode IN ('SOLVER', 'MANUAL')),
  assignment_status         text NOT NULL DEFAULT 'PROPOSED' CHECK (assignment_status IN ('PROPOSED', 'ASSIGNED', 'REJECTED', 'RELEASED')),
  assigned_minutes          int NOT NULL CHECK (assigned_minutes >= 0),
  decision_reason           text,
  approved_by_membership_id uuid,
  row_version               int NOT NULL DEFAULT 1,
  assigned_at               timestamptz,
  released_at               timestamptz,
  FOREIGN KEY (execution_id, tenant_id) REFERENCES task_execution (execution_id, tenant_id),
  FOREIGN KEY (employee_id, tenant_id) REFERENCES employee_resource (employee_id, tenant_id),
  FOREIGN KEY (approved_by_membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id)
);

-- Mỗi phần việc chỉ có một người phụ trách tại một thời điểm.
CREATE UNIQUE INDEX uq_assignment_owner ON task_assignment (execution_id) WHERE assignment_status IN ('PROPOSED', 'ASSIGNED');

ALTER TABLE decision_approval
  ADD COLUMN portfolio_version_id uuid,
  ADD FOREIGN KEY (portfolio_version_id, tenant_id) REFERENCES portfolio_version (portfolio_version_id, tenant_id),
  DROP CONSTRAINT decision_one_target,
  ADD CONSTRAINT decision_one_target CHECK (num_nonnulls(assessment_run_id, portfolio_version_id) = 1);
