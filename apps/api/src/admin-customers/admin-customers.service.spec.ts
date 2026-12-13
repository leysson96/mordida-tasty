import { OrderStatus, Role } from "@prisma/client";
import { AdminCustomersService } from "./admin-customers.service";
import {
  CustomerAccountStatus,
  CustomerListSource,
  CustomerSortField,
  ListAdminCustomersDto,
  SortDirection,
} from "./dto/list-admin-customers.dto";

interface GuestGroupFixture {
  customerEmail: string;
  customerPhone: string;
  customerName: string;
  deliveryPostalCode: string | null;
  status: OrderStatus;
  _count: { _all: number };
  _sum: { totalCents: number | null };
  _min: { createdAt: Date | null };
  _max: { createdAt: Date | null };
}

function guestGroup(
  overrides: Partial<GuestGroupFixture> = {},
): GuestGroupFixture {
  return {
    customerEmail: "guest@example.test",
    customerPhone: "+34611752804",
    customerName: "Invitado",
    deliveryPostalCode: "15001",
    status: OrderStatus.DELIVERED,
    _count: { _all: 1 },
    _sum: { totalCents: 1001 },
    _min: { createdAt: new Date("2026-10-01T10:00:00Z") },
    _max: { createdAt: new Date("2026-10-10T10:00:00Z") },
    ...overrides,
  };
}

function guestQuery(overrides: Partial<ListAdminCustomersDto> = {}) {
  return Object.assign(
    new ListAdminCustomersDto(),
    {
      source: CustomerListSource.GUEST,
    },
    overrides,
  );
}

