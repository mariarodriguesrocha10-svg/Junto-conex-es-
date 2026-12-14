"use client";
import { useEffect, useState } from "react";
import { api, copyText } from "../../lib/client";

function Shell({ children, toast }) {
  return (<><div className="wrap"><header><h1>Juntô <span>Conexões</span></h1><div className="who">Moderadora</div></header>{children}</div>{toast && <div className="toast">{toast}</div>}</>);
}

export default function Moderar() {
  const [status, setStatus] = useState(null);
  const [d, setD] = useState(null);
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [err, setErr] = useState("");
  const [names, setNames] = useState(""); const [created, setCreated] = useState([]);
  const [toast, setToast] = useState("");
  const [showCodes, setShowCodes] = useState(false);
  const [chg, setChg] = useState({ old: "", password: "" });
  const [hours, setHours] = useState("0");
  const [mMode, setMMode] = useState("agente"); const [mAgents, setMAgents] = useState("3"); const [mList, setMList] = useState(null);
  const [aKind, setAKind] = useState("cantada"); const [aPairs, setAPairs] = useState(false); const [aDest, setADest] = useState("grupo");

  const show = m => { setToast(m); clearTimeout(show._t); show._t = setTimeout(() => setToast(""), 2800); };
  async function load() {
    const s = await api("status"); setStatus(s);
    if (s.ok && s.admin) { const r = await api("admin_data"); if (r.ok) setD(r); }
  }
  useEffect(() => { load(); }, []);
  async function act(action, body, msg) {
    const r = await api(action, body);
    if (r.ok) { if (msg) show(msg); await load(); return r; }
    show(r.error); return null;
  }


  if (!status) return <Shell toast={toast}><p className="note">Carregando…</p></Shell>;
  if (!status.ok) return <Shell toast={toast}><div className="card"><h2>Falta conectar o banco de dados</h2>
    <p>No painel da Vercel, abra este projeto, vá em <b>Storage</b>, escolha <b>Supabase</b> e clique em <b>Connect</b>. Depois, em <b>Deployments</b>, clique em <b>Redeploy</b>.</p></div></Shell>;

  if (!status.setup) return <Shell toast={toast}><form className="card" onSubmit={async e => {
    e.preventDefault(); setErr("");
    if (pw !== pw2) { setErr("As senhas não são iguais."); return; }
    const r = await api("setup", { password: pw }); if (r.ok) load(); else setErr(r.error);
  }}><h2>Senha de moderadora</h2>
    <p>Crie a sua senha. Só você vai conhecer essa senha, e é ela que abre este painel.</p>
    <div className="field"><span>Senha (mínimo 8 caracteres)</span><input type="password" value={pw} onChange={e => setPw(e.target.value)} /></div>
    <div className="field"><span>Repita a senha</span><input type="password" value={pw2} onChange={e => setPw2(e.target.value)} /></div>
    {err && <div className="err">{err}</div>}<button className="btn">Criar senha e entrar</button></form></Shell>;

  if (!status.admin) return <Shell toast={toast}><form className="card" onSubmit={async e => {
    e.preventDefault(); setErr(""); const r = await api("admin_login", { password: pw }); if (r.ok) load(); else setErr(r.error);
  }}><h2>Entrar como moderadora</h2>
    <div className="field"><input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Sua senha" /></div>
    {err && <div className="err">{err}</div>}<button className="btn">Entrar</button>
    <details style={{ marginTop: 14 }}><summary className="note" style={{ cursor: "pointer" }}>Esqueci a senha</summary>
      <p className="note">Na Vercel, abra este projeto, vá em <b>Settings</b> e depois em <b>Environment Variables</b>. Crie a variável <b>MODERADORA_RESET</b> com qualquer palavra como valor e salve. Depois, em <b>Deployments</b>, toque em <b>Redeploy</b>. Ao abrir esta página de novo, você poderá criar uma senha nova. Para trocar outra vez no futuro, use uma palavra diferente.</p></details>
    </form></Shell>;

  if (!d) return <Shell toast={toast}><p className="note">Carregando…</p></Shell>;
  const site = typeof window !== "undefined" ? window.location.origin : "";
  const invite = (n, c) => `Oi, ${n}! 🌻 Seu acesso ao Juntô Conexões (match secreto e perguntas anônimas do grupo):\n${site}\nSeu código pessoal: ${c}\nNão passe para ninguém, ele é só seu.`;

  return (<Shell toast={toast}>
    <div className="card"><h2>Resumo</h2><div className="stats">
      <div className="stat"><b>{d.stats.participants}</b><small>participantes</small></div>
      <div className="stat"><b>{d.stats.choices}</b><small>escolhas na rodada {d.round.number || "-"}</small></div>
      <div className="stat"><b>{d.stats.matches}</b><small>matches na rodada {d.stats.lastClosed || "-"}</small></div></div>
      <p className="note" style={{ marginTop: 10 }}>Você vê quantas escolhas e matches houve. Quem escolheu quem não aparece aqui.</p></div>

    <div className="card" style={d.participants.length === 0 ? { borderColor: "var(--rose)", background: "var(--rose-soft)" } : {}}><h2>{d.participants.length === 0 ? "Primeiro passo: cadastre os participantes" : "Cadastrar participantes"}</h2>
      <p>Escreva o primeiro nome de cada pessoa, um por linha. O app cria um código pessoal para cada uma e já prepara a mensagem para você mandar no privado.</p>
      <textarea value={names} onChange={e => setNames(e.target.value)} placeholder={"Ana\nBruno\nCarla"} />
      <div className="row" style={{ marginTop: 8 }}><button className="btn" onClick={async () => { const r = await act("add_people", { names }, "Participantes cadastrados"); if (r) { setCreated(r.created); setNames(""); } }}>Cadastrar</button></div>
      {created.length > 0 && <div style={{ marginTop: 10 }}><p><b>Mensagens prontas para mandar no privado:</b></p>
        {created.map(c => <div key={c.code} className="msg">{invite(c.name, c.code)}<div className="row" style={{ marginTop: 6 }}><button className="btn small ghost" onClick={() => copyText(invite(c.name, c.code)).then(() => show("Copiado"))}>Copiar</button></div></div>)}</div>}
    </div>

    {d.participants.length > 0 && (() => {
      const P = d.participation; const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
      const Bar = ({ label, a, b }) => (<div style={{ margin: "10px 0" }}>
        <div className="row" style={{ justifyContent: "space-between" }}><span>{label}</span><b>{pct(a, b)}% <span className="note">({a} de {b})</span></b></div>
        <div style={{ height: 10, background: "var(--bg)", borderRadius: 99, overflow: "hidden" }}><div style={{ width: pct(a, b) + "%", height: "100%", background: "var(--rose)" }} /></div></div>);
      return (<div className="card"><h2>Participação</h2>
        <Bar label="Entraram no app" a={P.entered} b={P.total} />
        {P.rounds > 0 && <Bar label={`Participaram da rodada ${P.lastRound}`} a={P.inLast} b={P.entered} />}
        {P.rounds > 0 && <Bar label="Já participaram de alguma rodada" a={P.everCount} b={P.entered} />}
        {P.notEntered.length > 0 && <details style={{ marginTop: 8 }}><summary className="note" style={{ cursor: "pointer" }}>Ainda não entraram ({P.notEntered.length})</summary><p>{P.notEntered.join(", ")}</p></details>}
        {P.neverParticipated.length > 0 && <details style={{ marginTop: 8 }}><summary className="note" style={{ cursor: "pointer" }}>Entraram, mas nunca participaram de uma rodada ({P.neverParticipated.length})</summary><p>{P.neverParticipated.join(", ")}</p></details>}
        <p className="note" style={{ marginTop: 8 }}>Escolher "ninguém desta vez" também conta como participar. Quem escolheu quem continua secreto.</p>
      </div>);
    })()}

    <div className="card"><h2>Rodada do match</h2>
      {d.round.open ? (<>
        <p>Rodada {d.round.number} aberta{d.round.endsLabel ? ` até as ${d.round.endsLabel}. Ela fecha sozinha nesse horário e avisa os matches.` : ". Ela fica aberta até você encerrar."}</p>
        <button className="btn" onClick={() => window.confirm("Encerrar agora e avisar os matches?") && act("round_close", {}, "Rodada encerrada")}>Encerrar agora</button></>)
        : (<>
        <p>{d.round.number > 0 ? `Rodada ${d.round.number} encerrada. Os matches já foram avisados em segredo.` : "Nenhuma rodada ainda."} Abra uma rodada quando quiser animar o grupo.</p>
        <div className="row"><select value={hours} onChange={e => setHours(e.target.value)} style={{ width: "auto" }}>
          <option value="0">sem horário (eu encerro)</option><option value="1">por 1 hora</option><option value="2">por 2 horas</option><option value="3">por 3 horas</option><option value="6">por 6 horas</option></select>
        <button className="btn lav" onClick={() => act("round_open", { hours }, "Rodada aberta")}>Abrir rodada {d.round.number + 1}</button></div></>)}
    </div>

    <div className="card"><h2>Rodada anônima</h2>
      {d.anon.open ? (<>
        <p>Rodada de <b>{d.anon.pairs ? "elogio sorteado" : { pergunta: "pergunta anônima", elogio: "elogio anônimo", cantada: "cantada anônima" }[d.anon.kind]}</b> aberta. {d.anon.dest === "grupo" ? "As mensagens aprovadas vão para o grupo." : "As mensagens aprovadas chegam só para a pessoa."}</p>
        <button className="btn" onClick={() => act("anon_close", {}, "Rodada anônima encerrada")}>Encerrar rodada</button>
        <p className="note">As mensagens que já chegaram continuam na fila abaixo para você aprovar.</p></>)
        : (<>
        <p>Escolha o tipo de hoje e para onde vão as mensagens. A rodada fica aberta até você encerrar.</p>
        <div className="row" style={{ margin: "8px 0" }}>{Object.entries({ pergunta: "❓ Pergunta", elogio: "🌷 Elogio", cantada: "😏 Cantada" }).map(([k, v]) => <button key={k} className={`btn small ${aKind === k ? "" : "ghost"}`} onClick={() => setAKind(k)}>{v}</button>)}</div>
        {aKind === "elogio" && <label className="row" style={{ margin: "8px 0", gap: 8, alignItems: "center" }}><input type="checkbox" checked={aPairs} onChange={e => setAPairs(e.target.checked)} style={{ width: "auto" }} /> 🎲 O app sorteia quem elogia quem</label>}
        <div className="row" style={{ margin: "8px 0" }}>
          <button className={`btn small ${aDest === "grupo" ? "" : "ghost"}`} onClick={() => setADest("grupo")}>👥 Vai para o grupo</button>
          <button className={`btn small ${aDest === "pessoa" ? "" : "ghost"}`} onClick={() => setADest("pessoa")}>🔒 Só para a pessoa</button></div>
        <button className="btn lav" onClick={() => act("anon_open", { kind: aKind, dest: aDest, pairs: aKind === "elogio" && aPairs }, "Rodada anônima aberta")}>Abrir rodada</button></>)}
    </div>

    <div className="card"><h2>Missão secreta</h2>
      {(!d.mission.phase || d.mission.phase === "revelado") && (<>
        <p>Escolha o formato da rodada. As pessoas se inscrevem pelo app, e ninguém vê quem se inscreveu, nem você.</p>
        <div className="row" style={{ margin: "8px 0" }}>
          <button className={`btn small ${mMode === "agente" ? "" : "ghost"}`} onClick={() => setMMode("agente")}>🕵️ Agentes secretos</button>
          <button className={`btn small ${mMode === "dupla" ? "" : "ghost"}`} onClick={() => setMMode("dupla")}>🤝 Missão em dupla</button></div>
        <p className="note">{mMode === "agente" ? "O app sorteia alguns agentes entre os inscritos, cada um com uma missão. No fim, o grupo tenta descobrir quem eram." : "O app sorteia duplas entre os inscritos, e cada dupla combina no privado como cumprir a missão. No fim, o grupo tenta adivinhar as duplas."}</p>
        {mMode === "agente" && <div className="row" style={{ margin: "8px 0" }}><span>Quantos agentes:</span><select value={mAgents} onChange={e => setMAgents(e.target.value)} style={{ width: "auto" }}>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select></div>}
        <button className="btn lav" onClick={() => act("mission_open", { mode: mMode, agents: mAgents }, "Inscrições abertas")}>Abrir inscrições</button>
        {d.mission.phase === "revelado" && <p className="note" style={{ marginTop: 10 }}>A última rodada já foi revelada.</p>}</>)}
      {d.mission.phase === "inscricao" && (<>
        <p><b>{d.missionJoined}</b> {d.missionJoined === 1 ? "pessoa inscrita" : "pessoas inscritas"} na {d.mission.mode === "dupla" ? "missão em dupla" : "missão dos agentes"}. Quando achar que já tem gente suficiente, sorteie.</p>
        <div className="row"><button className="btn" onClick={() => act("mission_start", {}, "Sorteio feito: cada um já recebeu a missão no app")}>Sortear e começar</button>
          <button className="btn ghost" onClick={() => act("mission_cancel", {}, "Inscrições canceladas")}>Cancelar</button></div></>)}
      {d.mission.phase === "jogo" && (<>
        <p>{d.mission.mode === "dupla" ? `${d.mission.agents} duplas` : `${d.mission.agents} ${d.mission.agents === 1 ? "agente" : "agentes"}`} cumprindo missões no grupo. Você não vê quem são. Quando achar que deu tempo, abra os palpites.</p>
        <button className="btn" onClick={() => act("mission_guesses", {}, "Palpites abertos")}>Abrir palpites</button></>)}
      {d.mission.phase === "palpite" && (<>
        <p><b>{d.missionGuessers}</b> {d.missionGuessers === 1 ? "pessoa já deu palpite" : "pessoas já deram palpite"}.</p>
        <button className="btn" onClick={() => act("mission_reveal", {}, "Resultado pronto para colar no grupo")}>Revelar resultado</button></>)}
      <details style={{ marginTop: 12 }} onToggle={e => { if (e.target.open && !mList) setMList({ ...d.missionLists }); }}><summary className="note" style={{ cursor: "pointer" }}>Editar a lista de missões</summary>
        {mList && ["agente", "dupla"].map(k => <div key={k} className="field"><span>{k === "agente" ? "Missões dos agentes (uma por linha)" : "Missões das duplas (uma por linha)"}</span>
          <textarea style={{ minHeight: 160 }} value={mList[k]} onChange={e => setMList({ ...mList, [k]: e.target.value })} />
          <button className="btn small ghost" style={{ marginTop: 6 }} onClick={() => act("missions_save", { mode: k, text: mList[k] }, "Lista salva")}>Salvar</button></div>)}
      </details>
    </div>

    <div className="card"><h2>Mensagens anônimas para aprovar ({d.pending.length})</h2>
      {d.pending.length === 0 && <p>Nada esperando. 🌿</p>}
      {d.pending.map(q => <div key={q.id} className="msg"><span className="tag">{{ pergunta: "❓ Pergunta", elogio: "🌷 Elogio", cantada: "😏 Cantada" }[q.kind || "pergunta"]}</span> para <b>{q.recipient}</b><div style={{ margin: "6px 0" }}>“{q.text}”</div>
        <div className="row"><button className={`btn small ${q.dest === "grupo" ? "alt" : "ghost"}`} onClick={() => act("approve", { id: q.id, dest: "grupo" }, "Aprovada: pronta para colar no grupo")}>👥 Aprovar para o grupo</button>
          <button className={`btn small ${q.dest === "pessoa" ? "alt" : "ghost"}`} onClick={() => act("approve", { id: q.id, dest: "pessoa" }, "Aprovada: entregue só para a pessoa")}>🔒 Aprovar só para a pessoa</button>
          <button className="btn small ghost" onClick={() => act("reject", { id: q.id }, "Recusada")}>Recusar</button></div></div>)}
      {d.pending.length > 0 && <p className="note">Você decide em cada mensagem: para o grupo ou só para a pessoa.</p>}
    </div>

    {d.reports.length > 0 && <div className="card"><h2>Denúncias ({d.reports.length})</h2>
      {d.reports.map(q => <div key={q.id} className="msg rose"><span className="tag">Denúncia</span> de <b>{q.recipient}</b><div style={{ margin: "6px 0" }}>“{q.text}”</div>
        <div className="row"><button className="btn small alt" onClick={() => act("warn", { id: q.id }, "Quem enviou recebeu uma advertência")}>Advertir quem enviou</button>
          <button className="btn small ghost" onClick={() => act("archive", { id: q.id }, "Arquivada")}>Arquivar</button></div></div>)}
      <p className="note">A advertência chega a quem enviou sem que você ou a pessoa denunciante saibam quem é.</p></div>}

    <div className="card"><h2>Pronto para colar no grupo ({d.posts.length})</h2>
      {d.posts.length === 0 && <p>Mensagens aprovadas para o grupo e avisos de rodada aparecem aqui.</p>}
      {d.posts.map(p => <div key={p.id} className="msg sage">{p.text}<div className="row" style={{ marginTop: 8 }}>
        <button className="btn small ghost" onClick={() => copyText(p.text).then(() => show("Copiado"))}>Copiar</button>
        <button className="btn small ghost" onClick={() => act("post_done", { id: p.id })}>Já colei</button></div></div>)}
    </div>

    <div className="card"><h2>Correio ({d.mail.filter(m => !m.read).length} novo)</h2>
      {d.mail.length === 0 && <p>Nenhuma mensagem.</p>}
      {d.mail.map(m => <div key={m.id} className="msg" style={{ opacity: m.read ? .6 : 1 }}>{m.text}
        {!m.read && <div className="row" style={{ marginTop: 6 }}><button className="btn small ghost" onClick={() => act("mail_read", { id: m.id })}>Marcar como lida</button></div>}</div>)}
    </div>

    <div className="card"><h2>Lista de participantes ({d.participants.length})</h2>
      <div className="row" style={{ margin: "12px 0 4px" }}><button className="btn small ghost" onClick={() => setShowCodes(!showCodes)}>{showCodes ? "Esconder códigos" : "Mostrar códigos"}</button></div>
      <table><tbody>{d.participants.map(p => <tr key={p.id}><td><b>{p.name}</b>{!p.consented && <div className="note">ainda não entrou</div>}</td>
        <td>{showCodes ? <code>{p.code}</code> : "••••••"}</td>
        <td style={{ textAlign: "right" }}><button className="btn small ghost" onClick={async () => { const r = await act("new_code", { id: p.id }, "Novo código gerado"); if (r) copyText(invite(p.name, r.code)); }}>Novo código</button>{" "}
          <button className="btn small ghost" onClick={() => window.confirm(`Remover ${p.name} e apagar os dados dessa pessoa?`) && act("remove_person", { id: p.id }, "Removida")}>Remover</button></td></tr>)}</tbody></table>
    </div>

    <div className="card"><h2>Sua senha</h2>
      <div className="field"><input type="password" placeholder="Senha atual" value={chg.old} onChange={e => setChg({ ...chg, old: e.target.value })} /></div>
      <div className="field"><input type="password" placeholder="Nova senha" value={chg.password} onChange={e => setChg({ ...chg, password: e.target.value })} /></div>
      <div className="row"><button className="btn ghost" onClick={async () => { if (await act("change_password", chg, "Senha trocada")) setChg({ old: "", password: "" }); }}>Trocar senha</button>
        <button className="btn ghost" onClick={async () => { await api("admin_logout"); load(); }}>Sair</button></div>
    </div>
  </Shell>);
}
