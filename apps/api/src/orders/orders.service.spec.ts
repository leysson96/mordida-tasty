import { BadRequestException } from "@nestjs/common";
import {
  CashTrustEventType,
  CashTrustStatus,
  DeliveryMethod,
  DiscountScope,
  DiscountType,
  DiscountWeekday,
  LoyaltyRedemptionStatus,
  LoyaltyRewardType,
  OrderPaymentMethod,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
} from "@prisma/client";
import { OrdersService } from "./orders.service";
import {
  DiscountForResolution,
  PromotionsService,
} from "../promotions/promotions.service";

describe("OrdersService", () => {
  const prisma = {
    order: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
    product: {
      findMany: jest.fn(),
    },
    customerCashTrust: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const settings = {
    getServiceStatus: jest.fn(),
    getTaxRate: jest.fn(),
    getLoyaltyProgram: jest.fn(),
  };

  const deliveryZones = {
    quoteDelivery: jest.fn(),
  };

  const mailService = {
    sendOrderReceiptEmail: jest.fn(),
  };

  const config = {
    get: jest.fn((key: string) =>
      key === "APP_TIMEZONE" ? "Europe/Madrid" : undefined,
    ),
  };

  const promotions = {
    listActiveDiscountsForCheckout: jest.fn(),
    resolveLineDiscount: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.order.findUnique.mockResolvedValue(null);
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.groupBy.mockResolvedValue([]);
    prisma.product.findMany.mockResolvedValue([]);
    prisma.customerCashTrust.findUnique.mockResolvedValue({
      status: CashTrustStatus.ENABLED,
      cashEnabled: true,
      successfulOrdersCount: 2,
      requiredSuccessfulOrders: 2,
    });
    prisma.$transaction.mockReset();
    settings.getServiceStatus.mockResolvedValue({ openNow: true });
    settings.getTaxRate.mockResolvedValue(0.1);
    settings.getLoyaltyProgram.mockResolvedValue({
      enabled: true,
      goalOrders: 5,
      rewardType: "DISCOUNT_PERCENT",
      discountPercent: 10,
      freeProductName: "Mordida Smash",
      title: "Mordida Club",
      description: "Completa pedidos y desbloquea una recompensa.",
    });
    deliveryZones.quoteDelivery.mockResolvedValue({
      available: true,
      deliveryFeeCents: 250,
      minimumOrderCents: 0,
    });
    promotions.listActiveDiscountsForCheckout.mockResolvedValue([]);
    promotions.resolveLineDiscount.mockImplementation((input) =>
      new PromotionsService({} as never, config as never).resolveLineDiscount(
        input,
      ),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function service() {
    return new OrdersService(
      prisma as never,
      settings as never,
      deliveryZones as never,
      mailService as never,
      config as never,
      promotions as never,
    );
  }

  function trackingOrder(paidAt: Date | null) {
    return {
      id: "order-1",
      orderNumber: "MT-20261019-0001",
      status: paidAt ? OrderStatus.PAID : OrderStatus.PENDING_PAYMENT,
      deliveryMethod: DeliveryMethod.PICKUP,
      paymentMethod: OrderPaymentMethod.CARD,
      customerName: "Cliente Test",
      customerEmail: "cliente@example.com",
      customerPhone: "+34600000000",
      deliveryName: null,
      deliveryPhone: null,
      deliveryStreet: null,
      deliveryCity: null,
      deliveryPostalCode: null,
      deliveryNotes: null,
      subtotalCents: 1190,
      discountCents: 0,
      deliveryFeeCents: 0,
      taxCents: 108,
      cashTenderedCents: null,
      cashChangeCents: null,
      totalCents: 1190,
      paidAt,
      createdAt: new Date("2026-10-19T10:00:00.000Z"),
      updatedAt: new Date("2026-10-19T10:05:00.000Z"),
      items: [],
      statusHistory: [],
    };
  }

  it("exposes a null paidAt while public tracking is pending", async () => {
    prisma.order.findUnique.mockResolvedValue(trackingOrder(null));

    const result = await service().getPublicTracking(
      "MT-20261019-0001",
      "valid-tracking-token",
    );

    expect(result.paidAt).toBeNull();
  });

  it("exposes paidAt when public tracking is paid", async () => {
    const paidAt = new Date("2026-10-19T10:06:00.000Z");
    prisma.order.findUnique.mockResolvedValue(trackingOrder(paidAt));

    const result = await service().getPublicTracking(
      "MT-20261019-0001",
      "valid-tracking-token",
    );

    expect(result.paidAt).toEqual(paidAt);
  });

  it("keeps public tracking protected when the token is invalid", async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    await expect(
      service().getPublicTracking(
        "MT-20261019-0001",
        "invalid-tracking-token",
      ),
    ).rejects.toThrow("Order not found.");
  });

  it("rejects items from inactive products or inactive categories during checkout", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-idempotency-key",
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.product.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: [productId] },
        active: true,
        category: {
          active: true,
        },
      },
      include: expect.any(Object),
    });
  });

  it("rejects checkout with the configured service closure reason", async () => {
    settings.getServiceStatus.mockResolvedValue({
      openNow: false,
      reason: "Cerrado por vacaciones.",
    });

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [
            {
              productId: "00000000-0000-4000-8000-000000000001",
              quantity: 1,
            },
          ],
          acceptLegal: true,
        },
        "checkout-idempotency-key",
      ),
    ).rejects.toThrow("Cerrado por vacaciones.");

    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  it("blocks delivery checkout when the postal code is outside coverage", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);
    deliveryZones.quoteDelivery.mockResolvedValue({
      available: false,
      deliveryFeeCents: 0,
      minimumOrderCents: 0,
      reason: "No repartimos en ese codigo postal.",
    });

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.DELIVERY,
          address: {
            name: "Cliente Test",
            phone: "+34611752804",
            street: "Calle Real 1",
            city: "A Coruna",
            postalCode: "15999",
          },
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-idempotency-key",
      ),
    ).rejects.toThrow("No repartimos en ese codigo postal.");

    expect(deliveryZones.quoteDelivery).toHaveBeenCalledWith("15999", 1190);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("uses the quoted zone delivery fee when creating delivery orders", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);
    deliveryZones.quoteDelivery.mockResolvedValue({
      available: true,
      deliveryFeeCents: 390,
      minimumOrderCents: 1500,
      zone: {
        id: "zone-1",
        name: "Centro",
        postalCodes: ["15001"],
        deliveryFeeCents: 390,
        minimumOrderCents: 1500,
        active: true,
        sortOrder: 0,
        createdAt: new Date("2026-08-30T10:00:00.000Z"),
        updatedAt: new Date("2026-08-30T10:00:00.000Z"),
      },
    });

    const tx = {
      sequenceCounter: {
        upsert: jest.fn().mockResolvedValue({ value: 7 }),
      },
      order: {
        create: jest.fn(({ data }) => ({
          id: "order-1",
          orderNumber: data.orderNumber,
          deliveryFeeCents: data.deliveryFeeCents,
          totalCents: data.totalCents,
          items: [],
          statusHistory: [],
        })),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.DELIVERY,
          address: {
            name: "Cliente Test",
            phone: "+34611752804",
            street: "Calle Real 1",
            city: "A Coruna",
            postalCode: "15001",
          },
          items: [{ productId, quantity: 2 }],
          acceptLegal: true,
        },
        "checkout-idempotency-key",
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        deliveryFeeCents: 390,
        totalCents: 2770,
      }),
    );

    expect(deliveryZones.quoteDelivery).toHaveBeenCalledWith("15001", 2380);
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryFeeCents: 390,
          subtotalCents: 2380,
          totalCents: 2770,
          customerIndex: {
            create: {
              email: "cliente@example.com",
              phone: "+34611752804",
              name: "Cliente Test",
              postal: "15001",
            },
          },
        }),
      }),
    );
  });

  it("keeps normal backend prices when no promotion discount applies", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    const categoryId = "00000000-0000-4000-8000-000000000099";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        categoryId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);

    const tx = makeCreateOrderTransaction(10);
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [{ productId, quantity: 2 }],
          acceptLegal: true,
        },
        "checkout-no-promo-key",
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        subtotalCents: 2380,
        totalCents: 2380,
      }),
    );

    expect(promotions.listActiveDiscountsForCheckout).toHaveBeenCalledWith({
      productIds: [productId],
      categoryIds: [categoryId],
    });
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotalCents: 2380,
          totalCents: 2380,
          items: {
            create: [
              expect.objectContaining({
                productId,
                originalUnitPriceCents: 1190,
                unitPriceCents: 1190,
                discountedUnitPriceCents: 1190,
                quantity: 2,
                originalLineTotalCents: 2380,
                promotionDiscountUnitCents: 0,
                promotionDiscountCents: 0,
                lineTotalCents: 2380,
              }),
            ],
          },
        }),
      }),
    );
  });

  it("applies an active promotion discount and stores the order item snapshot", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-09-14T12:00:00.000Z"));

    const productId = "00000000-0000-4000-8000-000000000001";
    const categoryId = "00000000-0000-4000-8000-000000000099";
    const discount = makeDiscount({
      id: "discount-20",
      name: "Promo lunes",
      type: DiscountType.PERCENTAGE,
      value: 2000,
      priority: 5,
      weekdays: [DiscountWeekday.MON],
      products: [{ productId }],
    });
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        categoryId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);
    promotions.listActiveDiscountsForCheckout.mockResolvedValue([discount]);

    const tx = makeCreateOrderTransaction(11);
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [{ productId, quantity: 2 }],
          acceptLegal: true,
        },
        "checkout-active-promo-key",
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        subtotalCents: 1904,
        totalCents: 1904,
      }),
    );

    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotalCents: 1904,
          totalCents: 1904,
          items: {
            create: [
              expect.objectContaining({
                productId,
                originalUnitPriceCents: 1190,
                unitPriceCents: 952,
                discountedUnitPriceCents: 952,
                quantity: 2,
                originalLineTotalCents: 2380,
                promotionDiscountId: "discount-20",
                promotionDiscountName: "Promo lunes",
                promotionDiscountType: DiscountType.PERCENTAGE,
                promotionDiscountValue: 2000,
                promotionDiscountPriority: 5,
                promotionDiscountUnitCents: 238,
                promotionDiscountCents: 476,
                lineTotalCents: 1904,
              }),
            ],
          },
        }),
      }),
    );
  });

  it("quotes backend promotion prices with selected options without creating an order", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-09-14T12:00:00.000Z"));

    const productId = "00000000-0000-4000-8000-000000000001";
    const categoryId = "00000000-0000-4000-8000-000000000099";
    const groupId = "00000000-0000-4000-8000-000000000020";
    const choiceId = "00000000-0000-4000-8000-000000000021";
    const discount = makeDiscount({
      id: "discount-quote",
      name: "Promo cotizada",
      type: DiscountType.PERCENTAGE,
      value: 1000,
      priority: 7,
      weekdays: [DiscountWeekday.MON],
      products: [{ productId }],
    });
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        categoryId,
        name: "Mordida Smash",
        priceCents: 1000,
        available: true,
        optionGroups: [
          {
            id: groupId,
            name: "Extras",
            required: false,
            minChoices: 0,
            maxChoices: 1,
            choices: [
              {
                id: choiceId,
                name: "Bacon",
                priceCents: 200,
              },
            ],
          },
        ],
      },
    ]);
    promotions.listActiveDiscountsForCheckout.mockResolvedValue([discount]);

    await expect(
      service().quoteOrder({
        items: [
          {
            productId,
            quantity: 2,
            options: [{ groupId, choiceIds: [choiceId] }],
          },
        ],
      }),
    ).resolves.toEqual({
      subtotalCents: 2160,
      grossSubtotalCents: 2400,
      promotionDiscountCents: 240,
      items: [
        {
          itemIndex: 0,
          productId,
          productName: "Mordida Smash",
          quantity: 2,
          originalUnitPriceCents: 1200,
          unitPriceCents: 1080,
          discountedUnitPriceCents: 1080,
          originalLineTotalCents: 2400,
          promotionDiscountId: "discount-quote",
          promotionDiscountName: "Promo cotizada",
          promotionDiscountType: DiscountType.PERCENTAGE,
          promotionDiscountValue: 1000,
          promotionDiscountPriority: 7,
          promotionDiscountUnitCents: 120,
          promotionDiscountCents: 240,
          lineTotalCents: 2160,
        },
      ],
    });

    expect(promotions.listActiveDiscountsForCheckout).toHaveBeenCalledWith({
      productIds: [productId],
      categoryIds: [categoryId],
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("ignores promotion discounts that are outside their valid date window", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-09-14T12:00:00.000Z"));

    const productId = "00000000-0000-4000-8000-000000000001";
    const categoryId = "00000000-0000-4000-8000-000000000099";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        categoryId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);
    promotions.listActiveDiscountsForCheckout.mockResolvedValue([
      makeDiscount({
        id: "expired-discount",
        endsAt: new Date("2026-09-01T23:59:59.000Z"),
        products: [{ productId }],
      }),
    ]);

    const tx = makeCreateOrderTransaction(12);
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-expired-promo-key",
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        subtotalCents: 1190,
        totalCents: 1190,
      }),
    );

    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          items: {
            create: [
              expect.objectContaining({
                promotionDiscountId: undefined,
                promotionDiscountCents: 0,
                unitPriceCents: 1190,
                lineTotalCents: 1190,
              }),
            ],
          },
        }),
      }),
    );
  });

  it("uses promotion priority before discount amount when two discounts match", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-09-14T12:00:00.000Z"));

    const productId = "00000000-0000-4000-8000-000000000001";
    const categoryId = "00000000-0000-4000-8000-000000000099";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        categoryId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);
    promotions.listActiveDiscountsForCheckout.mockResolvedValue([
      makeDiscount({
        id: "discount-bigger",
        name: "Mayor importe",
        type: DiscountType.PERCENTAGE,
        value: 5000,
        priority: 1,
        products: [{ productId }],
      }),
      makeDiscount({
        id: "discount-priority",
        name: "Mayor prioridad",
        type: DiscountType.PERCENTAGE,
        value: 1000,
        priority: 10,
        products: [{ productId }],
      }),
    ]);

    const tx = makeCreateOrderTransaction(13);
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-priority-promo-key",
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        subtotalCents: 1071,
        totalCents: 1071,
      }),
    );

    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          items: {
            create: [
              expect.objectContaining({
                promotionDiscountId: "discount-priority",
                promotionDiscountPriority: 10,
                promotionDiscountCents: 119,
                unitPriceCents: 1071,
                lineTotalCents: 1071,
              }),
            ],
          },
        }),
      }),
    );
  });

  it("rejects cash orders from guests before creating an order", async () => {
    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          paymentMethod: OrderPaymentMethod.CASH,
          items: [
            {
              productId: "00000000-0000-4000-8000-000000000001",
              quantity: 1,
            },
          ],
          acceptLegal: true,
        },
        "checkout-cash-guest-key",
      ),
    ).rejects.toThrow("Inicia sesion para pagar en efectivo.");

    expect(prisma.customerCashTrust.findUnique).not.toHaveBeenCalled();
    expect(prisma.product.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects cash orders when the customer has not earned cash trust", async () => {
    prisma.customerCashTrust.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        status: CashTrustStatus.PENDING_ACTIVATION,
        cashEnabled: false,
        successfulOrdersCount: 1,
        requiredSuccessfulOrders: 2,
      });

    const dto = {
      customerName: "Cliente Test",
      customerEmail: "cliente@example.com",
      customerPhone: "+34611752804",
      deliveryMethod: DeliveryMethod.PICKUP,
      paymentMethod: OrderPaymentMethod.CASH,
      items: [
        {
          productId: "00000000-0000-4000-8000-000000000001",
          quantity: 1,
        },
      ],
      acceptLegal: true,
    };

    await expect(
      service().createOrder(
        dto,
        "checkout-cash-new-customer-key",
        { id: "user-new" } as never,
      ),
    ).rejects.toThrow("Completa 2 pedidos con tarjeta");

    await expect(
      service().createOrder(
        dto,
        "checkout-cash-one-order-key",
        { id: "user-one-order" } as never,
      ),
    ).rejects.toThrow("Completa 1 pedidos con tarjeta");

    expect(prisma.product.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects cash orders when cash was blocked by an incident", async () => {
    prisma.customerCashTrust.findUnique.mockResolvedValueOnce({
      status: CashTrustStatus.BLOCKED_INCIDENT,
      cashEnabled: false,
      successfulOrdersCount: 2,
      requiredSuccessfulOrders: 5,
    });

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          paymentMethod: OrderPaymentMethod.CASH,
          items: [
            {
              productId: "00000000-0000-4000-8000-000000000001",
              quantity: 1,
            },
          ],
          acceptLegal: true,
        },
        "checkout-cash-blocked-key",
        { id: "user-blocked" } as never,
      ),
    ).rejects.toThrow("Completa 3 pedidos con tarjeta");

    expect(prisma.product.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("creates cash delivery orders as confirmed and stores change details", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);

    const tx = {
      sequenceCounter: {
        upsert: jest.fn().mockResolvedValue({ value: 9 }),
      },
      order: {
        create: jest.fn(({ data }) => ({
          id: "order-cash",
          orderNumber: data.orderNumber,
          status: data.status,
          paymentMethod: data.paymentMethod,
          cashTenderedCents: data.cashTenderedCents,
          cashChangeCents: data.cashChangeCents,
          totalCents: data.totalCents,
          items: [],
          statusHistory: [],
        })),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.DELIVERY,
          paymentMethod: OrderPaymentMethod.CASH,
          cashTenderedCents: 2000,
          address: {
            name: "Cliente Test",
            phone: "+34611752804",
            street: "Calle Real 1",
            city: "A Coruna",
            postalCode: "15001",
          },
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-cash-key",
        { id: "user-1" } as never,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        status: OrderStatus.CONFIRMED,
        paymentMethod: OrderPaymentMethod.CASH,
        cashTenderedCents: 2000,
        cashChangeCents: 560,
        totalCents: 1440,
      }),
    );

    expect(prisma.customerCashTrust.findUnique).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      select: {
        status: true,
        cashEnabled: true,
        successfulOrdersCount: true,
        requiredSuccessfulOrders: true,
      },
    });
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: OrderStatus.CONFIRMED,
          paymentMethod: OrderPaymentMethod.CASH,
          cashTenderedCents: 2000,
          cashChangeCents: 560,
          payments: {
            create: {
              provider: PaymentProvider.CASH,
              status: PaymentStatus.PENDING,
              amountCents: 1440,
              currency: "eur",
            },
          },
          statusHistory: {
            create: expect.arrayContaining([
              expect.objectContaining({
                toStatus: OrderStatus.CREATED,
              }),
              expect.objectContaining({
                fromStatus: OrderStatus.CREATED,
                toStatus: OrderStatus.CONFIRMED,
              }),
            ]),
          },
        }),
      }),
    );
    expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: expect.stringMatching(/^MT-/),
        paymentMethod: OrderPaymentMethod.CASH,
        totalCents: 1440,
      }),
    );
  });

  it("reserves an available loyalty percentage reward on card orders", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);

    const tx = {
      sequenceCounter: {
        upsert: jest.fn().mockResolvedValue({ value: 10 }),
      },
      order: {
        count: jest.fn().mockResolvedValue(5),
        create: jest.fn(({ data }) => ({
          id: "order-loyalty",
          orderNumber: data.orderNumber,
          status: data.status,
          discountCents: data.discountCents,
          totalCents: data.totalCents,
          loyaltyRedemption: data.loyaltyRedemption?.create,
          items: [],
          statusHistory: [],
        })),
      },
      loyaltyRedemption: {
        count: jest.fn().mockResolvedValue(0),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          useLoyaltyReward: true,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-loyalty-key",
        { id: "user-1" } as never,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        status: OrderStatus.CREATED,
        discountCents: 119,
        totalCents: 1071,
      }),
    );

    expect(tx.order.count).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        status: OrderStatus.DELIVERED,
      },
    });
    expect(tx.loyaltyRedemption.count).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        status: {
          in: [
            LoyaltyRedemptionStatus.RESERVED,
            LoyaltyRedemptionStatus.APPLIED,
          ],
        },
      },
    });
    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          discountCents: 119,
          totalCents: 1071,
          loyaltyRedemption: {
            create: expect.objectContaining({
              rewardType: LoyaltyRewardType.DISCOUNT_PERCENT,
              status: LoyaltyRedemptionStatus.RESERVED,
              rewardLabel: "10% de descuento",
              discountCents: 119,
              goalOrdersSnapshot: 5,
              completedOrdersSnapshot: 5,
            }),
          },
        }),
      }),
    );
  });

  it("applies a free product loyalty reward immediately on cash pickup orders", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    settings.getLoyaltyProgram.mockResolvedValue({
      enabled: true,
      goalOrders: 5,
      rewardType: "FREE_PRODUCT",
      discountPercent: 10,
      freeProductName: "Mordida Smash",
      title: "Mordida Club",
      description: "Completa pedidos y desbloquea una recompensa.",
    });
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);

    const tx = {
      sequenceCounter: {
        upsert: jest.fn().mockResolvedValue({ value: 11 }),
      },
      order: {
        count: jest.fn().mockResolvedValue(5),
        create: jest.fn(({ data }) => ({
          id: "order-free-product",
          orderNumber: data.orderNumber,
          status: data.status,
          paymentMethod: data.paymentMethod,
          discountCents: data.discountCents,
          totalCents: data.totalCents,
          loyaltyRedemption: data.loyaltyRedemption?.create,
          items: [],
          statusHistory: [],
        })),
      },
      loyaltyRedemption: {
        count: jest.fn().mockResolvedValue(0),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          paymentMethod: OrderPaymentMethod.CASH,
          useLoyaltyReward: true,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-loyalty-cash-key",
        { id: "user-1" } as never,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        status: OrderStatus.CONFIRMED,
        paymentMethod: OrderPaymentMethod.CASH,
        discountCents: 1190,
        totalCents: 0,
      }),
    );

    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          payments: {
            create: expect.objectContaining({
              provider: PaymentProvider.CASH,
              amountCents: 0,
            }),
          },
          loyaltyRedemption: {
            create: expect.objectContaining({
              rewardType: LoyaltyRewardType.FREE_PRODUCT,
              status: LoyaltyRedemptionStatus.APPLIED,
              rewardLabel: "Mordida Smash gratis",
              discountCents: 1190,
              appliedAt: expect.any(Date),
            }),
          },
        }),
      }),
    );
    expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: expect.stringMatching(/^MT-/),
        discountCents: 1190,
        totalCents: 0,
      }),
    );
  });

  it("rejects loyalty redemption when every earned reward was already used", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);

    const tx = {
      sequenceCounter: {
        upsert: jest.fn(),
      },
      order: {
        count: jest.fn().mockResolvedValue(5),
        create: jest.fn(),
      },
      loyaltyRedemption: {
        count: jest.fn().mockResolvedValue(1),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          useLoyaltyReward: true,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-loyalty-used-key",
        { id: "user-1" } as never,
      ),
    ).rejects.toThrow("Todavia no tienes premios disponibles para canjear.");

    expect(tx.sequenceCounter.upsert).not.toHaveBeenCalled();
    expect(tx.order.create).not.toHaveBeenCalled();
  });

  it("rejects cash delivery orders when the tendered amount is too low", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [],
      },
    ]);
    const tx = {
      sequenceCounter: {
        upsert: jest.fn(),
      },
      order: {
        create: jest.fn(),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.DELIVERY,
          paymentMethod: OrderPaymentMethod.CASH,
          cashTenderedCents: 1000,
          address: {
            name: "Cliente Test",
            phone: "+34611752804",
            street: "Calle Real 1",
            city: "A Coruna",
            postalCode: "15001",
          },
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-cash-low-key",
        { id: "user-1" } as never,
      ),
    ).rejects.toThrow(
      "El importe en efectivo debe cubrir el total del pedido.",
    );

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(tx.sequenceCounter.upsert).not.toHaveBeenCalled();
    expect(tx.order.create).not.toHaveBeenCalled();
    expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();
  });

  it("adds selected option prices and saves option snapshots on order items", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";
    const pointGroupId = "00000000-0000-4000-8000-000000000010";
    const mediumChoiceId = "00000000-0000-4000-8000-000000000011";
    const extrasGroupId = "00000000-0000-4000-8000-000000000020";
    const baconChoiceId = "00000000-0000-4000-8000-000000000021";
    const cheddarChoiceId = "00000000-0000-4000-8000-000000000022";

    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [
          {
            id: pointGroupId,
            name: "Punto",
            required: true,
            minChoices: 1,
            maxChoices: 1,
            choices: [
              {
                id: mediumChoiceId,
                name: "Al punto",
                priceCents: 0,
              },
            ],
          },
          {
            id: extrasGroupId,
            name: "Extras",
            required: false,
            minChoices: 0,
            maxChoices: 2,
            choices: [
              {
                id: baconChoiceId,
                name: "Bacon",
                priceCents: 150,
              },
              {
                id: cheddarChoiceId,
                name: "Cheddar",
                priceCents: 100,
              },
            ],
          },
        ],
      },
    ]);

    const tx = {
      sequenceCounter: {
        upsert: jest.fn().mockResolvedValue({ value: 8 }),
      },
      order: {
        create: jest.fn(({ data }) => ({
          id: "order-1",
          orderNumber: data.orderNumber,
          subtotalCents: data.subtotalCents,
          totalCents: data.totalCents,
          items: data.items.create,
          statusHistory: [],
        })),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [
            {
              productId,
              quantity: 2,
              options: [
                { groupId: pointGroupId, choiceIds: [mediumChoiceId] },
                {
                  groupId: extrasGroupId,
                  choiceIds: [baconChoiceId, cheddarChoiceId],
                },
              ],
            },
          ],
          acceptLegal: true,
        },
        "checkout-options-key",
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        subtotalCents: 2880,
        totalCents: 2880,
      }),
    );

    expect(tx.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subtotalCents: 2880,
          totalCents: 2880,
          items: {
            create: [
              expect.objectContaining({
                productId,
                unitPriceCents: 1440,
                quantity: 2,
                lineTotalCents: 2880,
                options: {
                  create: expect.arrayContaining([
                    {
                      groupName: "Punto",
                      choiceName: "Al punto",
                      priceCents: 0,
                    },
                    {
                      groupName: "Extras",
                      choiceName: "Bacon",
                      priceCents: 150,
                    },
                    {
                      groupName: "Extras",
                      choiceName: "Cheddar",
                      priceCents: 100,
                    },
                  ]),
                },
              }),
            ],
          },
        }),
      }),
    );
  });

  it("rejects orders that miss required product options", async () => {
    const productId = "00000000-0000-4000-8000-000000000001";

    prisma.product.findMany.mockResolvedValue([
      {
        id: productId,
        name: "Mordida Smash",
        priceCents: 1190,
        available: true,
        optionGroups: [
          {
            id: "00000000-0000-4000-8000-000000000010",
            name: "Punto",
            required: true,
            minChoices: 1,
            maxChoices: 1,
            choices: [
              {
                id: "00000000-0000-4000-8000-000000000011",
                name: "Al punto",
                priceCents: 0,
              },
            ],
          },
        ],
      },
    ]);

    await expect(
      service().createOrder(
        {
          customerName: "Cliente Test",
          customerEmail: "cliente@example.com",
          customerPhone: "+34611752804",
          deliveryMethod: DeliveryMethod.PICKUP,
          items: [{ productId, quantity: 1 }],
          acceptLegal: true,
        },
        "checkout-required-options-key",
      ),
    ).rejects.toThrow("Selecciona al menos 1 opcion(es) de Punto.");

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([OrderStatus.EXPIRED, OrderStatus.CANCELLED])(
    "releases the reserved reward when a failed checkout becomes %s",
    async (toStatus) => {
      const tx = {
        order: {
          findUnique: jest.fn().mockResolvedValue({
            id: "order-1",
            status: OrderStatus.PAYMENT_FAILED,
            paidAt: null,
          }),
          update: jest.fn().mockResolvedValue({ status: toStatus }),
        },
        loyaltyRedemption: { updateMany: jest.fn() },
        orderStatusHistory: { create: jest.fn() },
      };
      prisma.$transaction.mockImplementation((callback) => callback(tx));

      await service().transitionOrder("order-1", toStatus);

      expect(tx.loyaltyRedemption.updateMany).toHaveBeenCalledWith({
        where: {
          orderId: "order-1",
          status: {
            in: [LoyaltyRedemptionStatus.RESERVED, LoyaltyRedemptionStatus.APPLIED],
          },
        },
        data: {
          status: LoyaltyRedemptionStatus.RELEASED,
          releasedAt: expect.any(Date),
        },
      });
    },
  );

  it.each([LoyaltyRedemptionStatus.RESERVED, LoyaltyRedemptionStatus.RELEASED])(
    "records a successful retry for a %s reward without charging another reward",
    async (status) => {
      const tx = {
        order: {
          findUnique: jest.fn().mockResolvedValue({
            id: "order-1",
            status: OrderStatus.PAYMENT_FAILED,
            loyaltyRedemption: { status },
          }),
          update: jest.fn().mockResolvedValue({ status: OrderStatus.PAID }),
        },
        loyaltyRedemption: { updateMany: jest.fn() },
        orderStatusHistory: { create: jest.fn() },
      };
      prisma.$transaction.mockImplementation((callback) => callback(tx));

      await service().transitionOrder("order-1", OrderStatus.PAID, undefined, "Stripe");

      expect(tx.loyaltyRedemption.updateMany).toHaveBeenCalledWith({
        where: { orderId: "order-1", status: LoyaltyRedemptionStatus.RESERVED },
        data: { status: LoyaltyRedemptionStatus.APPLIED, appliedAt: expect.any(Date) },
      });
      expect(tx.orderStatusHistory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          note: status === LoyaltyRedemptionStatus.RELEASED
            ? expect.stringContaining("Revisar premio")
            : "Stripe",
        }),
      });
    },
  );

  it("records cash trust progress when a customer order is delivered", async () => {
    const trust = {
      id: "cash-trust-1",
      userId: "user-1",
      status: CashTrustStatus.PENDING_ACTIVATION,
      cashEnabled: false,
      successfulOrdersCount: 1,
      requiredSuccessfulOrders: 2,
      lastIncidentReason: null,
      lastIncidentAt: null,
      unlockedAt: null,
      createdAt: new Date("2026-10-11T12:00:00.000Z"),
      updatedAt: new Date("2026-10-11T12:00:00.000Z"),
    };
    const updatedTrust = {
      ...trust,
      status: CashTrustStatus.ENABLED,
      cashEnabled: true,
      successfulOrdersCount: 2,
      unlockedAt: new Date("2026-10-11T12:05:00.000Z"),
    };
    const tx = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: "order-1",
          userId: "user-1",
          status: OrderStatus.READY,
          paidAt: new Date("2026-10-11T12:00:00.000Z"),
          paymentMethod: OrderPaymentMethod.CARD,
        }),
        update: jest.fn().mockResolvedValue({
          id: "order-1",
          userId: "user-1",
          status: OrderStatus.DELIVERED,
          statusHistory: [],
          items: [],
        }),
      },
      loyaltyRedemption: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      orderStatusHistory: {
        create: jest.fn().mockResolvedValue({}),
      },
      customerCashTrust: {
        findUnique: jest.fn().mockResolvedValue(trust),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(updatedTrust),
      },
      cashTrustEvent: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await service().transitionOrder(
      "order-1",
      OrderStatus.DELIVERED,
      "admin-1",
      "Entregado",
    );

    expect(tx.customerCashTrust.update).toHaveBeenCalledWith({
      where: { id: "cash-trust-1" },
      data: expect.objectContaining({
        status: CashTrustStatus.ENABLED,
        cashEnabled: true,
        successfulOrdersCount: 2,
        lastIncidentReason: null,
        lastIncidentAt: null,
      }),
    });
    expect(tx.cashTrustEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        trustId: "cash-trust-1",
        userId: "user-1",
        orderId: "order-1",
        type: CashTrustEventType.ORDER_COMPLETED,
        successfulOrdersBefore: 1,
        successfulOrdersAfter: 2,
        cashEnabledAfter: true,
      }),
    });
    expect(tx.cashTrustEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        trustId: "cash-trust-1",
        userId: "user-1",
        orderId: "order-1",
        type: CashTrustEventType.CASH_ENABLED,
        successfulOrdersBefore: 1,
        successfulOrdersAfter: 2,
        cashEnabledAfter: true,
      }),
    });
  });

  it.each([
    OrderStatus.CANCELLED,
    OrderStatus.PAYMENT_FAILED,
    OrderStatus.EXPIRED,
  ])("does not record cash trust progress when an order becomes %s", async (toStatus) => {
    const tx = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: "order-1",
          userId: "user-1",
          status: OrderStatus.PENDING_PAYMENT,
          paidAt: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: "order-1",
          userId: "user-1",
          status: toStatus,
          statusHistory: [],
          items: [],
        }),
      },
      loyaltyRedemption: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      orderStatusHistory: {
        create: jest.fn().mockResolvedValue({}),
      },
      customerCashTrust: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      cashTrustEvent: {
        create: jest.fn(),
      },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await service().transitionOrder(
      "order-1",
      toStatus,
      "admin-1",
      "No cuenta como pedido correcto",
    );

    expect(tx.customerCashTrust.findUnique).not.toHaveBeenCalled();
    if (toStatus === OrderStatus.PAYMENT_FAILED) {
      expect(tx.loyaltyRedemption.updateMany).not.toHaveBeenCalled();
    }
    expect(tx.customerCashTrust.create).not.toHaveBeenCalled();
    expect(tx.customerCashTrust.update).not.toHaveBeenCalled();
    expect(tx.cashTrustEvent.create).not.toHaveBeenCalled();
  });

  it("uses the configured business timezone for the admin today filter", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-29T22:30:00.000Z"));

    await service().listAdminOrders({ today: true });

    const createdAt = prisma.order.findMany.mock.calls[0][0].where.createdAt;
    expect(createdAt.gte).toEqual(new Date("2026-08-29T22:00:00.000Z"));
    expect(createdAt.lt).toEqual(new Date("2026-08-30T22:00:00.000Z"));
  });

  it("filters admin orders by text, status, delivery method, date range and page", async () => {
    await service().listAdminOrders({
      q: "leysson",
      status: OrderStatus.PAID,
      deliveryMethod: DeliveryMethod.DELIVERY,
      from: "2026-08-01",
      to: "2026-08-02",
      page: "2",
      pageSize: "25",
    });

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: OrderStatus.PAID,
          deliveryMethod: DeliveryMethod.DELIVERY,
          createdAt: {
            gte: new Date("2026-07-31T22:00:00.000Z"),
            lt: new Date("2026-08-02T22:00:00.000Z"),
          },
          OR: expect.arrayContaining([
            { orderNumber: { contains: "leysson", mode: "insensitive" } },
            { customerEmail: { contains: "leysson", mode: "insensitive" } },
            { customerName: { contains: "leysson", mode: "insensitive" } },
            { customerPhone: { contains: "leysson" } },
          ]),
        }),
        skip: 25,
        take: 25,
      }),
    );
  });

  it("returns paginated admin order history with payment method metadata", async () => {
    const orders = [
      {
        id: "order-1",
        orderNumber: "MT-0001",
      },
    ];
    prisma.order.findMany.mockResolvedValue(orders);
    prisma.order.count.mockResolvedValue(126);

    await expect(
      service().listAdminOrderHistory({
        q: "  leysson  ",
        status: OrderStatus.PAID,
        deliveryMethod: DeliveryMethod.PICKUP,
        paymentMethod: OrderPaymentMethod.CASH,
        from: "2026-08-01",
        to: "2026-08-02",
        page: "3",
        pageSize: "50",
      }),
    ).resolves.toEqual({
      orders,
      total: 126,
      page: 3,
      pageSize: 50,
      totalPages: 3,
    });

    const expectedWhere = expect.objectContaining({
      status: OrderStatus.PAID,
      deliveryMethod: DeliveryMethod.PICKUP,
      paymentMethod: OrderPaymentMethod.CASH,
      createdAt: {
        gte: new Date("2026-07-31T22:00:00.000Z"),
        lt: new Date("2026-08-02T22:00:00.000Z"),
      },
      OR: expect.arrayContaining([
        { orderNumber: { contains: "leysson", mode: "insensitive" } },
        { customerEmail: { contains: "leysson", mode: "insensitive" } },
        { customerName: { contains: "leysson", mode: "insensitive" } },
        { customerPhone: { contains: "leysson" } },
      ]),
    });
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expectedWhere,
        skip: 100,
        take: 50,
      }),
    );
    expect(prisma.order.count).toHaveBeenCalledWith({ where: expectedWhere });
  });

  it("rejects invalid admin order payment method filters", async () => {
    await expect(
      service().listAdminOrderHistory({
        paymentMethod: "BIZUM" as OrderPaymentMethod,
      }),
    ).rejects.toThrow("Metodo de pago no valido.");

    expect(prisma.order.findMany).not.toHaveBeenCalled();
    expect(prisma.order.count).not.toHaveBeenCalled();
  });

  it("counts only collected payments in today's dashboard revenue", async () => {
    prisma.order.groupBy.mockResolvedValue([
      { status: OrderStatus.PAID, _count: { _all: 1 } },
      { status: OrderStatus.CONFIRMED, _count: { _all: 1 } },
      { status: OrderStatus.CANCELLED, _count: { _all: 1 } },
    ]);
    prisma.order.findMany.mockResolvedValue([
      {
        status: OrderStatus.PAID,
        paymentMethod: OrderPaymentMethod.CARD,
        totalCents: 1200,
        paidAt: new Date("2026-08-30T10:00:00.000Z"),
        payments: [
          {
            provider: PaymentProvider.STRIPE,
            status: PaymentStatus.SUCCEEDED,
          },
        ],
      },
      {
        status: OrderStatus.CONFIRMED,
        paymentMethod: OrderPaymentMethod.CASH,
        totalCents: 2000,
        paidAt: null,
        payments: [
          {
            provider: PaymentProvider.CASH,
            status: PaymentStatus.PENDING,
          },
        ],
      },
      {
        status: OrderStatus.CANCELLED,
        paymentMethod: OrderPaymentMethod.CASH,
        totalCents: 900,
        paidAt: null,
        payments: [
          {
            provider: PaymentProvider.CASH,
            status: PaymentStatus.PENDING,
          },
        ],
      },
    ]);

    const dashboard = await service().dashboardToday();

    expect(dashboard.paidRevenueCents).toBe(1200);
    expect(dashboard.paymentBreakdown).toEqual({
      collected: { orderCount: 1, amountCents: 1200 },
      collectedCash: { orderCount: 0, amountCents: 0 },
      collectedCard: { orderCount: 1, amountCents: 1200 },
      pendingCash: { orderCount: 1, amountCents: 2000 },
      cancelled: { orderCount: 1, amountCents: 900 },
    });
    expect(dashboard.ordersByStatus).toEqual({
      PAID: 1,
      CONFIRMED: 1,
      CANCELLED: 1,
    });
  });

  it("groups sales reports by local business day", async () => {
    prisma.order.findMany.mockResolvedValue([
      {
        createdAt: new Date("2026-08-29T22:30:00.000Z"),
        status: OrderStatus.PAID,
        paymentMethod: OrderPaymentMethod.CARD,
        totalCents: 1200,
        paidAt: new Date("2026-08-29T22:30:00.000Z"),
        payments: [
          {
            provider: PaymentProvider.STRIPE,
            status: PaymentStatus.SUCCEEDED,
          },
        ],
        items: [],
      },
    ]);

    const report = await service().salesReport({
      from: "2026-08-30",
      to: "2026-08-30",
    });

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: {
            gte: new Date("2026-08-29T22:00:00.000Z"),
            lt: new Date("2026-08-30T22:00:00.000Z"),
          },
        }),
      }),
    );
    expect(report.salesByDay).toEqual([
      {
        date: "2026-08-30",
        revenueCents: 1200,
        orderCount: 1,
        promotionDiscountCents: 0,
        grossProductRevenueCents: 0,
      },
    ]);
  });

  it("separates collected revenue from pending cash and cancelled orders", async () => {
    const collectedAt = new Date("2026-08-30T10:00:00.000Z");
    prisma.order.findMany.mockResolvedValue([
      {
        createdAt: collectedAt,
        status: OrderStatus.PAID,
        paymentMethod: OrderPaymentMethod.CARD,
        totalCents: 1200,
        paidAt: collectedAt,
        payments: [
          {
            provider: PaymentProvider.STRIPE,
            status: PaymentStatus.SUCCEEDED,
          },
        ],
        items: [
          {
            productName: "Mordida Smash",
            quantity: 1,
            lineTotalCents: 1200,
            removedAt: null,
          },
        ],
      },
      {
        createdAt: collectedAt,
        status: OrderStatus.READY,
        paymentMethod: OrderPaymentMethod.CASH,
        totalCents: 1500,
        paidAt: collectedAt,
        payments: [
          {
            provider: PaymentProvider.CASH,
            status: PaymentStatus.SUCCEEDED,
          },
        ],
        items: [
          {
            productName: "Mordida Smash",
            quantity: 1,
            lineTotalCents: 1500,
            removedAt: null,
          },
        ],
      },
      {
        createdAt: collectedAt,
        status: OrderStatus.CONFIRMED,
        paymentMethod: OrderPaymentMethod.CASH,
        totalCents: 2000,
        paidAt: null,
        payments: [
          {
            provider: PaymentProvider.CASH,
            status: PaymentStatus.PENDING,
          },
        ],
        items: [
          {
            productName: "Pollo Crujiente",
            quantity: 2,
            lineTotalCents: 2000,
            removedAt: null,
          },
        ],
      },
      {
        createdAt: collectedAt,
        status: OrderStatus.CANCELLED,
        paymentMethod: OrderPaymentMethod.CASH,
        totalCents: 900,
        paidAt: null,
        payments: [
          {
            provider: PaymentProvider.CASH,
            status: PaymentStatus.PENDING,
          },
        ],
        items: [
          {
            productName: "Nachos de la Casa",
            quantity: 1,
            lineTotalCents: 900,
            removedAt: null,
          },
        ],
      },
    ]);

    const report = await service().salesReport({
      from: "2026-08-30",
      to: "2026-08-30",
    });

    expect(report.totalRevenueCents).toBe(2700);
    expect(report.orderCount).toBe(2);
    expect(report.averageTicketCents).toBe(1350);
    expect(report.promotionDiscountCents).toBe(0);
    expect(report.grossProductRevenueCents).toBe(2700);
    expect(report.paymentBreakdown).toEqual({
      collected: { orderCount: 2, amountCents: 2700 },
      collectedCash: { orderCount: 1, amountCents: 1500 },
      collectedCard: { orderCount: 1, amountCents: 1200 },
      pendingCash: { orderCount: 1, amountCents: 2000 },
      cancelled: { orderCount: 1, amountCents: 900 },
    });
    expect(report.salesByDay).toEqual([
      {
        date: "2026-08-30",
        revenueCents: 2700,
        orderCount: 2,
        promotionDiscountCents: 0,
        grossProductRevenueCents: 2700,
      },
    ]);
    expect(report.topProducts).toEqual([
      {
        productName: "Mordida Smash",
        quantity: 2,
        revenueCents: 2700,
        promotionDiscountCents: 0,
        grossRevenueCents: 2700,
      },
    ]);
  });

  it("reports promotion discounts without changing collected net revenue", async () => {
    const collectedAt = new Date("2026-08-30T10:00:00.000Z");
    prisma.order.findMany.mockResolvedValue([
      {
        createdAt: collectedAt,
        status: OrderStatus.PAID,
        paymentMethod: OrderPaymentMethod.CARD,
        totalCents: 952,
        paidAt: collectedAt,
        payments: [
          {
            provider: PaymentProvider.STRIPE,
            status: PaymentStatus.SUCCEEDED,
          },
        ],
        items: [
          {
            productName: "Mordida Smash",
            quantity: 1,
            originalLineTotalCents: 1190,
            lineTotalCents: 952,
            promotionDiscountCents: 238,
            removedAt: null,
          },
        ],
      },
    ]);

    const report = await service().salesReport({
      from: "2026-08-30",
      to: "2026-08-30",
    });

    expect(report.totalRevenueCents).toBe(952);
    expect(report.promotionDiscountCents).toBe(238);
    expect(report.grossProductRevenueCents).toBe(1190);
    expect(report.salesByDay).toEqual([
      {
        date: "2026-08-30",
        revenueCents: 952,
        orderCount: 1,
        promotionDiscountCents: 238,
        grossProductRevenueCents: 1190,
      },
    ]);
    expect(report.topProducts).toEqual([
      {
        productName: "Mordida Smash",
        quantity: 1,
        revenueCents: 952,
        promotionDiscountCents: 238,
        grossRevenueCents: 1190,
      },
    ]);
  });
});

