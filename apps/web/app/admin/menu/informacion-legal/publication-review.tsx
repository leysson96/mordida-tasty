"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { api, ApiError } from "../../../../lib/api";
import { documentTitles, LegalDocument, type DocumentKey, type LegalDraft, type LegalPublication } from "../../../../components/legal-document";
import styles from "./editor.module.css";

export function PublicationReview({ draft, onPublished, onReload }: {
  draft: LegalDraft;
  onPublished: (publication: LegalPublication) => void;
  onReload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<DocumentKey>("privacy");
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const required = {
    "Nombre o razón social": draft.legalName, NIF: draft.taxId,
    "Domicilio fiscal": draft.fiscalAddress, "Correo de contacto": draft.contactEmail,
    ...Object.fromEntries((Object.keys(documentTitles) as DocumentKey[]).map(key => [documentTitles[key], draft[key]])),
  };
  const missing = Object.entries(required).filter(([, text]) => !text.trim()).map(([label]) => label);

  function toggle(next: boolean) {
    if (busy) return;
    setOpen(next);
    setApproved(false);
    setSection("privacy");
    setError("");
    if (!next && stale) onReload();
    setStale(false);
  }

  async function publish() {
    if (busy || stale || !approved || missing.length) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<LegalPublication>("/admin/settings/legal-publication", {
        method: "PUT", body: JSON.stringify({ revision: draft.revision, approved }),
      });
      setOpen(false);
      onPublished(result);
    } catch (err) {
      setStale(err instanceof ApiError && err.status === 409);
      setError(err instanceof Error ? err.message : "No se pudo publicar.");
    } finally {
      setBusy(false);
    }
  }

  return <Dialog.Root open={open} onOpenChange={toggle}>
    <Dialog.Trigger className="button secondary">Revisar borrador</Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="cookie-dialog-overlay" />
      <Dialog.Content className={`cookie-dialog-content ${styles.editor}`}>
        <Dialog.Title>Revisar borrador</Dialog.Title>
        <Dialog.Description>Revisión {draft.revision}. Los tres documentos se publicarán juntos.</Dialog.Description>
        <label htmlFor="legal-preview-document">Documento</label>
          <select id="legal-preview-document" value={section} onChange={event => setSection(event.target.value as DocumentKey)}>
            {(Object.keys(documentTitles) as DocumentKey[]).map(key =>
              <option value={key} key={key}>{documentTitles[key]}</option>)}
          </select>
        <h2>{documentTitles[section]}</h2>
        <LegalDocument content={draft} section={section} />
        {missing.length > 0 && <p>Falta completar: {missing.join(", ")}.</p>}
        <label className="checkbox-row">
          <input type="checkbox" checked={approved} disabled={busy || stale || Boolean(missing.length)}
            onChange={event => setApproved(event.target.checked)} />
          Confirmo que el responsable ha revisado y aprobado esta versión de los tres documentos.
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="form-actions">
          <Dialog.Close className="button secondary" disabled={busy}>{stale ? "Cerrar y recargar" : "Volver"}</Dialog.Close>
          <button type="button" className="button primary" disabled={!approved || busy || stale || Boolean(missing.length)}
            onClick={publish}>{busy ? "Publicando…" : "Publicar los tres documentos"}</button>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
