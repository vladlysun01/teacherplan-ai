-- Deploy with the authenticated download route for existing and new DOCX files.
update storage.buckets
set public = false
where id = 'documents';

-- Restrict existing permissive Storage policies to owned document paths.
create policy teacherplan_documents_read_own
on storage.objects as restrictive for select to anon, authenticated
using (
  bucket_id <> 'documents'
  or (auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text)
);
