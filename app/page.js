"use client";
import { useEffect, useState, useCallback } from "react";
import { api } from "../lib/client";
import { PartExtras } from "./abre-o-jogo";
import Avisos, { turnOff } from "./avisos";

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
    <li>Match secreto: até 3 escolhas por rodada. Escolhas que não foram correspondidas não aparecem para ninguém, nem para a moderadora.</li>
    <li>Mensagens anônimas (perguntas, elogios e cantadas) acontecem em rodadas que a moderadora abre. Toda mensagem passa por ela antes, e é ela quem decide se vai para o grupo ou só para a pessoa. Seu nome não aparece para quem recebe nem na tela da moderadora.</li>
    <li>No match, só aparece na lista quem tocou em "Estou disponível". Quem você escolhe continua em segredo.</li>
    <li>Deu match? Só chame no privado se a pessoa autorizar pelo app. A autorização vale só entre vocês dois, e dá para retirar quando quiser. A moderadora não vê quem deu match nem quem autorizou.</li>
    <li>Na rodada de elogio sorteado, o app sorteia ao acaso quem elogia quem. O sorteio não usa as escolhas do match.</li>
    <li>Nas missões em dupla, ninguém vê quem topou participar, nem a moderadora. O app sorteia as duplas ao acaso.</li>
    <li>No Abre o Jogo, só é sorteado quem entrou na lista, e a pessoa ainda pode dizer "hoje não". A moderadora aprova as perguntas sem ver quem mandou.</li>
    <li>O sistema guarda quem enviou cada mensagem para controlar o limite por rodada e para que a moderadora possa advertir, sem saber quem é, quem enviar algo ofensivo.</li>
    <li>Nenhuma rejeição é publicada. Se você responder a uma mensagem que chegou só para você, só quem mandou vê a resposta.</li>
    <li>Guardamos apenas seu primeiro nome, suas escolhas e suas mensagens. Nada de telefone. Se você ligar os avisos, guardamos também o endereço de avisos do seu aparelho, e ele é apagado quando você desliga.</li>
    <li>O app e os dados ficam na conta da moderadora. Quem administra o banco de dados tem acesso técnico a ele e se compromete a não consultar escolhas e remetentes.</li>
  </ul>{consent && <button className="btn" onClick={onConsent}>Li e aceito</button>}</div>);
}

