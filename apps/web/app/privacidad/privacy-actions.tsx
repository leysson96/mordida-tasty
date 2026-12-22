"use client";

import { Settings2 } from "lucide-react";
import Link from "next/link";

const openCookiePreferencesEvent = "mordida_cookie_preferences_open";

export function PrivacyActions() {
  return (
      <div className="legal-actions">
        <button
          type="button"
          className="button secondary"
          onClick={() =>
            window.dispatchEvent(new Event(openCookiePreferencesEvent))
          }
        >
          <Settings2 aria-hidden="true" size={18} />
          Configurar cookies
        </button>
        <Link className="button primary" href="/rgpd/borrar-datos">
          Solicitar borrado
        </Link>
      </div>
  );
}
