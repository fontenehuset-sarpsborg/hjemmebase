-- =====================================================================
-- Kontor – Tavla som egen side (js/tavla.js). Utvider board_pins fra 018.
--   category: hvor lappen står på tavla: beskjed | husplan | besok (besøk og bursdager) | avd (en avdeling)
--   note:     mer informasjon under tittelen
--   by_name:  navnet til den som satte den på tavla (created_by finnes fra før)
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 018.
-- =====================================================================
alter table public.board_pins add column if not exists category text;
alter table public.board_pins add column if not exists note text;
alter table public.board_pins add column if not exists by_name text;
alter table public.board_pins drop constraint if exists board_pins_category_check;
alter table public.board_pins add constraint board_pins_category_check
  check (category is null or category in ('beskjed', 'husplan', 'besok', 'avd'));
alter table public.board_pins drop constraint if exists board_pins_note_check;
alter table public.board_pins add constraint board_pins_note_check check (note is null or length(note) <= 2000);
