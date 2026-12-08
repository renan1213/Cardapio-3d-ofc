BEGIN;

SET LOCAL lock_timeout = '5s';
-- Serialize the migration if two production builds overlap.
SELECT pg_advisory_xact_lock(317429, 1);

CREATE TABLE IF NOT EXISTS restaurant_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid REFERENCES restaurants (id) ON DELETE SET NULL,
  restaurant_name text NOT NULL,
  reference_month date NOT NULL,
  paid_on date NOT NULL,
  amount_cents integer NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  CONSTRAINT restaurant_payments_positive_amount CHECK (amount_cents > 0),
  CONSTRAINT restaurant_payments_month_start CHECK (EXTRACT(DAY FROM reference_month) = 1),
  CONSTRAINT restaurant_payments_restaurant_month_unique UNIQUE (restaurant_id, reference_month)
);

CREATE INDEX IF NOT EXISTS restaurant_payments_reference_month_idx ON restaurant_payments (reference_month);
CREATE INDEX IF NOT EXISTS restaurant_payments_paid_on_idx ON restaurant_payments (paid_on);

COMMIT;
