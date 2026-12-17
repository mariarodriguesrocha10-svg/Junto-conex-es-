"use client";
import { useEffect, useState } from "react";
import { api } from "../../lib/client";

const Fora = ({ href, children, cls = "btn" }) => <a className={cls} style={{ display: "inline-block", textDecoration: "none" }} href={href} target="_blank" rel="noreferrer">{children}</a>;

export default function Atualizacao() {
  const [u, setU] = useState(null);
  const load = () => api("update_info").then(r => r.ok && setU(r));
  useEffect(() => { load(); }, []);
  if (!u || !u.ligar) return null;
  const mark = async on => { await api("update_ready", { on }); load(); };
  return (<div className="card"><h2>🔄 Atualização do app</h2>
    {!u.ready ? <>
      <p>Ligue uma vez só e, nas próximas, você não precisa baixar nenhum arquivo. <b>Nada muda no app sem a sua autorização.</b></p>
      <ol className="steps"><li>Toque em <b>Ligar no GitHub</b>. A página já abre preenchida.</li><li>Lá, toque no botão verde <b>Commit changes</b> e confirme.</li><li>Volte aqui e toque em <b>Já liguei</b>.</li></ol>
      <div className="row"><Fora href={u.ligar}>Ligar no GitHub</Fora><button className="btn ghost" onClick={() => mark(true)}>Já liguei</button></div></>
    : u.nova ? <>
      <div className="msg sage"><b>Tem uma versão nova. Quer colocar no app?</b>{u.nova.novidades.map((n, i) => <div key={i}>• {n}</div>)}</div>
      <ol className="steps"><li>Toque em <b>Autorizar no GitHub</b>.</li><li>Lá, toque em <b>Run workflow</b> e de novo no botão verde <b>Run workflow</b>.</li><li>Espere uns 3 minutos e abra este painel de novo.</li></ol>
      <Fora href={u.atualizar}>Autorizar no GitHub</Fora>
      <p className="note">Se não quiser agora, é só deixar como está. Os cadastros continuam iguais.</p></>
    : <p>✅ Você está com a versão mais nova. Quando tiver outra, ela aparece aqui, e só entra se você autorizar.</p>}
    {u.ready && !u.fixo && <button className="btn small ghost" style={{ marginTop: 8 }} onClick={() => mark(false)}>Ver como ligar de novo</button>}</div>);
}
