import "./globals.css";
export const metadata = { title: "Juntô Conexões", description: "Match secreto e perguntas anônimas do grupo Juntô" };
export const viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f3ef" };
export default function RootLayout({ children }) {
  return (<html lang="pt-BR"><body>{children}</body></html>);
}
