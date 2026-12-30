BEGIN;
CREATE TABLE IF NOT EXISTS driver (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 alias text NOT NULL CHECK (length(alias) BETWEEN 2 AND 24),
 country char(2) CHECK(country ~ '^[A-Z]{2}$'),
 token_hash bytea NOT NULL UNIQUE,
 expires timestamptz NOT NULL DEFAULT now() + interval '30 days',
 created timestamptz NOT NULL DEFAULT now()
);
-- A guest has a generated alias and no declared country. Never geolocate.
ALTER TABLE driver ALTER COLUMN country DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS driver_alias ON driver (lower(alias));

ALTER TABLE driver ADD COLUMN IF NOT EXISTS credential text;
CREATE TABLE IF NOT EXISTS login_session (
 token_hash bytea PRIMARY KEY,
 driver_id uuid NOT NULL REFERENCES driver(id) ON DELETE CASCADE,
 expires timestamptz NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX IF NOT EXISTS login_driver ON login_session(driver_id);

CREATE TABLE IF NOT EXISTS finish (
 id uuid PRIMARY KEY,
 driver_id uuid NOT NULL REFERENCES driver(id),
 received timestamptz NOT NULL DEFAULT now(),
 driven_at timestamptz,
 source text NOT NULL CHECK(source IN ('web','history','test')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','rejected')),
 engine text NOT NULL,
 mode text NOT NULL CHECK (mode='arcade'),
 level smallint CHECK(level=1),
 ss smallint CHECK(ss BETWEEN 1 AND 6),
 course smallint NOT NULL CHECK(course BETWEEN 0 AND 35),
 car smallint NOT NULL CHECK(car BETWEEN 0 AND 39),
 category smallint NOT NULL CHECK(category BETWEEN 0 AND 15),
 total_ms integer NOT NULL CHECK(total_ms BETWEEN 10000 AND 3600000 AND total_ms%10=0),
 penalty_ms integer CHECK(penalty_ms BETWEEN 0 AND total_ms),
 conditions jsonb NOT NULL,
 evidence jsonb NOT NULL,
 CHECK ((source='history' AND level IS NULL AND ss IS NULL AND driven_at IS NULL)
     OR (source<>'history' AND level IS NOT NULL AND ss IS NOT NULL AND driven_at IS NOT NULL))
);
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_constraint WHERE conrelid='finish'::regclass AND conname='finish_mode_check') THEN
   ALTER TABLE finish DROP CONSTRAINT finish_mode_check, DROP CONSTRAINT finish_level_check;
   ALTER TABLE finish ADD CONSTRAINT valid_mode CHECK(mode IN ('arcade','single','championship','trial')),
     ADD CONSTRAINT valid_level CHECK(level BETWEEN 1 AND 6);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS weekly_stages ON finish(received DESC) WHERE source='web';
CREATE INDEX IF NOT EXISTS stage_results ON finish
 (source,engine,mode,level,ss,course,category,status,total_ms);
CREATE INDEX IF NOT EXISTS driver_history ON finish(driver_id,received DESC);
COMMIT;
