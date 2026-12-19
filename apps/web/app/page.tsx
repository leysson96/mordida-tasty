import type { Metadata } from 'next';
import { cache } from 'react';
import { MenuClient } from '../components/menu-client';
import { api } from '../lib/api';
import { brandConfig } from '../lib/brand';
import type { Category, PublicSettings } from '../lib/types';

export const dynamic = 'force-dynamic';

// Read the public API on each request. A stalled origin must not hold the
// entire page indefinitely; the client can recover either resource separately.
async function initialResource<T>(path: string) {
  try {
    return await api<T>(path, { signal: AbortSignal.timeout(2500) });
  } catch {
    return undefined;
  }
}

const readSettings = cache(() => initialResource<PublicSettings>('/settings/public'));

function publicIdentity(settings?: PublicSettings) {
  const content = settings?.siteContent;
  return {
    name: content?.name || brandConfig.name,
    description: content?.heroText || `Consulta la carta de ${content?.name || brandConfig.name}.`,
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await readSettings();
  const { name, description } = publicIdentity(settings);
  return {
    title: { absolute: name },
    description,
    openGraph: {
      type: 'website', url: '/', siteName: name, title: name, description,
      images: [{ url: settings?.siteContent.heroImage || '/brand-icon.png', alt: name }],
    },
  };
}

export default async function HomePage() {
  const [menu, settings] = await Promise.all([
    initialResource<Category[]>('/menu'),
    readSettings(),
  ]);
  const siteUrl = safeSiteUrl();
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    ...publicIdentity(settings),
    url: siteUrl,
    logo: new URL('/brand-icon.png', siteUrl).toString(),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
      />
      <MenuClient initialMenu={menu} initialSettings={settings} initialTime={Date.now()} />
    </>
  );
}

function safeSiteUrl() {
  try {
    return new URL(
      process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://mordidatasty.es',
    );
  } catch {
    return new URL('https://mordidatasty.es');
  }
}
