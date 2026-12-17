"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/client";

const toKey = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const current = async () => { const r = supported() && await navigator.serviceWorker.getRegistration("/"); return r ? r.pushManager.getSubscription() : null; };

export async function turnOff() {
  try { const s = await current(); if (s) { await api("push_off", { endpoint: s.endpoint }); await s.unsubscribe(); } } catch {}
}

/** Na tela de início, aparece só para quem ainda não decidiu. Em Regras, fica sempre. */
export default function Avisos({ show, always }) {
  const [st, setSt] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { (async () => {
    if (!supported()) return setSt(isApple() && !installed() ? "iphone" : "sem");
    if (Notification.permission === "denied") return setSt("bloqueado");
    try {
      const s = await current();
      if (s && Notification.permission === "granted") { const r = await api("push_on", { subscription: s.toJSON() }); return setSt(r.ok ? "on" : "off"); }
    } catch {}
    setSt("off");
  })(); }, []);
  let later = false; try { later = localStorage.getItem("avisos-depois") === "1"; } catch {}
  const [hid, setHid] = useState(false);
  if (!st || (!always && (hid || later || st === "on" || st === "sem" || st === "bloqueado"))) return null;

  async function on() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setSt(perm === "denied" ? "bloqueado" : "off"); return; }
      const k = await api("push_key"); if (!k.ok) throw new Error(k.error);
      await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(k.key) });
      const r = await api("push_on", { subscription: s.toJSON(), test: true }); if (!r.ok) throw new Error(r.error);
      setSt("on"); show("Avisos ligados! Vai chegar um de teste");
    } catch { show("Não deu para ligar os avisos neste celular. Tente de novo."); }
    finally { setBusy(false); }
  }
  const hide = () => { try { localStorage.setItem("avisos-depois", "1"); } catch {} setHid(true); };
  return (<div className="card"><h2>🔔 Avisos no celular</h2>
    {st === "on" && <><p>✅ Ligados. Você recebe um toque quando abrir uma rodada ou tiver novidade para você.</p><button className="btn small ghost" onClick={async () => { await turnOff(); setSt("off"); show("Avisos desligados"); }}>Desligar</button></>}
    {st === "off" && <><p>Receba um toque quando abrir uma rodada ou tiver novidade para você. O aviso é discreto e não mostra nomes.</p>
      <div className="row"><button className="btn" disabled={busy} onClick={on}>{busy ? "Ligando…" : "Quero receber"}</button>{!always && <button className="btn ghost" onClick={hide}>Agora não</button>}</div></>}
    {st === "iphone" && <><p>No iPhone, primeiro coloque o app na tela de início:</p>
      <ol className="steps"><li>Abra este endereço no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li><li>Escolha <b>Adicionar à Tela de Início</b>.</li><li>Abra pelo novo ícone, entre com o <b>seu código</b> e toque em <b>Quero receber</b>.</li></ol>
      {!always && <button className="btn small ghost" onClick={hide}>Agora não</button>}</>}
    {st === "bloqueado" && <p>Os avisos estão bloqueados neste celular. Para liberar, abra as configurações do navegador, procure este site e permita as notificações.</p>}
    {st === "sem" && <p>Este navegador não recebe avisos. Tente abrir pelo Chrome, ou pelo Safari no iPhone.</p>}</div>);
}
