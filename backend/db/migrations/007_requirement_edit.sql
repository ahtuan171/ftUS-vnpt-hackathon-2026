-- Người dùng sửa câu chữ và điều kiện của yêu cầu. Bản gốc giữ nguyên để đối chiếu với AI.
ALTER TABLE requirement_review
  ADD COLUMN override_text text,
  ADD COLUMN override_constraint_json jsonb; -- {"attribute", "operator", "value", "unit"}

-- Yêu cầu sau khi áp dụng chỉnh sửa của một công ty. Mọi nơi đọc yêu cầu đều dùng hàm này.
CREATE FUNCTION requirement_for(tenant uuid)
RETURNS TABLE (
  requirement_id uuid, notice_version_id uuid, category text, mandatory_status text, requirement_text text,
  "constraint" jsonb, verification_status text, confirmed boolean, review_note text
) LANGUAGE sql STABLE AS $$
  SELECT r.requirement_id, r.notice_version_id, r.category,
         coalesce(v.override_mandatory_status, r.mandatory_status),
         coalesce(v.override_text, r.requirement_text),
         coalesce(v.override_constraint_json, jsonb_build_object('attribute', r.constraint_type,
           'operator', r.constraint_operator, 'value', r.constraint_value_num, 'unit', r.constraint_unit)),
         r.verification_status,
         r.verification_status = 'VERIFIED' OR v.review_id IS NOT NULL,
         v.note
    FROM requirement r
    LEFT JOIN requirement_review v ON v.requirement_id = r.requirement_id AND v.tenant_id = tenant
   WHERE r.tenant_id IS NULL OR r.tenant_id = tenant
$$;
