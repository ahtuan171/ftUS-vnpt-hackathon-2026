-- Nhận HSMT: nguồn "tải lên", thông báo lỗi của job và dạng trả về trong API.

INSERT INTO source_system (source_code, access_mode) VALUES ('MANUAL_UPLOAD', 'MANUAL_IMPORT');

ALTER TABLE ai_processing_job ADD COLUMN error_message text;

-- target_ref của job trích xuất là notice_version_id.
CREATE INDEX ix_job_target ON ai_processing_job (target_ref);
CREATE INDEX ix_job_open ON ai_processing_job (created_at) WHERE status IN ('QUEUED', 'RUNNING');

-- Job trích xuất ở dạng trả về trong API (ExtractionJob).
CREATE FUNCTION extraction_job_json(id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('job_id', j.job_id, 'tender_id', n.tender_id, 'status', j.status,
           'error', CASE WHEN j.status = 'FAILED' THEN jsonb_build_object('code', j.error_code, 'message', j.error_message) END,
           'created_at', j.created_at, 'started_at', j.started_at, 'finished_at', j.finished_at)
    FROM ai_processing_job j JOIN notice_version n ON n.notice_version_id = j.target_ref::uuid
   WHERE j.job_id = id
$$;
