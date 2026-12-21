-- Buzzer sounds: run this once in Supabase (SQL Editor > New query > Run).
-- Each player can pick one sound; no two players in a quiz can have the same one.
alter table players add column if not exists sound text;
create unique index if not exists players_sound_unique on players(game_id, sound) where sound is not null;

-- Phones may change ONLY the sound column of a player, nothing else
grant update (sound) on players to anon;
drop policy if exists players_pick_sound on players;
create policy players_pick_sound on players for update to anon using (true) with check (true);
