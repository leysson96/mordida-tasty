import { AdminCustomersService } from "./admin-customers.service";
import {
  CustomerListSource,
  ListAdminCustomersDto,
} from "./dto/list-admin-customers.dto";

describe("CRM SQL controlled activation", () => {
  function fixture(enabled: boolean) {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValueOnce([
        {
          name: "crm_guest_name",
          locale: "es-u-ks-level1",
          indexed: true,
          provider: "i",
          deterministic: false,
          rules: null,
          storedVersion: "1",
          actualVersion: "1",
        },
        {
          name: "crm_guest_key",
          locale: new Intl.Collator().resolvedOptions().locale,
          indexed: true,
          provider: "i",
          deterministic: false,
          rules: null,
          storedVersion: "1",
          actualVersion: "1",
        },
      ]),
      order: { groupBy: jest.fn().mockResolvedValue([]) },
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const config = { get: jest.fn().mockReturnValue(enabled) };
    const service = new AdminCustomersService(
      prisma as never,
      config as never,
      {} as never,
    );
    const query = Object.assign(new ListAdminCustomersDto(), {
      source: CustomerListSource.GUEST,
    });
    return { prisma, service, query };
  }

  it("keeps the existing query when the flag is disabled", async () => {
    const { prisma, service, query } = fixture(false);
    await service.listCustomers(query);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.order.groupBy).toHaveBeenCalledTimes(1);
  });

  it("does not materialize old groups when SQL coverage is complete", async () => {
    const { prisma, service, query } = fixture(true);
    prisma.$queryRaw.mockResolvedValue([
      { complete: true, total: "0", items: [] },
    ]);
    await expect(service.listCustomers(query)).resolves.toEqual({
      items: [],
      pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 },
    });
    expect(prisma.order.groupBy).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it("falls back to the full existing result for incomplete coverage", async () => {
    const { prisma, service, query } = fixture(true);
    prisma.$queryRaw.mockResolvedValue([
      { complete: false, total: "0", items: [] },
    ]);
    await service.listCustomers(query);
    expect(prisma.order.groupBy).toHaveBeenCalledTimes(1);
  });

  it("does not silently hide SQL errors", async () => {
    const { prisma, service, query } = fixture(true);
    prisma.$queryRaw.mockRejectedValue(new Error("database unavailable"));
    await expect(service.listCustomers(query)).rejects.toThrow(
      "database unavailable",
    );
    expect(prisma.order.groupBy).not.toHaveBeenCalled();
  });

  it("leaves registered customers on their existing path", async () => {
    const { prisma, service, query } = fixture(true);
    query.source = CustomerListSource.REGISTERED;
    await service.listCustomers(query);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
  });

  it("uses the previous query when collation prerequisites are missing", async () => {
    const { prisma, service, query } = fixture(true);
    prisma.$queryRaw.mockReset().mockResolvedValue([]);
    await service.listCustomers(query);
    expect(prisma.order.groupBy).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
