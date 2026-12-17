import { WORKFLOW } from "../../lib/atualizar";
import Form from "./form";
export const metadata = { title: "Atualizar o Juntô Conexões", robots: { index: false } };
export default function Page() { return <Form texto={WORKFLOW} />; }
