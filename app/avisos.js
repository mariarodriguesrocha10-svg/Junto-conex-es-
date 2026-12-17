"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/client";

const toKey = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isSafari = () => /Version\/.*Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPT\/|GSA\//.test(navigator.userAgent);
const Share = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M8 10H5v11h14V10h-3" /></svg>;
const current = async () => { const r = supported() && await navigator.serviceWorker.getRegistration("/"); return r ? r.pushManager.getSubscription() : null; };

export async function turnOff() {
  try { const s = await current(); if (s) { await api("push_off", { endpoint: s.endpoint }); await s.unsubscribe(); } } catch {}
}

/** Na tela de início, aparece só para quem ainda não decidiu. Em Regras, fica sempre. */
export default function Avisos({ show, always }) {
  const [st, setSt] = useState(null); const [busy, setBusy] = useState(false); const [step, setStep] = useState(0);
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
  // Primeiro a pergunta. Os passos do iPhone só aparecem, um por vez, para quem toca em Quero.
  const ask = !always && (st === "off" || (st === "iphone" && !step));
  const passos = [
    ...(isSafari() ? [] : [<>Abra este endereço no <b>Safari</b></>]),
    <>Toque em <b>Compartilhar</b> <Share /></>,
    <>Toque em <b>Adicionar à Tela de Início</b></>,
    <>Abra o Juntô pelo <b>ícone novo</b> e entre com o seu código</>,
  ];
  const dicas = [...(isSafari() ? [] : [""]), "Não achou? Toque antes nos três pontinhos (•••).", "Não achou? Role a lista ou toque em Ver mais.", "Lá dentro, toque em Quero mais uma vez. Pronto!"];
  const n = Math.max(step, 1), last = n >= passos.length;
  return (<div className="card"><h2>🔔 {ask ? "Quer receber um aviso quando abrir uma rodada?" : "Avisos no celular"}</h2>
    {st === "on" && <><p>✅ Ligados. Você recebe um aviso quando abrir uma rodada ou tiver novidade para você.</p><button className="btn small ghost" onClick={async () => { await turnOff(); setSt("off"); show("Avisos desligados"); }}>Desligar</button></>}
    {(st === "off" || (st === "iphone" && !step)) && <>{always && <p>Receba um aviso quando abrir uma rodada.</p>}
      <div className="row"><button className="btn" disabled={busy} onClick={st === "off" ? on : () => setStep(1)}>{busy ? "Ligando…" : "Quero"}</button>{!always && <button className="btn ghost" onClick={hide}>Agora não</button>}</div></>}
    {st === "iphone" && step > 0 && <><p>Passo {n} de {passos.length}</p>
      <div className="passo-av">{passos[n - 1]}</div>{dicas[n - 1] && <p>{dicas[n - 1]}</p>}
      <div className="row">{!last && <button className="btn" onClick={() => setStep(n + 1)}>Próximo</button>}<button className="btn ghost" onClick={() => setStep(n - 1)}>Voltar</button></div></>}
    {st === "bloqueado" && <p>Os avisos estão bloqueados neste celular. Para liberar, abra as configurações do navegador, procure este site e permita as notificações.</p>}
    {st === "sem" && <p>Este navegador não recebe avisos. Tente abrir pelo Chrome, ou pelo Safari no iPhone.</p>}</div>);
}
