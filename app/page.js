"use client";
import { useEffect, useState, useCallback } from "react";
import { api } from "../lib/client";

const colors = ["#c96f8a", "#5f8f7d", "#8a7fb8", "#d79a3e", "#6f93b8", "#a9806a", "#9c7fa8", "#5f9aa0"];
function useToast() {
  const [t, setT] = useState("");
  const show = m => { setT(m); clearTimeout(show._t); show._t = setTimeout(() => setT(""), 2800); };
  return [t, show];
}
const statusTxt = { pendente: "aguardando a moderadora", aprovada: "entregue", recusada: "não aprovada", denunciada: "entregue", advertida: "entregue", arquivada: "entregue" };

function Login({ onDone }) {
  const [code, setCode] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await api("login", { code }); setBusy(false);
    if (r.ok) onDone(); else setErr(r.error);
  }
  return (<div className="wrap"><div className="hero"><h1>Juntô <span>Conexões</span></h1><p>Match secreto e perguntas anônimas do grupo.</p></div>
    <form className="card" onSubmit={go}><h2>Entrar</h2><p>Digite o código que a moderadora mandou no seu privado.</p>
      <div className="field"><input value={code} onChange={e => setCode(e.target.value)} placeholder="JUNTO-XXXXXX" autoCapitalize="characters" /></div>
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy || code.length < 6}>Entrar</button></form></div>);
}

function Rules({ consent, onConsent }) {
  return (<div className="card"><h2>Regras e privacidade</h2><ul className="rules">
    <li>Participar é voluntário. Você pode excluir seus dados a qualquer momento, no fim desta página.</li>
    <li>Match secreto: uma escolha por rodada. Escolhas que não foram correspondidas não aparecem para ninguém, nem para a moderadora.</li>
    <li>Perguntas anônimas passam pela moderadora antes de chegar. Seu nome não aparece para quem recebe nem na tela da moderadora.</li>
    <li>O sistema guarda quem enviou cada pergunta para controlar o limite semanal e para que a moderadora possa advertir, sem saber quem é, quem enviar algo ofensivo.</li>
    <li>Nenhuma rejeição é publicada. Respostas só vão para o grupo se você autorizar.</li>
    <li>Guardamos apenas seu primeiro nome, suas escolhas e suas mensagens. Nada de telefone.</li>
    <li>O app e os dados ficam na conta da moderadora. Quem administra o banco de dados tem acesso técnico a ele e se compromete a não consultar escolhas e remetentes.</li>
  </ul>{consent && <button className="btn" onClick={onConsent}>Li e aceito</button>}</div>);
}

