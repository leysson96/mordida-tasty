"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../../../../lib/api";
import styles from "./editor.module.css";
import { PublicationReview } from "./publication-review";
import type { LegalDraft as Draft, LegalPublication } from "../../../../components/legal-document";

const endpoint = "/admin/settings/legal-draft";
const blocks = {
  holder: "Datos del titular",
  privacy: "Privacidad",
  terms: "Condiciones de venta",
  legalNotice: "Aviso legal",
};
type Block = keyof typeof blocks;

const holderFields = [
  ["legalName", "Nombre o razón social", 250],
  ["taxId", "NIF", 32],
  ["fiscalAddress", "Domicilio fiscal", 500],
  ["contactEmail", "Correo de contacto", 254],
  ["registryDetails", "Datos registrales (si proceden)", 1000],
] as const;
type PublicationStatus = Pick<LegalPublication, "revision" | "publishedAt">;

export default function LegalEditorPage() {
  const [draft, setDraft] = useState<Draft>();
  const [publication, setPublication] = useState<PublicationStatus | null>();
  const [block, setBlock] = useState<Block>();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [conflict, setConflict] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<{ publication: PublicationStatus | null }>("/settings/legal/status", { signal: controller.signal })
      .then(result => setPublication(result.publication))
      .catch(() => { if (!controller.signal.aborted) setPublication(undefined); });
    api<Draft>(endpoint, { signal: controller.signal }).then(setDraft).catch(err => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  function closeEditor() {
    if (saving || (dirty && !window.confirm("¿Descartar los cambios sin guardar?"))) return;
    setDirty(false);
    setBlock(undefined);
    setError("");
    if (conflict) {
      setConflict(false);
      setDraft(undefined);
      setAttempt(n => n + 1);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !block || saving || conflict) return;
    const form = new FormData(event.currentTarget);
    const next = { ...draft };
    if (block === "holder") {
      for (const [key] of holderFields) next[key] = String(form.get(key) ?? "");
    } else {
      next[block] = String(form.get(block) ?? "");
    }
    setSaving(true);
    setError("");
    try {
      setDraft(await api<Draft>(endpoint, { method: "PUT", body: JSON.stringify(next) }));
      setDirty(false);
      setBlock(undefined);
      setNotice(`${blocks[block]}: borrador guardado.`);
    } catch (err) {
      setConflict(err instanceof ApiError && err.status === 409);
      setError(err instanceof Error ? err.message : "No se pudo guardar el borrador.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="page-shell narrow-page">
      <header className="page-title-row">
        <div><p className="eyebrow">Administración · Menú</p><h1>Información legal</h1></div>
        <Link href="/admin/menu" className="button secondary">Volver a Menú</Link>
      </header>
      {!draft ? (
        error ? <div role="alert">{error} <button type="button" className="button secondary" onClick={() => {
          setError(""); setAttempt(n => n + 1);
        }}>Reintentar</button></div> : <p role="status">Cargando borrador…</p>
      ) : (
        <section className="form-panel">
          <h2>Borrador privado</h2>
          <p>Guarda cada apartado por separado. Los cambios no se publican al guardar.</p>
          <p>{publication === undefined ? "Estado de publicación sin confirmar." : publication === null
            ? "Todavía no hay una versión publicada."
            : `Última publicación: ${new Date(publication.publishedAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })} (hora peninsular). ${publication.revision === draft.revision ? "Borrador al día." : "Hay cambios sin publicar."}`}</p>
          <p role="status">{notice}</p>
          {(Object.keys(blocks) as Block[]).map(key => (
            <div className={styles.row} key={key}>
              <span>{blocks[key]}</span>
              <button type="button" className="button secondary" aria-label={`Editar ${blocks[key]}`}
                onClick={event => {
                  opener.current = event.currentTarget;
                  setNotice("");
                  setBlock(key);
                }}>Editar</button>
            </div>
          ))}
          <PublicationReview draft={draft} onPublished={result => {
            setPublication(result);
            setNotice("Los tres documentos se han publicado.");
          }} onReload={() => { setDraft(undefined); setAttempt(n => n + 1); }} />
        </section>
      )}
      <Dialog.Root open={Boolean(block)} onOpenChange={open => { if (!open) closeEditor(); }}>
        {draft && block && <Dialog.Portal>
          <Dialog.Overlay className="cookie-dialog-overlay" />
          <Dialog.Content className={`cookie-dialog-content ${styles.editor}`}
            onCloseAutoFocus={event => { event.preventDefault(); opener.current?.focus(); }}
            onPointerDownOutside={event => event.preventDefault()}>
            <Dialog.Title>{blocks[block]}</Dialog.Title>
            <Dialog.Description>Puedes guardar el borrador aunque esté incompleto.</Dialog.Description>
            <form noValidate onSubmit={save} onChange={() => setDirty(true)}>
              <fieldset disabled={saving} className={styles.fields}>
                {block === "holder" ? holderFields.map(([key, label, max]) => (
                  <label key={key}>{label}
                    <input name={key} type={key === "contactEmail" ? "email" : "text"}
                      defaultValue={draft[key]} maxLength={max} />
                  </label>
                )) : <label>Texto de {blocks[block]}
                  <textarea name={block} defaultValue={draft[block]} rows={8} maxLength={20000} />
                </label>}
              </fieldset>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="form-actions">
                <button type="button" className="button secondary" disabled={saving} onClick={closeEditor}>
                  {conflict ? "Cerrar y recargar" : "Cancelar"}
                </button>
                <button type="submit" className="button primary" disabled={!dirty || saving || conflict}>
                  {saving ? "Guardando…" : "Guardar borrador"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>}
      </Dialog.Root>
    </main>
  );
}
