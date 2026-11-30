-- Migration: 20240303000002_secure_delete_storage_object_permissions.sql
-- Description: Fix critical PostgREST RPC exposure on storage cleanup functions.
-- 1. Hardens search_path on both SECURITY DEFINER functions to pg_catalog.
-- 2. Explicitly revokes EXECUTE privileges from PUBLIC, anon, authenticated, and service_role to block all PostgREST RPC access.
-- 3. Explicitly preserves EXECUTE for postgres to allow internal trigger-based deletions to function.

-- ============================================================================
-- 1. HARDEN SEARCH PATH ON CORE STORAGE FUNCTION
-- ============================================================================
-- Use a minimal trusted search path (pg_catalog).
-- All external objects (vault.decrypted_secrets, extensions.http, extensions.http_header, extensions.http_request)
-- are fully schema-qualified in delete_storage_object.
-- Excluding all other schemas prevents search-path hijacking attacks.
ALTER FUNCTION public.delete_storage_object(TEXT, TEXT)
SET search_path = pg_catalog;

-- ============================================================================
-- 2. HARDEN AND SECURE THE WRAPPER FUNCTION
-- ============================================================================
-- Re-create delete_storage_object_from_bucket with an explicit minimal search path
-- (pg_catalog) and fully schema-qualified call to public.delete_storage_object.
CREATE OR REPLACE FUNCTION public.delete_storage_object_from_bucket(
    bucket_name TEXT, 
    object_path TEXT, 
    OUT status INT, 
    OUT content TEXT
)
RETURNS RECORD
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  SELECT INTO status, content
    result.status, result.content
  FROM public.delete_storage_object(bucket_name, object_path) AS result;
END;
$$;

-- ============================================================================
-- 3. REVOKE PERMISSIONS FROM ALL UNPRIVILEGED & CLIENT ROLES (BLOCK RPC ACCESS)
-- ============================================================================
-- Revoke all EXECUTE permissions on public.delete_storage_object
REVOKE EXECUTE ON FUNCTION public.delete_storage_object(TEXT, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.delete_storage_object(TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.delete_storage_object(TEXT, TEXT) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_storage_object(TEXT, TEXT) FROM service_role;

-- Revoke all EXECUTE permissions on public.delete_storage_object_from_bucket
REVOKE EXECUTE ON FUNCTION public.delete_storage_object_from_bucket(TEXT, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.delete_storage_object_from_bucket(TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.delete_storage_object_from_bucket(TEXT, TEXT) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_storage_object_from_bucket(TEXT, TEXT) FROM service_role;

-- ============================================================================
-- 4. PRESERVE EXECUTE FOR POSTGRES (INTERNAL TRIGGER CONTEXT)
-- ============================================================================
-- Triggers run under SECURITY DEFINER owned by postgres (or supabase_admin).
GRANT EXECUTE ON FUNCTION public.delete_storage_object(TEXT, TEXT) TO postgres;
GRANT EXECUTE ON FUNCTION public.delete_storage_object_from_bucket(TEXT, TEXT) TO postgres;