export default function Home() {
  const [state, setState] = useState(null); // null carregando
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("inicio");
  const [toast, show] = useToast();
  const [choice, setChoice] = useState(null);
  const [qTo, setQTo] = useState(""); const [qText, setQText] = useState(""); const [mailText, setMailText] = useState("");
  const [answers, setAnswers] = useState({});

  const load = useCallback(async () => {
    const s = await api("status");
    if (!s.ok) { setState({ error: s.error }); return; }
    setState(s);
    if (s.me) {
      const d = await api("me");
      if (d.ok) { setData(d); setChoice(d.choice); }
    }
  }, [qTo]);
  useEffect(() => { load(); }, []); // eslint-disable-line

  if (!state) return <div className="wrap"><div className="hero"><p>Carregando…</p></div></div>;
  if (state.error) return <div className="wrap"><div className="hero"><h1>Juntô <span>Conexões</span></h1><p>{state.error}</p><p className="note">Se você é a moderadora, siga o guia de instalação para conectar o banco de dados.</p></div></div>;
  if (!state.setup) return <div className="wrap"><div className="hero"><h1>Juntô <span>Conexões</span></h1><p>O app ainda não foi configurado.</p><a className="btn" style={{ display: "inline-block", textDecoration: "none" }} href="/moderar">Sou a moderadora</a></div></div>;
  if (!state.me) return <Login onDone={load} />;
  if (!data) return <div className="wrap"><div className="hero"><p>Carregando…</p></div></div>;

  async function act(action, body, msg) {
    const r = await api(action, body);
    if (r.ok) { if (msg) show(msg); await load(); return true; }
    show(r.error); return false;
  }

  if (!data.consented) return (<div className="wrap"><header><h1>Juntô <span>Conexões</span></h1><div className="who">{data.name}</div></header>
    <div className="card"><h2>Oi, {data.name} 🌻</h2><p>Antes de começar, leia como o app funciona.</p></div>
    <Rules consent onConsent={() => act("consent", {}, "Tudo certo, pode começar!")} /></div>);

  const pending = data.received.filter(q => !q.answer_mode);
  const av = (name, i) => <div className="av" style={{ background: colors[i % colors.length] }}>{name[0]}</div>;

  const inicio = (<>
    <div className="card"><h2>Oi, {data.name} 🌻</h2><p>Aqui você conhece as pessoas do grupo sem exposição. Nada que você escolhe aparece para os outros sem o seu aceite.</p></div>
    <div className="card"><h2>Agora</h2>
      <div className="msg rose">💌 {data.round.open ? `Rodada ${data.round.number} do match aberta${data.round.endsLabel ? ` até as ${data.round.endsLabel}` : ""}: ${data.choice ? "sua escolha está guardada." : "você ainda não escolheu."}` : "Nenhuma rodada do match aberta agora. A moderadora avisa no grupo quando abrir."}</div>
      <div className="msg">❓ {pending.length} pergunta(s) anônima(s) esperando sua resposta.</div>
    </div>
    {data.notices.length > 0 && <div className="card"><h2>Avisos</h2>{data.notices.map((n, i) => <div key={i} className="msg sage">{n.text}</div>)}</div>}
  </>);

  const match = (<div className="card"><h2>Match secreto{data.round.open ? ` · rodada ${data.round.number}` : ""}</h2>
    {data.matches.length > 0 && <div className="msg sage">🎉 Na rodada {data.lastClosed} você deu match com <b>{data.matches.join(", ")}</b>!</div>}
    {data.round.open ? (<>
      <p>{data.round.endsLabel && <b>Aberta até as {data.round.endsLabel}. </b>}Escolha <b>uma</b> pessoa que você gostaria de conhecer melhor, ou ninguém. Se ela também escolher você, os dois recebem o aviso quando a rodada fechar. Se não, ninguém fica sabendo.</p>
      <div className="people">{data.people.map((p, i) => <button key={p.id} className={`person ${String(choice) === String(p.id) ? "sel" : ""}`} onClick={() => setChoice(p.id)}>{av(p.name, i)}<b>{p.name}</b></button>)}</div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={!choice || choice === "ninguem"} onClick={() => act("choose", { chosen: choice }, "Escolha guardada em segredo")}>Confirmar escolha</button>
        <button className="btn ghost" onClick={() => { setChoice("ninguem"); act("choose", { chosen: "ninguem" }, "Tudo bem, ninguém desta vez"); }}>Ninguém desta vez</button>
      </div>
      {data.choice && <p className="ok" style={{ marginTop: 10 }}>✓ {data.choice === "ninguem" ? "Você ficou de fora desta rodada." : "Escolha guardada. Pode mudar até a rodada fechar."}</p>}
    </>) : <p>Nenhuma rodada aberta agora. A moderadora avisa no grupo quando abrir a próxima, que fica aberta por algumas horas.</p>}
  </div>);

  const perguntas = (<>
    <div className="card"><h2>Despertei sua curiosidade?</h2>
      <p>Mande uma pergunta anônima para alguém do grupo. A moderadora aprova antes de chegar. A pessoa decide se responde e se a resposta vai para o grupo.</p>
      <div className="field"><span>Para quem</span><select value={qTo} onChange={e => setQTo(e.target.value)}><option value="">Escolha a pessoa</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      <div className="field"><span>Sua pergunta</span><textarea maxLength={200} value={qText} onChange={e => setQText(e.target.value)} placeholder="Ex.: Como seria seu domingo perfeito?" /></div>
      <button className="btn" disabled={data.weekCount >= 3 || !qTo || qText.trim().length < 5} onClick={async () => { if (await act("ask", { to: qTo, text: qText }, "Pergunta enviada para a moderadora")) setQText(""); }}>Enviar anonimamente</button>
      <p className="note">{3 - data.weekCount > 0 ? `Você ainda pode mandar ${3 - data.weekCount} esta semana.` : "Você já mandou 3 perguntas nos últimos 7 dias."}</p>
      {data.sent.map((q, i) => <div key={i} className="msg">Para {q.recipient}: “{q.text}” <span className="tag">{statusTxt[q.status]}</span>{q.answer && <div style={{ marginTop: 6 }}>💬 {q.answer}</div>}</div>)}
    </div>
    <div className="card"><h2>Perguntas para você</h2>
      {data.received.length === 0 && <p>Nenhuma ainda.</p>}
      {data.received.map(q => <div key={q.id} className="msg rose"><div>“{q.text}”</div>
        {!q.answer_mode ? (<><div className="field"><textarea value={answers[q.id] || ""} onChange={e => setAnswers({ ...answers, [q.id]: e.target.value })} placeholder="Sua resposta" /></div>
          <div className="row">
            <button className="btn small alt" onClick={() => act("answer", { id: q.id, answer: answers[q.id], mode: "publica" }, "A moderadora vai publicar no grupo")}>Responder e publicar no grupo</button>
            <button className="btn small ghost" onClick={() => act("answer", { id: q.id, answer: answers[q.id], mode: "privada" }, "Só quem perguntou vai ver")}>Responder só em segredo</button>
            <button className="btn small ghost" onClick={() => act("answer", { id: q.id, mode: "dispensada" }, "Pergunta dispensada")}>Não responder</button>
            <button className="btn small ghost" onClick={() => act("report", { id: q.id }, "Denúncia enviada à moderadora")}>Denunciar</button>
          </div></>)
          : <div className="note">{q.answer_mode === "publica" ? "✓ Resposta enviada para a moderadora publicar" : q.answer_mode === "privada" ? "✓ Só quem perguntou vê sua resposta" : "Pergunta dispensada. Quem perguntou não é avisado."}</div>}
      </div>)}
    </div>
    <div className="card"><h2>Correio para a moderadora</h2><p>Sugestão ou algo que precisa de atenção. Chega sem o seu nome.</p>
      <textarea maxLength={600} value={mailText} onChange={e => setMailText(e.target.value)} />
      <div className="row" style={{ marginTop: 8 }}><button className="btn alt" onClick={async () => { if (await act("mail", { text: mailText }, "Mensagem enviada")) setMailText(""); }}>Enviar</button></div>
    </div>
  </>);

  const regras = (<><Rules />
    <div className="card"><h2>Sua conta</h2>
      <div className="row"><button className="btn ghost" onClick={async () => { await api("logout"); location.reload(); }}>Sair deste celular</button>
        <button className="btn ghost" onClick={async () => { if (window.confirm && !window.confirm("Excluir seus dados? Isso apaga suas escolhas e perguntas.")) return; await api("delete_me"); location.reload(); }}>Excluir meus dados</button></div></div></>);

  const tabs = [["inicio", "🌻", "Início"], ["match", "💌", "Match"], ["perguntas", "❓", "Perguntas"], ["regras", "🔒", "Regras"]];
  return (<><div className="wrap">
    <header><h1>Juntô <span>Conexões</span></h1><div className="who">{data.name}</div></header>
    {{ inicio, match, perguntas, regras }[tab]}
  </div>
    <nav><div className="in">{tabs.map(([k, ic, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); window.scrollTo(0, 0); }}><span className="ic">{ic}</span>{l}</button>)}</div></nav>
    {toast && <div className="toast">{toast}</div>}</>);
}
