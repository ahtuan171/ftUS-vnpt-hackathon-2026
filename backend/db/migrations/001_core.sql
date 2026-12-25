-- Nền dữ liệu: công ty, người dùng, nhân sự, gói thầu, tài liệu, yêu cầu, job AI.
-- Theo 04_EER.md mục 6.1, 6.2, 6.6. Chưa tạo: lô, chunk/embedding, requirement_group,
-- audit_log và RLS (PLAN_THANH_VIEN_A.md mục 1).
--
-- tenant_id NULL ở nhóm gói thầu và tài liệu nghĩa là dữ liệu công khai.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------- Đồng bộ tenant_id

-- Lấy tenant_id từ bản ghi cha, bỏ qua giá trị do client gửi.
-- Tham số: bảng cha, khóa chính bảng cha, cột FK ở bảng con, cột tenant ở bảng cha.
CREATE FUNCTION set_tenant_from_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('SELECT %I FROM %I WHERE %I = $1', TG_ARGV[3], TG_ARGV[0], TG_ARGV[1])
    INTO NEW.tenant_id
    USING (to_jsonb(NEW) ->> TG_ARGV[2])::uuid;
  RETURN NEW;
END $$;

-- Với bảng nối có hai cha: cha thứ hai phải công khai hoặc cùng công ty.
-- Chạy sau trigger ở trên vì Postgres gọi trigger theo thứ tự tên.
CREATE FUNCTION check_other_parent_tenant() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  other_tenant uuid;
BEGIN
  EXECUTE format('SELECT tenant_id FROM %I WHERE %I = $1', TG_ARGV[0], TG_ARGV[1])
    INTO other_tenant
    USING (to_jsonb(NEW) ->> TG_ARGV[2])::uuid;
  IF other_tenant IS NOT NULL AND other_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION '%: % thuộc công ty khác', TG_TABLE_NAME, TG_ARGV[2]
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- Công ty, người dùng

CREATE TABLE organization (
  tenant_id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name       text NOT NULL,
  registration_ref text UNIQUE,
  settings_json    jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(settings_json) = 'object'),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_user (
  user_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text, -- NULL: người dùng minh họa, không đăng nhập được
  full_name     text NOT NULL,
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED', 'ACTIVE', 'DISABLED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE role (
  role_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_code text NOT NULL UNIQUE,
  role_name text NOT NULL
);

CREATE TABLE membership (
  membership_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES organization,
  user_id       uuid NOT NULL REFERENCES app_user,
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('INVITED', 'ACTIVE', 'DISABLED')),
  joined_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, user_id),
  UNIQUE (membership_id, tenant_id)
);

CREATE TABLE membership_role (
  membership_id uuid NOT NULL,
  tenant_id     uuid NOT NULL,
  role_id       uuid NOT NULL REFERENCES role,
  PRIMARY KEY (membership_id, role_id),
  FOREIGN KEY (membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id)
);

-- ---------------------------------------------------------------- Nhân sự

CREATE TABLE employee_resource (
  employee_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES organization,
  membership_id uuid UNIQUE,
  employee_code text NOT NULL,
  full_name     text NOT NULL,
  active_flag   boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, employee_code),
  UNIQUE (employee_id, tenant_id),
  FOREIGN KEY (membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id)
);

CREATE TABLE skill (
  skill_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  skill_code text NOT NULL UNIQUE,
  category   text NOT NULL,
  skill_name text NOT NULL
);

CREATE TABLE resource_skill (
  employee_id       uuid NOT NULL,
  tenant_id         uuid NOT NULL,
  skill_id          uuid NOT NULL REFERENCES skill,
  proficiency_level smallint NOT NULL CHECK (proficiency_level BETWEEN 1 AND 5),
  certified_flag    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (employee_id, skill_id),
  FOREIGN KEY (employee_id, tenant_id) REFERENCES employee_resource (employee_id, tenant_id)
);

-- Giờ trống = allocated_hours - committed_hours.
CREATE TABLE resource_availability (
  availability_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  employee_id     uuid NOT NULL,
  bucket_start    timestamptz NOT NULL,
  bucket_end      timestamptz NOT NULL,
  allocated_hours numeric(8,2) NOT NULL CHECK (allocated_hours >= 0),
  committed_hours numeric(8,2) NOT NULL DEFAULT 0 CHECK (committed_hours >= 0),
  CHECK (bucket_end > bucket_start),
  CHECK (committed_hours <= allocated_hours),
  FOREIGN KEY (employee_id, tenant_id) REFERENCES employee_resource (employee_id, tenant_id),
  EXCLUDE USING gist (employee_id WITH =, tstzrange(bucket_start, bucket_end) WITH &&)
);

-- ---------------------------------------------------------------- Gói thầu

CREATE TABLE source_system (
  source_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_code    text NOT NULL UNIQUE,
  policy_version text,
  access_mode    text NOT NULL CHECK (access_mode IN ('MANUAL_IMPORT', 'AUTHORIZED_API', 'PUBLIC_PORTAL'))
);

