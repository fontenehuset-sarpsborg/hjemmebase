-- Fjerner Canva-tillegget (028). Slett også Edge Function «Canva» og hemmelighetene CANVA_CLIENT_ID/CANVA_CLIENT_SECRET.
drop table if exists public.canva_tokens;
