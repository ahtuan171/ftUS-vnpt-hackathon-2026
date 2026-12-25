-- Hồ sơ dự thầu, bảng đáp ứng, lỗi cần sửa. Theo 04_EER.md mục 6.5.
-- Nội dung một phiên bản không bao giờ sửa: dữ liệu đổi thì tạo phiên bản mới.

CREATE TABLE bid_package (
  package_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bid_case_id   uuid NOT NULL,
  tenant_id     uuid NOT NULL,
  envelope_mode text NOT NULL DEFAULT 'SINGLE',
  package_scope text NOT NULL DEFAULT 'MAIN',
  CHECK ((envelope_mode = 'SINGLE' AND package_scope = 'MAIN')
      OR (envelope_mode = 'TWO_ENVELOPE' AND package_scope IN ('TECHNICAL', 'FINANCIAL'))),
  UNIQUE (bid_case_id, package_scope),
  UNIQUE (package_id, tenant_id),
  FOREIGN KEY (bid_case_id, tenant_id) REFERENCES bid_case (bid_case_id, tenant_id),
  FOREIGN KEY (bid_case_id, envelope_mode) REFERENCES bid_case (bid_case_id, envelope_mode)
);

CREATE TABLE package_version (
  package_version_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id         uuid NOT NULL,
  tenant_id          uuid NOT NULL,
  notice_version_id  uuid NOT NULL,
  assessment_run_id  uuid NOT NULL, -- Lượt đánh giá dùng để tạo phiên bản
  version_no         int NOT NULL CHECK (version_no >= 1),
  review_status      text NOT NULL DEFAULT 'DRAFT'
    CHECK (review_status IN ('DRAFT', 'APPROVED', 'REJECTED', 'READY_FOR_SUBMISSION')),
  content_hash       char(64) NOT NULL,
  frozen_at          timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (package_id, version_no),
  UNIQUE (package_version_id, tenant_id),
  UNIQUE (package_version_id, notice_version_id, tenant_id),
  FOREIGN KEY (package_id, tenant_id) REFERENCES bid_package (package_id, tenant_id),
  FOREIGN KEY (assessment_run_id, notice_version_id, tenant_id)
    REFERENCES assessment_run (assessment_run_id, notice_version_id, tenant_id)
);

CREATE TABLE compliance_row (
  row_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_version_id uuid NOT NULL,
  notice_version_id  uuid NOT NULL,
  tenant_id          uuid NOT NULL,
  requirement_id     uuid NOT NULL,
  assessment_item_id uuid NOT NULL,
  position           int NOT NULL,
  requirement_json   jsonb NOT NULL, -- Yêu cầu tại thời điểm tạo; người dùng còn có thể sửa bản gốc
  proposed_value     text,
  compliance_status  text NOT NULL
    CHECK (compliance_status IN ('VERIFIED_MET', 'PARTIALLY_MET', 'NOT_MET', 'UNVERIFIED')),
  UNIQUE (package_version_id, requirement_id),
  UNIQUE (row_id, tenant_id),
  FOREIGN KEY (package_version_id, notice_version_id, tenant_id)
    REFERENCES package_version (package_version_id, notice_version_id, tenant_id),
  FOREIGN KEY (requirement_id, notice_version_id) REFERENCES requirement (requirement_id, notice_version_id),
  FOREIGN KEY (assessment_item_id, tenant_id) REFERENCES requirement_assessment (assessment_item_id, tenant_id)
);

CREATE TABLE row_evidence (
  row_id      uuid NOT NULL,
  tenant_id   uuid NOT NULL,
  evidence_id uuid NOT NULL REFERENCES evidence,
  PRIMARY KEY (row_id, evidence_id),
  FOREIGN KEY (row_id, tenant_id) REFERENCES compliance_row (row_id, tenant_id)
);

CREATE TRIGGER b_check_tenant BEFORE INSERT OR UPDATE ON row_evidence FOR EACH ROW
  EXECUTE FUNCTION check_other_parent_tenant('evidence', 'evidence_id', 'evidence_id');

CREATE TABLE compliance_finding (
  finding_id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_version_id uuid NOT NULL,
  notice_version_id  uuid NOT NULL,
  tenant_id          uuid NOT NULL,
  requirement_id     uuid,
  position           int NOT NULL,
  severity           text NOT NULL CHECK (severity IN ('CRITICAL', 'WARNING', 'INFO')),
  description        text NOT NULL,
  suggested_fix      text,
  FOREIGN KEY (package_version_id, notice_version_id, tenant_id)
    REFERENCES package_version (package_version_id, notice_version_id, tenant_id),
  FOREIGN KEY (requirement_id, notice_version_id) REFERENCES requirement (requirement_id, notice_version_id)
);

CREATE INDEX ix_finding_version ON compliance_finding (package_version_id);

-- ---------------------------------------------------------------- Khóa nội dung

CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% không được sửa hay xóa, hãy tạo phiên bản mới', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON compliance_row FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON row_evidence FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON compliance_finding FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER no_delete BEFORE DELETE ON package_version FOR EACH ROW EXECUTE FUNCTION reject_change();

-- Không thêm dòng hay lỗi vào phiên bản đã quyết định.
CREATE FUNCTION check_package_draft() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT review_status FROM package_version WHERE package_version_id = NEW.package_version_id) <> 'DRAFT' THEN
    RAISE EXCEPTION 'Phiên bản hồ sơ đã được quyết định' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER c_check_draft BEFORE INSERT ON compliance_row FOR EACH ROW EXECUTE FUNCTION check_package_draft();
CREATE TRIGGER c_check_draft BEFORE INSERT ON compliance_finding FOR EACH ROW EXECUTE FUNCTION check_package_draft();

-- BR-16: chỉ được đổi trạng thái, theo đúng thứ tự, và không qua được khi còn lỗi nghiêm trọng.
CREATE FUNCTION check_package_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF to_jsonb(NEW) - 'review_status' - 'frozen_at' <> to_jsonb(OLD) - 'review_status' - 'frozen_at' THEN
    RAISE EXCEPTION 'Nội dung phiên bản hồ sơ không được sửa' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (OLD.review_status, NEW.review_status) NOT IN
     (('DRAFT', 'APPROVED'), ('DRAFT', 'REJECTED'), ('APPROVED', 'READY_FOR_SUBMISSION')) THEN
    RAISE EXCEPTION 'Không thể chuyển hồ sơ từ % sang %', OLD.review_status, NEW.review_status
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.review_status <> 'REJECTED' AND EXISTS (
    SELECT 1 FROM compliance_finding WHERE package_version_id = NEW.package_version_id AND severity = 'CRITICAL') THEN
    RAISE EXCEPTION 'Hồ sơ còn lỗi nghiêm trọng' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  NEW.frozen_at := coalesce(OLD.frozen_at, now());
  RETURN NEW;
END $$;

CREATE TRIGGER check_transition BEFORE UPDATE ON package_version FOR EACH ROW EXECUTE FUNCTION check_package_transition();

ALTER TABLE decision_approval
  ADD COLUMN package_version_id uuid,
  ADD FOREIGN KEY (package_version_id, tenant_id) REFERENCES package_version (package_version_id, tenant_id),
  DROP CONSTRAINT decision_one_target,
  ADD CONSTRAINT decision_one_target
    CHECK (num_nonnulls(assessment_run_id, portfolio_version_id, package_version_id) = 1);