CREATE TABLE tender (
  tender_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id         uuid NOT NULL REFERENCES source_system,
  source_package_id text,
  visibility_scope  text NOT NULL,
  owner_tenant_id   uuid REFERENCES organization,
  normalized_status text NOT NULL DEFAULT 'OPEN'
    CHECK (normalized_status IN ('OPEN', 'CLOSED', 'CANCELLED', 'SUSPENDED', 'UNKNOWN')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK ((visibility_scope = 'PUBLIC' AND owner_tenant_id IS NULL)
      OR (visibility_scope = 'TENANT' AND owner_tenant_id IS NOT NULL))
);

CREATE UNIQUE INDEX uq_tender_source
  ON tender (owner_tenant_id, source_id, source_package_id)
  NULLS NOT DISTINCT WHERE source_package_id IS NOT NULL;

CREATE TABLE notice_version (
  notice_version_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              uuid REFERENCES organization,
  tender_id              uuid NOT NULL REFERENCES tender,
  version_no             int NOT NULL CHECK (version_no >= 1),
  notice_number_raw      text,
  title_raw              text NOT NULL,
  submission_deadline_at timestamptz, -- NULL khi chưa trích xuất được
  package_budget_amount  numeric(18,2),
  budget_currency        char(3),
  has_lots               boolean NOT NULL DEFAULT false,
  allows_whole_bid       boolean NOT NULL DEFAULT true,
  record_hash            char(64) NOT NULL,
  published_at           timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tender_id, version_no),
  UNIQUE (tender_id, record_hash),
  UNIQUE (notice_version_id, tender_id)
);

CREATE TRIGGER a_set_tenant BEFORE INSERT OR UPDATE ON notice_version FOR EACH ROW
  EXECUTE FUNCTION set_tenant_from_parent('tender', 'tender_id', 'tender_id', 'owner_tenant_id');

-- ---------------------------------------------------------------- Tài liệu, trích dẫn

CREATE TABLE document (
  document_id  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid REFERENCES organization,
  doc_category text NOT NULL,
  title        text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE document_version (
  version_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid REFERENCES organization,
  document_id           uuid NOT NULL REFERENCES document,
  supersedes_version_id uuid UNIQUE,
  version_no            int NOT NULL CHECK (version_no >= 1),
  sha256                char(64) NOT NULL,
  storage_object_key    text, -- NULL: dữ liệu mẫu, không có file gốc
  valid_from            date,
  valid_until           date,
  parse_status          text NOT NULL DEFAULT 'PENDING'
    CHECK (parse_status IN ('PENDING', 'PARTIAL', 'SUCCESS', 'FAILED')),
  lifecycle_status      text NOT NULL DEFAULT 'ACTIVE'
    CHECK (lifecycle_status IN ('ACTIVE', 'SUPERSEDED', 'REVOKED')),
  created_at            timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until >= valid_from),
  UNIQUE (document_id, version_no),
  UNIQUE (version_id, document_id),
  -- Chỉ thay thế phiên bản của cùng tài liệu.
  FOREIGN KEY (supersedes_version_id, document_id) REFERENCES document_version (version_id, document_id)
);

CREATE TRIGGER a_set_tenant BEFORE INSERT OR UPDATE ON document_version FOR EACH ROW
  EXECUTE FUNCTION set_tenant_from_parent('document', 'document_id', 'document_id', 'tenant_id');

CREATE TABLE notice_attachment (
  notice_version_id uuid NOT NULL REFERENCES notice_version,
  tenant_id         uuid REFERENCES organization,
  version_id        uuid NOT NULL REFERENCES document_version,
  attachment_role   text NOT NULL,
  PRIMARY KEY (notice_version_id, version_id)
);

CREATE TRIGGER a_set_tenant BEFORE INSERT OR UPDATE ON notice_attachment FOR EACH ROW
  EXECUTE FUNCTION set_tenant_from_parent('notice_version', 'notice_version_id', 'notice_version_id', 'tenant_id');
CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON notice_attachment FOR EACH ROW
  EXECUTE FUNCTION check_other_parent_tenant('document_version', 'version_id', 'version_id');

