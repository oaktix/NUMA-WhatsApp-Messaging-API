-- Message reactions, and faster lookups for WhatsApp receipts.
-- Safe to run before deploying the matching code: the previous version keeps working.

BEGIN;

-- One entry per person: {"contact": {"emoji": "...", "from_me": false, ...}}
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reactions JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_messages_external_id ON public.messages(sender_id, external_message_id)
  WHERE external_message_id IS NOT NULL;

-- Adds, changes or removes (when p_reaction is NULL) one person's reaction in a single step.
-- Returns false when nothing changed, so repeated events are ignored.
CREATE OR REPLACE FUNCTION public.set_message_reaction(
  p_message_id UUID,
  p_reactor TEXT,
  p_reaction JSONB DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.messages
  SET reactions = CASE
        WHEN p_reaction IS NULL THEN reactions - p_reactor
        ELSE reactions || jsonb_build_object(p_reactor, p_reaction)
      END,
      updated_at = NOW()
  WHERE id = p_message_id
    AND (reactions -> p_reactor ->> 'emoji') IS DISTINCT FROM (p_reaction ->> 'emoji');
  RETURN FOUND;
END;
$$;

-- Reactions can hold names and phone numbers, so clear them together with the message text.
CREATE OR REPLACE FUNCTION public.run_retention_cleanup()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_scrubbed INTEGER;
  v_deleted_msgs INTEGER;
  v_deleted_webhooks INTEGER;
BEGIN
  UPDATE public.messages
  SET content = '{"redacted": true}'::jsonb, reactions = '{}'::jsonb
  WHERE created_at < NOW() - INTERVAL '7 days'
    AND ((content->>'redacted') IS DISTINCT FROM 'true' OR reactions <> '{}'::jsonb);
  GET DIAGNOSTICS v_scrubbed = ROW_COUNT;

  DELETE FROM public.messages
  WHERE created_at < NOW() - INTERVAL '30 days';
  GET DIAGNOSTICS v_deleted_msgs = ROW_COUNT;

  DELETE FROM public.webhook_deliveries
  WHERE created_at < NOW() - INTERVAL '14 days';
  GET DIAGNOSTICS v_deleted_webhooks = ROW_COUNT;

  RETURN jsonb_build_object(
    'bodies_redacted', v_scrubbed,
    'messages_deleted', v_deleted_msgs,
    'webhook_deliveries_deleted', v_deleted_webhooks
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.set_message_reaction(UUID, TEXT, JSONB),
  public.run_retention_cleanup()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.set_message_reaction(UUID, TEXT, JSONB),
  public.run_retention_cleanup()
TO service_role;

COMMIT;
