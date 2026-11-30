#!/usr/bin/env bash
# Local stand-in for Supabase: real GoTrue (auth) + real storage-api + Mailpit,
# behind a tiny gateway on :54321 that mimics Supabase's URL layout and CORS.
# Needs Docker and a Postgres 16 on localhost:55432 (DB nova_dev) with the
# "postgres" superuser. Local testing only: the secrets below are public.
set -euo pipefail
cd "$(dirname "$0")"
JWT_SECRET="local-gotrue-jwt-secret-for-tests-only-0123456789"
PG="postgres://localhost:55432/nova_dev"
P="psql -h localhost -p 55432 -U postgres -d nova_dev -Xq"

# Roles and schemas the Supabase Postgres image normally provides.
$P <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticator') THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin LOGIN SUPERUSER; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='supabase_storage_admin') THEN CREATE ROLE supabase_storage_admin LOGIN SUPERUSER; END IF;
END $$;
GRANT anon, authenticated, service_role TO authenticator;
ALTER ROLE supabase_auth_admin SET search_path = auth;
ALTER ROLE supabase_storage_admin SET search_path = storage;
CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION supabase_auth_admin;
CREATE SCHEMA IF NOT EXISTS storage AUTHORIZATION supabase_storage_admin;
SQL

node mkjwt.mjs "$JWT_SECRET" > keys.txt
ANON=$(sed -n 1p keys.txt); SERVICE=$(sed -n 2p keys.txt)
HOOK_SECRET=${SUPABASE_SEND_SMS_HOOK_SECRET:?set it to the same value as in .env}

docker start nova-mail >/dev/null 2>&1 || docker run -d --name nova-mail --network host axllent/mailpit:v1.27 >/dev/null
docker start nova-auth >/dev/null 2>&1 || docker run -d --name nova-auth --network host \
  -e GOTRUE_API_HOST=0.0.0.0 -e PORT=9999 -e API_EXTERNAL_URL=http://localhost:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e DATABASE_URL="postgres://supabase_auth_admin@localhost:55432/nova_dev?sslmode=disable" -e GOTRUE_DB_NAMESPACE=auth \
  -e GOTRUE_SITE_URL=http://localhost:3000 -e GOTRUE_URI_ALLOW_LIST="http://localhost:3000/**" \
  -e GOTRUE_JWT_SECRET="$JWT_SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_SMTP_HOST=localhost -e GOTRUE_SMTP_PORT=1025 -e GOTRUE_SMTP_ADMIN_EMAIL=stay@urbannova.test -e GOTRUE_SMTP_MAX_FREQUENCY=1s \
  -e GOTRUE_MAILER_TEMPLATES_MAGIC_LINK=http://localhost:8099/email-code.html -e GOTRUE_MAILER_TEMPLATES_CONFIRMATION=http://localhost:8099/email-code.html \
  -e GOTRUE_EXTERNAL_PHONE_ENABLED=true -e GOTRUE_SMS_MAX_FREQUENCY=1s -e GOTRUE_SMS_OTP_LENGTH=6 \
  -e GOTRUE_HOOK_SEND_SMS_ENABLED=true -e GOTRUE_HOOK_SEND_SMS_URI=http://localhost:3000/api/auth/send-otp-hook -e GOTRUE_HOOK_SEND_SMS_SECRETS="$HOOK_SECRET" \
  -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
  -e GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 -e GOTRUE_RATE_LIMIT_SMS_SENT=1000 -e GOTRUE_RATE_LIMIT_VERIFY=1000 -e GOTRUE_RATE_LIMIT_OTP=1000 \
  supabase/gotrue:v2.180.0 >/dev/null
mkdir -p /var/tmp/nova-storage
docker start nova-storage >/dev/null 2>&1 || docker run -d --name nova-storage --network host -v /var/tmp/nova-storage:/var/lib/storage \
  -e SERVER_PORT=5000 -e ANON_KEY="$ANON" -e SERVICE_KEY="$SERVICE" -e PGRST_JWT_SECRET="$JWT_SECRET" -e AUTH_JWT_SECRET="$JWT_SECRET" \
  -e DATABASE_URL="postgres://supabase_storage_admin@localhost:55432/nova_dev?options=-c%20search_path%3Dstorage,public" -e POSTGREST_URL=http://localhost:3001 \
  -e FILE_SIZE_LIMIT=52428800 -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage \
  -e DATABASE_SEARCH_PATH=storage,public -e TENANT_ID=stub -e REGION=stub -e GLOBAL_S3_BUCKET=stub -e ENABLE_IMAGE_TRANSFORMATION=false \
  supabase/storage-api:v1.28.0 >/dev/null
pgrep -f "http.server 8099" >/dev/null || (python3 -m http.server 8099 --directory . >/dev/null 2>&1 &)
pgrep -f "local-stack/proxy.mjs|node proxy.mjs" >/dev/null || (node proxy.mjs >/dev/null 2>&1 &)
sleep 8
$P -f supabase-grants.sql
echo "Supabase stand-in on http://127.0.0.1:54321 · mail on http://localhost:8025"
echo "NEXT_PUBLIC_SUPABASE_URL=\"http://127.0.0.1:54321\""
echo "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=\"$ANON\""
echo "SUPABASE_SECRET_KEY=\"$SERVICE\""
echo "Then: npx prisma migrate deploy (applies the storage migration for real), npm run db:seed, npm run admin:grant -- you@example.com OWNER"
