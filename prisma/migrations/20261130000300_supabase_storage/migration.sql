-- ─────────────────────────────────────────────────────────────────────────────
-- Supabase-specific: storage buckets, upload policies, admin check.
-- Wrapped so it is a no-op on plain Postgres (CI, local tests, Prisma's shadow
-- database), where the `auth` and `storage` schemas don't exist.
-- ─────────────────────────────────────────────────────────────────────────────
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth')
     OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    RAISE NOTICE 'auth/storage schemas not found: skipping Supabase storage setup';
    RETURN;
  END IF;

  -- Admin = MANAGER, or OWNER who has completed MFA in this session (aal2).
  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $body$
      SELECT EXISTS (
        SELECT 1 FROM public."Profile" p
        WHERE p.id = auth.uid()
          AND (p.role = 'MANAGER'
               OR (p.role = 'OWNER' AND coalesce(auth.jwt() ->> 'aal', '') = 'aal2'))
      );
    $body$;
  $fn$;
  EXECUTE 'REVOKE ALL ON FUNCTION public.is_admin() FROM public';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated';

  -- Buckets. Size limits: 50 MB per photo original (phone HEICs are 5–20 MB),
  -- 10 MB per ID document.
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
    ('photos',     'photos',     true,  52428800, ARRAY['image/avif', 'image/webp', 'image/jpeg']),
    ('originals',  'originals',  false, 52428800, ARRAY['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'image/svg+xml']),
    ('guest-docs', 'guest-docs', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/pdf'])
  ON CONFLICT (id) DO NOTHING;

  -- Admins upload originals straight from the browser (resumable TUS uploads).
  -- `photos` is written only by the server (secret key). `guest-docs` is written
  -- only through server-issued signed upload URLs and read only through
  -- 60-second signed URLs, so it has no policies at all.
  EXECUTE 'DROP POLICY IF EXISTS "admins insert originals" ON storage.objects';
  EXECUTE 'DROP POLICY IF EXISTS "admins read originals" ON storage.objects';
  EXECUTE 'DROP POLICY IF EXISTS "admins update originals" ON storage.objects';
  EXECUTE $p$CREATE POLICY "admins insert originals" ON storage.objects FOR INSERT TO authenticated
             WITH CHECK (bucket_id = 'originals' AND public.is_admin())$p$;
  EXECUTE $p$CREATE POLICY "admins read originals" ON storage.objects FOR SELECT TO authenticated
             USING (bucket_id = 'originals' AND public.is_admin())$p$;
  EXECUTE $p$CREATE POLICY "admins update originals" ON storage.objects FOR UPDATE TO authenticated
             USING (bucket_id = 'originals' AND public.is_admin())$p$;
END
$migration$;
