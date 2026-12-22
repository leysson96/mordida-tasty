export const documentTitles = {
  privacy: "Política de privacidad",
  terms: "Condiciones de venta",
  legalNotice: "Aviso legal",
};
export type DocumentKey = keyof typeof documentTitles;
export type LegalDraft = Record<DocumentKey | "legalName" | "taxId" | "fiscalAddress" | "contactEmail" | "registryDetails", string> & { revision: number };
export type LegalPublication = LegalDraft & { publishedAt: string };

export function LegalDocument({ content, section }: { content: LegalDraft; section: DocumentKey }) {
  return (
    <article className="legal-document">
      {section !== "terms" && (
        <section>
          <h2>Datos del titular</h2>
          <dl>
            <dt>Nombre o razón social</dt><dd>{content.legalName}</dd>
            <dt>NIF</dt><dd>{content.taxId}</dd>
            <dt>Domicilio fiscal</dt><dd>{content.fiscalAddress}</dd>
            <dt>Correo de contacto</dt><dd>{content.contactEmail}</dd>
            {content.registryDetails && <><dt>Datos registrales</dt><dd>{content.registryDetails}</dd></>}
          </dl>
        </section>
      )}
      <p>{content[section]}</p>
    </article>
  );
}
