// Avisos no celular (Web Push), feitos só com o que o Node já tem. As chaves são criadas sozinhas no primeiro uso.
import crypto from "node:crypto";
import { q, getSetting } from "./db";

const b64 = b => Buffer.from(b).toString("base64url");
const un64 = s => Buffer.from(String(s), "base64url");
const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();
// Só aceita os serviços de aviso dos navegadores, para ninguém usar o app para chamar outros endereços.
const SERVICES = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)*push\.apple\.com$/, /^([\w-]+\.)*push\.services\.mozilla\.com$/, /^([\w-]+\.)*notify\.windows\.com$/];

export function validSubscription(s) {
  try {
    const u = new URL(s.endpoint);
    const p = un64(s.keys.p256dh);
    return u.protocol === "https:" && !u.port && SERVICES.some(r => r.test(u.hostname)) && s.endpoint.length < 1000
      && p.length === 65 && p[0] === 4 && un64(s.keys.auth).length === 16;
  } catch { return false; }
}

export async function pushKeys() {
  let v = await getSetting("push_keys");
  if (!v) {
    const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    await q("insert into jc_settings(key,value) values('push_keys',$1) on conflict(key) do nothing", [JSON.stringify(privateKey.export({ format: "jwk" }))]);
    v = await getSetting("push_keys");
  }
  const jwk = JSON.parse(v);
  return { jwk, publicKey: b64(Buffer.concat([Buffer.from([4]), un64(jwk.x), un64(jwk.y)])) };
}

function vapid(endpoint, { jwk, publicKey }, site) {
  const head = b64(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site }));
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key: crypto.createPrivateKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64(sig)}, k=${publicKey}`;
}

// Cifra do aviso (RFC 8291, aes128gcm).
export function encrypt(text, p256dh, auth) {
  const ua = un64(p256dh), me = crypto.createECDH("prime256v1"), salt = crypto.randomBytes(16);
  me.generateKeys();
  const pub = me.getPublicKey();
  const ikm = hmac(hmac(un64(auth), me.computeSecret(ua)), Buffer.concat([Buffer.from("WebPush: info\0"), ua, pub, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const key = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", key, nonce);
  const data = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0]), Buffer.from([65]), pub, data]);
}

// Textos discretos: nada de nomes nem de assunto na tela bloqueada.
const TEXT = {
  rodada: { title: "Juntô Conexões", body: "Abriu uma nova rodada! Entre no app para participar." },
  novidade: { title: "Juntô Conexões", body: "Tem novidade para você no app." },
};

/** ids: lista de participantes, ou null para todo mundo que ligou os avisos. */
export async function notify(ids, kind, site) {
  try {
    if (ids && !ids.length) return;
    const subs = await q(`select s.* from jc_push s join jc_participants p on p.id=s.participant
                          where p.consented_at is not null and ($1::int[] is null or s.participant = any($1::int[]))`, [ids]);
    if (!subs.length) return;
    const keys = await pushKeys();
    await Promise.allSettled(subs.map(async s => {
      const r = await fetch(s.endpoint, {
        method: "POST", signal: AbortSignal.timeout(7000), redirect: "error",
        headers: { Authorization: vapid(s.endpoint, keys, site || "https://junto-conexoes.vercel.app"), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "high" },
        body: encrypt(JSON.stringify({ ...TEXT[kind], tag: kind }), s.p256dh, s.auth),
      });
      // Quem desinstalou ou desligou no celular sai da lista.
      if (r.status === 404 || r.status === 410) await q("delete from jc_push where endpoint=$1", [s.endpoint]);
      else if (!r.ok) console.error("aviso recusado", r.status);
    }));
  } catch (e) { console.error("aviso", e?.message); } // um aviso que falha nunca atrapalha a ação da pessoa
}
