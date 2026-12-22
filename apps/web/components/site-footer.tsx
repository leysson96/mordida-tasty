"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { api } from "../lib/api";

export function SiteFooter() {
  const pathname = usePathname();
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const [published, setPublished] = useState(false);
  useEffect(() => {
    if (isAdmin) return;
    const controller = new AbortController();
    api<{ publication: { revision: number } | null }>("/settings/legal/status", { signal: controller.signal })
      .then(({ publication }) => setPublished(Boolean(publication)))
      .catch(() => { if (!controller.signal.aborted) setPublished(false); });
    return () => controller.abort();
  }, [isAdmin, pathname]);
  if (isAdmin || !published) return null;

  return (
    <footer className="site-footer no-print">
      <nav aria-label="Información legal">
        <Link href="/privacidad">Privacidad</Link>
        <Link href="/condiciones">Condiciones de venta</Link>
        <Link href="/aviso-legal">Aviso legal</Link>
      </nav>
    </footer>
  );
}
