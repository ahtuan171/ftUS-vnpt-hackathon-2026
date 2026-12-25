import { readFile } from 'node:fs/promises';
import type pg from 'pg';
import { z } from 'zod';
import { sha256, stableId } from '../lib/stable-id.ts';
import { withTransaction } from './pool.ts';

export const SEED_DIR = new URL('../../../demo/data/', import.meta.url);

/** Đầu kỳ làm việc của bộ mẫu; cuối kỳ là hạn nộp muộn nhất. */
const PERIOD_START = '2026-12-28T00:00:00+07:00';

const SKILLS = {
  manage: 'Quản lý hồ sơ thầu',
  bid: 'Soạn hồ sơ thầu',
  tech: 'Kỹ thuật',
  finance: 'Tài chính',
} as const;

const DEMO_USERS = [
  { key: 'bid-manager', role: 'BID_MANAGER', name: 'Bid Manager (minh họa)', employee: 'NV1' },
  { key: 'approver', role: 'APPROVER', name: 'Người phê duyệt (minh họa)', employee: null },
] as const;

const ROLES = { BID_MANAGER: 'Bid Manager', APPROVER: 'Người phê duyệt' } as const;

export const DEMO_TENANT_ID = stableId('organization');
export const DEMO_USER_IDS = {
  bidManager: stableId('user:bid-manager'),
  approver: stableId('user:approver'),
};

// Kiểm tra định dạng để file mẫu bị sửa sai thì báo rõ trường nào.
const companySchema = z.object({
  name: z.string(),
  evidence: z.array(
    z.object({
      id: z.string(),
      type: z.enum(['legal', 'financial', 'product', 'certificate', 'contract']),
      attribute: z.string(),
      name: z.string(),
      value: z.number().nullable(),
      unit: z.string().nullable(),
      valid_until: z.iso.date().nullable(),
      source: z.string(),
    }),
  ),
  staff: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      skills: z.array(z.enum(Object.keys(SKILLS) as (keyof typeof SKILLS)[])).min(1),
      hours: z.number().nonnegative(),
    }),
  ),
});

const tendersSchema = z
  .array(z.object({ id: z.string(), name: z.string(), deadline: z.iso.date() }))
  .min(1);

const requirementsSchema = z.array(
  z.object({
    id: z.string(),
    tender_id: z.string(),
    text: z.string(),
    type: z.enum(['legal', 'certificate', 'financial', 'experience', 'personnel', 'technical']),
    attribute: z.string(),
    operator: z.enum(['exists', 'gte', 'lte', 'eq']),
    value: z.number().nullable(),
    unit: z.string().nullable(),
    mandatory: z.boolean(),
    page: z.number().int().positive(),
    quote: z.string().min(1),
    document: z.string(),
    needs_review: z.boolean(),
  }),
);

type CompanyEvidence = z.output<typeof companySchema>['evidence'][number];

/** Mỗi minh chứng trong file mẫu thành một năng lực, lưu vào bảng con theo loại. */
function capabilityRow(e: CompanyEvidence): { type: string; table: string; row: Record<string, unknown> } {
  const billionVnd = () => {
    if (e.value === null) return null;
    if (e.unit !== 'tỷ VND') throw new Error(`${e.id}: số tiền phải có đơn vị "tỷ VND"`);
    return e.value * 1e9;
  };
  switch (e.type) {
    case 'product':
      return {
        type: 'PRODUCT',
        table: 'product_capability',
        row: { product_name: e.name, specs_json: { [e.attribute]: { value: e.value, unit: e.unit } } },
      };
    case 'legal':
    case 'certificate':
      return {
        type: 'CERTIFICATE',
        table: 'certificate_capability',
        row: { certificate_code: e.attribute, certificate_name: e.name },
      };
    case 'financial':
      return {
        type: 'FINANCIAL',
        table: 'financial_capability',
        row: { metric_type: e.attribute, metric_name: e.name, amount: billionVnd() },
      };
    case 'contract':
      return {
        type: 'EXPERIENCE',
        table: 'experience_capability',
        row: { project_title: e.name, contract_value: billionVnd() },
      };
  }
}

