import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { q, getSetting, setSetting, hasDatabase } from "../../../lib/db";
import { hashPassword, checkPassword, setSession, readSession, clearSession, newCode } from "../../../lib/auth";

export const dynamic = "force-dynamic";

const ok = (data = {}) => NextResponse.json({ ok: true, ...data });
const fail = (msg, status = 400) => NextResponse.json({ ok: false, error: msg }, { status });
const clean = (s, max) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

const SIGN = "\n\n📲 Enviado pelo app Juntô Conexões";
const post = text => q("insert into jc_posts(text) values($1)", [text + SIGN]);
const hora = ms => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

async function closeRound(number) {
  const pairs = await q(`select a.chooser as a, a.chosen as b from jc_choices a join jc_choices b
                         on a.round=b.round and a.chooser=b.chosen and b.chooser=a.chosen
                         where a.round=$1 and a.chooser < a.chosen`, [number]);
  for (const p of pairs) {
    await q("insert into jc_matches(round,a,b) values($1,$2,$3) on conflict do nothing", [number, p.a, p.b]);
    const names = await q("select id,name from jc_participants where id in ($1,$2)", [p.a, p.b]);
    const nameOf = id => names.find(n => n.id === id)?.name || "alguém";
    await q("insert into jc_notices(participant,text) values($1,$2),($3,$4)", [
      p.a, `💌 Deu match com ${nameOf(p.b)}! Vocês dois se escolheram nesta rodada. Que tal puxar conversa no privado?`,
      p.b, `💌 Deu match com ${nameOf(p.a)}! Vocês dois se escolheram nesta rodada. Que tal puxar conversa no privado?`]);
  }
  await setSetting("round_open", "0");
  await setSetting("round_ends", "");
  await post(
    `💌 Rodada ${number} do match secreto encerrada: ${pairs.length} ${pairs.length === 1 ? "match" : "matches"}! Quem deu match já foi avisado em segredo no app.`);
  return pairs.length;
}

async function roundInfo() {
  const n = parseInt((await getSetting("round")) || "0", 10);
  let open = ((await getSetting("round_open")) ?? "0") === "1";
  const ends = parseInt((await getSetting("round_ends")) || "0", 10) || null;
  if (open && ends && Date.now() > ends) { await closeRound(n); open = false; }
  return { number: n, open, ends: open ? ends : null, endsLabel: open && ends ? hora(ends) : null };
}

const KINDS = ["pergunta", "elogio", "cantada"];
const HEAD = { pergunta: "❓ Pergunta anônima", elogio: "🌷 Elogio anônimo", cantada: "😏 Cantada anônima" };
const ROUND_NAME = { pergunta: "pergunta anônima", elogio: "elogio anônimo", cantada: "cantada anônima" };

async function anonInfo() {
  const kind = (await getSetting("anon_kind")) || "";
  return {
    number: parseInt((await getSetting("anon_round")) || "0", 10),
    open: KINDS.includes(kind),
    kind: KINDS.includes(kind) ? kind : null,
    dest: (await getSetting("anon_dest")) === "pessoa" ? "pessoa" : "grupo",
    pairs: KINDS.includes(kind) && (await getSetting("anon_pairs")) === "1",
  };
}

async function participant() {
  const v = await readSession("jc_p");
  if (!v) return null;
  const rows = await q("select id,name,consented_at from jc_participants where id=$1", [parseInt(v, 10)]);
  return rows[0] || null;
}

async function isAdmin() {
  const v = await readSession("jc_a");
  if (!v) return false;
  return v === ((await getSetting("admin_version")) || "1");
}

