"use client";
import { useState } from "react";
const ler = v => {
  const t = v.trim().replace(/^@/, ""), m = t.match(/github\.com\/([\w-]+)(?:\/([\w.-]+))?/i);
  if (m) return { dona: m[1], repo: m[2] || "junto-conexoes" };
  return /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(t) ? { dona: t, repo: "junto-conexoes" } : null;
};
export default function Form({ texto }) {
  const [v, setV] = useState("");
  const p = ler(v);
  const link = p && `https://github.com/${p.dona}/${p.repo}/new/main?filename=${encodeURIComponent(".github/workflows/atualizar.yml")}&value=${encodeURIComponent(texto)}`;
  return (<div className="wrap"><div className="hero"><h1>Juntô <span>Conexões</span></h1><p>Atualizar o aplicativo, sem baixar nada.</p></div>
    <div className="card"><h2>1. Entre no seu GitHub</h2><p>Use a mesma conta em que você instalou o app. Depois, volte aqui.</p>
      <a className="btn ghost" style={{ display: "inline-block", textDecoration: "none" }} href="https://github.com/login" target="_blank" rel="noreferrer">Abrir o GitHub</a></div>
    <div className="card"><h2>2. Cole o endereço do projeto</h2><p>No GitHub, abra o <b>junto-conexoes</b> e copie o endereço que aparece no alto. Se preferir, escreva só o seu nome de usuário.</p>
      <div className="field"><input aria-label="Endereço do projeto no GitHub" value={v} onChange={e => setV(e.target.value)} placeholder="github.com/seu-nome/junto-conexoes" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></div>
      {v && !p && <p className="note">Confira o endereço. Ele é parecido com github.com/seu-nome/junto-conexoes.</p>}</div>
    <div className="card"><h2>3. Confirme</h2><p>O botão abre uma página já preenchida. Não mude nada. Toque no botão verde <b>Commit changes</b> e, na janelinha, em <b>Commit changes</b> de novo.</p>
      {link ? <a className="btn" style={{ display: "inline-block", textDecoration: "none" }} href={link} target="_blank" rel="noreferrer">Atualizar o app</a> : <button className="btn" disabled>Atualizar o app</button>}
      <p className="note">Se abrir uma página de erro 404, confira se você entrou na conta certa e se o endereço está igual.</p></div>
    <div className="card"><div className="msg sage">✅ <b>Pronto!</b> Espere uns 5 minutos e abra o aplicativo. Os cadastros continuam iguais.</div></div></div>);
}