function makeCreateOrderTransaction(sequenceValue: number) {
  return {
    sequenceCounter: {
      upsert: jest.fn().mockResolvedValue({ value: sequenceValue }),
    },
    order: {
      create: jest.fn(({ data }) => ({
        id: `order-${sequenceValue}`,
        orderNumber: data.orderNumber,
        status: data.status,
        paymentMethod: data.paymentMethod,
        subtotalCents: data.subtotalCents,
        discountCents: data.discountCents,
        deliveryFeeCents: data.deliveryFeeCents,
        totalCents: data.totalCents,
        items: data.items.create,
        statusHistory: [],
      })),
    },
  };
}

function makeDiscount(
  overrides: Partial<DiscountForResolution> = {},
): DiscountForResolution {
  const id = overrides.id ?? "discount-test";
  const now = new Date("2026-09-14T12:00:00.000Z");

  return {
    id,
    name: overrides.name ?? "Promo test",
    description: overrides.description ?? null,
    active: overrides.active ?? true,
    type: overrides.type ?? DiscountType.PERCENTAGE,
    value: overrides.value ?? 1000,
    scope: overrides.scope ?? DiscountScope.PRODUCTS,
    startsAt: overrides.startsAt ?? new Date("2026-09-01T00:00:00.000Z"),
    endsAt: overrides.endsAt ?? new Date("2026-09-30T23:59:59.000Z"),
    weekdays: overrides.weekdays ?? [],
    stackable: overrides.stackable ?? false,
    priority: overrides.priority ?? 0,
    categoryId: overrides.categoryId ?? null,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    products: overrides.products ?? [],
  };
}
