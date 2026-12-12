# Calendar – setup and removal

*English translation of `KALENDER.md`. If the two ever differ, the Norwegian file is the one that is kept up to date.*

The calendar is an **add-on**. It has its own tables, its own server function and its own files. It can be switched off or removed completely without changing anything else in Kontor.

**What it does:** every 15 minutes, Kontor fetches appointments from the Outlook calendars you choose, and changes nothing in them. After step 7, Kontor can also add appointments to one fixed calendar. The same appointment in several calendars is shown once. Appointments with no other invitees are shown as a *notice* rather than a meeting, and the type can be corrected in Kontor. In Kontor you can also add notices, tours, trial days and birthdays, and view a day plan that can be shown on a screen in the house.

**Privacy:**
- Appointments marked "Private" in Outlook are stored only as "Busy" (Norwegian: «Opptatt»), with no title, text or attendees.
- Only the first 1,000 characters of an appointment's text are stored.
- Members' birthdays should only be added if the member has said yes.

Setup takes about 30 minutes. No keys or passwords go into the chat.

---

## 1. Register Kontor in Microsoft (Entra)
1. Go to **entra.microsoft.com** › **Applications** › **App registrations** › **New registration**.
   - Name: `Kontor kalender`
   - Supported account types: **Accounts in this organizational directory only** (single tenant)
   - Redirect URI: leave empty › **Register**
2. On the overview page, note down:
   - **Application (client) ID** – becomes `MS_CLIENT_ID`
   - **Directory (tenant) ID** – becomes `MS_TENANT_ID`
3. **Certificates & secrets** › **New client secret**
   - Description: `Kontor`, expires: **24 months**
   - Copy the **Value** (not the "Secret ID"). It is shown only once. It becomes `MS_CLIENT_SECRET`.
   - Put a reminder in your calendar to create a new one before it expires.

## 2. Give access to the calendars – choose one of two ways

### A. Strict (recommended): Kontor can only read the calendars of one group
Requires PowerShell once, but then Kontor can never see other mailboxes.

1. The group must be a **mail-enabled security group** – not a Team, not a Microsoft 365 group, and not a plain security group. The easiest way is to create it in PowerShell in step 3 below. If you would rather click:
   **admin.exchange.microsoft.com** › **Recipients** › **Groups** › **Add a group** › **Mail-enabled security**.
   - Name: `Kontor kalender`, email: `kontor-kalender@fontenehusetsarpsborg.no`
   - Members: the people whose calendars should come into Kontor (e.g. the general manager and a shared mailbox)
2. **entra.microsoft.com** › **Enterprise applications** › `Kontor kalender` › note the **Application ID** and **Object ID**.
   Use the IDs from **Enterprise applications**, not from App registrations. The Object ID is different in the two places.
3. Open PowerShell as administrator and run (replace `<...>`):
   ```powershell
   Install-Module ExchangeOnlineManagement -Scope CurrentUser   # first time only
   Connect-ExchangeOnline
   # Create the group (skip if you created it in the Exchange admin center). Replace the emails with the people to include:
   New-DistributionGroup -Name "Kontor kalender" -Alias "kontor-kalender" -Type Security -PrimarySmtpAddress "kontor-kalender@fontenehusetsarpsborg.no" -Members "person1@fontenehusetsarpsborg.no","person2@fontenehusetsarpsborg.no"
   New-ServicePrincipal -AppId <Application-ID> -ObjectId <Object-ID> -DisplayName "Kontor kalender"
   $g = Get-DistributionGroup "kontor-kalender@fontenehusetsarpsborg.no"
   New-ManagementScope -Name "Kontor kalender" -RecipientRestrictionFilter "MemberOfGroup -eq '$($g.DistinguishedName)'"
   New-ManagementRoleAssignment -App <Application-ID> -Role "Application Calendars.Read" -CustomResourceScope "Kontor kalender"
   ```
4. Check (it can take up to an hour before it takes effect):
   ```powershell
   Test-ServicePrincipalAuthorization -Identity <Application-ID> -Resource <an email in the group>
   ```
   **With option A, do NOT add "Calendars.Read" under API permissions in Entra.** That would give the app access to all mailboxes, and the restriction would not work.

Later, you add new people to the `Kontor kalender` group and then add them in Kontor.

### B. Simple: Kontor is allowed to read all calendars in the organization
Quicker, but the app *can* then read every calendar. Kontor still only fetches the ones you add under Setup.
1. The app registration › **API permissions** › **Add a permission** › **Microsoft Graph** › **Application permissions** › `Calendars.Read` › **Add permissions**
2. Click **Grant admin consent for Fontenehuset Sarpsborg**

## 3. Put the keys into Supabase
Supabase › **Edge Functions** › **Secrets** › add:

| Name | Value |
|---|---|
| `MS_TENANT_ID` | Directory (tenant) ID |
| `MS_CLIENT_ID` | Application (client) ID |
| `MS_CLIENT_SECRET` | the value from step 1.3 |

## 4. Add the function
Supabase › **Edge Functions** › **Deploy a new function** › **Via Editor**
- Name: `Kalender` (with a capital K)
- Paste in the entire contents of `supabase/functions/kalender/index.ts` › **Deploy function**
- Open the function › **Details**, switch **off** "Verify JWT" / "Enforce JWT verification" and save. The function checks for itself that the caller is an admin or the scheduled job.

