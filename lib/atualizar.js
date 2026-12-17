// Atualização pelo GitHub da própria moderadora. Nada roda sozinho: só quando ela salva este arquivo pela primeira vez ou toca em "Run workflow".
import atual from "./versao.json";
import marca from "./ligado.json";

const ORIGEM = "mariarodriguesrocha10-svg/Junto-conex-es-";
export const WORKFLOW = `name: Atualizar o app

# So roda quando a dona deste projeto salva este arquivo ou toca em "Run workflow".
on:
  workflow_dispatch:
  push:
    paths: [".github/workflows/atualizar.yml"]

permissions:
  contents: write

jobs:
  atualizar:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Trazer a versao nova
        env:
          QUEM: \${{ github.actor }}
          QUEM_ID: \${{ github.actor_id }}
        run: |
          set -e
          git clone --depth 1 https://github.com/${ORIGEM}.git /tmp/nova
          test -f /tmp/nova/app/page.js
          test -f /tmp/nova/lib/db.js
          rm -rf app lib
          cp -r /tmp/nova/app /tmp/nova/lib /tmp/nova/package.json /tmp/nova/package-lock.json /tmp/nova/next.config.mjs .
          echo '{ "ligado": true }' > lib/ligado.json
          git config user.name "$QUEM"
          git config user.email "$QUEM_ID+$QUEM@users.noreply.github.com"
          git add -A app lib package.json package-lock.json next.config.mjs
          git diff --cached --quiet && echo "Ja esta na ultima versao" && exit 0
          git commit -m "Atualizacao do app"
          git push
`;

export async function updateInfo(ready) {
  const { VERCEL_GIT_REPO_OWNER: dona, VERCEL_GIT_REPO_SLUG: repo, VERCEL_GIT_COMMIT_REF: ramo } = process.env;
  const base = dona && repo ? `https://github.com/${dona}/${repo}` : "";
  let nova = null;
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${ORIGEM}/main/lib/versao.json`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    const j = r.ok ? await r.json() : null;
    if (j && Number.isInteger(j.numero) && j.numero > atual.numero) nova = { numero: j.numero, novidades: (Array.isArray(j.novidades) ? j.novidades : []).slice(0, 10).map(x => String(x).slice(0, 200)) };
  } catch {}
  return {
    numero: atual.numero, nova, ready: ready || marca.ligado, fixo: marca.ligado,
    ligar: base && `${base}/new/${encodeURIComponent(ramo || "main")}?filename=${encodeURIComponent(".github/workflows/atualizar.yml")}&value=${encodeURIComponent(WORKFLOW)}`,
    atualizar: base && `${base}/actions/workflows/atualizar.yml`,
  };
}
