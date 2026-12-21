-- Boxing Day Quiz: Supabase schema
-- Run this once in your Supabase project: SQL Editor > New query > paste > Run.
--
-- Who can do what:
--   * The quizmaster signs in (Supabase Auth, email + password) and can do everything.
--   * Players on phones are NOT signed in. They can read the game, the player list and
--     the scores, send answers and buzzes while a question is open, and nothing else.
--   * Questions (with their correct answers) can only be read by the signed-in quizmaster.
--     Phones only ever see the copy of the current question in games.current, which
--     carries no answer until the quizmaster reveals it.

create table if not exists games (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  title text not null default 'The Boxing Day Quiz',
  subtitle text not null default 'Family edition',
  phase text not null default 'lobby',   -- lobby | round | open | locked | reveal | board | end
  current jsonb,                          -- public copy of the live question (no answer until reveal)
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  name text not null,
  nickname text,
  avatar text not null default 'star',
  photo_url text,
  sound text,
  created_at timestamptz not null default now()
);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  round int not null default 1,
  round_name text not null default 'Round 1',
  idx int not null default 0,
  type text not null default 'choice',    -- choice | text | buzzer | loud
  text text not null,
  options jsonb not null default '[]'::jsonb,
  answer text,                            -- for choice: the letter A-D; otherwise the expected answer
  media_url text,
  media_type text,                        -- image | audio
  seconds int not null default 20,
  points int not null default 10,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists answers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  question_id uuid not null,
  player_id uuid not null references players(id) on delete cascade,
  choice text,
  text text,
  created_at timestamptz not null default now()
);

create table if not exists buzzes (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  question_id uuid not null,
  player_id uuid not null references players(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists scores (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  question_id uuid,
  round int,
  delta int not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists answers_q on answers(question_id);
create index if not exists buzzes_q on buzzes(question_id);
create index if not exists scores_g on scores(game_id);
create index if not exists questions_g on questions(game_id, round, idx);

alter table games enable row level security;
alter table players enable row level security;
alter table questions enable row level security;
alter table answers enable row level security;
alter table buzzes enable row level security;
alter table scores enable row level security;

-- games
drop policy if exists games_read on games;
create policy games_read on games for select using (true);
drop policy if exists games_write on games;
create policy games_write on games for all to authenticated using (true) with check (true);

-- players
drop policy if exists players_read on players;
create policy players_read on players for select using (true);
drop policy if exists players_write on players;
create policy players_write on players for all to authenticated using (true) with check (true);

-- questions: quizmaster only
drop policy if exists questions_host on questions;
create policy questions_host on questions for all to authenticated using (true) with check (true);

-- answers: anyone may send one while that question is open; only the quizmaster reads them
drop policy if exists answers_send on answers;
create policy answers_send on answers for insert to anon, authenticated with check (
  exists (select 1 from games g
          where g.id = answers.game_id
            and g.phase = 'open'
            and g.current->>'id' = answers.question_id::text
            and g.current->>'type' in ('choice', 'text'))
  and exists (select 1 from players p where p.id = answers.player_id and p.game_id = answers.game_id)
);
drop policy if exists answers_host on answers;
create policy answers_host on answers for all to authenticated using (true) with check (true);

-- buzzes: anyone may buzz while a buzzer question is open; everyone may see the buzz order
drop policy if exists buzzes_send on buzzes;
create policy buzzes_send on buzzes for insert to anon, authenticated with check (
  exists (select 1 from games g
          where g.id = buzzes.game_id
            and g.phase = 'open'
            and g.current->>'id' = buzzes.question_id::text
            and g.current->>'type' = 'buzzer')
  and exists (select 1 from players p where p.id = buzzes.player_id and p.game_id = buzzes.game_id)
);
drop policy if exists buzzes_read on buzzes;
create policy buzzes_read on buzzes for select using (true);
drop policy if exists buzzes_host on buzzes;
create policy buzzes_host on buzzes for all to authenticated using (true) with check (true);

-- scores: everyone reads, quizmaster writes
drop policy if exists scores_read on scores;
create policy scores_read on scores for select using (true);
drop policy if exists scores_host on scores;
create policy scores_host on scores for all to authenticated using (true) with check (true);

-- Table permissions (newer Supabase projects don't grant these automatically).
-- The row rules above still decide exactly which rows each side can touch.
grant usage on schema public to anon, authenticated;
grant select on games, players, buzzes, scores to anon;
grant insert on answers, buzzes to anon;
grant select, insert, update, delete on games, players, questions, answers, buzzes, scores to authenticated;

create unique index if not exists players_sound_unique on players(game_id, sound) where sound is not null;

-- Phones may change only their nickname, icon and buzzer sound
grant update (sound, nickname, avatar) on players to anon;
drop policy if exists players_pick_sound on players;
create policy players_pick_sound on players for update to anon using (true) with check (true);

-- Live updates
do $$
declare t text;
begin
  foreach t in array array['games','players','answers','buzzes','scores','questions'] loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Storage for player photos, picture-round images and music clips (public to read, quizmaster uploads)
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do nothing;
drop policy if exists media_read on storage.objects;
create policy media_read on storage.objects for select using (bucket_id = 'media');
drop policy if exists media_write on storage.objects;
create policy media_write on storage.objects for all to authenticated
  using (bucket_id = 'media') with check (bucket_id = 'media');
