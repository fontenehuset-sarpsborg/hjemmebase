// Kontor – pushvarsler til mobil og PC (Supabase Edge Function «Push», tillegg – se PUSH.md).
//
// Standard Web Push: Android (Chrome, Edge, Firefox), PC/Mac (Chrome, Edge, Firefox, Safari) og iPhone/iPad
// (iOS 16.4+, bare når Kontor er lagt på Hjem-skjermen).
//
// VAPID-nøkkelparet lages av funksjonen selv første gang og ligger i push_keys (bare serveren kan lese) –
// ingen nøkler i chat eller kode. Meldingene krypteres ende til ende til hver enhet (aes128gcm), så
// Apple/Google ser bare kryptert innhold.
//
// Handlinger (body.action, alltid med innlogget bruker og house_id):
//   key          → { publicKey }
//   subscribe    { sub: { endpoint, keys: { p256dh, auth } }, device } → lagrer enheten på brukeren
//   unsubscribe  { endpoint }       → fjerner enheten (bare egne)
//   status       { endpoint? }      → { devices, thisDevice }
//   test                            → sender «Varsler er på» til egne enheter
//   send         { names?, depts?, title, body, url, tag } → til andre i huset (aldri til den som sender)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { allowedEndpoint, generateVapid, sendPush, type VapidKeys } from './webpush.ts';

const SB_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const APP_URL = (Deno.env.get('APP_URL') || 'https://kontor.fontenehusetsarpsborg.no').replace(/\/$/, '') + '/';
const SUBJECT = APP_URL.replace(/\/$/, '');   // Apple krever https: eller mailto: her
const admin = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const clip = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

let cached: VapidKeys | null = null;
async function keys(): Promise<VapidKeys> {
  if (cached) return cached;
  let { data } = await admin.from('push_keys').select('public_key, private_jwk').eq('id', 1).maybeSingle();
  if (!data) {
    const k = await generateVapid();
    // to samtidige kall: den første vinner, den andre leser den
    await admin.from('push_keys').upsert({ id: 1, public_key: k.publicKey, private_jwk: k.privateJwk }, { onConflict: 'id', ignoreDuplicates: true });
    data = (await admin.from('push_keys').select('public_key, private_jwk').eq('id', 1).single()).data;
  }
  cached = { publicKey: data!.public_key, privateJwk: data!.private_jwk };
  return cached;
}

