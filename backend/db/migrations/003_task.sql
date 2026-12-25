-- Công việc và nhóm việc dùng chung. Theo 04_EER.md mục 6.5, phần trước danh mục.

-- ---------------------------------------------------------------- Công việc

CREATE TABLE task (
  task_id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              uuid NOT NULL REFERENCES organization,
  task_kind              text NOT NULL CHECK (task_kind IN ('SHARED', 'UNIQUE')),
  task_type              text NOT NULL, -- Mã trong modules/task/templates.ts
  task_name              text NOT NULL,
  estimated_prep_hours   numeric(8,2) NOT NULL CHECK (estimated_prep_hours >= 0),
  -- Việc riêng: giờ kiểm tra cần thêm nếu việc này được dùng chung. Không tính khi làm riêng.
  estimated_review_hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (estimated_review_hours >= 0),
  due_at                 timestamptz,
  sort_order             smallint NOT NULL DEFAULT 0,
  UNIQUE (task_id, tenant_id),
  UNIQUE (task_id, task_kind, tenant_id)
);

CREATE TABLE task_bid_case (
  task_id              uuid NOT NULL,
  bid_case_id          uuid NOT NULL,
  tenant_id            uuid NOT NULL,
  -- UNIQUE: việc riêng, hoặc gói không dùng chung được. FULL, PARTIAL: mức dùng chung.
  applicability_status text NOT NULL CHECK (applicability_status IN ('FULL', 'PARTIAL', 'UNIQUE')),
  applicability_reason text NOT NULL DEFAULT '',
  est_adaptation_hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (est_adaptation_hours >= 0),
  est_review_hours     numeric(8,2) NOT NULL DEFAULT 0 CHECK (est_review_hours >= 0),
  PRIMARY KEY (task_id, bid_case_id),
  FOREIGN KEY (task_id, tenant_id) REFERENCES task (task_id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (bid_case_id, tenant_id) REFERENCES bid_case (bid_case_id, tenant_id)
);

CREATE INDEX ix_task_bid_case ON task_bid_case (bid_case_id);

-- Trỏ tới yêu cầu thay vì dòng đánh giá như EER: mỗi lần chạy lại sinh dòng đánh giá mới.
CREATE TABLE task_requirement (
  task_id        uuid NOT NULL,
  requirement_id uuid NOT NULL REFERENCES requirement,
  tenant_id      uuid NOT NULL,
  PRIMARY KEY (task_id, requirement_id),
  FOREIGN KEY (task_id, tenant_id) REFERENCES task (task_id, tenant_id) ON DELETE CASCADE
);

CREATE TABLE task_skill (
  task_id         uuid NOT NULL,
  tenant_id       uuid NOT NULL,
  skill_id        uuid NOT NULL REFERENCES skill,
  min_proficiency smallint NOT NULL DEFAULT 1 CHECK (min_proficiency BETWEEN 1 AND 5),
  PRIMARY KEY (task_id, skill_id),
  FOREIGN KEY (task_id, tenant_id) REFERENCES task (task_id, tenant_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------- Nhóm việc giống nhau

CREATE TABLE requirement_cluster (
  cluster_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES organization,
  cluster_label text NOT NULL,
  review_status text NOT NULL DEFAULT 'PROPOSED' CHECK (review_status IN ('PROPOSED', 'APPROVED', 'REJECTED')),
  reuse_level   text NOT NULL CHECK (reuse_level IN ('FULL', 'PARTIAL', 'UNIQUE')),
  reason        text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_by_membership_id uuid,
  decided_at    timestamptz,
  decision_reason text,
  UNIQUE (cluster_id, tenant_id),
  FOREIGN KEY (decided_by_membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id)
);

CREATE TABLE cluster_member (
  cluster_id       uuid NOT NULL,
  bid_case_id      uuid NOT NULL,
  requirement_id   uuid NOT NULL REFERENCES requirement,
  tenant_id        uuid NOT NULL,
  similarity_score numeric(5,4) NOT NULL CHECK (similarity_score BETWEEN 0 AND 1),
  PRIMARY KEY (cluster_id, bid_case_id, requirement_id),
  FOREIGN KEY (cluster_id, tenant_id) REFERENCES requirement_cluster (cluster_id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (bid_case_id, tenant_id) REFERENCES bid_case (bid_case_id, tenant_id)
);

CREATE TABLE shared_task (
  task_id           uuid PRIMARY KEY,
  tenant_id         uuid NOT NULL,
  task_kind         text NOT NULL DEFAULT 'SHARED' CHECK (task_kind = 'SHARED'),
  source_cluster_id uuid NOT NULL UNIQUE,
  approval_status   text NOT NULL DEFAULT 'PROPOSED' CHECK (approval_status IN ('PROPOSED', 'APPROVED', 'REJECTED')),
  UNIQUE (task_id, tenant_id),
  FOREIGN KEY (task_id, task_kind, tenant_id) REFERENCES task (task_id, task_kind, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (source_cluster_id, tenant_id) REFERENCES requirement_cluster (cluster_id, tenant_id)
);

-- Việc riêng luôn được giữ để tính giờ gốc. Đã trỏ về việc dùng chung thì không tính lần hai.
CREATE TABLE unique_task (
  task_id               uuid PRIMARY KEY,
  tenant_id             uuid NOT NULL,
  task_kind             text NOT NULL DEFAULT 'UNIQUE' CHECK (task_kind = 'UNIQUE'),
  parent_shared_task_id uuid,
  FOREIGN KEY (task_id, task_kind, tenant_id) REFERENCES task (task_id, task_kind, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (parent_shared_task_id, tenant_id) REFERENCES shared_task (task_id, tenant_id)
);

CREATE INDEX ix_unique_task_parent ON unique_task (parent_shared_task_id);
