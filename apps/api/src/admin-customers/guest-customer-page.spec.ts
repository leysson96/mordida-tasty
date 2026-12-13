import "reflect-metadata";
import { type PrismaClient } from "@prisma/client";
import { readGuestCustomerPage } from "./guest-customer-page";
import {
  CustomerAccountStatus,
  ListAdminCustomersDto,
} from "./dto/list-admin-customers.dto";

describe("persistent guest page reader", () => {
  const query = (changes: Partial<ListAdminCustomersDto> = {}) =>
    Object.assign(new ListAdminCustomersDto(), changes);
  const $queryRaw = jest.fn();
  const prisma = { $queryRaw } as unknown as Pick<PrismaClient, "$queryRaw">;

  beforeEach(() => $queryRaw.mockReset());

  it("returns null for incomplete coverage, not an empty or partial page", async () => {
    $queryRaw.mockResolvedValue([{ complete: false, total: "3", items: [] }]);
    await expect(readGuestCustomerPage(prisma, query())).resolves.toBeNull();
    expect($queryRaw).toHaveBeenCalledTimes(1);
  });

  it("keeps disabled guests empty without querying", async () => {
    await expect(
      readGuestCustomerPage(
        prisma,
        query({ status: CustomerAccountStatus.DISABLED }),
      ),
    ).resolves.toEqual({
      items: [],
      pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 },
    });
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it.each([
    { page: 0 },
    { page: 1.5 },
    { pageSize: 101 },
    { pageSize: 0 },
    { page: Number.MAX_SAFE_INTEGER },
  ])("rejects invalid pagination %j before querying", async (changes) => {
    await expect(readGuestCustomerPage(prisma, query(changes))).rejects.toThrow(
      RangeError,
    );
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it("keeps coverage and page in one parameterized SQL statement", async () => {
    $queryRaw.mockResolvedValue([{ complete: true, total: "0", items: [] }]);
    await readGuestCustomerPage(
      prisma,
      query({ q: "' OR 1=1 --", page: 2, pageSize: 3 }),
    );
    const sql = $queryRaw.mock.calls[0][0];
    expect(sql.sql).toContain("coverage AS MATERIALIZED");
    expect(sql.sql).toContain('JOIN "OrderCustomerIndex"');
    expect(sql.sql).not.toContain("' OR 1=1 --");
    expect(sql.values).toContain("%' OR 1=1 --%");
    expect(sql.values.slice(-2)).toEqual([3, 3]);
    expect($queryRaw).toHaveBeenCalledTimes(1);
  });

  it("fails explicitly on unsafe totals instead of rounding silently", async () => {
    $queryRaw.mockResolvedValue([
      { complete: true, total: "9007199254740993", items: [] },
    ]);
    await expect(readGuestCustomerPage(prisma, query())).rejects.toThrow(
      RangeError,
    );
  });

  it("does not hide database errors as an empty list", async () => {
    $queryRaw.mockRejectedValue(new Error("unavailable"));
    await expect(readGuestCustomerPage(prisma, query())).rejects.toThrow(
      "unavailable",
    );
  });

  it("returns the masked contract, dates and exact cents", async () => {
    $queryRaw.mockResolvedValue([
      {
        complete: true,
        total: "1",
        items: [
          {
            email: "guest@example.test",
            phone: "+34611752804",
            name: "Ana",
            postal: "15001",
            createdAt: "2026-10-01T10:00:00",
            lastPurchaseAt: "2026-10-02T10:00:00",
            deliveredOrders: "2",
            cancelledOrders: "1",
            totalSpentCents: "2003",
          },
        ],
      },
    ]);
    const response = await readGuestCustomerPage(prisma, query());
    expect(response?.items[0]).toEqual(
      expect.objectContaining({
        name: "Ana",
        postalCode: "15001",
        createdAt: new Date("2026-10-01T10:00:00Z"),
        lastPurchaseAt: new Date("2026-10-02T10:00:00Z"),
        lastLoginAt: null,
        deliveredOrders: 2,
        cancelledOrders: 1,
        totalSpentCents: 2003,
        averageTicketCents: 1002,
      }),
    );
    expect(response?.items[0]).not.toHaveProperty("email");
    expect(response?.items[0]).not.toHaveProperty("phone");
    expect(response?.items[0].maskedEmail).not.toBe("guest@example.test");
    expect(response?.items[0].maskedPhone).not.toBe("+34611752804");
  });
});