export async function POST(req, { params }) {
  const { action } = await params;
  if (!hasDatabase()) return fail("Banco de dados ainda não conectado.", 503);
  let body = {};
  try { body = await req.json(); } catch {}

  try {
    // ---------- públicas ----------
    // Recuperação de senha: só quem administra o projeto na Vercel pode criar a variável MODERADORA_RESET.
    // Cada palavra diferente libera uma única troca de senha.
    const resetWord = (process.env.MODERADORA_RESET || "").trim();
    const resetOpen = Boolean(resetWord) && resetWord !== (await getSetting("reset_used"));
    if (action === "status") {
      const setup = Boolean(await getSetting("admin_hash")) && !resetOpen;
      const me = await participant();
      return ok({ setup, me: me ? { name: me.name, consented: Boolean(me.consented_at) } : null, admin: await isAdmin() });
    }
    if (action === "setup") {
      if ((await getSetting("admin_hash")) && !resetOpen) return fail("A moderadora já foi configurada.");
      const pw = String(body.password || "");
      if (pw.length < 8) return fail("A senha precisa ter pelo menos 8 caracteres.");
      const v = String(parseInt((await getSetting("admin_version")) || "0", 10) + 1);
      await setSetting("admin_hash", hashPassword(pw));
      await setSetting("admin_version", v);
      if (resetOpen) await setSetting("reset_used", resetWord);
      await setSession("jc_a", v);
      return ok();
    }
    if (action === "login") {
      const code = clean(body.code, 20).toUpperCase().replace(/^JUNTO-?/, "JUNTO-");
      const rows = await q("select id from jc_participants where code=$1", [code]);
      if (!rows[0]) { await new Promise(r => setTimeout(r, 800)); return fail("Código não encontrado. Confira com a moderadora."); }
      await setSession("jc_p", String(rows[0].id));
      return ok();
    }
    if (action === "logout") { await clearSession("jc_p"); return ok(); }
    if (action === "admin_login") {
      if (!checkPassword(String(body.password || ""), await getSetting("admin_hash"))) { await new Promise(r => setTimeout(r, 800)); return fail("Senha incorreta."); }
      await setSession("jc_a", (await getSetting("admin_version")) || "1");
      return ok();
    }
    if (action === "admin_logout") { await clearSession("jc_a"); return ok(); }

    // ---------- participante ----------
    const participantActions = ["me", "consent", "choose", "ask", "answer", "report", "mail", "delete_me"];
    if (participantActions.includes(action)) {
      const me = await participant();
      if (!me) return fail("Entre com seu código.", 401);
      if (action !== "consent" && action !== "me" && action !== "delete_me" && !me.consented_at) return fail("Aceite as regras primeiro.");
      const round = await roundInfo();

      if (action === "consent") { await q("update jc_participants set consented_at=now() where id=$1", [me.id]); return ok(); }

      if (action === "me") {
        const people = await q("select id,name from jc_participants where id<>$1 order by name", [me.id]);
        const choice = await q("select chosen from jc_choices where round=$1 and chooser=$2", [round.number, me.id]);
        const lastClosed = round.open ? round.number - 1 : round.number;
        const matches = await q(
          `select p.name from jc_matches m join jc_participants p on p.id = case when m.a=$1 then m.b else m.a end
           where m.round=$2 and (m.a=$1 or m.b=$1)`, [me.id, lastClosed]);
        const sent = await q(
          `select q.text, q.kind, q.dest, p.name as recipient, q.status, q.answer_mode,
                  case when q.answer_mode in ('publica','privada') then q.answer end as answer
           from jc_questions q join jc_participants p on p.id=q.recipient where q.sender=$1 order by q.created_at desc limit 30`, [me.id]);
        const received = await q(
          `select id, kind, dest, text, answer, answer_mode from jc_questions where recipient=$1 and status in ('aprovada') order by created_at desc limit 30`, [me.id]);
        const notices = await q("select text, created_at from jc_notices where participant=$1 order by created_at desc limit 20", [me.id]);
        const anon = await anonInfo();
        const partner = anon.pairs ? (await q("select p.id,p.name from jc_pairs x join jc_participants p on p.id=x.receiver where x.anon_round=$1 and x.giver=$2", [anon.number, me.id]))[0] || null : null;
        const inRound = anon.open ? (await q("select count(*)::int as n from jc_questions where sender=$1 and anon_round=$2", [me.id, anon.number]))[0].n : 0;
        return ok({ anon, inRound, partner,
          name: me.name, consented: Boolean(me.consented_at), round, lastClosed,
          choice: choice[0] ? (choice[0].chosen ?? "ninguem") : null,
          matches: matches.map(m => m.name), people, sent, received, notices,
        });
      }
      if (action === "choose") {
        if (!round.open) return fail("A rodada está fechada. Aguarde a próxima.");
        let chosen = body.chosen === "ninguem" || body.chosen == null ? null : parseInt(body.chosen, 10);
        if (chosen === me.id) return fail("Escolha outra pessoa.");
        if (chosen !== null) {
          const ex = await q("select id from jc_participants where id=$1", [chosen]);
          if (!ex[0]) return fail("Pessoa não encontrada.");
        }
        await q(`insert into jc_choices(round,chooser,chosen) values($1,$2,$3)
                 on conflict(round,chooser) do update set chosen=excluded.chosen`, [round.number, me.id, chosen]);
        return ok();
      }
      if (action === "ask") {
        const anon = await anonInfo();
        if (!anon.open) return fail("Nenhuma rodada anônima aberta agora. A moderadora avisa no grupo quando abrir.");
        const text = clean(body.text, 200);
        const to = parseInt(body.to, 10);
        if (text.length < 5) return fail("Escreva a mensagem.");
        if (to === me.id) return fail("Escolha outra pessoa.");
        const sentN = await q("select count(*)::int as n from jc_questions where sender=$1 and anon_round=$2", [me.id, anon.number]);
        const max = anon.pairs ? 1 : 3;
        if (sentN[0].n >= max) return fail(anon.pairs ? "Você já mandou o seu elogio nesta rodada." : "Você já mandou 3 mensagens nesta rodada.");
        if (anon.pairs) {
          const pr = await q("select receiver from jc_pairs where anon_round=$1 and giver=$2", [anon.number, me.id]);
          if (!pr[0] || pr[0].receiver !== to) return fail("Nesta rodada, o app sorteou quem você elogia.");
        }
        const ex = await q("select id from jc_participants where id=$1", [to]);
        if (!ex[0]) return fail("Pessoa não encontrada.");
        await q("insert into jc_questions(sender,recipient,text,kind,dest,anon_round) values($1,$2,$3,$4,$5,$6)", [me.id, to, text, anon.kind, anon.dest, anon.number]);
        return ok();
      }
      if (action === "answer") {
        const id = parseInt(body.id, 10);
        const mode = ["privada", "dispensada"].includes(body.mode) ? body.mode : null;
        if (!mode) return fail("Opção inválida.");
        const rows = await q("select id from jc_questions where id=$1 and recipient=$2 and status='aprovada' and answer_mode is null", [id, me.id]);
        if (!rows[0]) return fail("Mensagem não encontrada.");
        const answer = mode === "dispensada" ? null : (clean(body.answer, 500) || null);
        await q("update jc_questions set answer=$1, answer_mode=$2 where id=$3", [answer, mode, id]);
        return ok();
      }
      if (action === "report") {
        const id = parseInt(body.id, 10);
        const r = await q("update jc_questions set status='denunciada' where id=$1 and recipient=$2 and status='aprovada' returning id", [id, me.id]);
        if (!r[0]) return fail("Mensagem não encontrada.");
        return ok();
      }
      if (action === "mail") {
        const text = clean(body.text, 600);
        if (text.length < 3) return fail("Escreva a mensagem.");
        await q("insert into jc_mail(text) values($1)", [text]);
        return ok();
      }
      if (action === "delete_me") {
        await q("delete from jc_participants where id=$1", [me.id]);
        await clearSession("jc_p");
        return ok();
      }
    }

    // ---------- moderadora ----------
    if (!(await isAdmin())) return fail("Acesso da moderadora necessário.", 401);
    const round = await roundInfo();

    if (action === "admin_data") {
      const participants = await q("select id,name,code,(consented_at is not null) as consented from jc_participants order by name");
      const choices = await q("select count(*)::int as n from jc_choices where round=$1", [round.number]);
      const lastClosed = round.open ? round.number - 1 : round.number;
      const matches = await q("select count(*)::int as n from jc_matches where round=$1", [lastClosed]);
      const pending = await q(`select q.id,q.text,q.kind,q.dest,p.name as recipient from jc_questions q join jc_participants p on p.id=q.recipient
                               where q.status='pendente' order by q.created_at`);
      const reports = await q(`select q.id,q.text,q.kind,p.name as recipient from jc_questions q join jc_participants p on p.id=q.recipient
                               where q.status='denunciada' order by q.created_at`);
      const mail = await q("select id,text,read,created_at from jc_mail order by created_at desc limit 50");
      const posts = await q("select id,text from jc_posts where done=false order by created_at");
      const ever = await q("select distinct chooser from jc_choices");
      const everSet = new Set(ever.map(r => r.chooser));
      const entered = participants.filter(p => p.consented);
      const lastRound = round.open ? round.number : round.number;
      const inLast = lastRound > 0 ? (await q("select count(*)::int as n from jc_choices where round=$1", [lastRound]))[0].n : 0;
      const participation = {
        total: participants.length,
        entered: entered.length,
        rounds: round.number,
        lastRound, inLast,
        everCount: entered.filter(p => everSet.has(p.id)).length,
        notEntered: participants.filter(p => !p.consented).map(p => p.name),
        neverParticipated: round.number > 0 ? entered.filter(p => !everSet.has(p.id)).map(p => p.name) : [],
      };
      return ok({ round, anon: await anonInfo(), stats: { participants: participants.length, choices: choices[0].n, matches: matches[0].n, lastClosed }, participation, participants, pending, reports, mail, posts });
    }
    if (action === "add_people") {
      const names = String(body.names || "").split(/\n|,/).map(n => clean(n, 40)).filter(Boolean).slice(0, 100);
      const created = [];
      for (const name of names) {
        for (let t = 0; t < 5; t++) {
          const code = newCode();
          try { await q("insert into jc_participants(name,code) values($1,$2)", [name, code]); created.push({ name, code }); break; }
          catch (e) { if (e.code !== "23505") throw e; }
        }
      }
      return ok({ created });
    }
    if (action === "remove_person") { await q("delete from jc_participants where id=$1", [parseInt(body.id, 10)]); return ok(); }
    if (action === "new_code") {
      const code = newCode();
      await q("update jc_participants set code=$1 where id=$2", [code, parseInt(body.id, 10)]);
      return ok({ code });
    }
    if (action === "reject") {
      await q("update jc_questions set status='recusada' where id=$1 and status='pendente'", [parseInt(body.id, 10)]);
      return ok();
    }
    if (action === "approve") {
      const dest = body.dest === "pessoa" ? "pessoa" : "grupo";
      const rows = await q(`update jc_questions q set status='aprovada', dest=$2, answer_mode=case when $2='grupo' then 'grupo' else null end
                            from jc_participants p where q.id=$1 and q.status='pendente' and p.id=q.recipient
                            returning q.kind, q.text, p.name`, [parseInt(body.id, 10), dest]);
      if (!rows[0]) return fail("Mensagem não encontrada.");
      if (dest === "grupo") await post(`${HEAD[rows[0].kind] || HEAD.pergunta} para ${rows[0].name}: "${rows[0].text}"`);
      return ok();
    }
    if (action === "anon_open") {
      const anon = await anonInfo();
      if (anon.open) return fail("Já tem uma rodada anônima aberta.");
      const kind = KINDS.includes(body.kind) ? body.kind : null;
      if (!kind) return fail("Escolha o tipo da rodada.");
      const dest = body.dest === "pessoa" ? "pessoa" : "grupo";
      const pairs = kind === "elogio" && Boolean(body.pairs);
      const next = anon.number + 1;
      if (pairs) {
        // Sorteio puramente aleatório entre quem já entrou no app. Não usa escolhas do match.
        const ids = (await q("select id from jc_participants where consented_at is not null")).map(r => r.id);
        if (ids.length < 2) return fail("Precisa de pelo menos 2 pessoas que já entraram no app.");
        for (let i = ids.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
        // Cada um elogia o próximo da roda sorteada: ninguém fica sem elogiar nem sem ser elogiado.
        const names = Object.fromEntries((await q("select id,name from jc_participants where id = any($1)", [ids])).map(r => [r.id, r.name]));
        for (let i = 0; i < ids.length; i++) {
          const to = ids[(i + 1) % ids.length];
          await q("insert into jc_pairs(anon_round,giver,receiver) values($1,$2,$3)", [next, ids[i], to]);
          await q("insert into jc_notices(participant,text) values($1,$2)", [ids[i], `🌷 Rodada de elogio sorteado: o app sorteou você para elogiar ${names[to]}! Mande o seu elogio na aba Anônimas.`]);
        }
      }
      await setSetting("anon_round", next);
      await setSetting("anon_kind", kind);
      await setSetting("anon_dest", dest);
      await setSetting("anon_pairs", pairs ? "1" : "0");
      if (pairs) await post(`🌷 Rodada de elogio sorteado aberta! O app sorteou, ao acaso, quem elogia quem. Cada um já pode ver no app a pessoa que tirou. ` +
        (dest === "grupo" ? "Os elogios aprovados vão aparecer aqui no grupo. 👀" : "Cada elogio aprovado chega só para a pessoa, no app."));
      else await post(`${HEAD[kind].split(" ")[0]} Rodada de ${ROUND_NAME[kind]} aberta! Entre no app e mande a sua, sem o seu nome. ` +
        (dest === "grupo" ? "As mensagens aprovadas vão aparecer aqui no grupo. 👀" : "Cada mensagem aprovada chega só para a pessoa, no app."));
      return ok();
    }
    if (action === "anon_close") {
      await setSetting("anon_kind", "");
      return ok();
    }
    if (action === "warn" || action === "archive") {
      const id = parseInt(body.id, 10);
      const rows = await q("update jc_questions set status=$1 where id=$2 and status='denunciada' returning sender", [action === "warn" ? "advertida" : "arquivada", id]);
      if (action === "warn" && rows[0] && rows[0].sender) {
        await q("insert into jc_notices(participant,text) values($1,$2)", [rows[0].sender,
          "Uma mensagem anônima que você enviou foi considerada inadequada. Lembre das regras do grupo: respeito sempre. 🌿"]);
      }
      return ok();
    }
    if (action === "mail_read") { await q("update jc_mail set read=true where id=$1", [parseInt(body.id, 10)]); return ok(); }
    if (action === "post_done") { await q("update jc_posts set done=true where id=$1", [parseInt(body.id, 10)]); return ok(); }
    if (action === "round_close") {
      if (!round.open) return fail("A rodada já está fechada.");
      const n = await closeRound(round.number);
      return ok({ matches: n });
    }
    if (action === "round_open") {
      if (round.open) return fail("A rodada já está aberta.");
      const h = parseFloat(body.hours) || 0;
      const ends = h > 0 ? Date.now() + Math.min(Math.max(h, 0.5), 24) * 3600 * 1000 : null;
      const next = round.number + 1;
      await setSetting("round", next);
      await setSetting("round_open", "1");
      await setSetting("round_ends", ends ? String(ends) : "");
      await post(`💌 Rodada ${next} do match secreto aberta${ends ? ` até as ${hora(ends)}` : ""}! Entre no app e faça sua escolha. Só quem se escolher de volta fica sabendo.`);
      return ok();
    }
    if (action === "change_password") {
      if (!checkPassword(String(body.old || ""), await getSetting("admin_hash"))) return fail("Senha atual incorreta.");
      const pw = String(body.password || "");
      if (pw.length < 8) return fail("A nova senha precisa ter pelo menos 8 caracteres.");
      const v = String(parseInt((await getSetting("admin_version")) || "1", 10) + 1);
      await setSetting("admin_hash", hashPassword(pw));
      await setSetting("admin_version", v);
      await setSession("jc_a", v);
      return ok();
    }
    return fail("Ação desconhecida.", 404);
  } catch (e) {
    console.error(e);
    return fail("Algo deu errado. Tente de novo em instantes.", 500);
  }
}

export async function GET(req, ctx) {
  const { action } = await ctx.params;
  if (action !== "status") return fail("Use POST.", 405);
  return POST(req, ctx);
}
