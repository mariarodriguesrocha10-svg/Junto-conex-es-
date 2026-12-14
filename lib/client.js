export async function api(action, body = {}) {
  const r = await fetch(`/api/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j; try { j = await r.json(); } catch { j = { ok: false, error: "Sem resposta do servidor." }; }
  return j;
}
export function copyText(t) {
  if (navigator.clipboard) return navigator.clipboard.writeText(t);
  const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); document.execCommand("copy"); a.remove(); return Promise.resolve();
}
