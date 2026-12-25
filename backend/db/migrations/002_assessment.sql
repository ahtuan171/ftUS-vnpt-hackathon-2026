-- Năng lực công ty, hồ sơ theo đuổi, lượt đánh giá, quyết định. Theo 04_EER.md mục 6.3, 6.4.
-- Mọi bảng ở đây thuộc riêng một công ty; FK kép (…, tenant_id) chặn việc trỏ sang công ty khác.

-- Tên hiển thị của từng phiên bản: thay minh chứng không làm đổi tên trong hồ sơ cũ.
ALTER TABLE document_version ADD COLUMN file_name text;

-- ---------------------------------------------------------------- Năng lực

-- Thời hạn hiệu lực nằm ở document_version của minh chứng, không lặp lại ở đây.
CREATE TABLE capability (
  capability_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES organization,
  capability_type     text NOT NULL
    CHECK (capability_type IN ('PRODUCT', 'CERTIFICATE', 'EXPERIENCE', 'PERSONNEL', 'FINANCIAL')),
  verification_status text NOT NULL DEFAULT 'VERIFIED'
    CHECK (verification_status IN ('DRAFT', 'NEEDS_REVIEW', 'VERIFIED', 'REJECTED', 'SUPERSEDED')),
  UNIQUE (capability_id, tenant_id),
  UNIQUE (capability_id, capability_type, tenant_id)
);

CREATE TABLE product_capability (
  capability_id   uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL,
  capability_type text NOT NULL DEFAULT 'PRODUCT' CHECK (capability_type = 'PRODUCT'),
  product_name    text NOT NULL,
  manufacturer    text,
  model_code      text,
  -- {"ram": {"value": 32, "unit": "GB"}}; khóa là mã thuộc tính trong proto/README.md
  specs_json      jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(specs_json) = 'object'),
  FOREIGN KEY (capability_id, capability_type, tenant_id) REFERENCES capability (capability_id, capability_type, tenant_id)
);

CREATE TABLE certificate_capability (
  capability_id    uuid PRIMARY KEY,
  tenant_id        uuid NOT NULL,
  capability_type  text NOT NULL DEFAULT 'CERTIFICATE' CHECK (capability_type = 'CERTIFICATE'),
  certificate_code text NOT NULL, -- Mã thuộc tính: iso_9001, business_registration...
  certificate_name text NOT NULL,
  issuer           text,
  certificate_no   text,
  scope_text       text,
  FOREIGN KEY (capability_id, capability_type, tenant_id) REFERENCES capability (capability_id, capability_type, tenant_id)
);

CREATE TABLE experience_capability (
  capability_id    uuid PRIMARY KEY,
  tenant_id        uuid NOT NULL,
  capability_type  text NOT NULL DEFAULT 'EXPERIENCE' CHECK (capability_type = 'EXPERIENCE'),
  project_title    text NOT NULL,
  client_name      text,
  contract_value   numeric(18,2) CHECK (contract_value >= 0),
  currency         char(3) NOT NULL DEFAULT 'VND',
  completed_at     date,
  role_description text,
  FOREIGN KEY (capability_id, capability_type, tenant_id) REFERENCES capability (capability_id, capability_type, tenant_id)
);

CREATE TABLE personnel_capability (
  capability_id       uuid PRIMARY KEY,
  tenant_id           uuid NOT NULL,
  capability_type     text NOT NULL DEFAULT 'PERSONNEL' CHECK (capability_type = 'PERSONNEL'),
  employee_id         uuid NOT NULL,
  qualification_code  text NOT NULL, -- Mã thuộc tính
  qualification_title text NOT NULL,
  years_experience    numeric(4,1),
  FOREIGN KEY (capability_id, capability_type, tenant_id) REFERENCES capability (capability_id, capability_type, tenant_id),
  FOREIGN KEY (employee_id, tenant_id) REFERENCES employee_resource (employee_id, tenant_id)
);

CREATE TABLE financial_capability (
  capability_id   uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL,
  capability_type text NOT NULL DEFAULT 'FINANCIAL' CHECK (capability_type = 'FINANCIAL'),
  metric_type     text NOT NULL, -- Mã thuộc tính: annual_revenue, financial_report
  metric_name     text NOT NULL,
  fiscal_year     smallint,
  amount          numeric(18,2), -- NULL: chỉ có báo cáo, không có số để so
  currency        char(3) NOT NULL DEFAULT 'VND',
  FOREIGN KEY (capability_id, capability_type, tenant_id) REFERENCES capability (capability_id, capability_type, tenant_id)
);

