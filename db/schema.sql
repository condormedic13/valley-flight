-- Who is in which multiplayer room right now. Only random ids are stored, and rows are removed when players leave.
CREATE UNLOGGED TABLE IF NOT EXISTS players (id text PRIMARY KEY, key text NOT NULL, room text NOT NULL, mode text NOT NULL, map text NOT NULL, open boolean NOT NULL,
  inst text NOT NULL, conn text NOT NULL, joined timestamptz NOT NULL DEFAULT now(), seen timestamptz NOT NULL DEFAULT now());

CREATE OR REPLACE FUNCTION enter_room(a_id text, a_key text, a_want text, a_mode text, a_map text, a_code text, a_open boolean, a_inst text, a_conn text, a_max int) RETURNS SETOF players LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE pick record;
BEGIN
  PERFORM pg_advisory_xact_lock(7421);
  DELETE FROM players WHERE seen < now() - interval '20 seconds' AND id <> a_id;
  SELECT room, min(mode) AS mode, min(map) AS map, bool_and(open) AS open, count(*) AS n INTO pick FROM players
    WHERE id <> a_id GROUP BY room
    HAVING CASE WHEN a_want IS NOT NULL THEN room = a_want ELSE bool_and(open) AND min(mode) = a_mode AND min(map) = a_map AND count(*) < a_max END
    ORDER BY count(*) DESC, min(joined) LIMIT 1;
  IF pick.n >= a_max THEN RETURN; END IF;
  RETURN QUERY INSERT INTO players AS p (id, key, room, mode, map, open, inst, conn)
    VALUES (a_id, a_key, coalesce(pick.room, a_want, a_code), coalesce(pick.mode, a_mode), coalesce(pick.map, a_map), coalesce(pick.open, a_want IS NULL OR a_open), a_inst, a_conn)
    ON CONFLICT (id) DO UPDATE SET room = excluded.room, mode = excluded.mode, map = excluded.map, open = excluded.open, inst = excluded.inst, conn = excluded.conn, seen = now() WHERE p.key = excluded.key
    RETURNING p.*;
END $$;

/* ---- friends ---- */
/* one row per browser that uses the friends list; key is a hash of a secret only that browser holds */
create table if not exists people (
  code text primary key,
  key text not null unique,
  name text not null,
  made timestamptz not null default now(),
  seen timestamptz not null default now()
);
/* a asked b. ok: null while b has not answered, true once accepted, false if turned down */
create table if not exists friends (
  a text not null references people(code) on delete cascade,
  b text not null references people(code) on delete cascade,
  ok boolean,
  made timestamptz not null default now(),
  primary key (a, b)
);
create index if not exists friends_b on friends (b);
