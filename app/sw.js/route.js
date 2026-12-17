// Recebe os avisos no celular, mesmo com o app fechado.
const SW = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "Juntô Conexões", { body: d.body || "Tem novidade no app.", icon: "/icon.png", tag: d.tag || "junto", renotify: true }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => {
    const c = l.find(w => new URL(w.url).pathname === "/");
    return c ? c.focus() : self.clients.openWindow("/");
  }));
});
`;
export const dynamic = "force-static";
export function GET() { return new Response(SW, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache" } }); }