-- Tên và giá trị để so sánh, gom về một dạng cho Rule Engine. Tiền VND đổi sang "tỷ VND".
CREATE VIEW capability_summary AS
  SELECT capability_id, tenant_id, product_name AS name,
         (SELECT coalesce(jsonb_agg(jsonb_build_object('attribute', s.key, 'value', s.value -> 'value', 'unit', s.value -> 'unit')
                                    ORDER BY s.key), '[]')
            FROM jsonb_each(specs_json) s) AS attributes
    FROM product_capability
  UNION ALL
  SELECT capability_id, tenant_id, certificate_name,
         jsonb_build_array(jsonb_build_object('attribute', certificate_code, 'value', NULL, 'unit', NULL))
    FROM certificate_capability
  UNION ALL
  SELECT capability_id, tenant_id, project_title,
         jsonb_build_array(jsonb_build_object('attribute', 'similar_contract',
           'value', CASE currency WHEN 'VND' THEN trim_scale(contract_value / 1000000000) ELSE contract_value END,
           'unit', CASE currency WHEN 'VND' THEN 'tỷ VND' ELSE currency END))
    FROM experience_capability
  UNION ALL
  SELECT capability_id, tenant_id, qualification_title,
         jsonb_build_array(jsonb_build_object('attribute', qualification_code, 'value', years_experience, 'unit', 'năm'))
    FROM personnel_capability
  UNION ALL
  SELECT capability_id, tenant_id, metric_name,
         jsonb_build_array(jsonb_build_object('attribute', metric_type,
           'value', CASE currency WHEN 'VND' THEN trim_scale(amount / 1000000000) ELSE amount END,
           'unit', CASE WHEN amount IS NULL THEN NULL WHEN currency = 'VND' THEN 'tỷ VND' ELSE currency END))
    FROM financial_capability;

-- Chỉ giữ minh chứng đang dùng. Minh chứng cũ vẫn còn ở evidence và match_evidence của lượt đánh giá cũ.
CREATE TABLE capability_evidence (
  capability_id uuid NOT NULL,
  tenant_id     uuid NOT NULL,
  evidence_id   uuid NOT NULL REFERENCES evidence,
  PRIMARY KEY (capability_id, evidence_id),
  FOREIGN KEY (capability_id, tenant_id) REFERENCES capability (capability_id, tenant_id)
);

-- Minh chứng ở dạng trả về trong API (CapabilityEvidence).
CREATE FUNCTION evidence_json(id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('evidence_id', e.evidence_id, 'document_title', coalesce(v.file_name, d.title),
           'page_no', e.page_no, 'source_quote', e.source_quote,
           'document_version_no', v.version_no, 'valid_until', v.valid_until)
    FROM evidence e JOIN document_version v USING (version_id) JOIN document d USING (document_id)
   WHERE e.evidence_id = id
$$;

CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON capability_evidence FOR EACH ROW
  EXECUTE FUNCTION check_other_parent_tenant('evidence', 'evidence_id', 'evidence_id');

-- ---------------------------------------------------------------- Theo đuổi gói

-- check_other_parent_tenant đọc cột tenant_id, còn tender đặt tên là owner_tenant_id.
CREATE FUNCTION check_tender_visible() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM tender WHERE tender_id = NEW.tender_id AND owner_tenant_id <> NEW.tenant_id) THEN
    RAISE EXCEPTION 'tender_id thuộc công ty khác' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE bid_case (
  bid_case_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES organization,
  tender_id        uuid NOT NULL REFERENCES tender,
  lot_id           uuid, -- Chưa có bảng lô nên chưa đặt FK
  is_mandatory     boolean NOT NULL DEFAULT false,
  priority         int NOT NULL DEFAULT 0 CHECK (priority >= 0),
  envelope_mode    text NOT NULL DEFAULT 'SINGLE' CHECK (envelope_mode IN ('SINGLE', 'TWO_ENVELOPE')),
  lifecycle_status text NOT NULL DEFAULT 'DRAFT'
    CHECK (lifecycle_status IN ('DRAFT', 'QUALIFIED', 'CONDITIONAL', 'DECLINED')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (tenant_id, tender_id, lot_id),
  UNIQUE (bid_case_id, tenant_id),
  UNIQUE (bid_case_id, tender_id, tenant_id),
  UNIQUE (bid_case_id, envelope_mode)
);

CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON bid_case FOR EACH ROW
  EXECUTE FUNCTION check_tender_visible();

-- ---------------------------------------------------------------- Đánh giá

CREATE TABLE assessment_run (
  assessment_run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bid_case_id       uuid NOT NULL,
  tenant_id         uuid NOT NULL,
  tender_id         uuid NOT NULL,
  notice_version_id uuid NOT NULL,
  run_seq           int NOT NULL CHECK (run_seq >= 1),
  is_current        boolean NOT NULL,
  trigger_reason    text NOT NULL CHECK (trigger_reason IN ('MANUAL', 'DATA_CHANGED')),
  recommendation    text NOT NULL CHECK (recommendation IN ('BID', 'CONDITIONAL_BID', 'NO_BID')),
  completed_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bid_case_id, run_seq),
  UNIQUE (assessment_run_id, tenant_id),
  UNIQUE (assessment_run_id, notice_version_id, tenant_id),
  FOREIGN KEY (bid_case_id, tender_id, tenant_id) REFERENCES bid_case (bid_case_id, tender_id, tenant_id),
  FOREIGN KEY (notice_version_id, tender_id) REFERENCES notice_version (notice_version_id, tender_id)
);