type Row = { id: string; endpoint: string; p256dh: string; auth: string };
/** Sender til alle enhetene; fjerner dem push-tjenesten sier er borte */
async function deliver(rows: Row[], data: unknown) {
  const k = await keys();
  let ok = 0; const gone: string[] = [];
  await Promise.all(rows.map(async (r) => {
    try {
      const st = await sendPush(r, data, k, SUBJECT);
      if (st >= 200 && st < 300) ok++;
      else if (st === 404 || st === 410) gone.push(r.id);
      else console.warn('push', new URL(r.endpoint).hostname, st);
    } catch (e) { console.warn('push feil', (e as Error).message); }
  }));
  if (gone.length) await admin.from('push_subs').delete().in('id', gone);
  return { sent: ok, removed: gone.length };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    const auth = req.headers.get('Authorization') || '';
    const houseId = String(b.house_id || '');
    if (!auth || !houseId) return json({ error: 'Ikke logget inn' }, 401);
    const user = createClient(SB_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: ud } = await user.auth.getUser();
    const uid = ud && ud.user && ud.user.id;
    if (!uid) return json({ error: 'Ikke logget inn' }, 401);
    const mem = await user.rpc('is_member', { h: houseId });
    if (mem.error || mem.data !== true) return json({ error: 'Ingen tilgang' }, 403);

    switch (String(b.action || '')) {
      case 'key': return json({ publicKey: (await keys()).publicKey });

      case 'subscribe': {
        const s = b.sub || {}, endpoint = String(s.endpoint || ''), p256dh = String(s.keys?.p256dh || ''), a = String(s.keys?.auth || '');
        if (!allowedEndpoint(endpoint) || !/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,32}$/.test(a)) return json({ error: 'Ugyldig abonnement' }, 400);
        const { error } = await admin.from('push_subs').upsert({ endpoint, p256dh, auth: a, user_id: uid, house_id: houseId, device: clip(b.device, 60), updated_at: new Date().toISOString() }, { onConflict: 'endpoint' });
        if (error) throw error;
        return json({ ok: true });
      }

      case 'unsubscribe': {
        await admin.from('push_subs').delete().eq('user_id', uid).eq('endpoint', String(b.endpoint || ''));
        return json({ ok: true });
      }

      case 'status': {
        const { data } = await admin.from('push_subs').select('endpoint, device').eq('user_id', uid).eq('house_id', houseId);
        return json({ devices: (data || []).map((d) => d.device || 'Enhet'), thisDevice: !!(data || []).find((d) => d.endpoint === b.endpoint) });
      }

      case 'test': {
        const { data } = await admin.from('push_subs').select('id, endpoint, p256dh, auth').eq('user_id', uid).eq('house_id', houseId);
        if (!data || !data.length) return json({ sent: 0, removed: 0 });
        return json(await deliver(data, { title: 'Varsler er på', body: 'Slik ser et varsel fra Kontor ut.', url: '#/', tag: 'test' }));
      }

      case 'send': {
        // Personverntesten 20.12 (L2/L3): nettleseren sender bare hva som skjedde (oppgave/beskjed + id).
        // Mottakere og tekst hentes fra databasen, så ingen kan sende fritekst, og beskjedens innhold vises aldri på låseskjermen.
        const kind = String(b.kind || ''), id = String(b.id || '');
        if (!['task', 'beskjed'].includes(kind) || !id) return json({ error: 'Ukjent varsel' }, 400);
        const { data: row } = await admin.from('meet_items').select('data').eq('house_id', houseId).eq('kind', kind).eq('id', id).maybeSingle();
        const it = (row && row.data) || null;
        if (!it || it.done) return json({ sent: 0 });
        const allowNames = new Set((kind === 'task' ? (it.who || []) : []).map((x: unknown) => String(x).trim().toLowerCase()));
        const allowDepts = new Set((kind === 'task' ? [it.dept] : (it.depts || [])).filter(Boolean).map(String));
        const names = (Array.isArray(b.names) ? b.names : []).map((x: unknown) => String(x).trim().toLowerCase()).filter((n: string) => allowNames.has(n)).slice(0, 40);
        let depts = (Array.isArray(b.depts) ? b.depts : []).map(String).filter((d: string) => allowDepts.has(d)).slice(0, 20);
        if (!names.length && !depts.length) return json({ sent: 0 });
        // navn som er en avdeling («Kjøkken») regnes som avdelingen
        const { data: ds } = await admin.from('departments').select('id, name').eq('house_id', houseId);
        for (const d of ds || []) if (names.includes(String(d.name || '').trim().toLowerCase())) depts.push(d.id);
        depts = [...new Set(depts)].filter((did) => (ds || []).some((d) => d.id === did));
        const { data: ms } = await admin.from('memberships').select('user_id, display_name, department_ids').eq('house_id', houseId);
        const to = new Set<string>();
        let from = '';
        for (const m of ms || []) {
          if (m.user_id === uid) from = String(m.display_name || '').trim().split(/\s+/)[0];
          if (!m.user_id || m.user_id === uid) continue;
          const n = String(m.display_name || '').trim().toLowerCase();
          if ((n && names.includes(n)) || (m.department_ids || []).some((did: string) => depts.includes(did))) to.add(m.user_id);
        }
        if (!to.size) return json({ sent: 0 });
        const { data: subs } = await admin.from('push_subs').select('id, endpoint, p256dh, auth').eq('house_id', houseId).in('user_id', [...to].slice(0, 80));
        if (!subs || !subs.length) return json({ sent: 0 });
        const dn = (ds || []).filter((d) => depts.includes(d.id)).map((d) => String(d.name || '')).join(', ');
        const msg = kind === 'task'
          ? { title: from ? `Ny oppgave fra ${from}` : 'Ny oppgave', body: clip(it.title || 'Uten tittel', 120) + (it.due ? ` · frist ${String(it.due).split('-').reverse().join('.')}` : ''), url: '#/oppgaver', tag: 'task:' + id }
          : { title: dn ? `Ny beskjed til ${dn}` : 'Ny beskjed', body: 'Åpne Kontor for å lese den.', url: '#/beskjeder', tag: 'beskjed:' + id };
        return json(await deliver(subs, { ...msg, title: clip(msg.title, 80), tag: clip(msg.tag, 60) }));
      }
    }
    return json({ error: 'Ukjent handling' }, 400);
  } catch (e) {
    console.error('push:', (e as Error).message);
    return json({ error: 'Noe gikk galt med varselet' }, 500);
  }
});
