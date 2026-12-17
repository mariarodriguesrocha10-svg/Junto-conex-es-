"use client";
import { useState } from "react";
export function PartExtras({ x, act }) {
  const [q, setQ] = useState(""); const d = x.day;
  return (<div className="card"><h2>🔥 Abre o Jogo!</h2>
    <p>É a sua chance de conhecer melhor alguém do grupo. Uma pessoa por vez responde às perguntas de todo mundo. Se for alguém do seu interesse, aproveita!</p>
    <details className="como" open={!d.name && !d.invited}><summary>Como funciona</summary><ol className="steps">
      <li><b>Quem quer participar</b> toca em "Quero abrir o jogo" e entra na lista.</li>
      <li><b>O app sorteia</b> uma pessoa da lista.</li>
      <li><b>A pessoa sorteada</b> entra aqui e responde se aceita.</li>
      <li><b>Você manda a sua pergunta</b> por aqui, sem aparecer o seu nome.</li>
      <li><b>A pessoa responde</b> lá no grupo.</li></ol></details>
    {d.invited && <div className="convite"><b>🔥 Você é a pessoa da vez!</b><span>O app sorteou você. O grupo vai mandar perguntas leves, e você responde lá no grupo. Topa hoje?</span>
      <div className="row"><button className="btn aceito" onClick={() => act("day_accept", {}, "Oba! Hoje é a sua vez")}>Aceito!</button><button className="btn ghost" onClick={() => act("day_decline", {}, "Tudo bem, fica para outro dia")}>Hoje não</button></div>
      <small>Se não puder hoje, só a moderadora fica sabendo.</small></div>}
    {d.name && <div className="vez"><small>A pessoa da vez</small><b>{d.mine ? "Você!" : d.name}</b></div>}
    {d.name && d.mine && <div className="msg rose">As perguntas vão chegar no grupo, uma de cada vez. Responda por lá, por texto ou áudio. Se não quiser responder alguma, é só dizer "passo".</div>}
    {d.name && !d.mine && d.phase === "perguntas" && <><div className="msg rose">O que você quer saber sobre <b>{d.name}</b>?</div>
      <div className="field"><span>Sua pergunta</span><textarea maxLength={200} value={q} onChange={e => setQ(e.target.value)} placeholder="Ex.: Que lugar de BH você mostraria para alguém especial?" /></div>
      <button className="btn" disabled={d.sent >= 2 || q.trim().length < 5} onClick={async () => { if (await act("day_ask", { text: q }, "Enviada, sem o seu nome")) setQ(""); }}>Enviar sem o meu nome</button>
      <p className="note">{d.sent >= 2 ? "Você já mandou 2 perguntas hoje." : `Você pode mandar mais ${2 - d.sent}.`} A moderadora aprova antes, sem ver quem mandou.</p></>}
    {d.name && !d.mine && d.phase === "respostas" && <div className="msg rose">As perguntas já estão no grupo. Corre lá!</div>}
    {d.optin ? <><div className="msg sage">✓ Você está na lista. Se você for sorteado, o convite aparece aqui para você aceitar ou não.</div><button className="btn small ghost" onClick={() => act("day_optin", { on: false }, "Você saiu da lista")}>Sair da lista</button></>
      : <><p className="note">Quer ser a pessoa da vez? Se for sorteado, você ainda pode deixar para outro dia. O grupo não vê quem está na lista.</p><button className="btn alt" onClick={() => act("day_optin", { on: true }, "Pronto! Você entrou na lista")}>Quero abrir o jogo</button></>}
  </div>);
}