CREATE UNIQUE INDEX uq_assessment_current ON assessment_run (bid_case_id) WHERE is_current;

CREATE TABLE requirement_assessment (
  assessment_item_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_run_id    uuid NOT NULL,
  tenant_id            uuid NOT NULL,
  requirement_id       uuid NOT NULL,
  notice_version_id    uuid NOT NULL,
  qualification_status text NOT NULL
    CHECK (qualification_status IN ('VERIFIED_MET', 'PARTIALLY_MET', 'NOT_MET', 'UNVERIFIED')),
  rationale            text NOT NULL,
  UNIQUE (assessment_run_id, requirement_id),
  UNIQUE (assessment_item_id, tenant_id),
  FOREIGN KEY (assessment_run_id, notice_version_id, tenant_id)
    REFERENCES assessment_run (assessment_run_id, notice_version_id, tenant_id),
  FOREIGN KEY (requirement_id, notice_version_id) REFERENCES requirement (requirement_id, notice_version_id)
);

-- Mọi ứng viên được xét, không chỉ ứng viên được dùng để kết luận.
CREATE TABLE capability_match (
  match_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_item_id  uuid NOT NULL,
  tenant_id           uuid NOT NULL,
  capability_id       uuid NOT NULL,
  score               numeric(5,4) NOT NULL CHECK (score BETWEEN 0 AND 1),
  is_selected         boolean NOT NULL,
  comparison_result   text NOT NULL,
  proposed_value_json jsonb NOT NULL, -- Tên và giá trị tại thời điểm đánh giá
  UNIQUE (assessment_item_id, capability_id),
  UNIQUE (match_id, tenant_id),
  FOREIGN KEY (assessment_item_id, tenant_id) REFERENCES requirement_assessment (assessment_item_id, tenant_id),
  FOREIGN KEY (capability_id, tenant_id) REFERENCES capability (capability_id, tenant_id)
);

CREATE UNIQUE INDEX uq_match_selected ON capability_match (assessment_item_id) WHERE is_selected;

CREATE TABLE match_evidence (
  match_id    uuid NOT NULL,
  tenant_id   uuid NOT NULL,
  evidence_id uuid NOT NULL REFERENCES evidence,
  PRIMARY KEY (match_id, evidence_id),
  FOREIGN KEY (match_id, tenant_id) REFERENCES capability_match (match_id, tenant_id)
);

CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON match_evidence FOR EACH ROW
  EXECUTE FUNCTION check_other_parent_tenant('evidence', 'evidence_id', 'evidence_id');

CREATE TABLE capability_gap (
  gap_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_item_id uuid NOT NULL UNIQUE,
  tenant_id          uuid NOT NULL,
  gap_type           text NOT NULL CHECK (gap_type IN ('EVIDENCE', 'CAPABILITY', 'RESOURCE', 'INFORMATION')),
  severity           text NOT NULL CHECK (severity IN ('CRITICAL', 'WARNING')),
  description        text NOT NULL,
  fixable            boolean NOT NULL,
  FOREIGN KEY (assessment_item_id, tenant_id) REFERENCES requirement_assessment (assessment_item_id, tenant_id)
);

-- ---------------------------------------------------------------- Quyết định

-- Migration sau thêm cột cho danh mục và hồ sơ, rồi thay CHECK.
CREATE TABLE decision_approval (
  approval_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL,
  membership_id     uuid NOT NULL,
  assessment_run_id uuid,
  decision          text NOT NULL,
  reason            text,
  decided_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT decision_one_target CHECK (num_nonnulls(assessment_run_id) = 1),
  FOREIGN KEY (membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id),
  FOREIGN KEY (assessment_run_id, tenant_id) REFERENCES assessment_run (assessment_run_id, tenant_id)
);

CREATE INDEX ix_decision_assessment ON decision_approval (assessment_run_id);

-- Quyết định ở dạng trả về trong API (Decision).
CREATE FUNCTION decision_json(id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('decision', d.decision, 'reason', d.reason, 'decided_by', u.full_name, 'decided_at', d.decided_at)
    FROM decision_approval d JOIN membership m USING (membership_id) JOIN app_user u USING (user_id)
   WHERE d.approval_id = id
$$;
