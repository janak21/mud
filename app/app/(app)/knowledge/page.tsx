import { redirect } from "next/navigation";

// Knowledge opens on the company, the page everything else hangs from.
export default function KnowledgeIndex() {
  redirect("/knowledge/company");
}
