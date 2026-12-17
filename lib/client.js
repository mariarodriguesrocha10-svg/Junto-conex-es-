export async function api(action, body = {}) {
  const r = await fetch(`/api/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j; try { j = await r.json(); } catch { j = { ok: false, error: "Sem resposta do servidor." }; }
  return j;
}
export function copyText(t) {
  const old = () => { const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); const done = document.execCommand("copy"); a.remove(); if (!done) throw new Error("copy"); };
  if (navigator.clipboard) return navigator.clipboard.writeText(t).catch(old);
  return new Promise(r => { old(); r(); });
}
