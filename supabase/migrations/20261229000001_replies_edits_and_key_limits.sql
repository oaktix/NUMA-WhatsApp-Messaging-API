-- Edited and deleted messages, locations and contacts, API key limits, and webhook retry delays.
-- Safe to run before deploying the matching code: the previous version keeps working.

BEGIN;

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_message_type_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_message_type_check CHECK (
  message_type IN ('text', 'image', 'document', 'video', 'audio', 'location', 'contact', 'unknown')
);

-- NULL means no limit. Keys that already exist keep working without one; new keys get 60 a minute.
ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS rate_limit_per_minute INTEGER;
ALTER TABLE public.api_keys ALTER COLUMN rate_limit_per_minute SET DEFAULT 60;
ALTER TABLE public.api_keys DROP CONSTRAINT IF EXISTS api_keys_rate_limit_check;
ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_rate_limit_check
  CHECK (rate_limit_per_minute BETWEEN 1 AND 6000);
-- Empty means any address
ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS allowed_ips TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS rate_window_started_at TIMESTAMPTZ;
ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS rate_window_count INTEGER NOT NULL DEFAULT 0;

-- Counts one action against a key's limit. Returns 0 when allowed, or the seconds to wait.
CREATE OR REPLACE FUNCTION public.consume_api_key_quota(p_key_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_wait INTEGER;
BEGIN
  UPDATE public.api_keys
  SET rate_window_count = CASE
        WHEN rate_window_started_at > NOW() - INTERVAL '1 minute' THEN rate_window_count + 1
        ELSE 1
      END,
      rate_window_started_at = CASE
        WHEN rate_window_started_at > NOW() - INTERVAL '1 minute' THEN rate_window_started_at
        ELSE NOW()
      END
  WHERE id = p_key_id
    AND (
      rate_limit_per_minute IS NULL
      OR rate_window_started_at IS NULL
      OR rate_window_started_at <= NOW() - INTERVAL '1 minute'
      OR rate_window_count < rate_limit_per_minute
    );
  IF FOUND THEN
    RETURN 0;
  END IF;

  SELECT GREATEST(1, CEIL(EXTRACT(EPOCH FROM rate_window_started_at + INTERVAL '1 minute' - NOW())))::INTEGER
  INTO v_wait
  FROM public.api_keys
  WHERE id = p_key_id;
  RETURN COALESCE(v_wait, 60);
END;
$$;

-- Hides a queued job until its next attempt is due
CREATE OR REPLACE FUNCTION public.numa_queue_delay(
  p_queue_name TEXT,
  p_msg_id BIGINT,
  p_seconds INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pgmq.set_vt(p_queue_name, p_msg_id, p_seconds);
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.consume_api_key_quota(UUID),
  public.numa_queue_delay(TEXT, BIGINT, INTEGER)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.consume_api_key_quota(UUID),
  public.numa_queue_delay(TEXT, BIGINT, INTEGER)
TO service_role;

COMMIT;
