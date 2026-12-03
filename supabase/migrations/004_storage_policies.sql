-- ============================================================================
-- 004_storage_policies.sql
-- Private Storage Buckets & RLS policies for Question Papers and Diagrams
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-papers',
  'question-papers',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png'];

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-images',
  'question-images',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- question-papers: Strictly Teacher-only inside their own folder (<teacher_uid>/...)
CREATE POLICY "question_papers_teacher_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'question-papers'
    AND public.is_teacher()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_papers_teacher_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'question-papers'
    AND public.is_teacher()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_papers_teacher_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'question-papers'
    AND public.is_teacher()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- question-images: Teacher upload/delete; assigned students + owning teacher can view
CREATE POLICY "question_images_teacher_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'question-images'
    AND public.is_teacher()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_images_teacher_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'question-images'
    AND public.is_teacher()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_images_select_authorized"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'question-images'
    AND (
      (public.is_teacher() AND (storage.foldername(name))[1] = auth.uid()::text)
      OR EXISTS (
        SELECT 1
        FROM public.questions q
        JOIN public.assignments a ON a.test_id = q.test_id
        JOIN public.tests t ON t.id = q.test_id
        WHERE q.image_path = name
          AND a.student_id = auth.uid()
          AND t.status = 'published'
      )
    )
  );