describe("AdminCustomersService", () => {
  const prisma = {
    user: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    order: {
      groupBy: jest.fn(),
    },
  };
  const configService = { get: jest.fn() };
  const customersService = { getLoyaltyProgress: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.count.mockResolvedValue(1);
  });

  function service() {
    return new AdminCustomersService(
      prisma as never,
      configService as never,
      customersService as never,
    );
  }

  it("applies server-side search, status, sorting and pagination", async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service().listCustomers({
      q: "  ana  ",
      status: CustomerAccountStatus.ACTIVE,
      sortBy: CustomerSortField.NAME,
      sortDirection: SortDirection.ASC,
      page: 3,
      pageSize: 20,
    });

    const expectedWhere = {
      role: Role.CLIENTE,
      active: true,
      OR: [
        { name: { contains: "ana", mode: "insensitive" } },
        { email: { contains: "ana", mode: "insensitive" } },
        { phone: { contains: "ana", mode: "insensitive" } },
      ],
    };
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: expectedWhere,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        active: true,
        emailVerifiedAt: true,
        createdAt: true,
        lastLoginAt: true,
        addresses: {
          select: { postalCode: true },
          orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
          take: 1,
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: 40,
      take: 20,
    });
    expect(prisma.user.count).toHaveBeenCalledWith({ where: expectedWhere });
    expect(prisma.order.groupBy).not.toHaveBeenCalled();
  });

  it("calculates delivered, cancelled, spend, average and last purchase", async () => {
    const createdAt = new Date("2026-10-01T12:00:00.000Z");
    const lastLoginAt = new Date("2026-10-20T18:00:00.000Z");
    const lastPurchaseAt = new Date("2026-10-19T20:00:00.000Z");
    prisma.user.findMany.mockResolvedValue([
      {
        id: "customer-1",
        name: "Ana Cliente",
        email: "ana@example.test",
        phone: "+34600000000",
        active: true,
        emailVerifiedAt: new Date("2026-09-30T12:00:00.000Z"),
        createdAt,
        lastLoginAt,
        addresses: [{ postalCode: " 15-001 ", street: "must-not-leak" }],
        passwordHash: "must-not-leak",
      },
    ]);
    prisma.order.groupBy
      .mockResolvedValueOnce([
        {
          userId: "customer-1",
          _count: { _all: 3 },
          _sum: { totalCents: 3251 },
          _max: { createdAt: lastPurchaseAt },
        },
      ])
      .mockResolvedValueOnce([{ userId: "customer-1", _count: { _all: 2 } }]);

    const result = await service().listCustomers(new ListAdminCustomersDto());

    expect(prisma.order.groupBy).toHaveBeenNthCalledWith(1, {
      by: ["userId"],
      where: {
        userId: { in: ["customer-1"] },
        status: OrderStatus.DELIVERED,
      },
      _count: { _all: true },
      _sum: { totalCents: true },
      _max: { createdAt: true },
    });
    expect(result.items[0]).toEqual({
      id: "customer-1",
      displayId: "CLI-USTOMER1",
      name: "Ana Cliente",
      accountType: "REGISTERED",
      verificationStatus: "VERIFIED",
      maskedEmail: "a***a@example.test",
      maskedPhone: "+34*****0000",
      postalCode: "15001",
      anonymized: false,
      active: true,
      createdAt,
      lastLoginAt,
      lastPurchaseAt,
      deliveredOrders: 3,
      cancelledOrders: 2,
      totalSpentCents: 3251,
      averageTicketCents: 1084,
    });
    expect(JSON.stringify(result)).not.toContain("must-not-leak");
    expect(JSON.stringify(result)).not.toContain("ana@example.test");
    expect(JSON.stringify(result)).not.toContain("+34600000000");
  });

  it("returns zero metrics for a customer without orders", async () => {
    prisma.user.findMany.mockResolvedValue([
      {
        id: "customer-new",
        name: "Cliente nuevo",
        email: "nuevo@example.test",
        phone: null,
        active: true,
        emailVerifiedAt: null,
        createdAt: new Date("2026-10-21T10:00:00.000Z"),
        lastLoginAt: null,
        addresses: [],
      },
    ]);
    prisma.order.groupBy.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service().listCustomers(new ListAdminCustomersDto());

    expect(result.items[0]).toEqual(
      expect.objectContaining({
        lastPurchaseAt: null,
        deliveredOrders: 0,
        cancelledOrders: 0,
        totalSpentCents: 0,
        averageTicketCents: 0,
      }),
    );
  });

  it("keeps accounts with the same name distinguishable by their stable ID", async () => {
    const createdAt = new Date("2026-10-21T10:00:00.000Z");
    prisma.user.count.mockResolvedValue(2);
    prisma.user.findMany.mockResolvedValue([
      {
        id: "11111111-1111-1111-1111-aaaaaaaaaaaa",
        name: "Alexis Palmeiro Meitin",
        email: "alexis.one@example.test",
        phone: "+34611111111",
        active: true,
        emailVerifiedAt: createdAt,
        createdAt,
        lastLoginAt: null,
        addresses: [{ postalCode: "15001" }],
      },
      {
        id: "22222222-2222-2222-2222-bbbbbbbbbbbb",
        name: "Alexis Palmeiro Meitin",
        email: "alexis.two@example.test",
        phone: "+34622222222",
        active: true,
        emailVerifiedAt: null,
        createdAt,
        lastLoginAt: null,
        addresses: [{ postalCode: "15002" }],
      },
    ]);
    prisma.order.groupBy.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service().listCustomers(new ListAdminCustomersDto());

    expect(result.items).toHaveLength(2);
    expect(result.items.map((item) => item.displayId)).toEqual([
      "CLI-AAAAAAAA",
      "CLI-BBBBBBBB",
    ]);
    expect(new Set(result.items.map((item) => item.id)).size).toBe(2);
    expect(result.items.map((item) => item.maskedEmail)).toEqual([
      "al***ne@example.test",
      "al***wo@example.test",
    ]);
  });

  describe("T7 guest listing reference contract", () => {
    beforeEach(() => {
      prisma.order.groupBy.mockReset();
      prisma.order.groupBy.mockResolvedValue([]);
    });

    it("returns the empty-page contract without querying disabled guests", async () => {
      const result = await service().listCustomers(
        guestQuery({
          status: CustomerAccountStatus.DISABLED,
          page: 3,
          pageSize: 2,
        }),
      );
      expect(result).toEqual({
        items: [],
        pagination: {
          page: 3,
          pageSize: 2,
          total: 0,
          totalPages: 1,
        },
      });
      expect(prisma.order.groupBy).not.toHaveBeenCalled();
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it("returns a valid empty page when there are no guest orders", async () => {
      const result = await service().listCustomers(guestQuery());
      expect(result).toEqual({
        items: [],
        pagination: {
          page: 1,
          pageSize: 25,
          total: 0,
          totalPages: 1,
        },
      });
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it("merges equivalent contacts but not guests sharing only a name or phone", async () => {
      prisma.order.groupBy.mockResolvedValue([
        guestGroup({
          customerEmail: " Guest@Example.Test ",
          customerPhone: "611 752 804",
        }),
        guestGroup({ customerPhone: "+34 611 752 804" }),
        guestGroup({ customerEmail: "other@example.test" }),
        guestGroup({ customerPhone: "+34622222222" }),
      ]);
      const result = await service().listCustomers(guestQuery());
      expect(result.pagination.total).toBe(3);
      expect(new Set(result.items.map((item) => item.id)).size).toBe(3);
      expect(result.items.map((item) => item.deliveredOrders).sort()).toEqual([
        1, 1, 2,
      ]);
      expect(
        result.items.reduce((total, item) => total + item.totalSpentCents, 0),
      ).toBe(4004);
      expect(JSON.stringify(result)).not.toContain("guest@example.test");
      expect(JSON.stringify(result)).not.toContain("+34611752804");
    });

    it("keeps guest identifiers stable when names, dates and postal codes change", async () => {
      prisma.order.groupBy.mockResolvedValue([guestGroup()]);
      const original = await service().listCustomers(guestQuery());
      prisma.order.groupBy.mockResolvedValue([
        guestGroup({
          customerName: "Nombre nuevo",
          deliveryPostalCode: "28001",
          _max: { createdAt: new Date("2026-10-22T10:00:00Z") },
        }),
      ]);
      const changed = await service().listCustomers(guestQuery());
      expect(changed.items[0].id).toBe(original.items[0].id);
      expect(changed.items[0].displayId).toBe(original.items[0].displayId);
      expect(changed.items[0].name).toBe("Nombre nuevo");
    });

    it("preserves trimmed invalid-phone identity without exposing it", async () => {
      prisma.order.groupBy.mockResolvedValue([
        guestGroup({ customerPhone: " invalid-a " }),
        guestGroup({ customerPhone: "invalid-a" }),
        guestGroup({ customerPhone: "invalid-b" }),
      ]);
      const result = await service().listCustomers(guestQuery());
      expect(result.pagination.total).toBe(2);
      expect(result.items.map((item) => item.deliveredOrders).sort()).toEqual([
        1, 2,
      ]);
      expect(result.items.every((item) => item.maskedPhone === null)).toBe(
        true,
      );
      expect(JSON.stringify(result)).not.toContain("invalid-a");
    });

    it("preserves cent totals, rounding, newest name and latest valid postal code", async () => {
      const earliest = new Date("2026-09-01T10:00:00Z");
      const newest = new Date("2026-10-25T10:00:00Z");
      const rows = [
        guestGroup({
          _count: { _all: 2 },
          _sum: { totalCents: 3001 },
          _min: { createdAt: earliest },
        }),
        guestGroup({
          status: OrderStatus.CANCELLED,
          customerName: "Intermedio",
          deliveryPostalCode: "28-001",
          _count: { _all: 3 },
          _sum: { totalCents: 99999 },
          _max: { createdAt: new Date("2026-10-20T10:00:00Z") },
        }),
        guestGroup({
          status: OrderStatus.CONFIRMED,
          customerName: " Mas reciente ",
          deliveryPostalCode: "!",
          _sum: { totalCents: 99999 },
          _max: { createdAt: newest },
        }),
      ];
      prisma.order.groupBy.mockResolvedValue(rows);
      const result = await service().listCustomers(guestQuery());
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          name: "Mas reciente",
          postalCode: "28001",
          createdAt: earliest,
          lastPurchaseAt: newest,
          lastLoginAt: null,
          deliveredOrders: 2,
          cancelledOrders: 3,
          totalSpentCents: 3001,
          averageTicketCents: 1501,
        }),
      );
      prisma.order.groupBy.mockResolvedValue([...rows].reverse());
      expect(await service().listCustomers(guestQuery())).toEqual(result);
    });

    it("counts cancelled-only guests without reporting spend or an average", async () => {
      prisma.order.groupBy.mockResolvedValue([
        guestGroup({
          status: OrderStatus.CANCELLED,
          _sum: { totalCents: null },
        }),
      ]);
      const result = await service().listCustomers(guestQuery());
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          deliveredOrders: 0,
          cancelledOrders: 1,
          totalSpentCents: 0,
          averageTicketCents: 0,
          lastLoginAt: null,
        }),
      );
    });

    it.each([
      CustomerSortField.CREATED_AT,
      CustomerSortField.NAME,
      CustomerSortField.LAST_LOGIN_AT,
    ])(
      "keeps tie ordering and page membership stable for %s",
      async (sortBy) => {
        const rows = ["c", "a", "b"].map((letter) =>
          guestGroup({
            customerEmail: `${letter}@example.test`,
          }),
        );
        const instance = service();
        for (const direction of [SortDirection.ASC, SortDirection.DESC]) {
          prisma.order.groupBy.mockResolvedValue(rows);
          const all = await instance.listCustomers(
            guestQuery({ sortBy, sortDirection: direction }),
          );
          expect(all.items.map((item) => item.maskedEmail)).toEqual([
            "a***a@example.test",
            "b***b@example.test",
            "c***c@example.test",
          ]);
          const ids: string[] = [];
          for (const page of [1, 2, 3, 4]) {
            prisma.order.groupBy.mockResolvedValue([...rows].reverse());
            const result = await instance.listCustomers(
              guestQuery({
                sortBy,
                sortDirection: direction,
                page,
                pageSize: 1,
              }),
            );
            ids.push(...result.items.map((item) => item.id));
            expect(result.pagination).toEqual({
              page,
              pageSize: 1,
              total: 3,
              totalPages: 3,
            });
            expect(result.items).toHaveLength(page <= 3 ? 1 : 0);
          }
          expect(ids).toEqual(all.items.map((item) => item.id));
          expect(new Set(ids).size).toBe(3);
        }
      },
    );

    it("passes trimmed search to guest order fields before aggregation", async () => {
      await service().listCustomers(guestQuery({ q: "  15-001  " }));
      expect(prisma.order.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: null,
            OR: [
              { customerName: { contains: "15-001", mode: "insensitive" } },
              { customerEmail: { contains: "15-001", mode: "insensitive" } },
              { customerPhone: { contains: "15-001", mode: "insensitive" } },
              {
                deliveryPostalCode: { contains: "15-001", mode: "insensitive" },
              },
            ],
          },
        }),
      );
    });

    it("preserves Spanish name ordering rather than stripping every accent", async () => {
      prisma.order.groupBy.mockResolvedValue(
        ["Zoe", "\u00f1ora", "\u00c1vila", "ana", "nora", "\u00c1lvaro"].map(
          (name, index) =>
            guestGroup({
              customerName: name,
              customerEmail: `name-${index}@example.test`,
            }),
        ),
      );
      const expected = [
        "\u00c1lvaro",
        "ana",
        "\u00c1vila",
        "nora",
        "\u00f1ora",
        "Zoe",
      ];
      const asc = await service().listCustomers(
        guestQuery({
          sortBy: CustomerSortField.NAME,
          sortDirection: SortDirection.ASC,
        }),
      );
      const desc = await service().listCustomers(
        guestQuery({
          sortBy: CustomerSortField.NAME,
          sortDirection: SortDirection.DESC,
        }),
      );
      expect(asc.items.map((item) => item.name)).toEqual(expected);
      expect(desc.items.map((item) => item.name)).toEqual(
        [...expected].reverse(),
      );
    });

    it.each([
      [CustomerSortField.CREATED_AT, ["B", "A"]],
      [CustomerSortField.LAST_LOGIN_AT, ["A", "B"]],
    ])("preserves primary date semantics for %s", async (sortBy, expected) => {
      prisma.order.groupBy.mockResolvedValue([
        guestGroup({
          customerName: "A",
          customerEmail: "a@example.test",
          _min: { createdAt: new Date("2026-10-10T10:00:00Z") },
          _max: { createdAt: new Date("2026-10-11T10:00:00Z") },
        }),
        guestGroup({
          customerName: "B",
          customerEmail: "b@example.test",
          _min: { createdAt: new Date("2026-10-01T10:00:00Z") },
          _max: { createdAt: new Date("2026-10-20T10:00:00Z") },
        }),
      ]);
      const result = await service().listCustomers(
        guestQuery({
          sortBy,
          sortDirection: SortDirection.ASC,
        }),
      );
      expect(result.items.map((item) => item.name)).toEqual(expected);
      expect(result.items.every((item) => item.lastLoginAt === null)).toBe(
        true,
      );
    });

    it("discards malformed aggregate dates without producing phantom guests", async () => {
      prisma.order.groupBy.mockResolvedValue([
        guestGroup({ _min: { createdAt: null } }),
        guestGroup({ _max: { createdAt: null } }),
      ]);
      expect(
        (await service().listCustomers(guestQuery())).pagination.total,
      ).toBe(0);
    });
  });

  it("lists guest buyers separately without exposing raw contact data", async () => {
    prisma.order.groupBy.mockResolvedValue([
      {
        customerEmail: " Guest@Example.Test ",
        customerPhone: "611 752 804",
        customerName: "Invitado inicial",
        deliveryPostalCode: null,
        status: OrderStatus.DELIVERED,
        _count: { _all: 2 },
        _sum: { totalCents: 3000 },
        _min: { createdAt: new Date("2026-10-01T10:00:00.000Z") },
        _max: { createdAt: new Date("2026-10-15T10:00:00.000Z") },
      },
      {
        customerEmail: "guest@example.test",
        customerPhone: "+34 611 752 804",
        customerName: "Invitado",
        deliveryPostalCode: "15-001",
        status: OrderStatus.CANCELLED,
        _count: { _all: 1 },
        _sum: { totalCents: 1000 },
        _min: { createdAt: new Date("2026-10-20T10:00:00.000Z") },
        _max: { createdAt: new Date("2026-10-20T10:00:00.000Z") },
      },
    ]);

    const query = new ListAdminCustomersDto();
    query.source = CustomerListSource.GUEST;
    const result = await service().listCustomers(query);

    expect(result.items[0]).toEqual(
      expect.objectContaining({
        id: expect.stringMatching(/^INV-[A-F0-9]{10}$/),
        displayId: expect.stringMatching(/^INV-[A-F0-9]{10}$/),
        accountType: "GUEST",
        verificationStatus: "GUEST",
        maskedEmail: "gu***st@example.test",
        maskedPhone: "+34*****2804",
        postalCode: "15001",
        deliveredOrders: 2,
        cancelledOrders: 1,
        totalSpentCents: 3000,
        averageTicketCents: 1500,
      }),
    );
    expect(result.pagination.total).toBe(1);
    expect(prisma.order.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: [
          "customerEmail",
          "customerPhone",
          "customerName",
          "deliveryPostalCode",
          "status",
        ],
        where: { userId: null },
      }),
    );
    expect(JSON.stringify(result)).not.toContain("guest@example.test");
    expect(JSON.stringify(result)).not.toContain("+34611752804");
  });
});
