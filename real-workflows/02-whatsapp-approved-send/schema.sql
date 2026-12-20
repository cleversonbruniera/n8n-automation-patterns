-- Minimal schema for 02-whatsapp-approved-send (Postgres 13+).
-- Drafts are written by your review UI / agent; a human approves them before the send webhook is called.

CREATE TABLE IF NOT EXISTS public.wa_send_switch (
  id      int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT false            -- global kill switch, off by default
);
INSERT INTO public.wa_send_switch (id, enabled) VALUES (1, false) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.wa_provider_config (
  provider     text PRIMARY KEY,                    -- e.g. 'openwa'
  owner_number text,                                -- the business owner's own number (digits only)
  allowlist    text[] NOT NULL DEFAULT '{}',         -- numbers this workflow may message
  base_url     text NOT NULL,                       -- provider API base URL
  session_id   text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.wa_outbox (
  draft_id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  status               text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','sending','sent','failed','blocked','expired')),
  block_reason         text,
  provider             text,                        -- 'stevo' (default) or 'openwa'
  to_number            text NOT NULL,
  to_name              text,
  chat_jid             text,
  text_body            text NOT NULL,
  content_hash         text NOT NULL,               -- sha256 hex of to_number|chat_jid|text_body[|media_sha256|mime|filename], set at approval
  media_b64            text,                        -- cleared after a successful send
  media_sha256         text,
  media_mime           text,
  media_filename       text,
  owner_override       boolean NOT NULL DEFAULT false,
  sent_at              timestamptz,
  provider_http_status int,
  provider_msg_id      text,
  provider_response    text
);
CREATE INDEX IF NOT EXISTS wa_outbox_sent_idx ON public.wa_outbox (status, sent_at);
CREATE INDEX IF NOT EXISTS wa_outbox_to_idx   ON public.wa_outbox (to_number, status);

-- Synced chat history (fed by your WhatsApp provider's webhook); used by the repeat and owner-active gates.
CREATE TABLE IF NOT EXISTS public.wa_message (
  id         bigserial PRIMARY KEY,
  chat_jid   text NOT NULL,
  is_from_me boolean NOT NULL,
  body       text,
  msg_ts     timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS wa_message_chat_idx ON public.wa_message (chat_jid, msg_ts DESC);
