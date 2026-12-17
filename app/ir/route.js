// Link curto que abre, no GitHub da própria pessoa, a tela de atualização já preenchida.
import { WORKFLOW } from "../../lib/atualizar";
export const dynamic = "force-dynamic";
export function GET(req) {
  const c = new URL(req.url).searchParams.get("c") || "";
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(c)) return Response.redirect(new URL("/atualizar", req.url), 302);
  return Response.redirect(`https://github.com/${c}/junto-conexoes/new/main?filename=${encodeURIComponent(".github/workflows/atualizar.yml")}&value=${encodeURIComponent(WORKFLOW)}`, 302);
}
