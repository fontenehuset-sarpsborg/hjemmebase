// Kontor – SoMe-statistikk (Supabase Edge Function «Some»). Tillegg som kan fjernes helt, se SOME.md.
//
// Henter offentlige tall for husets egne kanaler (følgere, visninger, siste innlegg) og lagrer dem i
// some_stats (siste tall) og some_daily (ett tall per dag). Kanalene ligger i innstillingene:
// meet_settings.data.depts[<avdeling>].some = [{ id, name, url, platform? }].
//
// Plattformer (egne «hentere» i FETCHERS):
//   YouTube   – Data API v3 med API-nøkkel (YOUTUBE_API_KEY)
//   Facebook  – Graph API med sidetoken som ikke utløper (META_PAGE_TOKEN)
//   Instagram – samme token, kontoen som er koblet til Facebook-siden
//   TikTok    – innlogging (TIKTOK_CLIENT_KEY/SECRET), token i some_tokens (024)
//   LinkedIn  – innlogging (LINKEDIN_CLIENT_ID/SECRET), krever Community Management API
//   Spotify   – Web API med appnøkler (SPOTIFY_CLIENT_ID/SECRET): podkastens navn, antall episoder og siste episoder (Spotify deler ikke følgere)
//   Snapchat  – ingen åpen statistikk; registreres for hånd
//
// Kalles på to måter:
//   * fra Kontor av ansatte/medlemmer i huset – body { action: 'sync', house_id } (høyst hvert 5. minutt)
//                                             – body { action: 'test', house_id, url } (prøv én lenke, lagrer ikke)
//   * fra den faste tidsplanen (pg_cron, hver time) med x-cron-token – body { action: 'sync', auto: true }
//
// Hemmeligheter (Edge Functions › Secrets): se lista over. Ingen er påkrevd; plattformer uten nøkkel hoppes over.
//   * fra Kontor av admin – body { action: 'connect' | 'disconnect', house_id, platform } (TikTok/LinkedIn)
//   * fra TikTok/LinkedIn etter innlogging – GET …/Some/cb/<plattform>?code=…&state=…
// SUPABASE_URL, SUPABASE_ANON_KEY og SUPABASE_SERVICE_ROLE_KEY legges inn av Supabase selv.
// Legges ut med «Verify JWT» AV: funksjonen sjekker selv hvem som spør (x-cron-token, innlogget bruker eller signert state).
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

type DB = typeof admin;
export type Ctx = { houseId: string; known: string | null; db: DB; cache: Map<string, unknown> };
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
  if (/spotify\.com|spotify:show:/.test(u)) return 'spotify';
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

