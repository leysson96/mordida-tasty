import { Prisma, type PrismaClient } from "@prisma/client";

interface CollationState {
  name: string;
  provider: string;
  deterministic: boolean;
  locale: string | null;
  rules: string | null;
  storedVersion: string | null;
  actualVersion: string | null;
  indexed: boolean;
}

// Read-only, bounded catalog query. Never create/refresh collations on HTTP paths.
export async function guestCustomerSqlReady(
  prisma: Pick<PrismaClient, "$queryRaw">,
): Promise<boolean> {
  const rows = await prisma.$queryRaw<CollationState[]>`
    SELECT c.collname::text AS name, c.collprovider::text AS provider,
      c.collisdeterministic AS deterministic,
      coalesce(to_jsonb(c)->>'colliculocale', to_jsonb(c)->>'colllocale') AS locale,
      to_jsonb(c)->>'collicurules' AS rules,
      c.collversion AS "storedVersion",
      pg_collation_actual_version(c.oid) AS "actualVersion",
      to_regclass(format('%I.%I', current_schema(), 'OrderCustomerIndex')) IS NOT NULL AS indexed
    FROM pg_collation c JOIN pg_namespace n ON n.oid = c.collnamespace
    WHERE n.nspname = current_schema() AND c.collname IN ('crm_guest_name', 'crm_guest_key')
  `;
  const expected: Record<string, string> = {
    crm_guest_name: "es-u-ks-level1",
    crm_guest_key: new Intl.Collator().resolvedOptions().locale,
  };
  return (
    rows.length === 2 &&
    new Set(rows.map((row) => row.name)).size === 2 &&
    rows.every(
      (row) =>
        Object.hasOwn(expected, row.name) &&
        row.indexed === true &&
        row.provider === "i" &&
        row.deterministic === false &&
        !row.rules &&
        row.locale === expected[row.name] &&
        Boolean(row.storedVersion) &&
        row.storedVersion === row.actualVersion,
    )
  );
}

export async function prepareGuestCustomerSql(prisma: PrismaClient) {
  const locale = new Intl.Collator().resolvedOptions().locale;
  if (!/^[A-Za-z0-9-]+$/.test(locale))
    throw new Error("Unsupported CRM locale");
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(129724, 731)`;
      const [table] = await tx.$queryRaw<{ present: boolean }[]>`
      SELECT to_regclass(format('%I.%I', current_schema(), 'OrderCustomerIndex')) IS NOT NULL AS present
    `;
      if (!table?.present) throw new Error("CRM index migration is required");
      const existing = await tx.$queryRaw<{ name: string }[]>`
      SELECT c.collname::text AS name FROM pg_collation c
      JOIN pg_namespace n ON n.oid = c.collnamespace
      WHERE n.nspname = current_schema() AND c.collname IN ('crm_guest_name', 'crm_guest_key')
    `;
      let created = 0;
      for (const [name, selectedLocale] of [
        ["crm_guest_name", "es-u-ks-level1"],
        ["crm_guest_key", locale],
      ] as const) {
        if (existing.some((entry) => entry.name === name)) continue;
        // DDL cannot bind a locale literal; names are fixed and locale is ASCII-validated.
        await tx.$executeRaw(
          Prisma.raw(
            `CREATE COLLATION "${name}" (provider = icu, locale = '${selectedLocale}', deterministic = false)`,
          ),
        );
        created++;
      }
      if (!(await guestCustomerSqlReady(tx))) {
        throw new Error(
          "CRM collations are incompatible; existing definitions were not changed",
        );
      }
      return { ready: true, created };
    },
    { maxWait: 5000, timeout: 10000 },
  );
}