export default function Home() {
  const [state, setState] = useState(null); // null carregando
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("inicio");
  const [toast, show] = useToast();
  const [marked, setMarked] = useState([]);
  const [qTo, setQTo] = useState(""); const [qText, setQText] = useState(""); const [mailText, setMailText] = useState("");
  const [answers, setAnswers] = useState({});
  const [guess, setGuess] = useState([]); const [pairA, setPairA] = useState(""); const [pairB, setPairB] = useState("");

  const load = useCallback(async keep => {
    const s = await api("status");
    if (!s.ok) { setState({ error: s.error }); return; }
    setState(s);
    if (s.me) {
      const d = await api("me");
      if (d.ok) { setData(d); if (keep !== true) setMarked(d.choices); }
    }
  }, [qTo]);
  useEffect(() => {
    load();
    // Ao voltar do WhatsApp para o app, mostra o que mudou.
    const back = () => { if (document.visibilityState === "visible") load(true); };
    document.addEventListener("visibilitychange", back); return () => document.removeEventListener("visibilitychange", back);
  }, []); // eslint-disable-line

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

  const dia = data.x.day;
  const semResposta = data.pv.filter(m => m.mine === null);
  const abertas = [
    // Primeiro o que é só da pessoa; por último, o que é do grupo.
    semResposta.length > 0 && { tab: "match", ic: "🎉", cor: "verde", agora: true, titulo: `Deu match com ${semResposta.map(m => m.name).join(" e ")}!`, texto: "Toque para dizer se autoriza a conversa no privado.", feito: false },
    dia.invited && { tab: "jogos", ic: "🔥", cor: "verde", titulo: "Você é a pessoa da vez!", texto: "O app sorteou você. Toque para responder se aceita.", feito: false },
    pending.length > 0 && { tab: "perguntas", ic: "💬", cor: "rosa", rotulo: "Para você", titulo: pending.length === 1 ? "Chegou uma mensagem anônima" : `Chegaram ${pending.length} mensagens anônimas`, texto: "", feito: false },
    data.round.open && { tab: "match", ic: "💌", cor: "verde", titulo: "Match secreto", texto: data.choices.length ? "Suas escolhas estão guardadas. Dá para mudar até fechar." : `Escolha até 3 pessoas em segredo${data.round.endsLabel ? ` até as ${data.round.endsLabel}` : ""}.`, feito: data.choices.length > 0, rotulo: data.available.me ? "Aberta agora" : "Aberta agora. Marque se está disponível" },
    !data.round.open && !data.available.me && { tab: "match", ic: "💌", cor: "verde", rotulo: "Marque se está disponível", titulo: "Próxima rodada do match", texto: "", feito: false, calma: true },
    data.anon.open && { tab: "perguntas", ic: K[data.anon.kind].ic, cor: "verde", titulo: data.anon.pairs ? "Elogio sorteado" : `Rodada de ${K[data.anon.kind].round}`, texto: data.anon.pairs && data.partner ? `Você elogia ${data.partner.name}!` : "Mande a sua, sem o seu nome.", feito: data.inRound > 0 },
    dia.name && { tab: "jogos", ic: "🔥", cor: "verde", titulo: dia.mine ? "Hoje quem abre o jogo é você!" : `Abre o Jogo, ${dia.name}!`, texto: dia.mine ? "As perguntas vão chegar no grupo." : dia.phase === "perguntas" ? "Mande a sua pergunta, sem o seu nome." : "As respostas estão no grupo. Corre lá!", feito: !dia.mine && dia.phase === "perguntas" && dia.sent > 0 },
  ].filter(Boolean);
  const pisca = t => abertas.some(o => o.tab === t && !o.feito && !o.calma) || (t === "perguntas" && pending.length > 0);
  const inicio = (<>
    <div className="card"><h2>Oi, {data.name} 🌻</h2><p>Aqui você conhece as pessoas do grupo sem exposição. Nada que você escolhe aparece para os outros sem o seu aceite.</p></div>
    {abertas.length > 0 ? <>{abertas.map(o => <button key={o.titulo} className={`aberta ${o.cor} ${o.feito ? "feito" : ""}`} onClick={() => { setTab(o.tab); window.scrollTo(0, 0); }}>
      <span className="ab-ic">{o.ic}</span><span className="ab-tx"><small>{o.feito ? "✓ Você já participou" : <><i className="ponto" />{o.rotulo || (o.agora || (o.tab === "jogos" && dia.invited) ? "Responda agora" : "Aberta agora")}</>}</small><b>{o.titulo}</b><span>{o.texto}</span></span><span className="ab-go">›</span></button>)}</>
      : <div className="card"><h2>Agora</h2><p>Nenhuma rodada aberta no momento. A moderadora avisa no grupo quando abrir.</p></div>}
    {data.mission.phase === "jogo" && data.myMission && <div className="card"><div className="msg rose">🤝 Você tem uma missão em dupla com {data.myMission.mates.join(" e ")}! Veja na aba Missão.</div></div>}
    <Avisos show={show} />
    {data.notices.length > 0 && <div className="card"><h2>Avisos</h2>{data.notices.map((n, i) => <div key={i} className="msg sage">{n.text}</div>)}</div>}
  </>);

  const picks = marked.filter(id => data.available.people.some(p => p.id === id));
  const changed = picks.length !== data.choices.length || picks.some(id => !data.choices.includes(id));
  const saved = data.available.people.filter(p => data.choices.includes(p.id)).map(p => p.name);
  const toggle = id => picks.includes(id) ? setMarked(picks.filter(x => x !== id))
    : picks.length >= data.maxChoices ? show(`Você já marcou ${data.maxChoices}. Toque em uma para desmarcar.`) : setMarked([...picks, id]);

  const match = (<div className="card"><h2>Match secreto{data.round.open ? ` · rodada ${data.round.number}` : ""}</h2>
    {data.matches.length > 0 && <div className="msg sage">🎉 Na rodada {data.lastClosed} você deu match com <b>{data.matches.join(", ")}</b>!</div>}
    {data.pv.map(m => <div key={m.id} className={m.mine === null ? "convite" : "msg"}>
      <b>💌 Você e {m.name}</b>
      {m.mine === null && <><span>{m.name} pode chamar você no privado do WhatsApp?</span>
        <div className="row"><button className="btn aceito" onClick={() => act("match_pv", { id: m.id, on: true }, "Autorizado")}>Autorizo</button><button className="btn ghost" onClick={() => act("match_pv", { id: m.id, on: false }, "Tudo bem, fica como está")}>Agora não</button></div>
        <small>Vale só entre vocês dois, mesmo que o privado não esteja liberado no grupo.</small></>}
      {m.mine !== null && <><div style={{ margin: "6px 0" }}>{m.mine ? `✅ Você autorizou ${m.name} a chamar você no privado.` : `Você ainda não autorizou ${m.name} a chamar você no privado.`}</div>
        <button className="btn small ghost" onClick={() => act("match_pv", { id: m.id, on: !m.mine }, m.mine ? "Autorização retirada" : "Autorizado")}>{m.mine ? "Retirar autorização" : "Autorizar agora"}</button></>}
      <div style={{ marginTop: 10 }}>{m.other ? m.mine ? <>💬 <b>Os dois autorizaram!</b> Quem quiser dá o primeiro oi no privado.</> : <>✅ <b>{m.name} autorizou você.</b> Se quiser, pode chamar no privado.</> : `⏳ ${m.name} ainda não autorizou você. Espere a autorização antes de chamar no privado.`}</div></div>)}
    {!data.available.me ? <div className="msg">
      <b>{data.round.open ? "A rodada está aberta. Quer participar?" : "Quer participar da próxima rodada?"}</b>
      <p style={{ margin: "6px 0 10px" }}>Toque em <b>Estou disponível</b>. O seu nome aparece para quem também está participando, e você vê quem está na rodada.</p>
      <button className="btn aceito" onClick={() => act("available", { on: true }, "Você está na rodada")}>Estou disponível</button>
      <p className="note" style={{ marginBottom: 0 }}>{data.available.people.length === 0 ? "Ninguém marcou ainda. Seja a primeira pessoa!" : data.available.people.length === 1 ? "1 pessoa já está disponível." : `${data.available.people.length} pessoas já estão disponíveis.`}</p></div>
    : (<>
      <div className="msg sage">✅ <b>Você está disponível</b> {data.round.open ? "nesta rodada." : "para a próxima rodada. A moderadora avisa no grupo quando abrir."}<div style={{ marginTop: 8 }}><button className="btn small ghost" onClick={() => act("available", { on: false }, "Tudo bem, você saiu da rodada")}>Sair da rodada</button></div></div>
      {data.round.open && <><div className="destaque"><b>Quem você quer conhecer melhor?</b><span>Não é compromisso nem convite para sair. É só um primeiro passo para a conversa.</span></div>
        <p>{data.round.endsLabel && <b>Aberta até as {data.round.endsLabel}. </b>}Marque <b>até {data.maxChoices} pessoas</b> e toque em Confirmar. Se alguém também escolher você, os dois recebem o aviso quando a rodada fechar. Se não, ninguém fica sabendo.</p></>}
      <p><b>Quem está participando ({data.available.people.length})</b></p>
      {data.available.people.length === 0 && <p className="note">Por enquanto, só você. Volte daqui a pouco para ver quem entrou.</p>}
      <div className="people">{data.available.people.map((p, i) => data.round.open ? <button key={p.id} className={`person ${marked.includes(p.id) ? "sel" : ""}`} aria-pressed={marked.includes(p.id)} onClick={() => toggle(p.id)}>{av(p.name, i)}<b>{p.name}</b>{marked.includes(p.id) && <span className="tique">✓</span>}</button> : <div key={p.id} className="person">{av(p.name, i)}<b>{p.name}</b></div>)}</div>
      {data.round.open && data.available.people.length > 0 && <><button className="btn" style={{ marginTop: 12 }} disabled={!changed} onClick={() => act("choose", { chosen: picks }, picks.length ? "Guardado em segredo" : "Você ficou sem escolhas")}>Confirmar{picks.length ? ` (${picks.length} de ${data.maxChoices})` : ""}</button>
        {changed && (data.choices.length > 0 || picks.length > 0) && <p className="note" style={{ marginTop: 10 }}>Falta tocar em Confirmar para guardar.</p>}
        {!changed && saved.length > 0 && <p className="ok" style={{ marginTop: 10 }}>✓ Guardado em segredo: {saved.join(", ")}.</p>}
        <p className="note">Pode entrar mais gente. Você pode mudar as escolhas até a rodada fechar.</p></>}</>)}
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

  const M = data.mission;
  const missao = (<div className="card"><h2>🤝 Missão em dupla</h2>
    <p>De vez em quando, o app sorteia uma dupla entre quem topou, e ela recebe uma missão leve para movimentar a conversa do grupo. Vocês combinam no privado e cumprem no grupo, de um jeito natural. No fim, a moderadora revela de surpresa.</p>
    {M.phase === "jogo" && data.myMission && <div className="msg rose">Sua dupla: <b>{data.myMission.mates.join(" e ")}</b><br /><b>Missão:</b> {data.myMission.text}<br /><span className="note">Combinem no privado e cumpram no grupo sem anunciar.</span></div>}
    {M.phase === "revelado" && M.result && <div className="msg sage">{M.result}</div>}
    {M.optin ? (<><div className="msg sage">✓ Você topou participar das missões. Ninguém vê quem topou, nem a moderadora.</div>
      <button className="btn small ghost" onClick={() => act("mission_optin", { on: false }, "Você saiu das missões")}>Não quero mais participar</button></>)
      : (<><p className="note">Ninguém vê quem topou, nem a moderadora.</p><button className="btn" onClick={() => act("mission_optin", { on: true }, "Combinado! Você entra nos próximos sorteios")}>Topo participar</button></>)}
  </div>);

  const regras = (<><Rules /><Avisos show={show} always />
    <div className="card"><h2>Sua conta</h2>
      <div className="row"><button className="btn ghost" onClick={async () => { await turnOff(); await api("logout"); location.reload(); }}>Sair deste celular</button>
        <button className="btn ghost" onClick={async () => { if (window.confirm && !window.confirm("Excluir seus dados? Isso apaga suas escolhas e perguntas.")) return; await api("delete_me"); location.reload(); }}>Excluir meus dados</button></div></div></>);

  const tabs = [["inicio", "🌻", "Início"], ["match", "💌", "Match"], ["perguntas", "🤫", "Anônimas"], ["missao", "🤝", "Missão"], ["jogos", "🔥", "Abre o Jogo"], ["regras", "🔒", "Regras"]];
  return (<><link rel="manifest" href="/juntoapp.webmanifest" /><div className="wrap">
    <header><h1>Juntô <span>Conexões</span></h1><div className="who">{data.name}</div></header>
    {{ inicio, match, perguntas, missao, jogos: <PartExtras x={data.x} act={act} />, regras }[tab]}
  </div>
    <nav><div className="in">{tabs.map(([k, ic, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); window.scrollTo(0, 0); }}><span className="ic">{ic}{pisca(k) && <i className={`ponto no-menu ${abertas.some(o => o.tab === k && !o.feito) ? "verde" : ""}`} />}</span>{l}</button>)}</div></nav>
    {toast && <div className="toast">{toast}</div>}</>);
}
