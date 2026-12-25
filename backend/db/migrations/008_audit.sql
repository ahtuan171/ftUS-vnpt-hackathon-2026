-- Nhật ký: ai sửa gì, lúc nào. Ghi bằng trigger trong cùng transaction với thay đổi,
-- nên không có thay đổi nào của người dùng mà thiếu nhật ký.
-- withTransaction() đặt app.membership_id theo người đang thao tác; seed và job nền thì không đặt nên không ghi.

CREATE TABLE audit_log (
  log_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                 bigint GENERATED ALWAYS AS IDENTITY UNIQUE, -- Thứ tự ghi, dùng để phân trang
  tenant_id           uuid NOT NULL,
  actor_membership_id uuid NOT NULL,
  action              text NOT NULL CHECK (action IN ('CREATED', 'UPDATED', 'DELETED')),
  entity_table        text NOT NULL,
  entity_pk           uuid NOT NULL,
  changes_json        jsonb NOT NULL, -- {"cột": {"from": cũ, "to": mới}}
  occurred_at         timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (actor_membership_id, tenant_id) REFERENCES membership (membership_id, tenant_id)
);

CREATE INDEX ix_audit_tenant ON audit_log (tenant_id, seq DESC);
CREATE INDEX ix_audit_entity ON audit_log (entity_pk, seq DESC);

CREATE FUNCTION reject_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Nhật ký chỉ được ghi thêm' USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_change();

-- Tham số: cột chứa mã của thứ bị đổi.
CREATE FUNCTION audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor   uuid := nullif(current_setting('app.membership_id', true), '')::uuid;
  old_row jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) ELSE '{}' END;
  new_row jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) ELSE '{}' END;
  changes jsonb;
BEGIN
  IF actor IS NULL THEN RETURN NULL; END IF;
  SELECT jsonb_object_agg(key, jsonb_build_object('from', old_row -> key, 'to', new_row -> key)) INTO changes
    FROM jsonb_object_keys(old_row || new_row) key
   WHERE key <> 'tenant_id' AND coalesce(old_row -> key, 'null') <> coalesce(new_row -> key, 'null');
  IF changes IS NULL THEN RETURN NULL; END IF;
  INSERT INTO audit_log (tenant_id, actor_membership_id, action, entity_table, entity_pk, changes_json)
  VALUES (((old_row || new_row) ->> 'tenant_id')::uuid, actor,
          CASE TG_OP WHEN 'INSERT' THEN 'CREATED' WHEN 'UPDATE' THEN 'UPDATED' ELSE 'DELETED' END,
          TG_TABLE_NAME, ((old_row || new_row) ->> TG_ARGV[0])::uuid, changes);
  RETURN NULL;
END $$;

-- Năng lực và minh chứng
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON product_capability FOR EACH ROW EXECUTE FUNCTION audit_change('capability_id');
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON certificate_capability FOR EACH ROW EXECUTE FUNCTION audit_change('capability_id');
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON experience_capability FOR EACH ROW EXECUTE FUNCTION audit_change('capability_id');
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON personnel_capability FOR EACH ROW EXECUTE FUNCTION audit_change('capability_id');
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON financial_capability FOR EACH ROW EXECUTE FUNCTION audit_change('capability_id');
CREATE TRIGGER z_audit AFTER INSERT OR DELETE ON capability_evidence FOR EACH ROW EXECUTE FUNCTION audit_change('capability_id');
-- Gói thầu và yêu cầu
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON notice_version FOR EACH ROW EXECUTE FUNCTION audit_change('tender_id');
CREATE TRIGGER z_audit AFTER INSERT ON requirement FOR EACH ROW EXECUTE FUNCTION audit_change('requirement_id');
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON requirement_review FOR EACH ROW EXECUTE FUNCTION audit_change('requirement_id');
CREATE TRIGGER z_audit AFTER UPDATE ON ai_processing_job FOR EACH ROW EXECUTE FUNCTION audit_change('job_id');
-- Đánh giá và quyết định
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON bid_case FOR EACH ROW EXECUTE FUNCTION audit_change('bid_case_id');
CREATE TRIGGER z_audit AFTER INSERT ON assessment_run FOR EACH ROW EXECUTE FUNCTION audit_change('bid_case_id');
CREATE TRIGGER z_audit AFTER INSERT ON decision_approval FOR EACH ROW EXECUTE FUNCTION audit_change('approval_id');
-- Công việc, nhân sự, danh mục
CREATE TRIGGER z_audit AFTER UPDATE ON task FOR EACH ROW EXECUTE FUNCTION audit_change('task_id');
CREATE TRIGGER z_audit AFTER UPDATE OF review_status ON requirement_cluster FOR EACH ROW EXECUTE FUNCTION audit_change('cluster_id');
CREATE TRIGGER z_audit AFTER UPDATE ON resource_availability FOR EACH ROW EXECUTE FUNCTION audit_change('employee_id');
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON portfolio_version FOR EACH ROW EXECUTE FUNCTION audit_change('portfolio_version_id');
CREATE TRIGGER z_audit AFTER UPDATE ON task_assignment FOR EACH ROW EXECUTE FUNCTION audit_change('assignment_id');
-- Hồ sơ
CREATE TRIGGER z_audit AFTER INSERT OR UPDATE ON package_version FOR EACH ROW EXECUTE FUNCTION audit_change('package_version_id');