// ---------- Meta: Facebook-siden og Instagram-kontoen som er koblet til den ----------
// META_PAGE_TOKEN er et sidetilgangstoken (Page access token) som ikke utløper, se SOME.md.
const META_TOKEN = () => Deno.env.get('META_PAGE_TOKEN') || '';
const GRAPH = 'https://graph.facebook.com/v21.0';
async function graph(path: string, params: Record<string, string> = {}) {
  const t = META_TOKEN();
  if (!t) throw new Error('Facebook og Instagram er ikke koblet til ennå (META_PAGE_TOKEN mangler under Secrets).');
  const r = await fetcher(`${GRAPH}/${path}?${new URLSearchParams({ ...params, access_token: t })}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = j.error?.code;
    if (code === 190) throw new Error('Tilgangen til Facebook er utløpt eller trukket tilbake – lag et nytt sidetoken (SOME.md)');
    if (code === 10 || code === 200) throw new Error('Mangler tillatelse hos Meta (se tillatelsene i SOME.md)');
    if (code === 4 || code === 17 || code === 32) throw new Error('For mange kall til Meta – prøver igjen senere');
    throw new Error(`Meta svarte ${r.status}: ${j.error?.message || ''}`.slice(0, 300));
  }
  return j;
}
type MetaPage = { id: string; name: string; followers_count?: number; fan_count?: number; instagram_business_account?: { id: string; username?: string; followers_count?: number; media_count?: number } };
async function metaPage(cache: Map<string, unknown>): Promise<MetaPage> {
  if (!cache.has('meta')) cache.set('meta', graph('me', { fields: 'id,name,followers_count,fan_count,instagram_business_account{id,username,followers_count,media_count}' }));
  return await (cache.get('meta') as Promise<MetaPage>);
}
export async function facebook(_c: Channel, x: Ctx): Promise<Stats> {
  const pg = await metaPage(x.cache);
  const posts = await graph(`${pg.id}/posts`, { fields: 'created_time,message,permalink_url,reactions.summary(total_count).limit(0)', limit: '5' }).catch(() => ({ data: [] }));
  const latest = (posts.data || []).map((p: { created_time: string; message?: string; permalink_url: string; reactions?: { summary?: { total_count?: number } } }) => ({
    title: firstLine(p.message) || 'Innlegg', at: new Date(p.created_time).toISOString(), views: null, likes: p.reactions?.summary?.total_count ?? null, url: p.permalink_url,
  }));
  return { platform: 'facebook', ext_id: pg.id, title: pg.name, followers: pg.followers_count ?? pg.fan_count ?? null, views: null, posts: null, last_post: latest[0]?.at || null, latest };
}
export async function instagram(_c: Channel, x: Ctx): Promise<Stats> {
  const pg = await metaPage(x.cache);
  const ig = pg.instagram_business_account;
  if (!ig) throw new Error('Instagram-kontoen er ikke koblet til Facebook-siden (må være en bedrifts- eller skaperkonto)');
  const media = await graph(`${ig.id}/media`, { fields: 'caption,timestamp,permalink,like_count', limit: '5' }).catch(() => ({ data: [] }));
  const latest = (media.data || []).map((m: { caption?: string; timestamp: string; permalink: string; like_count?: number }) => ({
    title: firstLine(m.caption) || 'Innlegg', at: new Date(m.timestamp).toISOString(), views: null, likes: m.like_count ?? null, url: m.permalink,
  }));
  return { platform: 'instagram', ext_id: ig.id, title: ig.username ? '@' + ig.username : null, followers: ig.followers_count ?? null, views: null, posts: ig.media_count ?? null, last_post: latest[0]?.at || null, latest };
}
const firstLine = (t?: string) => (t || '').split('\n')[0].trim().slice(0, 90);

// ---------- Tilkobling med innlogging (TikTok og LinkedIn) ----------
// Admin trykker «Koble til» i Kontor › logger inn hos plattformen › hit kommer koden (…/Some/cb/<plattform>).
// Nøklene lagres i some_tokens, som bare serverfunksjonen kan lese (024).
const APP_URL = 'https://kontor.fontenehusetsarpsborg.no/';
const FN_URL = `${SB_URL}/functions/v1/Some`;
type Tok = { access_token: string; refresh_token?: string; expires_at: number; refresh_expires_at?: number; extra?: Record<string, string> };
const OAUTH: Record<string, { id: string; secret: string; auth: string; token: string; scope: string; idKey: string }> = {
  tiktok: { id: 'TIKTOK_CLIENT_KEY', secret: 'TIKTOK_CLIENT_SECRET', auth: 'https://www.tiktok.com/v2/auth/authorize/', token: 'https://open.tiktokapis.com/v2/oauth/token/', scope: 'user.info.basic,user.info.stats,video.list', idKey: 'client_key' },
  linkedin: { id: 'LINKEDIN_CLIENT_ID', secret: 'LINKEDIN_CLIENT_SECRET', auth: 'https://www.linkedin.com/oauth/v2/authorization', token: 'https://www.linkedin.com/oauth/v2/accessToken', scope: 'r_organization_social rw_organization_admin', idKey: 'client_id' },
};
export const configured = (p: string) => !!(OAUTH[p] && Deno.env.get(OAUTH[p].id) && Deno.env.get(OAUTH[p].secret));

async function hmac(msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(SERVICE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
  return btoa(String.fromCharCode(...sig)).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' } as Record<string, string>)[c]);
}
/** state = hus.plattform.tid.signatur – så ingen kan koble en konto til feil hus */
export async function makeState(houseId: string, p: string) { const m = `${houseId}.${p}.${Date.now()}`; return `${m}.${await hmac(m)}`; }
export async function readState(state: string) {
  const parts = (state || '').split('.'); if (parts.length !== 4) return null;
  const [h, p, t, sig] = parts;
  if (sig !== await hmac(`${h}.${p}.${t}`) || Date.now() - Number(t) > 15 * 60e3) return null;
  return { houseId: h, platform: p };
}
export async function connectUrl(houseId: string, p: string) {
  const o = OAUTH[p]; if (!configured(p)) throw new Error('Plattformen er ikke satt opp ennå (nøklene mangler under Secrets, se SOME.md)');
  const q = new URLSearchParams({ [o.idKey]: Deno.env.get(o.id)!, response_type: 'code', scope: o.scope, redirect_uri: `${FN_URL}/cb/${p}`, state: await makeState(houseId, p) });
  return `${o.auth}?${q}`;
}
async function tokenCall(p: string, params: Record<string, string>): Promise<Tok> {
  const o = OAUTH[p];
  const r = await fetcher(o.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ [o.idKey]: Deno.env.get(o.id)!, client_secret: Deno.env.get(o.secret)!, ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Innlogging hos ${p === 'tiktok' ? 'TikTok' : 'LinkedIn'} feilet: ${j.error_description || j.error || r.status}`.slice(0, 200));
  const now = Date.now();
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: now + (j.expires_in || 3600) * 1000,
    refresh_expires_at: j.refresh_expires_in || j.refresh_token_expires_in ? now + (j.refresh_expires_in || j.refresh_token_expires_in) * 1000 : undefined };
}
export async function finishConnect(p: string, code: string, houseId: string, db: DB = admin) {
  const tok = await tokenCall(p, { code, grant_type: 'authorization_code', redirect_uri: `${FN_URL}/cb/${p}` });
  await db.from('some_tokens').upsert({ house_id: houseId, platform: p, data: tok, updated_at: new Date().toISOString() });
}
/** Gyldig tilgang – fornyes med refresh_token når den er i ferd med å gå ut */
async function accessFor(p: string, x: Ctx): Promise<string> {
  const r = await x.db.from('some_tokens').select('data').eq('house_id', x.houseId).eq('platform', p).maybeSingle();
  let tok = r.data?.data as Tok | undefined;
  if (!tok) throw new Error(`Ikke koblet til ${p === 'tiktok' ? 'TikTok' : 'LinkedIn'} ennå – admin trykker «Koble til» på kortet`);
  if (tok.expires_at < Date.now() + 5 * 60e3) {
    if (!tok.refresh_token) throw new Error('Tilgangen er utløpt – admin må trykke «Koble til» på nytt');
    tok = { ...tok, ...(await tokenCall(p, { grant_type: 'refresh_token', refresh_token: tok.refresh_token })) };
    await x.db.from('some_tokens').upsert({ house_id: x.houseId, platform: p, data: tok, updated_at: new Date().toISOString() });
  }
  return tok.access_token;
}