## 5. Run the SQL
Supabase › **SQL Editor** › paste in `supabase/migrations/011_kalender.sql` › **Run**.
It creates the tables and sets up fetching every 15 minutes.

## 6. In Kontor
1. **Kalender** › **Oppsett** (Setup) › **Test koblingen** (Test the connection).
2. Add the email addresses of the calendars to include › **Test** on each › **Hent nå** (Fetch now).
3. Look over the week. Correct the type on anything that is wrong. Kontor remembers your choice at the next fetch.
4. When it looks good: tick **Vis Kalender i menyen for alle i huset** (Show Calendar in the menu for everyone in the house). Until then, only admins see it.

**Board view:** Kalender › Dagsplan › **Tavlevisning** gives a full-screen view for a screen in the house. It refreshes itself every 5 minutes.

## 7. Adding to Outlook from Kontor (optional)
Appointments added in Kontor can also go into one fixed Outlook calendar, e.g. `kontor@fontenehusetsarpsborg.no`. Kontor writes **only** to that calendar. Reading the other calendars is unchanged.

1. PowerShell (as in step 2A: run `Import-Module ExchangeOnlineManagement` and `Connect-ExchangeOnline` first):
   ```powershell
   New-ManagementScope -Name "Kontor kalender skriv" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'kontor@fontenehusetsarpsborg.no'"
   New-ManagementRoleAssignment -App <Application-ID> -Role "Application Calendars.ReadWrite" -CustomResourceScope "Kontor kalender skriv"
   ```
   Check: `Test-ServicePrincipalAuthorization -Identity <Application-ID> -Resource kontor@fontenehusetsarpsborg.no` should show **Application Calendars.ReadWrite … True**. For any other email, ReadWrite should show **False**.
2. Supabase › SQL Editor › run `supabase/migrations/012_kalender_skriv.sql`.
3. Supabase › Edge Functions › `Kalender` › paste in the new `supabase/functions/kalender/index.ts` › **Deploy**.
4. Kontor › Kalender › Oppsett (Setup): add `kontor@` if it isn't there, tick **Fast** (Fixed) on it, and click **Test skriving** (Test writing).

When you add something in Kontor, "Legg også i Outlook-kalenderen" (Also add to the Outlook calendar) is ticked (not for birthdays). You can invite staff, and they get a normal Outlook invitation. If you change it in Kontor, Outlook is updated. If you delete it in Kontor, it is deleted in Outlook, and the invitees are told it is cancelled.

## 8. Visitors, attendance and meetings (013)
1. Supabase › SQL Editor › run `supabase/migrations/013_kalender_besok.sql`.
   - It creates visitor cards (name with initials, phone and consent) and attendance ("Kom" / "Møtte ikke").
   - It links meetings from Kontor to the calendar.
   - It deletes visitor cards automatically after 90 days without activity.
2. Supabase › Edge Functions › `Kalender` › paste in the new `index.ts` › **Deploy**. It now recognises "1. prøvedag" and "2. prøvedag" in Outlook.
3. Meetings saved in Kontor are added automatically to the fixed calendar, with place and invitees. This can be switched off under Kalender › Oppsett.

## 9. The path to membership and the check-in list (014)
1. Supabase › SQL Editor › run `supabase/migrations/014_kalender_reise.sql`.
   - It creates anonymous statistics: only dates and outcomes, no names or phone numbers.
   - It adds a host for each visit.
2. **Chrome extension 2.3.0** (the `extension/` folder): reload it in `chrome://extensions`. "Mer › Skriv ut innsjekkliste" then opens WinOrg and creates the list by itself.
   - The first time, you have to go to Medlemmer in WinOrg yourself. The extension remembers the address after that.

## 10. Live from Outlook (015)
1. Supabase › SQL Editor › run `supabase/migrations/015_kalender_live.sql`.
2. Paste the new `index.ts` into the `Kalender` function and click **Deploy**. "Verify JWT" stays off, because Microsoft calls the function without signing in. Notifications are checked with a secret code per calendar.
3. Kalender › Oppsett › **Hent nå** (Fetch now). Each calendar should then show **● Live**.

Microsoft reports changes straight away, and open Kontor pages (the board too) update within seconds. The subscriptions are renewed automatically by the scheduled fetch. It costs nothing extra.

---

## Switching off or removing the calendar

**Just hide it:** Kalender › Oppsett › untick "Vis Kalender i menyen for alle". Then only admins see it.

**Remove everything** (anything added in the Kontor calendar is deleted):
1. Supabase › SQL Editor › run `supabase/migrations/011_kalender_fjern.sql`.
2. Supabase › Edge Functions › delete `Kalender`, and delete the three `MS_...` keys under Secrets.
3. Microsoft:
   - Delete the `Kontor kalender` app registration in Entra.
   - If you used option A, also run:
     ```powershell
     Get-ManagementRoleAssignment -RoleAssignee <Application-ID> | Remove-ManagementRoleAssignment
     Remove-ManagementScope "Kontor kalender"
     Remove-ManagementScope "Kontor kalender skriv"   # if you did step 7
     Remove-ServicePrincipal <Application-ID>
     ```
4. In the code (ask Claude, or do it yourself):
   - delete `js/calendar.js` and `css/calendar.css`
   - remove the lines marked `KALENDER` in `js/app.js` (4 lines)
   - remove `export const client` in `js/api.js` if nothing else uses it

The rest of Kontor – meetings, tasks, reports and purchasing – uses nothing from the calendar.
