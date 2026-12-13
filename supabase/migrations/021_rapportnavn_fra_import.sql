-- =====================================================================
-- Kontor – gamle rapporter beholder avdelingsnavnet fra PDF-en
--
-- Før: når en tekst ble lagt inn i en månedsrapport, fikk den alltid avdelingens navn i dag.
-- Importerer du en gammel rapport etter at «Kjøkken og drift» er delt opp og har fått nytt navn
-- («Kjøkken»), ville den gamle måneden fått det nye navnet.
-- Nå: sender importen med navnet slik det sto i PDF-en, blir det stående. Ellers er alt som før:
-- navnet følger avdelingen i inneværende måned til rapporten er ferdig, og er låst etterpå.
--
-- Kjøres én gang i Supabase › SQL Editor › Run. Krever 017.
-- =====================================================================

create or replace function public.report_sections_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- navn sendt med (import av gammel rapport) blir stående; ellers dagens navn
    if nullif(btrim(coalesce(new.dept_name, '')), '') is null then
      select name into new.dept_name from departments where id = new.department_id;
    end if;
  elsif nullif(btrim(coalesce(new.dept_name, '')), '') is null then
    select name into new.dept_name from departments where id = new.department_id;
  elsif new.dept_name is not distinct from old.dept_name
        and not coalesce(old.done, false) and new.month >= to_char(current_date, 'YYYY-MM') then
    -- inneværende måned før den er ferdig: navnet følger avdelingen (som før)
    select name into new.dept_name from departments where id = new.department_id;
  end if;
  return new;
end $$;
