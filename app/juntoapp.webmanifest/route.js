export const dynamic = "force-static";
export function GET() {
  return new Response(JSON.stringify({
    name: "Juntô Conexões", short_name: "Juntô", id: "/", start_url: "/", scope: "/", display: "standalone", lang: "pt-BR",
    background_color: "#f7f3ef", theme_color: "#f7f3ef", icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png" }],
  }), { headers: { "Content-Type": "application/manifest+json" } });
}
