import { api, ApiError } from "../lib/api";
import { documentTitles, LegalDocument, type DocumentKey, type LegalPublication } from "./legal-document";
import type { ReactNode } from "react";

export async function LegalPublicPage({ section, children }: { section: DocumentKey; children?: ReactNode }) {
  let content: LegalPublication | undefined;
  let message = "";
  try {
    content = await api<LegalPublication>("/settings/legal", { signal: AbortSignal.timeout(3500) });
  } catch (error) {
    message = error instanceof ApiError && error.status === 404
      ? "Este documento aún no se ha publicado."
      : "No se pudo cargar el documento. Vuelve a intentarlo en unos minutos.";
  }
  return (
    <main className="page-shell legal-page">
      <p className="eyebrow">Legal</p>
      <h1>{documentTitles[section]}</h1>
      {content ? <LegalDocument content={content} section={section} /> : <p>{message}</p>}
      {children}
    </main>
  );
}
