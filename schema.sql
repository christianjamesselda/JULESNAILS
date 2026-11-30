CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS jules_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  open_days integer[] NOT NULL DEFAULT ARRAY[2,3,4,5,6],
  opening_time time NOT NULL DEFAULT '10:00'
);
INSERT INTO jules_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE jules_settings
  ADD COLUMN IF NOT EXISTS time_blocks jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS blocked_dates (
  date date PRIMARY KEY,
  note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  appointment_date date NOT NULL,
  start_time time NOT NULL,
  notes text NOT NULL DEFAULT '',
  reference_name text NOT NULL DEFAULT '',
  reference_data text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS appointments_one_active_slot
  ON appointments (appointment_date, start_time)
  WHERE status IN ('pending','confirmed');
