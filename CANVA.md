# Canva i Kontor (tillegg)

«Åpne i Canva» på et arrangement sender påmeldingslista til Canva som et nytt design der tekst, bokser og QR-koder kan endres.
Lista lages som en PowerPoint-fil (A4 stående, `js/canva.js`) og importeres med Canva Connect (design import).
Hver person kobler sin egen Canva-konto én gang («Koble til Canva»), og designet havner i den personens Canva.
Uten koblingen kan fila lastes ned («Last ned for Canva (.pptx)») og importeres i Canva for hånd: **Opprett design › Importer fil**.

Ingen persondata sendes til Canva: bare arket for arrangementet (tittel, tid, sted, informasjon, tomme bokser).

## Oppsett (én gang)
1. **Canva-kontoen** må ha tofaktorinnlogging (MFA) slått på.
2. Gå til Canva Developer Portal › **Your integrations** › **Create an integration**.
   - Velg **Public**. Den kan brukes av deres eget Canva-team mens den står som utkast (Draft) og trenger ikke godkjenning av Canva. «Private» krever Canva Enterprise.
   - Navn: `Kontor`.
3. Under **Configuration**: noter **Client ID** og lag en **Client secret** (vises bare én gang).
4. Under **Scopes**: kryss av **design:content – Write**.
5. Under **Authentication** › **Redirect URLs**: legg inn
   `https://kwivrfxmjyeuuaewsmpw.supabase.co/functions/v1/Canva/cb`
6. Supabase › Edge Functions › Secrets: `CANVA_CLIENT_ID` og `CANVA_CLIENT_SECRET` (legges inn av Håkon, aldri i chatten).
7. Migrasjon `028_canva.sql` (tabellen `canva_tokens`, bare serverfunksjonen leser den).
8. Edge Function `Canva` (koden i `supabase/functions/canva/`), med **Verify JWT av** (Canva sender brukeren tilbake uten innlogging; funksjonen sjekker selv).

Personer som skal bruke koblingen, må være med i det samme Canva-teamet som eier integrasjonen, så lenge den står som utkast.

## Fjerne
Kjør `028_canva_fjern.sql`, slett funksjonen `Canva` og hemmelighetene, fjern knappen merket `CANVA` i `js/events.js` og `sheetParts`, filene `js/canva.js` og `CANVA.md`, og CSS-en merket CANVA i `css/events.css`.