export function ModExtras({ x, act, copy }) {
  const [bank, setBank] = useState(null);
  const d = x.day; const cur = d.cards[d.at];
  return (<div className="card"><h2>🔥 Abre o Jogo!</h2>
    {!d.phase && <><p><b>{d.count}</b> {d.count === 1 ? "pessoa está" : "pessoas estão"} na lista para participar.</p>
      <ol className="steps"><li><b>O app sorteia.</b> Ninguém escolhe, nem você.</li><li><b>Você avisa</b> a pessoa no WhatsApp, e <b>ela responde no app</b> se aceita.</li><li><b>O grupo manda perguntas</b> sem o nome, e você aprova.</li><li><b>Você cola</b> uma pergunta por vez, e a pessoa responde no grupo.</li></ol>
      <div className="msg sage"><b>E se ninguém mandar pergunta?</b><br />Fique tranquila: o app escolhe as perguntas e completa as 6. Assim não fica um vazio no grupo, e a pessoa da vez não passa vergonha.</div>
      <button className="btn lav" disabled={!d.count} onClick={() => act("day_draw", {}, "Sorteio feito")}>🎲 Sortear a pessoa</button></>}
    {d.phase === "convite" && <><p className="passo">Passo 2 de 4: esperar a resposta</p><div className="vez espera"><small>O app sorteou</small><b>{d.name}</b><span>⏳ Ainda não respondeu</span></div>
      <p>O app não apita no celular. Mande este aviso no WhatsApp de {d.name}:</p>
      <div className="msg">{d.invite}<div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => copy(d.invite)}>Copiar</button></div></div>
      <p className="note">Quem aceita ou não é {d.name}, no próprio app. A resposta aparece aqui.</p>
      <button className="btn small ghost" style={{ marginTop: 10 }} onClick={() => act("day_noreply", {}, "")}>Não respondeu até o fim do dia</button></>}
    {d.phase === "recusado" && <><div className="vez nao"><small>Resposta</small><b>{d.name} não pode hoje</b><span>O grupo não fica sabendo.</span></div><button className="btn lav" onClick={() => act("day_draw", {}, "Sorteio feito")}>🎲 Sortear de novo</button> <button className="btn ghost" onClick={() => act("day_end", { cancel: true }, "Tudo bem, fica para outro dia")}>Deixar para outro dia</button></>}
    {d.phase === "perguntas" && <><p className="passo">Passo 3 de 4: receber as perguntas</p><div className="vez"><small>Resposta</small><b>✅ {d.name} aceitou!</b></div><p>Copie o aviso e cole no grupo:</p>
      <div className="msg sage">{d.call}<div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => copy(d.call)}>Copiar</button></div></div>
      <p><b>Perguntas que chegaram</b> (você não vê quem mandou)</p>
      {d.pending.length === 0 && <p className="note">Nenhuma esperando aprovação.</p>}
      {d.pending.map(p => <div key={p.id} className="msg">“{p.text}”<div className="row" style={{ marginTop: 8 }}><button className="btn small alt" onClick={() => act("day_ok", { id: p.id, ok: true }, "Pergunta aprovada")}>Aprovar</button><button className="btn small ghost" onClick={() => act("day_ok", { id: p.id, ok: false }, "Recusada")}>Recusar</button></div></div>)}
      <div className="msg sage"><b>Aprovadas: {d.okCount} de 5</b><br />{d.okCount === 0 ? "Se não chegar nenhuma, pode começar do mesmo jeito: o app escolhe todas." : d.okCount < 5 ? `Pode começar quando quiser: o app escolhe ${5 - d.okCount === 1 ? "a que falta" : `as ${5 - d.okCount} que faltam`}.` : "Já tem todas as do grupo."} A última pergunta é sempre do app. São 6 no total, e ninguém fica sabendo quantas chegaram.</div>
      <button className="btn" onClick={() => act("day_start", {}, "Vamos lá!")}>Começar as perguntas</button></>}
    {d.phase === "respostas" && <><p className="passo">Passo 4 de 4: fazer as perguntas</p><p>Copie, cole no grupo e espere <b>{d.name}</b> responder. Só depois passe para a próxima.</p>
      <div className="msg sage">{cur}<div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => copy(cur)}>Copiar</button>
        {d.at < d.cards.length - 1 ? <button className="btn small ghost" onClick={() => act("day_next", {}, "")}>Próxima pergunta</button> : <button className="btn small ghost" onClick={() => act("day_end", {}, "Encerrado")}>Encerrar</button>}</div></div>
      <button className="btn small ghost" onClick={() => act("day_swap", {}, "Pergunta trocada")}>🔄 Trocar esta pergunta</button></>}
    {(d.phase === "perguntas" || d.phase === "respostas") && <div style={{ marginTop: 10 }}><button className="btn small ghost" onClick={() => act("day_end", { cancel: true }, "Cancelado")}>Cancelar</button></div>}
    <details style={{ marginTop: 12 }} onToggle={e => { if (e.target.open && bank === null) setBank(d.bank); }}><summary className="note" style={{ cursor: "pointer" }}>Editar as perguntas do app</summary>
      {bank !== null && <div className="field"><span>Uma pergunta por linha</span><textarea style={{ minHeight: 200 }} value={bank} onChange={e => setBank(e.target.value)} /><button className="btn small ghost" style={{ marginTop: 6 }} onClick={() => act("day_bank", { text: bank }, "Lista salva")}>Salvar</button></div>}</details>
  </div>);
}
