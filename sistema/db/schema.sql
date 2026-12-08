BEGIN;

CREATE TABLE IF NOT EXISTS restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  brand_color text NOT NULL DEFAULT '#1f3fae',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS menu_key text;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS external_menu_url text;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS payment_due_date date;
CREATE UNIQUE INDEX IF NOT EXISTS restaurants_menu_key_unique ON restaurants (menu_key);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_login_attempts_ip_attempted_at_idx
  ON admin_login_attempts (ip, attempted_at);

COMMIT;