async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T> {
  const result = schema.safeParse(JSON.parse(await readFile(new URL(file, SEED_DIR), 'utf8')));
  if (!result.success) throw new Error(`${file} sai định dạng:\n${z.prettifyError(result.error)}`);
  return result.data;
}

/** Hạn nộp trong file mẫu chỉ có ngày; coi là 17:00 giờ Việt Nam. */
const deadlineAt = (date: string) => `${date}T17:00:00+07:00`;

/**
 * Nạp dữ liệu mẫu. Bản ghi đã có thì giữ nguyên, nên chạy lại không ghi đè chỉnh sửa của người dùng;
 * muốn về đúng bộ mẫu thì chạy `npm run db:reset` trước.
 */
export async function seed(pool: pg.Pool): Promise<void> {
  const [company, tenders, requirements] = await Promise.all([
    readJson('company.json', companySchema),
    readJson('tenders.json', tendersSchema),
    readJson('requirements.json', requirementsSchema),
  ]);
  const periodEnd = deadlineAt(tenders.map((t) => t.deadline).sort().at(-1)!);

  await withTransaction(pool, async (client) => {
    /** Tên bảng và cột chỉ đến từ code bên dưới. `key` là khóa chính. */
    async function add(table: string, key: string, row: Record<string, unknown>) {
      const cols = Object.keys(row);
      await client.query(
        `INSERT INTO ${table} (${cols.join(', ')})
         VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})
         ON CONFLICT (${key}) DO NOTHING`,
        Object.values(row),
      );
    }

    const tenant_id = DEMO_TENANT_ID;
    await add('organization', 'tenant_id', { tenant_id, legal_name: company.name });

    for (const [role_code, role_name] of Object.entries(ROLES)) {
      await add('role', 'role_id', { role_id: stableId(`role:${role_code}`), role_code, role_name });
    }
    for (const user of DEMO_USERS) {
      const user_id = stableId(`user:${user.key}`);
      const membership_id = stableId(`membership:${user.key}`);
      await add('app_user', 'user_id', {
        user_id,
        email: `${user.key}@demo.invalid`,
        full_name: user.name,
      });
      await add('membership', 'membership_id', { membership_id, tenant_id, user_id });
      await add('membership_role', 'membership_id, role_id', {
        membership_id,
        tenant_id,
        role_id: stableId(`role:${user.role}`),
      });
    }

    for (const [skill_code, skill_name] of Object.entries(SKILLS)) {
      const skill_id = stableId(`skill:${skill_code}`);
      await add('skill', 'skill_id', { skill_id, skill_code, category: 'BIDDING', skill_name });
    }
    for (const person of company.staff) {
      const employee_id = stableId(`employee:${person.id}`);
      const user = DEMO_USERS.find((u) => u.employee === person.id);
      await add('employee_resource', 'employee_id', {
        employee_id,
        tenant_id,
        membership_id: user ? stableId(`membership:${user.key}`) : null,
        employee_code: person.id,
        full_name: person.role, // Bộ mẫu không đặt tên người
      });
      for (const skill of person.skills) {
        await add('resource_skill', 'employee_id, skill_id', {
          employee_id,
          tenant_id,
          skill_id: stableId(`skill:${skill}`),
          proficiency_level: 3,
        });
      }
      await add('resource_availability', 'availability_id', {
        availability_id: stableId(`availability:${person.id}`),
        tenant_id,
        employee_id,
        bucket_start: PERIOD_START,
        bucket_end: periodEnd,
        allocated_hours: person.hours,
      });
    }

    for (const e of company.evidence) {
      const { type, table, row } = capabilityRow(e);
      const capability_id = stableId(`capability:${e.id}`);
      const document_id = stableId(`company-document:${e.source}`);
      const version_id = stableId(`company-document-version:${e.source}`);
      const evidence_id = stableId(`evidence:${e.id}`);
      await add('capability', 'capability_id', { capability_id, tenant_id, capability_type: type });
      await add(table, 'capability_id', { capability_id, tenant_id, ...row });
      await add('document', 'document_id', {
        document_id,
        tenant_id,
        doc_category: 'COMPANY_EVIDENCE',
        title: e.source,
      });
      await add('document_version', 'version_id', {
        version_id,
        document_id,
        version_no: 1,
        sha256: sha256(e.source),
        file_name: e.source,
        valid_until: e.valid_until,
        parse_status: 'SUCCESS',
      });
      await add('evidence', 'evidence_id', {
        evidence_id,
        version_id,
        source_quote: e.name,
        extraction_method: 'MANUAL',
        verification_status: 'VERIFIED',
      });
      // Người dùng đã thay minh chứng thì không gắn lại bản cũ.
      await client.query(
        `INSERT INTO capability_evidence (capability_id, tenant_id, evidence_id)
         SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM capability_evidence WHERE capability_id = $1)`,
        [capability_id, tenant_id, evidence_id],
      );
    }

    const source_id = stableId('source');
    await add('source_system', 'source_id', {
      source_id,
      source_code: 'DEMO_SEED',
      access_mode: 'MANUAL_IMPORT',
    });
    for (const t of tenders) {
      const tender_id = stableId(`tender:${t.id}`);
      await add('tender', 'tender_id', {
        tender_id,
        source_id,
        source_package_id: t.id,
        visibility_scope: 'PUBLIC',
      });
      await add('notice_version', 'notice_version_id', {
        notice_version_id: stableId(`notice:${t.id}`),
        tender_id,
        version_no: 1,
        notice_number_raw: t.id,
        title_raw: t.name,
        submission_deadline_at: deadlineAt(t.deadline),
        record_hash: sha256(JSON.stringify(t)),
      });
    }

    for (const r of requirements) {
      const notice_version_id = stableId(`notice:${r.tender_id}`);
      const document_id = stableId(`document:${r.document}`);
      const version_id = stableId(`document-version:${r.document}`);
      const requirement_id = stableId(`requirement:${r.id}`);
      const evidence_id = stableId(`requirement-quote:${r.id}`);
      const verification_status = r.needs_review ? 'NEEDS_REVIEW' : 'VERIFIED';

      await add('document', 'document_id', {
        document_id,
        doc_category: 'HSMT',
        title: r.document,
      });
      await add('document_version', 'version_id', {
        version_id,
        document_id,
        version_no: 1,
        sha256: sha256(r.document), // Không có file thật nên băm tên
        file_name: r.document,
        parse_status: 'SUCCESS',
      });
      await add('notice_attachment', 'notice_version_id, version_id', {
        notice_version_id,
        version_id,
        attachment_role: 'HSMT',
      });
      await add('evidence', 'evidence_id', {
        evidence_id,
        version_id,
        page_no: r.page,
        source_quote: r.quote,
        extraction_method: 'MANUAL',
        verification_status,
      });
      await add('requirement', 'requirement_id', {
        requirement_id,
        notice_version_id,
        category: r.type.toUpperCase(),
        // Yêu cầu không bắt buộc trong bộ mẫu đều là tiêu chí ưu tiên.
        mandatory_status: r.mandatory ? 'MANDATORY' : 'SCORED',
        requirement_text: r.text,
        constraint_type: r.attribute,
        constraint_operator: r.operator.toUpperCase(),
        constraint_value_num: r.value,
        constraint_unit: r.unit,
        verification_status,
      });
      await add('requirement_source', 'requirement_id, evidence_id', { requirement_id, evidence_id });
    }
  });
}
