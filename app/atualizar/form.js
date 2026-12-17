"use client";
import { useEffect, useState } from "react";
const ler = v => {
  const t = v.trim().replace(/^@/, ""), m = t.match(/github\.com\/([\w-]+)(?:\/([\w.-]+))?/i);
  if (m) return { dona: m[1], repo: m[2] || "junto-conexoes" };
  return /^[a-z\d](?:[a-z\d-]{0,38})$/i.test(t) ? { dona: t, repo: "junto-conexoes" } : null;
};
const anel = { outline: "4px solid #e2a43b", outlineOffset: 4 };
const verde = { background: "#1f883d", color: "#fff", fontWeight: 700, borderRadius: 8, padding: "9px 14px", display: "inline-block", fontSize: 15 };
const Tela = ({ titulo, children }) => (<div aria-hidden="true" style={{ border: "2px solid #e3dce6", borderRadius: 16, overflow: "hidden", margin: "14px 0", background: "#fff" }}>
  <div style={{ background: "#efe9f1", padding: "7px 12px", fontSize: 13, color: "#655c6c" }}>{titulo}</div><div style={{ padding: 18, display: "grid", gap: 14, justifyItems: "center", textAlign: "center" }}>{children}</div></div>);
const Dedo = ({ children }) => <b style={{ color: "#8a5a00", fontSize: 15 }}>👆 {children}</b>;
const Fora = ({ href, children }) => <a className="btn" style={{ display: "inline-block", textDecoration: "none" }} href={href} target="_blank" rel="noreferrer">{children}</a>;

export default function Form({ texto }) {
  const [n, setN] = useState(1); const [v, setV] = useState("");
  // Guarda onde a pessoa parou, porque ela vai e volta do GitHub.
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem("atualizar") || "{}"); if (s.n) setN(s.n); if (s.v) setV(s.v); } catch {} }, []);
  const ir = k => { setN(k); window.scrollTo(0, 0); try { localStorage.setItem("atualizar", JSON.stringify({ n: k, v })); } catch {} };
  const p = ler(v);
  const link = p && `https://github.com/${p.dona}/${p.repo}/new/main?filename=${encodeURIComponent(".github/workflows/atualizar.yml")}&value=${encodeURIComponent(texto)}`;
  const Pe = ({ ok = true, prox }) => (<div className="row" style={{ marginTop: 18, justifyContent: "space-between" }}>{n > 1 ? <button className="btn ghost" onClick={() => ir(n - 1)}>Voltar</button> : <span />}{prox && <button className="btn lav" disabled={!ok} onClick={() => ir(n + 1)}>{prox}</button>}</div>);
  const passos = {
    1: <><h2>Entre no GitHub</h2><p>É o site onde fica guardado o seu app. Use a <b>mesma conta</b> de quando você instalou.</p>
      <Tela titulo="github.com"><span style={{ ...verde, ...anel }}>Sign in</span><Dedo>Sign in quer dizer “entrar”</Dedo></Tela>
      <Fora href="https://github.com/login">Abrir o GitHub</Fora><p className="note">Se puder, faça no computador. No celular, use o navegador, e não o aplicativo do GitHub.</p><Pe prox="Já entrei" /></>,
    2: <><h2>Copie o endereço do projeto</h2><p>No GitHub, toque em <b>junto-conexoes</b>. Quando ele abrir, copie o endereço que fica no alto da tela.</p>
      <Tela titulo="Navegador"><span style={{ ...anel, border: "1px solid #cfc8d4", borderRadius: 20, padding: "9px 16px", fontSize: 14, wordBreak: "break-all" }}>github.com/seu-nome/junto-conexoes</span><Dedo>Toque aqui e copie</Dedo></Tela>
      <Fora href="https://github.com/dashboard">Ver meus projetos</Fora><Pe prox="Já copiei" /></>,
    3: <><h2>Cole o endereço aqui</h2><p>Toque no quadro, segure e escolha <b>Colar</b>.</p>
      <div className="field"><input aria-label="Endereço do projeto no GitHub" value={v} onChange={e => setV(e.target.value)} placeholder="github.com/seu-nome/junto-conexoes" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></div>
      {v && (p ? <div className="msg sage">✅ Certo! Projeto <b>{p.repo}</b>, da conta <b>{p.dona}</b>.</div> : <p className="note">Confira o endereço. Ele é parecido com github.com/seu-nome/junto-conexoes.</p>)}
      <Pe ok={Boolean(p)} prox="Continuar" /></>,
    4: <><h2>Confirme a atualização</h2><p>Primeiro veja o que vai aparecer. Depois, toque no botão rosa.</p>
      <p style={{ marginTop: 14 }}><b>A.</b> Abre uma página com um texto já escrito. <b>Não mude nada.</b> Toque no botão verde:</p>
      <Tela titulo="Página do GitHub"><span style={{ ...verde, ...anel }}>Commit changes...</span><Dedo>Primeiro toque</Dedo></Tela>
      <p><b>B.</b> Abre uma janelinha. Toque no botão verde de novo:</p>
      <Tela titulo="Janelinha"><span style={{ fontSize: 14, color: "#655c6c" }}>Commit message: não precisa escrever</span><span style={{ ...verde, ...anel }}>Commit changes</span><Dedo>Segundo toque</Dedo></Tela>
      {link ? <Fora href={link}>Agora sim, atualizar o app</Fora> : <p className="note">Volte e cole o endereço do projeto.</p>}
      <p className="note">Apareceu “404”? Volte ao passo 1 e confira se entrou na conta certa.</p><Pe prox="Já confirmei" /></>,
    5: <><h2>✅ Pronto!</h2><p>Agora é só esperar uns <b>5 minutos</b>. O app se atualiza sozinho, e os cadastros continuam iguais.</p>
      <p style={{ marginTop: 12 }}><b>Como saber se deu certo?</b> Abra o seu painel e desça até o fim. Vai aparecer isto:</p>
      <Tela titulo="Seu painel"><b>🔄 Atualização do app</b><span style={{ fontSize: 15 }}>✅ Você está com a versão mais nova.</span></Tela>
      <Fora href="https://junto-conexoes.vercel.app/moderar">Abrir meu painel</Fora><p className="note">Não apareceu depois de 10 minutos? Mande um print para a Maria. O app continua funcionando normalmente.</p><Pe /></>,
  };
  return (<div className="wrap"><div className="hero"><h1>Juntô <span>Conexões</span></h1><p>Atualizar o app, sem baixar nada</p></div>
    <div className="card">{n < 5 && <p className="passo">Passo {n} de 4</p>}{passos[n]}</div></div>);
}