CREATE TABLE evidence (
  evidence_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid REFERENCES organization,
  version_id          uuid NOT NULL REFERENCES document_version,
  page_no             int CHECK (page_no >= 1),
  table_ref           text,
  sheet_name          text,
  cell_range          text,
  char_start          int CHECK (char_start >= 0),
  char_end            int,
  bbox_json           jsonb,
  source_quote        text,
  extraction_method   text NOT NULL CHECK (extraction_method IN ('PARSER', 'OCR', 'LLM', 'MANUAL')),
  verification_status text NOT NULL DEFAULT 'DRAFT'
    CHECK (verification_status IN ('DRAFT', 'NEEDS_REVIEW', 'VERIFIED', 'REJECTED', 'SUPERSEDED')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (char_end > char_start),
  -- COALESCE vì CHECK coi NULL (thiếu khóa) là hợp lệ.
  CONSTRAINT evidence_bbox_valid CHECK (bbox_json IS NULL OR CASE
    WHEN COALESCE(jsonb_typeof(bbox_json -> 'x1') = 'number' AND jsonb_typeof(bbox_json -> 'y1') = 'number'
              AND jsonb_typeof(bbox_json -> 'x2') = 'number' AND jsonb_typeof(bbox_json -> 'y2') = 'number', false)
    THEN (bbox_json ->> 'x2')::numeric > (bbox_json ->> 'x1')::numeric
     AND (bbox_json ->> 'y2')::numeric > (bbox_json ->> 'y1')::numeric
    ELSE false END)
);

CREATE INDEX ix_evidence_version ON evidence (version_id);

CREATE TRIGGER a_set_tenant BEFORE INSERT OR UPDATE ON evidence FOR EACH ROW
  EXECUTE FUNCTION set_tenant_from_parent('document_version', 'version_id', 'version_id', 'tenant_id');

-- ---------------------------------------------------------------- Yêu cầu

CREATE TABLE requirement (
  requirement_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 uuid REFERENCES organization,
  notice_version_id         uuid NOT NULL REFERENCES notice_version,
  supersedes_requirement_id uuid REFERENCES requirement,
  requirement_scope         text NOT NULL DEFAULT 'ALL_LOTS'
    CHECK (requirement_scope IN ('ALL_LOTS', 'SPECIFIC_LOTS')),
  category                  text NOT NULL
    CHECK (category IN ('LEGAL', 'CERTIFICATE', 'FINANCIAL', 'EXPERIENCE', 'PERSONNEL', 'TECHNICAL', 'OTHER')),
  mandatory_status          text NOT NULL
    CHECK (mandatory_status IN ('MANDATORY', 'SCORED', 'INFORMATIONAL', 'UNKNOWN')),
  applies_at_stage          text,
  requirement_text          text NOT NULL,
  constraint_type           text, -- Mã thuộc tính: ram, iso_9001... Danh sách chốt với B
  constraint_operator       text CHECK (constraint_operator IN ('EXISTS', 'GTE', 'LTE', 'EQ')),
  constraint_value_num      numeric(18,4),
  constraint_value_text     text,
  constraint_unit           text,
  verification_status       text NOT NULL DEFAULT 'DRAFT'
    CHECK (verification_status IN ('DRAFT', 'NEEDS_REVIEW', 'VERIFIED', 'REJECTED', 'SUPERSEDED')),
  UNIQUE (requirement_id, notice_version_id)
);

CREATE INDEX ix_requirement_notice ON requirement (notice_version_id);

CREATE TRIGGER a_set_tenant BEFORE INSERT OR UPDATE ON requirement FOR EACH ROW
  EXECUTE FUNCTION set_tenant_from_parent('notice_version', 'notice_version_id', 'notice_version_id', 'tenant_id');

CREATE TABLE requirement_source (
  requirement_id uuid NOT NULL REFERENCES requirement,
  tenant_id      uuid REFERENCES organization,
  evidence_id    uuid NOT NULL REFERENCES evidence,
  PRIMARY KEY (requirement_id, evidence_id)
);

CREATE TRIGGER a_set_tenant BEFORE INSERT OR UPDATE ON requirement_source FOR EACH ROW
  EXECUTE FUNCTION set_tenant_from_parent('requirement', 'requirement_id', 'requirement_id', 'tenant_id');
CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON requirement_source FOR EACH ROW
  EXECUTE FUNCTION check_other_parent_tenant('evidence', 'evidence_id', 'evidence_id');

-- Ý kiến riêng của từng công ty, kể cả với yêu cầu công khai; vì vậy không lấy tenant từ cha.
CREATE TABLE requirement_review (
  review_id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 uuid NOT NULL,
  requirement_id            uuid NOT NULL REFERENCES requirement,
  membership_id             uuid NOT NULL,
  override_mandatory_status text
    CHECK (override_mandatory_status IN ('MANDATORY', 'SCORED', 'INFORMATIONAL', 'UNKNOWN')),
  note                      text,
  reviewed_at               timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, requirement_id),
  FOREIGN KEY (membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id)
);

CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON requirement_review FOR EACH ROW
  EXECUTE FUNCTION check_other_parent_tenant('requirement', 'requirement_id', 'requirement_id');

-- ---------------------------------------------------------------- Job AI

CREATE TABLE ai_processing_job (
  job_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          uuid REFERENCES organization,
  job_type           text NOT NULL,
  idempotency_key    text NOT NULL,
  input_hash         char(64) NOT NULL,
  target_ref         text,
  status             text NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED')),
  model_version      text,
  prompt_version     text,
  rule_version       text,
  solver_config_json jsonb,
  error_code         text,
  started_at         timestamptz,
  finished_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (tenant_id, job_type, idempotency_key)
);
