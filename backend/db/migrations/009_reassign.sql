-- Đổi người phụ trách: người cũ chuyển RELEASED, thêm một phân công MANUAL cho cùng phần việc.
ALTER TABLE task_assignment ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

CREATE TRIGGER z_audit_manual AFTER INSERT ON task_assignment FOR EACH ROW
  WHEN (NEW.assignment_mode = 'MANUAL') EXECUTE FUNCTION audit_change('assignment_id');
