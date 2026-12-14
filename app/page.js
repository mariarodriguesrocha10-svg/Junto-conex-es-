"use client";
import { useEffect, useState, useCallback } from "react";
import { api } from "../lib/client";

const colors = ["#c96f8a", "#5f8f7d", "#8a7fb8", "#d79a3e", "#6f93b8", "#a9806a", "#9c7fa8", "#5f9aa0"];
function useToast() {
  const [t, setT] = useState("");
  const show = m => { setT(m); clearTimeout(show._t); show._t = setTimeout(() => setT(""), 2800); };
  return [t, show];
}
const statusTxt = q => q.status === "pendente" ? "aguardando a moderadora" : q.status === "recusada" ? "não aprovada" : q.dest === "grupo" ? "foi para o grupo" : "entregue só para a pessoa";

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
    <li>Mensagens anônimas (perguntas, elogios e cantadas) acontecem em rodadas que a moderadora abre. Toda mensagem passa por ela antes, e é ela quem decide se vai para o grupo ou só para a pessoa. Seu nome não aparece para quem recebe nem na tela da moderadora.</li>
    <li>Na rodada de elogio sorteado, o app sorteia ao acaso quem elogia quem. O sorteio não usa as escolhas do match.</li>
    <li>Nas missões, a inscrição e os palpites são feitos no app e ninguém vê quem se inscreveu nem em quem você votou. O app sorteia ao acaso quem recebe missão.</li>
    <li>O sistema guarda quem enviou cada mensagem para controlar o limite por rodada e para que a moderadora possa advertir, sem saber quem é, quem enviar algo ofensivo.</li>
    <li>Nenhuma rejeição é publicada. Se você responder a uma mensagem que chegou só para você, só quem mandou vê a resposta.</li>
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
  const [guess, setGuess] = useState([]); const [pairA, setPairA] = useState(""); const [pairB, setPairB] = useState("");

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

  const K = { pergunta: { ic: "❓", label: "Pergunta", round: "pergunta anônima", ph: "Ex.: Como seria o seu domingo perfeito?" }, elogio: { ic: "🌷", label: "Elogio", round: "elogio anônimo", ph: "Ex.: Admiro o jeito como você fala da sua família." }, cantada: { ic: "😏", label: "Cantada", round: "cantada anônima", ph: "Ex.: Se sorriso fosse crime, você pegava prisão perpétua." } };
  const pending = data.received.filter(q => !q.answer_mode);
  const av = (name, i) => <div className="av" style={{ background: colors[i % colors.length] }}>{name[0]}</div>;

  const inicio = (<>
    <div className="card"><h2>Oi, {data.name} 🌻</h2><p>Aqui você conhece as pessoas do grupo sem exposição. Nada que você escolhe aparece para os outros sem o seu aceite.</p></div>
    <div className="card"><h2>Agora</h2>
      <div className="msg rose">💌 {data.round.open ? `Rodada ${data.round.number} do match aberta${data.round.endsLabel ? ` até as ${data.round.endsLabel}` : ""}: ${data.choice ? "sua escolha está guardada." : "você ainda não escolheu."}` : "Nenhuma rodada do match aberta agora. A moderadora avisa no grupo quando abrir."}</div>
      <div className="msg">🤫 {data.anon.open ? (data.anon.pairs ? (data.partner ? `Rodada de elogio sorteado: você elogia ${data.partner.name}! Mande na aba Anônimas.` : "Rodada de elogio sorteado aberta.") : `Rodada de ${K[data.anon.kind].round} aberta! Mande a sua na aba Anônimas.`) : "Nenhuma rodada anônima aberta agora."}{pending.length > 0 ? ` Você tem ${pending.length} mensagem(ns) esperando por você.` : ""}</div>
    </div>
    {data.mission.phase === "inscricao" && <div className="card"><div className="msg rose">{data.mission.mode === "dupla" ? "🤝 Inscrições abertas para a missão em dupla!" : "🕵️ Inscrições abertas para a missão secreta!"} Veja na aba Missão.</div></div>}
    {data.mission.phase === "palpite" && <div className="card"><div className="msg rose">🔎 Hora dos palpites da missão! Veja na aba Missão.</div></div>}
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
    </>) : <p>Nenhuma rodada aberta agora. A moderadora avisa no grupo quando abrir a próxima.</p>}
  </div>);

  const tagOf = k => `${K[k || "pergunta"].ic} ${K[k || "pergunta"].label}`;
  const perguntas = (<>
    <div className="card">{data.anon.open ? (<><h2>{K[data.anon.kind].ic} {data.anon.pairs ? "Rodada de elogio sorteado" : `Rodada de ${K[data.anon.kind].round}`}</h2>
      <p>{data.anon.pairs ? "Mande o seu elogio, sem o seu nome." : "Mande para alguém do grupo, sem o seu nome."} A moderadora aprova antes. {data.anon.dest === "grupo" ? "Nesta rodada, as mensagens aprovadas vão para o grupo." : "Nesta rodada, cada mensagem aprovada chega só para a pessoa."}</p>
      {data.anon.pairs ? (data.partner ? <div className="msg rose">O app sorteou, ao acaso: hoje você elogia <b>{data.partner.name}</b>. Fale do que a pessoa já contou ou mostrou no grupo.</div> : <p>Você entrou depois do sorteio desta rodada. Fica para a próxima! 🌷</p>)
        : <div className="field"><span>Para quem</span><select value={qTo} onChange={e => setQTo(e.target.value)}><option value="">Escolha a pessoa</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
      {(!data.anon.pairs || data.partner) && (() => { const max = data.anon.pairs ? 1 : 3; const to = data.anon.pairs ? data.partner.id : qTo; return (<>
      <div className="field"><span>Sua mensagem</span><textarea maxLength={200} value={qText} onChange={e => setQText(e.target.value)} placeholder={K[data.anon.kind].ph} /></div>
      <button className="btn" disabled={data.inRound >= max || !to || qText.trim().length < 5} onClick={async () => { if (await act("ask", { to, text: qText }, "Enviada para a moderadora")) setQText(""); }}>Enviar anonimamente</button>
      <p className="note">{data.anon.pairs ? (data.inRound ? "Seu elogio já foi enviado." : "Um elogio por rodada.") : 3 - data.inRound > 0 ? `Você pode mandar mais ${3 - data.inRound} nesta rodada.` : "Você já mandou 3 nesta rodada."}</p></>); })()}</>)
      : (<><h2>Mensagens anônimas</h2><p>Nenhuma rodada aberta agora. A moderadora avisa no grupo quando abrir uma rodada de pergunta, elogio ou cantada anônima.</p></>)}
      {data.sent.length > 0 && <h3 style={{ marginTop: 14 }}>Que você mandou</h3>}
      {data.sent.map((q, i) => <div key={i} className="msg"><span className="tag">{tagOf(q.kind)}</span> para {q.recipient}: “{q.text}” <span className="tag">{statusTxt(q)}</span>{q.answer && <div style={{ marginTop: 6 }}>💬 {q.answer}</div>}</div>)}
    </div>
    <div className="card"><h2>Para você</h2>
      {data.received.length === 0 && <p>Nenhuma mensagem ainda.</p>}
      {data.received.map(q => <div key={q.id} className="msg rose"><span className="tag">{tagOf(q.kind)}</span><div style={{ marginTop: 6 }}>“{q.text}”</div>
        {q.dest === "grupo" ? <div className="note">Esta foi para o grupo. 👀</div>
        : !q.answer_mode ? (<><div className="field"><textarea value={answers[q.id] || ""} onChange={e => setAnswers({ ...answers, [q.id]: e.target.value })} placeholder="Quer responder? Só quem mandou vai ver." /></div>
          <div className="row">
            <button className="btn small alt" disabled={!(answers[q.id] || "").trim()} onClick={() => act("answer", { id: q.id, answer: answers[q.id], mode: "privada" }, "Resposta enviada em segredo")}>Responder</button>
            <button className="btn small ghost" onClick={() => act("answer", { id: q.id, mode: "dispensada" }, "Guardada só para você")}>Só guardar</button>
            <button className="btn small ghost" onClick={() => act("report", { id: q.id }, "Denúncia enviada à moderadora")}>Denunciar</button>
          </div></>)
          : <div className="note">{q.answer ? `✓ Você respondeu: ${q.answer}` : "✓ Guardada só para você"}</div>}
      </div>)}
    </div>
    <div className="card"><h2>Correio para a moderadora</h2><p>Sugestão ou algo que precisa de atenção. Chega sem o seu nome.</p>
      <textarea maxLength={600} value={mailText} onChange={e => setMailText(e.target.value)} />
      <div className="row" style={{ marginTop: 8 }}><button className="btn alt" onClick={async () => { if (await act("mail", { text: mailText }, "Mensagem enviada")) setMailText(""); }}>Enviar</button></div>
    </div>
  </>);

  const M = data.mission; const nameOf = id => (data.people.find(p => p.id === id) || {}).name || "?";
  const guessed = data.myGuesses || [];
  const missao = (<div className="card"><h2>{M.mode === "dupla" ? "🤝 Missão em dupla" : "🕵️ Missão secreta"}</h2>
    {!M.phase && <p>Nenhuma missão agora. A moderadora avisa no grupo quando abrir as inscrições.</p>}
    {M.phase === "inscricao" && (<>
      <p>{M.mode === "dupla" ? "O app vai sortear duplas entre os inscritos, e cada dupla recebe uma missão secreta para cumprir no grupo." : "O app vai sortear alguns agentes entre os inscritos, e cada um recebe uma missão secreta para cumprir no grupo."} Depois, todo mundo tenta adivinhar aqui no app. <b>Ninguém vê quem se inscreveu, nem a moderadora.</b></p>
      {M.joined ? (<><div className="msg sage">✓ Você está inscrito(a). Aguarde o sorteio.</div><button className="btn small ghost" onClick={() => act("mission_join", { join: false }, "Inscrição cancelada")}>Cancelar inscrição</button></>)
        : <button className="btn" onClick={() => act("mission_join", { join: true }, "Inscrição feita em segredo")}>Quero participar</button>}</>)}
    {M.phase === "jogo" && (data.myMission ? (<div className="msg rose">{M.mode === "dupla" ? <>Sua dupla: <b>{data.myMission.mates.join(" e ")}</b>. Combinem no privado.<br /></> : <>Você é agente secreto! 🕵️<br /></>}<b>Missão:</b> {data.myMission.text}<br /><span className="note">Cumpra no grupo sem ninguém perceber.</span></div>)
      : <p>{M.mode === "dupla" ? `As duplas estão cumprindo as missões no grupo.` : `Tem ${M.agents} ${M.agents === 1 ? "agente" : "agentes"} no grupo cumprindo missões.`} Fique de olho nas conversas: daqui a pouco você vai tentar adivinhar.</p>)}
    {M.phase === "palpite" && (<>
      {data.myMission && <div className="msg rose"><b>Sua missão era:</b> {data.myMission.text}</div>}
      {guessed.length > 0 && <div className="msg sage">✓ Palpite guardado: {M.mode === "agente" ? guessed.map(g => nameOf(g.a)).join(", ") : guessed.map(g => `${nameOf(g.a)} e ${nameOf(g.b)}`).join("; ")}. Pode mudar até a revelação.</div>}
      {M.mode === "agente" ? (<>
        <p>Quem eram os {M.agents} agentes? Escolha até {M.agents}. Ninguém vê o seu palpite.</p>
        <div className="people">{data.people.map((p, i) => <button key={p.id} className={`person ${guess.includes(p.id) ? "sel" : ""}`} onClick={() => setGuess(guess.includes(p.id) ? guess.filter(x => x !== p.id) : guess.length < M.agents ? [...guess, p.id] : guess)}>{av(p.name, i)}<b>{p.name}</b></button>)}</div>
        <div className="row" style={{ marginTop: 12 }}><button className="btn" disabled={!guess.length} onClick={() => act("mission_guess", { guesses: guess }, "Palpite guardado em segredo")}>Guardar palpite</button></div></>)
      : (<>
        <p>Quais pessoas você acha que formavam dupla? Ninguém vê o seu palpite.</p>
        <div className="row"><select value={pairA} onChange={e => setPairA(e.target.value)} style={{ flex: 1 }}><option value="">Pessoa</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select value={pairB} onChange={e => setPairB(e.target.value)} style={{ flex: 1 }}><option value="">Pessoa</option>{data.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="row" style={{ marginTop: 10 }}><button className="btn" disabled={!pairA || !pairB || pairA === pairB} onClick={async () => { const prev = guessed.map(g => [g.a, g.b]); if (await act("mission_guess", { guesses: [...prev, [pairA, pairB]].slice(-3) }, "Palpite guardado em segredo")) { setPairA(""); setPairB(""); } }}>Adicionar palpite</button></div>
        <p className="note">Até 3 duplas.</p></>)}</>)}
    {M.phase === "revelado" && (<><div className="msg sage">{M.result}</div>{data.myMission && <p className="note">Sua missão era: {data.myMission.text}</p>}</>)}
  </div>);

  const regras = (<><Rules />
    <div className="card"><h2>Sua conta</h2>
      <div className="row"><button className="btn ghost" onClick={async () => { await api("logout"); location.reload(); }}>Sair deste celular</button>
        <button className="btn ghost" onClick={async () => { if (window.confirm && !window.confirm("Excluir seus dados? Isso apaga suas escolhas e perguntas.")) return; await api("delete_me"); location.reload(); }}>Excluir meus dados</button></div></div></>);

  const tabs = [["inicio", "🌻", "Início"], ["match", "💌", "Match"], ["perguntas", "🤫", "Anônimas"], ["missao", "🕵️", "Missão"], ["regras", "🔒", "Regras"]];
  return (<><div className="wrap">
    <header><h1>Juntô <span>Conexões</span></h1><div className="who">{data.name}</div></header>
    {{ inicio, match, perguntas, missao, regras }[tab]}
  </div>
    <nav><div className="in">{tabs.map(([k, ic, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); window.scrollTo(0, 0); }}><span className="ic">{ic}</span>{l}</button>)}</div></nav>
    {toast && <div className="toast">{toast}</div>}</>);
}
