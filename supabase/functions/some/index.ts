// Kontor – SoMe-statistikk (Supabase Edge Function «Some»). Tillegg som kan fjernes helt, se SOME.md.
//
// Henter offentlige tall for husets egne kanaler (følgere, visninger, siste innlegg) og lagrer dem i
// some_stats (siste tall) og some_daily (ett tall per dag). Kanalene ligger i innstillingene:
// meet_settings.data.depts[<avdeling>].some = [{ id, name, url, platform? }].
//
// Plattformer: YouTube (Data API v3, bare en API-nøkkel). Flere kommer som egne «hentere» i FETCHERS.
//
// Kalles på to måter:
//   * fra Kontor av ansatte/medlemmer i huset – body { action: 'sync', house_id } (høyst hvert 5. minutt)
//                                             – body { action: 'test', house_id, url } (prøv én lenke, lagrer ikke)
//   * fra den faste tidsplanen (pg_cron, hver time) med x-cron-token – body { action: 'sync', auto: true }
//
// Hemmeligheter (Edge Functions › Secrets): YOUTUBE_API_KEY.
// SUPABASE_URL, SUPABASE_ANON_KEY og SUPABASE_SERVICE_ROLE_KEY legges inn av Supabase selv.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const YT_KEY = Deno.env.get('YOUTUBE_API_KEY') || '';
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export type Channel = { id: string; name?: string; url?: string; platform?: string };
export type Stats = {
  platform: string; ext_id: string | null; title: string | null;
  followers: number | null; views: number | null; posts: number | null; last_post: string | null;
  latest: { title: string; at: string; views: number | null; likes: number | null; url: string }[];
};

/** Hvilken plattform en lenke hører til */
export function platformOf(c: Channel): string {
  if (c.platform) return c.platform;
  const u = (c.url || '').toLowerCase();
  if (/youtube\.com|youtu\.be/.test(u)) return 'youtube';
  if (/instagram\.com/.test(u)) return 'instagram';
  if (/facebook\.com|fb\.com/.test(u)) return 'facebook';
  if (/tiktok\.com/.test(u)) return 'tiktok';
  if (/linkedin\.com/.test(u)) return 'linkedin';
  if (/snapchat\.com/.test(u)) return 'snapchat';
  return 'annen';
}

// ---------- YouTube ----------
let fetcher: typeof fetch = (...a) => fetch(...a);
export function setFetch(f: typeof fetch) { fetcher = f; }  // for testing

async function yt(path: string, params: Record<string, string>) {
  if (!YT_KEY && !params.key) throw new Error('YouTube er ikke koblet til ennå (YOUTUBE_API_KEY mangler under Secrets).');
  const q = new URLSearchParams({ key: params.key || YT_KEY, ...params });
  const r = await fetcher(`https://www.googleapis.com/youtube/v3/${path}?${q}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reason = j.error?.errors?.[0]?.reason || '';
    if (reason === 'keyInvalid' || r.status === 400 && /API key/i.test(j.error?.message || '')) throw new Error('YouTube-nøkkelen er ugyldig');
    if (reason === 'accessNotConfigured') throw new Error('YouTube Data API v3 er ikke slått på i Google Cloud-prosjektet');
    if (reason === 'quotaExceeded') throw new Error('Dagens kvote hos YouTube er brukt opp – prøver igjen i morgen');
    throw new Error(`YouTube svarte ${r.status}: ${j.error?.message || ''}`.slice(0, 300));
  }
  return j;
}

/** Finn kanal-id fra lenka: /channel/UC…, /@navn, /user/navn eller /c/navn */
export async function ytChannelId(url: string): Promise<string> {
  let u: URL;
  try { u = new URL(url); } catch { throw new Error('Lenken er ikke gyldig'); }
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'channel' && /^UC[\w-]{22}$/.test(parts[1] || '')) return parts[1];
  let j;
  if (parts[0]?.startsWith('@')) j = await yt('channels', { part: 'id', forHandle: parts[0] });
  else if (parts[0] === 'user' && parts[1]) j = await yt('channels', { part: 'id', forUsername: parts[1] });
  else if ((parts[0] === 'c' && parts[1]) || (parts[0] && !['watch', 'shorts', 'playlist'].includes(parts[0]))) {
    const name = parts[0] === 'c' ? parts[1] : parts[0];
    j = await yt('channels', { part: 'id', forHandle: '@' + name });
    if (!j.items?.length) j = await yt('channels', { part: 'id', forUsername: name });
  } else throw new Error('Bruk lenken til kanalen (youtube.com/@navn), ikke til en video');
  const id = j.items?.[0]?.id;
  if (!id) throw new Error('Fant ikke kanalen på YouTube');
  return id;
}

export async function youtube(c: Channel, known?: string | null): Promise<Stats> {
  const id = known || await ytChannelId(c.url || '');
  const ch = await yt('channels', { part: 'snippet,statistics,contentDetails', id });
  const it = ch.items?.[0];
  if (!it) throw new Error('Fant ikke kanalen på YouTube');
  const st = it.statistics || {};
  const num = (x: unknown) => (x == null || x === '' ? null : Number(x));
  const uploads = it.contentDetails?.relatedPlaylists?.uploads;
  let latest: Stats['latest'] = [];
  if (uploads) {
    const pl = await yt('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '5' }).catch(() => ({ items: [] }));
    const ids = (pl.items || []).map((x: { contentDetails: { videoId: string } }) => x.contentDetails.videoId).filter(Boolean);
    if (ids.length) {
      const vs = await yt('videos', { part: 'snippet,statistics', id: ids.join(',') });
      latest = (vs.items || []).map((v: { id: string; snippet: { title: string; publishedAt: string }; statistics: { viewCount?: string; likeCount?: string } }) => ({
        title: v.snippet.title, at: v.snippet.publishedAt, views: num(v.statistics?.viewCount), likes: num(v.statistics?.likeCount), url: `https://www.youtube.com/watch?v=${v.id}`,
      })).sort((a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at));
    }
  }
  return {
    platform: 'youtube', ext_id: id, title: it.snippet?.title || null,
    followers: st.hiddenSubscriberCount ? null : num(st.subscriberCount), views: num(st.viewCount), posts: num(st.videoCount),
    last_post: latest[0]?.at || null, latest,
  };
}

