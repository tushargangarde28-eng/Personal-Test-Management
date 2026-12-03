import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';

const ROOT = process.cwd();

function readSql(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Database & Frontend Security Contract', () => {
  const schemaSql = readSql('supabase/migrations/001_initial_schema.sql');
  const rlsSql = readSql('supabase/migrations/002_rls_policies.sql');
  const rpcSql = readSql('supabase/migrations/003_secure_functions.sql');
  const storageSql = readSql('supabase/migrations/004_storage_policies.sql');

  it('enables RLS on every application table', () => {
    const tables = [
      'profiles',
      'teacher_settings',
      'tests',
      'questions',
      'answer_keys',
      'question_bank',
      'assignments',
      'attempts',
      'attempt_answers',
      'evaluation_history',
      'test_files',
      'notifications',
      'audit_logs',
    ];
    for (const table of tables) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('strictly isolates answer_keys from students', () => {
    const sectionMatch = rlsSql.match(/-- 5\. answer_keys[\s\S]*?-- 6\. question_bank/);
    expect(sectionMatch).not.toBeNull();
    const answerKeysSection = sectionMatch![0];
    const policies = answerKeysSection.match(/CREATE POLICY\s+"[^"]+"/g) ?? [];
    expect(policies).toEqual(['CREATE POLICY "answer_keys_teacher_only"']);
    expect(answerKeysSection).toContain('public.owns_test(q.test_id)');
  });

  it('prevents self-assigned teacher role or client role escalation', () => {
    expect(schemaSql).toContain("raw_app_meta_data->>'role'");
    expect(schemaSql).not.toContain("raw_user_meta_data->>'role'");
    expect(schemaSql).toContain('CREATE TRIGGER trg_prevent_role_escalation');
  });

  it('enforces server-side grading bounds, double-submission prevention, and storage privacy', () => {
    expect(rpcSql).toContain('FOR UPDATE');
    expect(rpcSql).toContain("Attempt has already been submitted");
    expect(rpcSql).toContain('p_awarded_marks < 0 OR p_awarded_marks > v_q.marks');
    expect(storageSql).toContain('public = false');
    expect(storageSql).toContain('question_papers_teacher_select');
  });

  it('never exposes Supabase service_role key in frontend source files', () => {
    const srcDir = path.join(ROOT, 'src');
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry: fs.Dirent) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });

    for (const file of walk(srcDir)) {
      if (file.includes('__tests__')) continue;
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/service_role/i);
    }
  });
});
