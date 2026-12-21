-- Player settings on phones: run once in Supabase (SQL Editor > New query > Run).
-- Phones may change only their nickname, icon and buzzer sound. Real name and photo stay with the quizmaster.
alter table players add column if not exists sound text;
create unique index if not exists players_sound_unique on players(game_id, sound) where sound is not null;
grant update (sound, nickname, avatar) on players to anon;
drop policy if exists players_pick_sound on players;
create policy players_pick_sound on players for update to anon using (true) with check (true);
