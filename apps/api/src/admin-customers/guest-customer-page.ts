import { Prisma, type PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import {
  maskCustomerEmail,
  maskCustomerPhone,
} from "../common/customer-identifier";
import {
  CustomerAccountStatus,
  CustomerSortField,
  ListAdminCustomersDto,
  SortDirection,
} from "./dto/list-admin-customers.dto";

interface GuestPageRow {
  email: string;
  phone: string;
  name: string;
  postal: string | null;
  createdAt: string;
  lastPurchaseAt: string;
  deliveredOrders: string;
  cancelledOrders: string;
  totalSpentCents: string;
}

interface GuestPageResult {
  complete: boolean;
  total: string;
  items: GuestPageRow[];
}

function safeInteger(value: string): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) {
    throw new RangeError("CRM aggregate exceeds safe integer range");
  }
  return result;
}

function utcDate(value: string): Date {
  // Prisma stores DateTime as timestamp without time zone in PostgreSQL.
  return new Date(value.endsWith("Z") ? value : `${value}Z`);
}

/** Not wired to the service yet: ICU readiness and tie policy require approval. */
export async function readGuestCustomerPage(
  prisma: Pick<PrismaClient, "$queryRaw">,
  query: ListAdminCustomersDto,
) {
  const offset = (query.page - 1) * query.pageSize;
  if (
    !Number.isSafeInteger(query.page) ||
    query.page < 1 ||
    !Number.isInteger(query.pageSize) ||
    query.pageSize < 1 ||
    query.pageSize > 100 ||
    !Number.isSafeInteger(offset)
  ) {
    throw new RangeError("Invalid CRM pagination");
  }
  const pagination = {
    page: query.page,
    pageSize: query.pageSize,
    total: 0,
    totalPages: 1,
  };
  if (query.status === CustomerAccountStatus.DISABLED) {
    return { items: [], pagination };
  }
  const sorts: Record<CustomerSortField, Prisma.Sql> = {
    NAME: Prisma.sql`name COLLATE "crm_guest_name"`,
    CREATED_AT: Prisma.sql`"createdAt"`,
    LAST_LOGIN_AT: Prisma.sql`"lastPurchaseAt"`,
  };
  if (
    !Object.hasOwn(sorts, query.sortBy) ||
    ![SortDirection.ASC, SortDirection.DESC].includes(query.sortDirection)
  ) {
    throw new RangeError("Invalid CRM sort");
  }
  const search = query.q?.trim();
  const filter = search
    ? Prisma.sql`AND (o."customerName" ILIKE ${"%" + search + "%"}
      OR o."customerEmail" ILIKE ${"%" + search + "%"}
      OR o."customerPhone" ILIKE ${"%" + search + "%"}
      OR o."deliveryPostalCode" ILIKE ${"%" + search + "%"})`
    : Prisma.empty;
  const direction =
    query.sortDirection === SortDirection.ASC
      ? Prisma.sql`ASC`
      : Prisma.sql`DESC`;
  const [result] = await prisma.$queryRaw<GuestPageResult[]>(Prisma.sql`
    WITH coverage AS MATERIALIZED (
      SELECT NOT EXISTS (
        SELECT 1 FROM "Order" o
        WHERE o."userId" IS NULL AND NOT EXISTS (
          SELECT 1 FROM "OrderCustomerIndex" p WHERE p."orderId" = o.id
        )
      ) AS complete
    ), selected AS MATERIALIZED (
      SELECT o.id, o.status, o."totalCents", o."createdAt", p.email, p.phone, p.name, p.postal
      FROM "Order" o JOIN "OrderCustomerIndex" p ON p."orderId" = o.id
      WHERE (SELECT complete FROM coverage) AND o."userId" IS NULL ${filter}
    ), aggregates AS (
      SELECT email, phone, min("createdAt") AS "createdAt", max("createdAt") AS "lastPurchaseAt",
        (count(*) FILTER (WHERE status = 'DELIVERED'))::text AS "deliveredOrders",
        (count(*) FILTER (WHERE status = 'CANCELLED'))::text AS "cancelledOrders",
        coalesce(sum("totalCents") FILTER (WHERE status = 'DELIVERED'), 0)::text AS "totalSpentCents"
      FROM selected GROUP BY email, phone
    ), names AS (
      SELECT DISTINCT ON (email, phone) email, phone, name
      FROM selected ORDER BY email, phone, "createdAt" DESC, id COLLATE "C" DESC
    ), postals AS (
      SELECT DISTINCT ON (email, phone) email, phone, postal
      FROM selected WHERE postal IS NOT NULL
      ORDER BY email, phone, "createdAt" DESC, id COLLATE "C" DESC
    ), combined AS (
      SELECT a.*, n.name, p.postal FROM aggregates a JOIN names n USING (email, phone)
      LEFT JOIN postals p USING (email, phone)
    ), page AS (
      SELECT *, row_number() OVER (ORDER BY ${sorts[query.sortBy]} ${direction},
        email COLLATE "crm_guest_key" ASC, phone COLLATE "crm_guest_key" ASC,
        email COLLATE "C" ASC, phone COLLATE "C" ASC) AS ordinal
      FROM combined ORDER BY ordinal LIMIT ${query.pageSize} OFFSET ${offset}
    )
    SELECT (SELECT complete FROM coverage) AS complete,
      (SELECT count(*) FROM combined)::text AS total,
      coalesce((SELECT jsonb_agg(to_jsonb(page) - 'ordinal' ORDER BY ordinal) FROM page), '[]'::jsonb) AS items
  `);
  if (!result) throw new Error("Missing CRM query result");
  // Null is an unavailable optimization, never a valid empty customer list.
  if (!result.complete) return null;
  pagination.total = safeInteger(result.total);
  pagination.totalPages = Math.max(
    1,
    Math.ceil(pagination.total / query.pageSize),
  );
  return {
    pagination,
    items: result.items.map((row) => {
      const id =
        "INV-" +
        createHash("sha256")
          .update(row.email + "\0" + row.phone)
          .digest("hex")
          .slice(0, 10)
          .toUpperCase();
      const deliveredOrders = safeInteger(row.deliveredOrders);
      const totalSpentCents = safeInteger(row.totalSpentCents);
      return {
        id,
        displayId: id,
        name: row.name,
        accountType: "GUEST" as const,
        verificationStatus: "GUEST" as const,
        maskedEmail: maskCustomerEmail(row.email),
        maskedPhone: maskCustomerPhone(row.phone),
        postalCode: row.postal,
        anonymized: false,
        active: true,
        createdAt: utcDate(row.createdAt),
        lastLoginAt: null,
        lastPurchaseAt: utcDate(row.lastPurchaseAt),
        deliveredOrders,
        cancelledOrders: safeInteger(row.cancelledOrders),
        totalSpentCents,
        averageTicketCents: deliveredOrders
          ? Math.round(totalSpentCents / deliveredOrders)
          : 0,
      };
    }),
  };
}
