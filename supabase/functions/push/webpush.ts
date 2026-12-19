// Web Push uten bibliotek: VAPID (RFC 8292, ES256) og kryptering aes128gcm (RFC 8291/8188) med WebCrypto.
// Virker i Deno (Supabase Edge Functions) og i Node 20+ (for testene).

const enc = new TextEncoder();
type B = Uint8Array<ArrayBuffer>;
const te = (s: string) => enc.encode(s) as B;

export const b64u = (b: Uint8Array) => {
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64u = (s: string): B => {
  const p = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(p); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const cat = (...a: Uint8Array[]): B => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0;
  for (const x of a) { out.set(x, o); o += x.length; }
  return out;
};
async function hmac(key: B, data: B): Promise<B> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

export type VapidKeys = { publicKey: string; privateJwk: JsonWebKey };

/** Nytt VAPID-nøkkelpar. Den offentlige nøkkelen (65 byte, b64url) gis til nettleseren; den private blir på serveren. */
export async function generateVapid(): Promise<VapidKeys> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey) as JsonWebKey;
  return { publicKey: b64u(pub), privateJwk };
}

/** Authorization-header for ett push-endepunkt (gyldig i 12 timer) */
export async function vapidHeader(endpoint: string, keys: VapidKeys, subject: string) {
  const aud = new URL(endpoint).origin;
  const head = b64u(te(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(te(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', { ...keys.privateJwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto gir r||s (64 byte), som er det JWS/ES256 vil ha
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te(`${head}.${body}`)));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.publicKey}`;
}

/** Krypterer meldingen til én mottaker (p256dh og auth fra abonnementet i nettleseren) */
export async function encrypt(payload: B, p256dh: string, auth: string, salt: B = crypto.getRandomValues(new Uint8Array(16))) {
  const uaPub = unb64u(p256dh), authSecret = unb64u(auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as EcdhKeyDeriveParams, as.privateKey, 256));
  const prkKey = await hmac(authSecret, shared);
  const ikm = await hmac(prkKey, cat(te('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(te('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(te('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

export type Sub = { endpoint: string; p256dh: string; auth: string };

/** Sender én melding. Svarer med HTTP-status (201 = levert til push-tjenesten; 404/410 = abonnementet er borte). */
export async function sendPush(sub: Sub, data: unknown, keys: VapidKeys, subject: string, fetchFn: typeof fetch = fetch) {
  const body = await encrypt(te(JSON.stringify(data)), sub.p256dh, sub.auth);
  const r = await fetchFn(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidHeader(sub.endpoint, keys, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
    body,
  });
  return r.status;
}

/** Bare kjente push-tjenester (Apple, Google, Mozilla, Microsoft) – serveren sender aldri til vilkårlige adresser */
export function allowedEndpoint(u: string) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:') return false;
    return /(^|\.)push\.apple\.com$/.test(x.hostname) || x.hostname === 'fcm.googleapis.com' || /(^|\.)push\.services\.mozilla\.com$/.test(x.hostname) || /(^|\.)notify\.windows\.com$/.test(x.hostname);
  } catch { return false; }
}
