-- 030: Alle i huset kan sette ting på tavla, også midlertidige medlemmer (UX-gjennomgang 19.12).
-- Flytte og ta av lapper er fortsatt bare for ansatte (is_staff), og midlertidige medlemmer kan fortsatt ikke slette noe.
drop policy if exists "skriv tavla" on public.board_pins;
create policy "skriv tavla" on public.board_pins for insert
  with check (public.is_member(house_id) and coalesce(created_by, auth.uid()) = auth.uid());