/** Én henter per plattform. Plattformer uten henter hoppes over (de registreres fortsatt for hånd i Kontor). */
export const FETCHERS: Record<string, (c: Channel, known?: string | null) => Promise<Stats>> = { youtube };

// ---------- henting for et hus ----------
type DB = typeof admin;
export function channelsOf(settings: Record<string, unknown>): Channel[] {
  const depts = (settings?.depts || {}) as Record<string, { some?: Channel[] }>;
  const out: Channel[] = [];
  for (const d of Object.values(depts)) for (const c of d?.some || []) if (c && c.id) out.push(c);
  return out;
}

export async function syncHouse(houseId: string, db: DB = admin) {
  const s = await db.from('meet_settings').select('data').eq('house_id', houseId).maybeSingle();
  const chans = channelsOf((s.data?.data || {}) as Record<string, unknown>).filter((c) => FETCHERS[platformOf(c)]);
  const old = await db.from('some_stats').select('channel_id, ext_id').eq('house_id', houseId);
  const known = new Map<string, string | null>((old.data || []).map((x: { channel_id: string; ext_id: string | null }) => [x.channel_id, x.ext_id] as [string, string | null]));
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
  const res: Record<string, string> = {};
  for (const c of chans) {
    const p = platformOf(c);
    try {
      const st = await FETCHERS[p](c, known.get(c.id));
      await db.from('some_stats').upsert({ house_id: houseId, channel_id: c.id, ...st, error: null, fetched_at: new Date().toISOString() });
      await db.from('some_daily').upsert({ house_id: houseId, channel_id: c.id, day, followers: st.followers, views: st.views, posts: st.posts });
      res[c.id] = 'ok';
    } catch (e) {
      const msg = (e as Error).message || 'Feil';
      await db.from('some_stats').upsert({ house_id: houseId, channel_id: c.id, platform: p, error: msg, fetched_at: new Date().toISOString() });
      res[c.id] = msg;
    }
  }
  // kanaler som er fjernet i Kontor tas bort fra statistikken også
  const live = new Set(chans.map((c) => c.id));
  const gone = (old.data || []).map((x: { channel_id: string }) => x.channel_id).filter((id: string) => !live.has(id));
  if (gone.length) { await db.from('some_stats').delete().eq('house_id', houseId).in('channel_id', gone); await db.from('some_daily').delete().eq('house_id', houseId).in('channel_id', gone); }
  return { ok: true, channels: chans.length, results: res };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const cron = req.headers.get('x-cron-token');
    if (cron) {
      const ok = await admin.rpc('some_cron_ok', { t: cron });
      if (ok.error || ok.data !== true) return json({ error: 'Ugyldig nøkkel' }, 401);
      if (!YT_KEY) return json({ skipped: 'Ingen plattformer er koblet til' });
      const hs = await admin.from('meet_settings').select('house_id');
      const results: Record<string, unknown> = {};
      for (const h of (hs.data || []).map((x: { house_id: string }) => x.house_id)) {
        try { results[h] = await syncHouse(h); } catch (e) { results[h] = { error: (e as Error).message }; }
      }
      return json({ ok: true, results });
    }

    const auth = req.headers.get('Authorization') || '';
    const houseId = String(body.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const isMem = await user.rpc('is_member', { h: houseId });
    if (isMem.error || isMem.data !== true) return json({ error: 'Ingen tilgang' }, 403);

    if (body.action === 'test') {
      const c = { id: 'test', url: String(body.url || '') };
      const f = FETCHERS[platformOf(c)];
      if (!f) return json({ ok: false, note: 'Denne plattformen hentes ikke automatisk ennå' });
      const st = await f(c);
      return json({ ok: true, note: `Fant «${st.title}»${st.followers != null ? ` med ${st.followers} abonnenter` : ''}` });
    }
    // Alle i huset kan be om oppdatering, men høyst hvert 5. minutt – med mindre en kanal er ny (ikke hentet før)
    const s = await admin.from('meet_settings').select('data').eq('house_id', houseId).maybeSingle();
    const want = channelsOf((s.data?.data || {}) as Record<string, unknown>).filter((c) => FETCHERS[platformOf(c)]).map((c) => c.id);
    const have = await admin.from('some_stats').select('channel_id, fetched_at').eq('house_id', houseId);
    const got = new Set((have.data || []).map((x: { channel_id: string }) => x.channel_id));
    const newest = Math.max(0, ...(have.data || []).map((x: { fetched_at: string }) => Date.parse(x.fetched_at)));
    if (want.every((id) => got.has(id)) && Date.now() - newest < 5 * 60e3) return json({ skipped: true });
    return json(await syncHouse(houseId));
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message || 'Noe gikk galt' }, 500);
  }
});