// ---------- TikTok ----------
export async function tiktok(_c: Channel, x: Ctx): Promise<Stats> {
  const t = await accessFor('tiktok', x);
  const h = { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' };
  const u = await (await fetcher('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,follower_count,likes_count,video_count', { headers: h })).json().catch(() => ({}));
  if (u.error && u.error.code && u.error.code !== 'ok') throw new Error(`TikTok svarte: ${u.error.message || u.error.code}`.slice(0, 200));
  const info = u.data?.user || {};
  const v = await (await fetcher('https://open.tiktokapis.com/v2/video/list/?fields=id,title,create_time,view_count,like_count,share_url', { method: 'POST', headers: h, body: JSON.stringify({ max_count: 5 }) })).json().catch(() => ({}));
  const latest = (v.data?.videos || []).map((m: { title?: string; create_time: number; view_count?: number; like_count?: number; share_url: string }) => ({
    title: firstLine(m.title) || 'Video', at: new Date(m.create_time * 1000).toISOString(), views: m.view_count ?? null, likes: m.like_count ?? null, url: m.share_url,
  })).sort((a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at));
  return { platform: 'tiktok', ext_id: info.open_id || null, title: info.username ? '@' + info.username : info.display_name || null,
    followers: info.follower_count ?? null, views: null, posts: info.video_count ?? null, last_post: latest[0]?.at || null, latest };
}

// ---------- LinkedIn (bedriftsside) ----------
const LI_HEAD = (t: string) => ({ Authorization: `Bearer ${t}`, 'LinkedIn-Version': '202411', 'X-Restli-Protocol-Version': '2.0.0' });
async function li(t: string, path: string) {
  const r = await fetcher(`https://api.linkedin.com/rest/${path}`, { headers: LI_HEAD(t) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 403 ? 'LinkedIn: mangler tillatelse (Community Management API må være godkjent, se SOME.md)' : `LinkedIn svarte ${r.status}: ${j.message || ''}`.slice(0, 200));
  return j;
}
export async function linkedin(c: Channel, x: Ctx): Promise<Stats> {
  const t = await accessFor('linkedin', x);
  let org = x.known || '';
  if (!org) {
    const acl = await li(t, 'organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED');
    const orgs: string[] = (acl.elements || []).map((e: { organization: string }) => e.organization);
    const slug = ((c.url || '').match(/company\/([^/?#]+)/) || [])[1];
    org = orgs[0] || '';
    if (orgs.length > 1 && slug) for (const o of orgs) { const d = await li(t, `organizations/${o.split(':').pop()}`).catch(() => ({})); if (d.vanityName === slug) { org = o; break; } }
    if (!org) throw new Error('Brukeren som koblet til er ikke administrator for en LinkedIn-side');
  }
  const urn = encodeURIComponent(org);
  const [size, info, posts] = await Promise.all([
    li(t, `networkSizes/${urn}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`),
    li(t, `organizations/${org.split(':').pop()}`).catch(() => ({})),
    li(t, `posts?author=${urn}&q=author&count=5&sortBy=LAST_MODIFIED`).catch(() => ({ elements: [] })),
  ]);
  const latest = (posts.elements || []).map((p: { id: string; commentary?: string; publishedAt?: number; createdAt?: number }) => ({
    title: firstLine(p.commentary) || 'Innlegg', at: new Date(p.publishedAt || p.createdAt || 0).toISOString(), views: null, likes: null, url: `https://www.linkedin.com/feed/update/${p.id}/`,
  })).sort((a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at));
  return { platform: 'linkedin', ext_id: org, title: (info as { localizedName?: string }).localizedName || null, followers: size.firstDegreeSize ?? null, views: null, posts: null, last_post: latest[0]?.at || null, latest };
}

// ---------- Spotify (podkast) ----------
// Appnøkler fra developer.spotify.com (Client credentials). Spotify gir ikke følgere eller lyttere i API-et,
// så kortet viser antall episoder og siste episode; følgere kan skrives inn for hånd.
const SP_ID = () => Deno.env.get('SPOTIFY_CLIENT_ID') || '';
const SP_SECRET = () => Deno.env.get('SPOTIFY_CLIENT_SECRET') || '';
let spTok: { t: string; exp: number } | null = null;
async function spotifyToken() {
  if (!SP_ID() || !SP_SECRET()) throw new Error('Spotify er ikke koblet til ennå (SPOTIFY_CLIENT_ID/SECRET mangler under Secrets).');
  if (spTok && spTok.exp > Date.now() + 60e3) return spTok.t;
  const r = await fetcher('https://accounts.spotify.com/api/token', { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(`${SP_ID()}:${SP_SECRET()}`) },
    body: new URLSearchParams({ grant_type: 'client_credentials' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Spotify-nøklene virker ikke: ${j.error_description || j.error || r.status}`.slice(0, 200));
  spTok = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return spTok.t;
}
export function spotifyShowId(url: string) {
  const m = /show[/:]([A-Za-z0-9]{22})/.exec(url || '');
  if (!m) throw new Error('Bruk lenken til podkasten (open.spotify.com/show/…), ikke til en episode');
  return m[1];
}
export async function spotify(c: Channel, x: Ctx): Promise<Stats> {
  const id = x.known || spotifyShowId(c.url || '');
  const t = await spotifyToken();
  const r = await fetcher(`https://api.spotify.com/v1/shows/${id}?market=NO`, { headers: { Authorization: `Bearer ${t}` } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('Fant ikke podkasten på Spotify');
  if (!r.ok) throw new Error(`Spotify svarte ${r.status}: ${j.error?.message || ''}`.slice(0, 200));
  const latest = (j.episodes?.items || []).filter(Boolean).map((e: { name: string; release_date: string; external_urls?: { spotify?: string } }) => ({
    title: e.name, at: new Date(e.release_date.length === 4 ? e.release_date + '-01-01' : e.release_date).toISOString(), views: null, likes: null, url: e.external_urls?.spotify || '',
  })).sort((a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at)).slice(0, 5);
  return { platform: 'spotify', ext_id: id, title: j.name || null, followers: null, views: null, posts: j.total_episodes ?? null, last_post: latest[0]?.at || null, latest };
}

/** Én henter per plattform. Plattformer uten henter (Snapchat) registreres for hånd i Kontor. */
export const FETCHERS: Record<string, (c: Channel, x: Ctx) => Promise<Stats>> = { youtube: (c, x) => youtube(c, x.known), facebook, instagram, tiktok, linkedin, spotify };
/** Plattformer som er satt opp på serveren (har nøkler) */
export const ready = (p: string) => p === 'youtube' ? !!YT_KEY : p === 'spotify' ? !!(SP_ID() && SP_SECRET()) : (p === 'facebook' || p === 'instagram') ? !!META_TOKEN() : configured(p);

// ---------- henting for et hus ----------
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
  const cache = new Map<string, unknown>();
  const res: Record<string, string> = {};
  for (const c of chans) {
    const p = platformOf(c);
    try {
      const st = await FETCHERS[p](c, { houseId, known: known.get(c.id) ?? null, db, cache });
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
  // Tilbake fra innlogging hos TikTok/LinkedIn: GET …/Some/cb/<plattform>?code=…&state=…
  const u = new URL(req.url);
  const cb = (u.pathname.match(/\/cb\/(\w+)\/?$/) || [])[1] || '';
  if (cb && req.method === 'GET') {
    const back = (msg: string) => new Response(null, { status: 302, headers: { Location: `${APP_URL}#/?some=${encodeURIComponent(msg)}` } });
    try {
      const st = await readState(u.searchParams.get('state') || '');
      if (!st || st.platform !== cb || !OAUTH[cb]) return back('feil-ugyldig');
      if (!u.searchParams.get('code')) return back('avbrutt');
      await finishConnect(cb, u.searchParams.get('code')!, st.houseId);
      await syncHouse(st.houseId).catch(() => null);
      return back('ok-' + cb);
    } catch (e) { console.error(e); return back('feil-' + cb); }
  }
  try {
    const body = await req.json().catch(() => ({}));
    const cron = req.headers.get('x-cron-token');
    if (cron) {
      const ok = await admin.rpc('some_cron_ok', { t: cron });
      if (ok.error || ok.data !== true) return json({ error: 'Ugyldig nøkkel' }, 401);
      if (!['youtube', 'facebook', 'tiktok', 'linkedin', 'spotify'].some(ready)) return json({ skipped: 'Ingen plattformer er koblet til' });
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

    if (body.action === 'status') {
      const t = await admin.from('some_tokens').select('platform, updated_at').eq('house_id', houseId);
      const conn = new Set((t.data || []).map((x: { platform: string }) => x.platform));
      return json({ platforms: Object.fromEntries(['youtube', 'facebook', 'instagram', 'tiktok', 'linkedin', 'spotify'].map((p) => [p, { ready: ready(p), login: !!OAUTH[p], connected: OAUTH[p] ? conn.has(p) : ready(p) }])) });
    }
    if (body.action === 'connect' || body.action === 'disconnect') {
      const isAdm = await user.rpc('is_house_admin', { h: houseId });
      if (isAdm.error || isAdm.data !== true) return json({ error: 'Bare admin kan koble til kontoer' }, 403);
      const p = String(body.platform || '');
      if (!OAUTH[p]) return json({ error: 'Ukjent plattform' }, 400);
      if (body.action === 'disconnect') { await admin.from('some_tokens').delete().eq('house_id', houseId).eq('platform', p); return json({ ok: true }); }
      return json({ url: await connectUrl(houseId, p) });
    }
    if (body.action === 'test') {
      const c = { id: 'test', url: String(body.url || '') };
      const f = FETCHERS[platformOf(c)];
      if (!f) return json({ ok: false, note: 'Denne plattformen hentes ikke automatisk ennå' });
      const st = await f(c, { houseId, known: null, db: admin, cache: new Map() });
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
