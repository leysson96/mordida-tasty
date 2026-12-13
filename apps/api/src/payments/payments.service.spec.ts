import { BadRequestException } from "@nestjs/common";
import {
  CashTrustEventType,
  CashTrustIncidentReason,
  CashTrustStatus,
  LoyaltyRedemptionStatus,
  OrderPaymentMethod,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { PaymentsService } from "./payments.service";

describe("PaymentsService", () => {
  const prisma = {
    stripeEvent: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    order: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    payment: {
      upsert: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    orderItem: {
      update: jest.fn(),
    },
    orderStatusHistory: {
      create: jest.fn(),
    },
    paymentRefund: {
      upsert: jest.fn(),
      aggregate: jest.fn(),
    },
    loyaltyRedemption: {
      updateMany: jest.fn(),
    },
    customerCashTrust: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    cashTrustEvent: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const ordersService = {
    getForCheckout: jest.fn(),
    transitionOrder: jest.fn(),
  };

  const settingsService = {
    getServiceStatus: jest.fn(),
  };

  const mailService = {
    sendOrderReceiptEmail: jest.fn(),
  };

  const stripe = {
    checkout: {
      sessions: {
        create: jest.fn(),
      },
    },
    coupons: {
      create: jest.fn(),
    },
    refunds: {
      create: jest.fn(),
    },
    webhooks: {
      constructEvent: jest.fn(),
    },
  };

  const configValues: Record<string, string | number | undefined> = {
    STRIPE_WEBHOOK_SECRET: "whsec_test",
    FRONTEND_URL: "https://mordida.test",
    STRIPE_SUCCESS_PATH: "/seguimiento/{ORDER_NUMBER}?t={TRACKING_TOKEN}",
    STRIPE_CANCEL_PATH: "/carrito",
    CHECKOUT_GRACE_MINUTES: 15,
  };

  const config = {
    get: jest.fn((key: string) => configValues[key]),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(
      async (
        input:
          | Promise<unknown>[]
          | ((transactionClient: typeof prisma) => Promise<unknown>),
      ) => {
        if (Array.isArray(input)) {
          return Promise.all(input);
        }

        return input(prisma);
      },
    );
    prisma.stripeEvent.findUnique.mockResolvedValue(null);
    prisma.stripeEvent.findFirst.mockResolvedValue(null);
    prisma.stripeEvent.findMany.mockResolvedValue([]);
    prisma.stripeEvent.create.mockResolvedValue({});
    prisma.stripeEvent.update.mockResolvedValue({});
    prisma.stripeEvent.delete.mockResolvedValue({});
    prisma.order.update.mockResolvedValue({});
    prisma.order.updateMany.mockResolvedValue({ count: 1 });
    prisma.payment.upsert.mockResolvedValue({});
    prisma.payment.updateMany.mockResolvedValue({ count: 1 });
    prisma.payment.update.mockResolvedValue({});
    prisma.payment.create.mockResolvedValue({});
    prisma.orderItem.update.mockResolvedValue({});
    prisma.orderStatusHistory.create.mockResolvedValue({});
    prisma.paymentRefund.upsert.mockResolvedValue({});
    prisma.paymentRefund.aggregate.mockResolvedValue({
      _sum: { amountCents: 0 },
    });
    prisma.loyaltyRedemption.updateMany.mockResolvedValue({ count: 0 });
    prisma.customerCashTrust.findUnique.mockResolvedValue(null);
    prisma.customerCashTrust.create.mockResolvedValue({
      id: "cash-trust-1",
      userId: "user-1",
      status: CashTrustStatus.PENDING_ACTIVATION,
      cashEnabled: false,
      successfulOrdersCount: 0,
      requiredSuccessfulOrders: 2,
      lastIncidentReason: null,
      lastIncidentAt: null,
      unlockedAt: null,
    });
    prisma.customerCashTrust.update.mockResolvedValue({
      id: "cash-trust-1",
      userId: "user-1",
      status: CashTrustStatus.BLOCKED_INCIDENT,
      cashEnabled: false,
      successfulOrdersCount: 0,
      requiredSuccessfulOrders: 5,
      lastIncidentReason: CashTrustIncidentReason.NO_PICKUP,
      lastIncidentAt: new Date("2026-10-11T12:00:00.000Z"),
      unlockedAt: null,
    });
    prisma.cashTrustEvent.create.mockResolvedValue({});
    settingsService.getServiceStatus.mockResolvedValue({
      openNow: true,
      pause: { paused: false, reason: "" },
    });
    configValues.CHECKOUT_GRACE_MINUTES = 15;
    stripe.coupons.create.mockResolvedValue({ id: "coupon_123" });
    stripe.refunds.create.mockResolvedValue({ id: "re_123" });
  });

  function service() {
    const paymentsService = new PaymentsService(
      prisma as never,
      ordersService as never,
      mailService as never,
      config as never,
      settingsService as never,
    );
    (paymentsService as unknown as { stripe: typeof stripe }).stripe = stripe;
    return paymentsService;
  }

  function signedStripeRequest() {
    return {
      rawBody: Buffer.from("{}"),
      headers: { "stripe-signature": "test_signature" },
    };
  }

  it("ignores duplicate Stripe webhook events that were already processed", async () => {
    prisma.stripeEvent.findUnique.mockResolvedValue({
      id: "evt_duplicate",
      processedAt: new Date(),
    });
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_duplicate",
      type: "checkout.session.completed",
      data: { object: { id: "cs_duplicate" } },
    });

    await expect(
      service().handleWebhook(signedStripeRequest() as never),
    ).resolves.toEqual({
      received: true,
      duplicate: true,
    });

    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(prisma.stripeEvent.update).not.toHaveBeenCalled();
  });

  it("ignores duplicate Stripe webhook events that are already being processed", async () => {
    prisma.stripeEvent.findUnique.mockResolvedValue({
      id: "evt_in_progress",
      processedAt: null,
    });
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_in_progress",
      type: "checkout.session.completed",
      data: { object: { id: "cs_in_progress" } },
    });

    await expect(
      service().handleWebhook(signedStripeRequest() as never),
    ).resolves.toEqual({
      received: true,
      duplicate: true,
    });

    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(prisma.stripeEvent.create).not.toHaveBeenCalled();
    expect(prisma.stripeEvent.update).not.toHaveBeenCalled();
  });

  it("treats a concurrent duplicate Stripe webhook insert as already received", async () => {
    prisma.stripeEvent.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError(
        "Unique constraint failed on StripeEvent.id",
        {
          code: "P2002",
          clientVersion: "test",
        },
      ),
    );
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_duplicate_race",
      type: "checkout.session.completed",
      data: { object: { id: "cs_duplicate_race" } },
    });

    await expect(
      service().handleWebhook(signedStripeRequest() as never),
    ).resolves.toEqual({
      received: true,
      duplicate: true,
    });

    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(prisma.stripeEvent.update).not.toHaveBeenCalled();
  });

  it("releases recorded Stripe webhook events when processing fails", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_retryable",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_retryable",
          client_reference_id: "order-1",
          payment_intent: "pi_retryable",
        },
      },
    });
    prisma.order.findUnique.mockResolvedValue(null);

    await expect(
      service().handleWebhook(signedStripeRequest() as never),
    ).rejects.toThrow("Order not found");

    expect(prisma.stripeEvent.create).toHaveBeenCalledWith({
      data: {
        id: "evt_retryable",
        type: "checkout.session.completed",
      },
    });
    expect(prisma.stripeEvent.delete).toHaveBeenCalledWith({
      where: { id: "evt_retryable" },
    });
    expect(prisma.stripeEvent.update).not.toHaveBeenCalled();
  });

  const deferredOrder = {
    id: "order-1",
    status: OrderStatus.PENDING_PAYMENT,
    paymentMethod: OrderPaymentMethod.CARD,
    totalCents: 1440,
    currency: "eur",
    stripeSessionId: "cs_deferred",
    stripePaymentIntentId: null,
  };

  function checkoutEvent(type: string, fields: Record<string, unknown> = {}) {
    return {
      id: `evt_${type}`,
      type: `checkout.session.${type}`,
      data: {
        object: {
          id: "cs_deferred",
          client_reference_id: "order-1",
          payment_intent: "pi_deferred",
          payment_status: "paid",
          amount_total: 1440,
          currency: "eur",
          ...fields,
        },
      },
    };
  }

  it("waits for deferred settlement and sends one receipt on repeated success", async () => {
    const payments = service();
    const paid = { ...deferredOrder, status: OrderStatus.PAID, paidAt: new Date() };
    prisma.order.findUnique
      .mockResolvedValueOnce(deferredOrder)
      .mockResolvedValueOnce(deferredOrder)
      .mockResolvedValueOnce(paid);
    prisma.order.findUniqueOrThrow.mockResolvedValueOnce(paid);
    stripe.webhooks.constructEvent
      .mockReturnValueOnce(checkoutEvent("completed", { payment_status: "unpaid" }))
      .mockReturnValueOnce(checkoutEvent("async_payment_succeeded"))
      .mockReturnValueOnce({
        ...checkoutEvent("async_payment_succeeded"),
        id: "evt_another_success",
      });

    await payments.handleWebhook(signedStripeRequest() as never);
    expect(prisma.payment.upsert).not.toHaveBeenCalled();
    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();

    await payments.handleWebhook(signedStripeRequest() as never);
    await payments.handleWebhook(signedStripeRequest() as never);
    expect(ordersService.transitionOrder).toHaveBeenCalledTimes(1);
    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1", OrderStatus.PAID, undefined, expect.any(String), prisma,
    );
    expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledTimes(1);
  });

  it("only sends one receipt when two confirmations read the same pending order", async () => {
    const payments = service();
    prisma.order.findUnique.mockResolvedValue(deferredOrder);
    prisma.order.findUniqueOrThrow.mockResolvedValue({
      ...deferredOrder,
      paidAt: new Date(),
      status: OrderStatus.PAID,
    });
    prisma.order.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    stripe.webhooks.constructEvent
      .mockReturnValueOnce(checkoutEvent("completed"))
      .mockReturnValueOnce(checkoutEvent("async_payment_succeeded"));

    await Promise.all([
      payments.handleWebhook(signedStripeRequest() as never),
      payments.handleWebhook(signedStripeRequest() as never),
    ]);

    expect(prisma.payment.upsert).toHaveBeenCalledTimes(1);
    expect(ordersService.transitionOrder).toHaveBeenCalledTimes(1);
    expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledTimes(1);
  });

  it.each([
    { amount_total: 1439 },
    { currency: "usd" },
    { amount_total: null },
    { payment_status: "no_payment_required" },
    { payment_intent: null },
    { id: "cs_other" },
  ])("holds inconsistent checkout for reconciliation: %j", async (fields) => {
    prisma.order.findUnique.mockResolvedValueOnce(deferredOrder);
    stripe.webhooks.constructEvent.mockReturnValueOnce(
      checkoutEvent("completed", fields),
    );

    await service().handleWebhook(signedStripeRequest() as never);

    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: OrderStatus.PENDING_PAYMENT,
        toStatus: OrderStatus.PENDING_PAYMENT,
        note: expect.stringContaining("Revisar"),
      }),
    });
    expect(prisma.payment.upsert).not.toHaveBeenCalled();
    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();
  });

  it("records a deferred payment failure without sending the order to kitchen", async () => {
    prisma.order.findUnique.mockResolvedValueOnce(deferredOrder);
    stripe.webhooks.constructEvent.mockReturnValueOnce(
      checkoutEvent("async_payment_failed", { payment_status: "unpaid" }),
    );
    await service().handleWebhook(signedStripeRequest() as never);
    expect(prisma.payment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: PaymentStatus.FAILED, stripePaymentIntentId: "pi_deferred" },
      }),
    );
    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();
  });

  it("records a late paid checkout for a cancelled order without sending it to kitchen", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_late_paid",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_late_paid",
          client_reference_id: "order-1",
          metadata: { orderId: "order-1" },
          payment_intent: "pi_late_paid",
          payment_status: "paid",
          amount_total: 1440,
          currency: "eur",
        },
      },
    });
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.CANCELLED,
      paymentMethod: OrderPaymentMethod.CARD,
      stripeSessionId: "cs_late_paid",
      totalCents: 1440,
      currency: "eur",
    });

    await expect(
      service().handleWebhook(signedStripeRequest() as never),
    ).resolves.toEqual({ received: true });

    expect(prisma.payment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ status: PaymentStatus.SUCCEEDED }),
      }),
    );
    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: "order-1",
        fromStatus: OrderStatus.CANCELLED,
        toStatus: OrderStatus.CANCELLED,
      }),
    });
  });

  it("moves a pending order to paid when Stripe confirms checkout even if the store is closed", async () => {
    settingsService.getServiceStatus.mockResolvedValue({
      openNow: false,
      reason: "Fuera de horario de pedidos.",
      pause: { paused: false, reason: "" },
    });
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_paid",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_paid",
          client_reference_id: "order-1",
          metadata: { orderId: "order-1" },
          payment_intent: "pi_paid",
          payment_status: "paid",
          amount_total: 1440,
          currency: "eur",
        },
      },
    });
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.PENDING_PAYMENT,
      paymentMethod: OrderPaymentMethod.CARD,
      stripeSessionId: "cs_paid",
      totalCents: 1440,
      currency: "eur",
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      customerEmail: "cliente@example.com",
      customerName: "Cliente Test",
      customerPhone: "+34611752804",
      deliveryMethod: "PICKUP",
      paymentMethod: "CARD",
      subtotalCents: 1440,
      discountCents: 0,
      deliveryFeeCents: 0,
      taxCents: 131,
      totalCents: 1440,
      createdAt: new Date("2026-08-31T20:00:00.000Z"),
      items: [
        {
          productName: "Mordida Smash",
          quantity: 1,
          lineTotalCents: 1440,
          options: [],
        },
      ],
    });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1",
      OrderStatus.PAID,
      undefined,
      "Stripe checkout completed: cs_paid",
      prisma,
    );
    expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: "MT-0001",
        customerEmail: "cliente@example.com",
      }),
    );
    expect(settingsService.getServiceStatus).not.toHaveBeenCalled();
  });

  it("expires unpaid orders when Stripe checkout expires", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_expired",
      type: "checkout.session.expired",
      data: {
        object: {
          id: "cs_expired",
          client_reference_id: "order-1",
          metadata: { orderId: "order-1" },
        },
      },
    });
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      status: OrderStatus.PENDING_PAYMENT,
      stripeSessionId: "cs_expired",
    });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        orderId: "order-1",
        stripeSessionId: "cs_expired",
        status: {
          in: [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.EXPIRED],
        },
      },
      data: { status: PaymentStatus.EXPIRED },
    });
    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1",
      OrderStatus.EXPIRED,
      undefined,
      "Stripe checkout expired: cs_expired",
    );
  });

  it("ignores a distinct failure event after checkout succeeds for the same intent", async () => {
    const payments = service();
    const order = {
      id: "order-1",
      status: OrderStatus.PENDING_PAYMENT,
      paymentMethod: OrderPaymentMethod.CARD,
      stripeSessionId: "cs_paid",
      stripePaymentIntentId: "pi_paid",
      totalCents: 1440,
      currency: "eur",
    };
    prisma.order.findUnique.mockResolvedValueOnce(order);
    prisma.order.findUniqueOrThrow.mockResolvedValueOnce(order);
    prisma.order.findFirst.mockResolvedValueOnce({
      ...order,
      status: OrderStatus.PAID,
      paidAt: new Date(),
    });
    stripe.webhooks.constructEvent
      .mockReturnValueOnce({
        id: "evt_success",
        type: "checkout.session.completed",
        data: {
          object: {
            id: order.stripeSessionId,
            payment_intent: order.stripePaymentIntentId,
            payment_status: "paid",
            amount_total: order.totalCents,
            currency: order.currency,
            metadata: { orderId: order.id },
          },
        },
      })
      .mockReturnValueOnce({
        id: "evt_late_failure",
        type: "payment_intent.payment_failed",
        data: { object: { id: order.stripePaymentIntentId } },
      });

    await payments.handleWebhook(signedStripeRequest() as never);
    await payments.handleWebhook(signedStripeRequest() as never);

    expect(prisma.stripeEvent.update).toHaveBeenCalledTimes(4);
    expect(prisma.payment.updateMany).not.toHaveBeenCalled();
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.order.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(ordersService.transitionOrder).toHaveBeenCalledTimes(1);
  });

  it("ignores expiration of an older checkout while a reward is reserved", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_old_expiry",
      type: "checkout.session.expired",
      data: { object: { id: "cs_old", client_reference_id: "order-1" } },
    });
    prisma.order.findUnique.mockResolvedValueOnce({
      id: "order-1",
      status: OrderStatus.PAYMENT_FAILED,
      stripeSessionId: "cs_current",
    });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(prisma.loyaltyRedemption.updateMany).not.toHaveBeenCalled();
  });

  it("blocks a new checkout with a previously released reward", async () => {
    ordersService.getForCheckout.mockResolvedValueOnce({
      id: "order-1",
      trackingToken: "track_123",
      status: OrderStatus.PAYMENT_FAILED,
      loyaltyRedemption: { status: LoyaltyRedemptionStatus.RELEASED },
      items: [{ removedAt: null }],
      discountCents: 500,
      totalCents: 0,
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).rejects.toThrow("premio");
    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it.each([
    [OrderStatus.CANCELLED, "pi_failed"],
    [OrderStatus.PENDING_PAYMENT, "pi_new"],
  ])("ignores an obsolete failure for %s / %s", async (status, intent) => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_old",
      type: "payment_intent.payment_failed",
      data: { object: { id: "pi_failed" } },
    });
    prisma.order.findFirst.mockResolvedValueOnce({
      id: "order-1",
      status,
      stripeSessionId: "cs_current",
      stripePaymentIntentId: intent,
    });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.stripeEvent.update).toHaveBeenCalledTimes(1);
  });

  it("does not record a failure if the payment settled after the lookup", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_race",
      type: "payment_intent.payment_failed",
      data: { object: { id: "pi_race" } },
    });
    prisma.order.findFirst.mockResolvedValueOnce({
      id: "order-1",
      status: OrderStatus.PENDING_PAYMENT,
      stripeSessionId: "cs_race",
      stripePaymentIntentId: "pi_race",
    });
    prisma.order.updateMany.mockResolvedValueOnce({ count: 0 });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(prisma.order.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
    expect(prisma.loyaltyRedemption.updateMany).not.toHaveBeenCalled();
  });

  it("marks pending payments as failed when Stripe reports a failed intent", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_failed",
      type: "payment_intent.payment_failed",
      data: {
        object: {
          id: "pi_failed",
        },
      },
    });
    prisma.order.findFirst.mockResolvedValue({
      id: "order-1",
      status: OrderStatus.PENDING_PAYMENT,
      stripeSessionId: "cs_failed",
      stripePaymentIntentId: "pi_failed",
    });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(prisma.order.updateMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: "order-1",
        status: OrderStatus.PENDING_PAYMENT,
        paidAt: null,
        stripeSessionId: "cs_failed",
        stripePaymentIntentId: "pi_failed",
      }),
      data: {
        status: OrderStatus.PAYMENT_FAILED,
        stripePaymentIntentId: "pi_failed",
      },
    });
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: {
        orderId: "order-1",
        stripeSessionId: "cs_failed",
        provider: PaymentProvider.STRIPE,
        status: PaymentStatus.PENDING,
        OR: [
          { stripePaymentIntentId: "pi_failed" },
          { stripePaymentIntentId: null },
        ],
      },
      data: {
        status: PaymentStatus.FAILED,
        stripePaymentIntentId: "pi_failed",
      },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: {
        orderId: "order-1",
        fromStatus: OrderStatus.PENDING_PAYMENT,
        toStatus: OrderStatus.PAYMENT_FAILED,
        note: "Stripe payment failed: pi_failed",
      },
    });
    expect(prisma.loyaltyRedemption.updateMany).not.toHaveBeenCalled();
  });

  it("finds a failed Stripe payment by metadata when the intent id was not stored", async () => {
    stripe.webhooks.constructEvent.mockReturnValue({
      id: "evt_failed_metadata",
      type: "payment_intent.payment_failed",
      data: {
        object: {
          id: "pi_failed_late",
          metadata: {
            orderId: "order-1",
            orderNumber: "MT-0001",
            trackingToken: "track_123",
          },
        },
      },
    });
    prisma.order.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "order-1",
        orderNumber: "MT-0001",
        trackingToken: "track_123",
        status: OrderStatus.PENDING_PAYMENT,
        stripeSessionId: "cs_metadata",
        stripePaymentIntentId: null,
      });

    await service().handleWebhook(signedStripeRequest() as never);

    expect(prisma.order.findFirst).toHaveBeenNthCalledWith(1, {
      where: { stripePaymentIntentId: "pi_failed_late" },
    });
    expect(prisma.order.findFirst).toHaveBeenNthCalledWith(2, {
      where: {
        id: "order-1",
        orderNumber: "MT-0001",
        trackingToken: "track_123",
      },
    });
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: expect.objectContaining({
        stripeSessionId: "cs_metadata",
        status: PaymentStatus.PENDING,
        OR: [
          { stripePaymentIntentId: "pi_failed_late" },
          { stripePaymentIntentId: null },
        ],
      }),
      data: {
        status: PaymentStatus.FAILED,
        stripePaymentIntentId: "pi_failed_late",
      },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledTimes(1);
  });

  it("creates checkout sessions with Stripe idempotency tied to the order", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date("2026-09-01T19:00:00.000Z"),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 0,
      totalCents: 1440,
      deliveryFeeCents: 250,
      items: [
        {
          id: "item-1",
          productName: "Mordida Smash",
          quantity: 1,
          unitPriceCents: 1340,
          removedAt: null,
          options: [
            {
              groupName: "Extras",
              choiceName: "Bacon",
            },
          ],
        },
      ],
    });
    stripe.checkout.sessions.create.mockResolvedValue({
      id: "cs_123",
      url: "https://stripe.test/checkout",
      payment_intent: "pi_123",
      expires_at: 1_787_000_000,
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).resolves.toEqual({
      orderNumber: "MT-0001",
      checkoutUrl: "https://stripe.test/checkout",
    });

    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        client_reference_id: "order-1",
        success_url: "https://mordida.test/seguimiento/MT-0001?t=track_123",
        metadata: {
          orderId: "order-1",
          orderNumber: "MT-0001",
          trackingToken: "track_123",
        },
        payment_intent_data: {
          metadata: {
            orderId: "order-1",
            orderNumber: "MT-0001",
            trackingToken: "track_123",
          },
        },
        line_items: expect.arrayContaining([
          expect.objectContaining({
            price_data: expect.objectContaining({
              product_data: {
                name: "Mordida Smash (Extras: Bacon)",
              },
            }),
          }),
        ]),
      }),
      { idempotencyKey: "checkout:order-1" },
    );
  });

  it("uses backend-discounted item prices when creating Stripe checkout sessions", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-promo",
      orderNumber: "MT-0002",
      trackingToken: "track_promo",
      status: OrderStatus.CREATED,
      createdAt: new Date("2026-09-01T19:00:00.000Z"),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 0,
      totalCents: 1904,
      deliveryFeeCents: 0,
      items: [
        {
          id: "item-promo",
          productName: "Mordida Smash",
          quantity: 2,
          originalUnitPriceCents: 1190,
          unitPriceCents: 952,
          discountedUnitPriceCents: 952,
          promotionDiscountId: "discount-20",
          promotionDiscountName: "Promo lunes",
          promotionDiscountCents: 476,
          removedAt: null,
          options: [],
        },
      ],
    });
    stripe.checkout.sessions.create.mockResolvedValue({
      id: "cs_promo",
      url: "https://stripe.test/checkout-promo",
      payment_intent: "pi_promo",
      expires_at: 1_787_000_000,
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-promo",
        trackingToken: "track_promo",
      }),
    ).resolves.toEqual({
      orderNumber: "MT-0002",
      checkoutUrl: "https://stripe.test/checkout-promo",
    });

    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            quantity: 2,
            price_data: expect.objectContaining({
              currency: "eur",
              unit_amount: 952,
              product_data: {
                name: "Mordida Smash",
              },
            }),
          }),
        ],
      }),
      { idempotencyKey: "checkout:order-promo" },
    );
    expect(stripe.coupons.create).not.toHaveBeenCalled();
  });

  it("rejects checkout when the tracking token is wrong", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date("2026-09-01T19:00:00.000Z"),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      items: [{ removedAt: null }],
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "wrong_tracking_token_value_123",
      }),
    ).rejects.toThrow("Order not found.");

    expect(settingsService.getServiceStatus).not.toHaveBeenCalled();
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("rejects checkout when the tracking token is missing", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date("2026-09-01T19:00:00.000Z"),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      items: [{ removedAt: null }],
    });

    await expect(
      service().createCheckoutSession({ orderId: "order-1" } as never),
    ).rejects.toThrow("Order not found.");

    expect(settingsService.getServiceStatus).not.toHaveBeenCalled();
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it.each([OrderStatus.CANCELLED, OrderStatus.EXPIRED])(
    "rejects checkout when the order is %s",
    async (status) => {
      ordersService.getForCheckout.mockResolvedValue({
        id: "order-1",
        orderNumber: "MT-0001",
        trackingToken: "track_123",
        status,
        paymentMethod: OrderPaymentMethod.CARD,
        items: [{ removedAt: null }],
      });

      await expect(
        service().createCheckoutSession({
          orderId: "order-1",
          trackingToken: "track_123",
        }),
      ).rejects.toThrow("Order is no longer payable.");

      expect(settingsService.getServiceStatus).not.toHaveBeenCalled();
      expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    },
  );

  it("allows checkout for a recent order when the store is closed inside the grace window", async () => {
    settingsService.getServiceStatus.mockResolvedValue({
      openNow: false,
      reason: "Fuera de horario de pedidos.",
      pause: { paused: false, reason: "" },
    });
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date(Date.now() - 5 * 60_000),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 0,
      totalCents: 1440,
      deliveryFeeCents: 0,
      items: [
        {
          id: "item-1",
          productName: "Mordida Smash",
          quantity: 1,
          unitPriceCents: 1440,
          removedAt: null,
          options: [],
        },
      ],
    });
    stripe.checkout.sessions.create.mockResolvedValue({
      id: "cs_123",
      url: "https://stripe.test/checkout",
      payment_intent: "pi_123",
      expires_at: 1_787_000_000,
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).resolves.toEqual({
      orderNumber: "MT-0001",
      checkoutUrl: "https://stripe.test/checkout",
    });

    expect(stripe.checkout.sessions.create).toHaveBeenCalled();
    expect(ordersService.transitionOrder).not.toHaveBeenCalledWith(
      "order-1",
      OrderStatus.EXPIRED,
      undefined,
      expect.any(String),
    );
  });

  it("expires an unpaid order and rejects checkout when the store is closed outside the grace window", async () => {
    settingsService.getServiceStatus.mockResolvedValue({
      openNow: false,
      reason: "Fuera de horario de pedidos.",
      pause: { paused: false, reason: "" },
    });
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date(Date.now() - 16 * 60_000),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 0,
      totalCents: 1440,
      deliveryFeeCents: 0,
      items: [
        {
          id: "item-1",
          productName: "Mordida Smash",
          quantity: 1,
          unitPriceCents: 1440,
          removedAt: null,
          options: [],
        },
      ],
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).rejects.toThrow(
      "El plazo para pagar este pedido ha expirado porque la tienda esta cerrada.",
    );

    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1",
      OrderStatus.EXPIRED,
      undefined,
      "Checkout rechazado fuera de ventana de gracia (15 min). Fuera de horario de pedidos.",
    );
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("rejects closed checkout outside grace without expiring an order that already has a Stripe session", async () => {
    settingsService.getServiceStatus.mockResolvedValue({
      openNow: false,
      reason: "Fuera de horario de pedidos.",
      pause: { paused: false, reason: "" },
    });
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.PENDING_PAYMENT,
      createdAt: new Date(Date.now() - 16 * 60_000),
      stripeSessionId: "cs_existing",
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 0,
      totalCents: 1440,
      deliveryFeeCents: 0,
      items: [
        {
          id: "item-1",
          productName: "Mordida Smash",
          quantity: 1,
          unitPriceCents: 1440,
          removedAt: null,
          options: [],
        },
      ],
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).rejects.toThrow(
      "El plazo para pagar este pedido ha expirado porque la tienda esta cerrada.",
    );

    expect(ordersService.transitionOrder).not.toHaveBeenCalledWith(
      "order-1",
      OrderStatus.EXPIRED,
      undefined,
      expect.any(String),
    );
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("adds a Stripe coupon when the order has a loyalty discount", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date("2026-09-01T19:00:00.000Z"),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 119,
      totalCents: 1071,
      deliveryFeeCents: 0,
      items: [
        {
          id: "item-1",
          productName: "Mordida Smash",
          quantity: 1,
          unitPriceCents: 1190,
          removedAt: null,
          options: [],
        },
      ],
    });
    stripe.coupons.create.mockResolvedValue({ id: "coupon_loyalty" });
    stripe.checkout.sessions.create.mockResolvedValue({
      id: "cs_123",
      url: "https://stripe.test/checkout",
      payment_intent: "pi_123",
      expires_at: 1_787_000_000,
    });

    await service().createCheckoutSession({
      orderId: "order-1",
      trackingToken: "track_123",
    });

    expect(stripe.coupons.create).toHaveBeenCalledWith(
      {
        amount_off: 119,
        currency: "eur",
        duration: "once",
        name: "Mordida Club",
      },
      { idempotencyKey: "loyalty-coupon:order-1" },
    );
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        discounts: [{ coupon: "coupon_loyalty" }],
      }),
      { idempotencyKey: "checkout:order-1" },
    );
  });

  it("marks zero-total loyalty orders as paid without opening Stripe", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      createdAt: new Date("2026-09-01T19:00:00.000Z"),
      stripeSessionId: null,
      paymentMethod: OrderPaymentMethod.CARD,
      customerEmail: "cliente@example.com",
      currency: "eur",
      discountCents: 1190,
      totalCents: 0,
      deliveryFeeCents: 0,
      items: [
        {
          id: "item-1",
          productName: "Mordida Smash",
          quantity: 1,
          unitPriceCents: 1190,
          removedAt: null,
          options: [],
        },
      ],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      trackingToken: "track_123",
      customerEmail: "cliente@example.com",
      customerName: "Cliente Test",
      customerPhone: "+34611752804",
      deliveryMethod: "PICKUP",
      paymentMethod: "CARD",
      subtotalCents: 1190,
      discountCents: 1190,
      deliveryFeeCents: 0,
      taxCents: 0,
      totalCents: 0,
      createdAt: new Date("2026-08-31T20:00:00.000Z"),
      items: [
        {
          productName: "Mordida Smash",
          quantity: 1,
          lineTotalCents: 1190,
          options: [],
        },
      ],
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).resolves.toEqual({
      orderNumber: "MT-0001",
      checkoutUrl: "https://mordida.test/seguimiento/MT-0001?t=track_123",
    });

    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
    expect(stripe.coupons.create).not.toHaveBeenCalled();
    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1",
      OrderStatus.PENDING_PAYMENT,
      undefined,
      "Pedido cubierto por premio de fidelidad",
    );
    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1",
      OrderStatus.PAID,
      undefined,
      "Pedido cubierto por premio de fidelidad",
    );
    // The PAID transition applies the reward in the order transaction.
    expect(prisma.loyaltyRedemption.updateMany).not.toHaveBeenCalled();
    expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumber: "MT-0001",
        discountCents: 1190,
        totalCents: 0,
      }),
    );
  });

  it("rejects checkout when all order items were removed", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      items: [{ removedAt: new Date() }],
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).rejects.toThrow(BadRequestException);

    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("rejects Stripe checkout for cash orders", async () => {
    ordersService.getForCheckout.mockResolvedValue({
      id: "order-1",
      trackingToken: "track_123",
      status: OrderStatus.CREATED,
      paymentMethod: OrderPaymentMethod.CASH,
      items: [{ removedAt: null }],
    });

    await expect(
      service().createCheckoutSession({
        orderId: "order-1",
        trackingToken: "track_123",
      }),
    ).rejects.toThrow("Este pedido se pagara en efectivo");

    expect(ordersService.transitionOrder).not.toHaveBeenCalled();
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("marks a pending cash payment as collected", async () => {
    const summary = {
      id: "order-cash",
      orderNumber: "MT-0001",
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue({
      id: "order-cash",
      orderNumber: "MT-0001",
      status: OrderStatus.CONFIRMED,
      paymentMethod: OrderPaymentMethod.CASH,
      totalCents: 1440,
      currency: "eur",
      paidAt: null,
      payments: [
        {
          id: "payment-cash",
          provider: PaymentProvider.CASH,
          status: PaymentStatus.PENDING,
          amountCents: 1440,
        },
      ],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);

    await expect(
      service().markCashPaymentCollected({
        orderId: "order-cash",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      paymentId: "payment-cash",
      amountCents: 1440,
    });

    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: "payment-cash" },
      data: { status: PaymentStatus.SUCCEEDED },
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: "order-cash" },
      data: { paidAt: expect.any(Date) },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: {
        orderId: "order-cash",
        fromStatus: OrderStatus.CONFIRMED,
        toStatus: OrderStatus.CONFIRMED,
        changedById: "admin-1",
        note: "Pago en efectivo cobrado.",
      },
    });
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it("returns the order without duplicating history when cash was already collected", async () => {
    const paidAt = new Date("2026-09-09T12:00:00.000Z");
    const summary = {
      id: "order-cash",
      orderNumber: "MT-0001",
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue({
      id: "order-cash",
      status: OrderStatus.DELIVERED,
      paymentMethod: OrderPaymentMethod.CASH,
      totalCents: 1440,
      currency: "eur",
      paidAt,
      payments: [
        {
          id: "payment-cash",
          provider: PaymentProvider.CASH,
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1440,
        },
      ],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);

    await expect(
      service().markCashPaymentCollected({
        orderId: "order-cash",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      paymentId: "payment-cash",
      amountCents: 1440,
    });

    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.payment.create).not.toHaveBeenCalled();
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
  });

  it("creates a succeeded cash payment when a legacy cash order has no payment row", async () => {
    const summary = {
      id: "order-cash",
      orderNumber: "MT-0001",
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue({
      id: "order-cash",
      status: OrderStatus.READY,
      paymentMethod: OrderPaymentMethod.CASH,
      totalCents: 1440,
      currency: "eur",
      paidAt: null,
      payments: [],
    });
    prisma.payment.create.mockResolvedValue({
      id: "payment-new",
      amountCents: 1440,
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);

    await expect(
      service().markCashPaymentCollected({
        orderId: "order-cash",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      paymentId: "payment-new",
      amountCents: 1440,
    });

    expect(prisma.payment.create).toHaveBeenCalledWith({
      data: {
        orderId: "order-cash",
        provider: PaymentProvider.CASH,
        status: PaymentStatus.SUCCEEDED,
        amountCents: 1440,
        currency: "eur",
      },
    });
  });

  it("rejects marking card orders as cash collected", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-card",
      status: OrderStatus.CONFIRMED,
      paymentMethod: OrderPaymentMethod.CARD,
      payments: [],
    });

    await expect(
      service().markCashPaymentCollected({
        orderId: "order-card",
        actorId: "admin-1",
      }),
    ).rejects.toThrow(
      "Solo se pueden marcar como cobrados pedidos en efectivo.",
    );

    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
  });

  it("rejects collecting cash for cancelled orders", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-cancelled",
      status: OrderStatus.CANCELLED,
      paymentMethod: OrderPaymentMethod.CASH,
      payments: [
        {
          id: "payment-cash",
          provider: PaymentProvider.CASH,
          status: PaymentStatus.PENDING,
          amountCents: 1440,
        },
      ],
    });

    await expect(
      service().markCashPaymentCollected({
        orderId: "order-cancelled",
        actorId: "admin-1",
      }),
    ).rejects.toThrow(
      "No se puede cobrar un pedido cancelado, expirado o fallido.",
    );

    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.orderStatusHistory.create).not.toHaveBeenCalled();
  });

  it("cancels a pending cash order for incident and blocks cash trust", async () => {
    const summary = {
      id: "order-cash",
      status: OrderStatus.CANCELLED,
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue({
      id: "order-cash",
      userId: "user-1",
      status: OrderStatus.READY,
      paymentMethod: OrderPaymentMethod.CASH,
      totalCents: 2190,
      currency: "eur",
      paidAt: null,
      payments: [
        {
          id: "payment-cash",
          provider: PaymentProvider.CASH,
          status: PaymentStatus.PENDING,
          amountCents: 2190,
        },
      ],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);
    prisma.customerCashTrust.findUnique.mockResolvedValue({
      id: "cash-trust-1",
      userId: "user-1",
      status: CashTrustStatus.ENABLED,
      cashEnabled: true,
      successfulOrdersCount: 3,
      requiredSuccessfulOrders: 2,
      lastIncidentReason: null,
      lastIncidentAt: null,
      unlockedAt: new Date("2026-10-10T12:00:00.000Z"),
    });

    await expect(
      service().cancelPendingCashOrderForIncident({
        orderId: "order-cash",
        reason: CashTrustIncidentReason.NO_PICKUP,
        note: "No recogio el pedido.",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      paymentId: "payment-cash",
    });

    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: "payment-cash" },
      data: { status: PaymentStatus.FAILED },
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: "order-cash" },
      data: { status: OrderStatus.CANCELLED },
    });
    expect(prisma.loyaltyRedemption.updateMany).toHaveBeenCalledWith({
      where: {
        orderId: "order-cash",
        status: {
          in: [
            LoyaltyRedemptionStatus.RESERVED,
            LoyaltyRedemptionStatus.APPLIED,
          ],
        },
      },
      data: {
        status: LoyaltyRedemptionStatus.RELEASED,
        releasedAt: expect.any(Date),
      },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: {
        orderId: "order-cash",
        fromStatus: OrderStatus.READY,
        toStatus: OrderStatus.CANCELLED,
        changedById: "admin-1",
        note: "No recogio el pedido.",
      },
    });
    expect(prisma.customerCashTrust.update).toHaveBeenCalledWith({
      where: { id: "cash-trust-1" },
      data: expect.objectContaining({
        status: CashTrustStatus.BLOCKED_INCIDENT,
        cashEnabled: false,
        successfulOrdersCount: 0,
        requiredSuccessfulOrders: 5,
        lastIncidentReason: CashTrustIncidentReason.NO_PICKUP,
        unlockedAt: null,
      }),
    });
    expect(prisma.cashTrustEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        trustId: "cash-trust-1",
        userId: "user-1",
        orderId: "order-cash",
        type: CashTrustEventType.CASH_BLOCKED,
        incidentReason: CashTrustIncidentReason.NO_PICKUP,
        successfulOrdersBefore: 3,
        successfulOrdersAfter: 0,
        requiredSuccessfulOrders: 5,
        cashEnabledAfter: false,
        note: "No recogio el pedido.",
      }),
    });
  });

  it("cancels a pending guest cash order for incident without cash trust", async () => {
    const summary = {
      id: "order-guest-cash",
      status: OrderStatus.CANCELLED,
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue({
      id: "order-guest-cash",
      userId: null,
      status: OrderStatus.READY,
      paymentMethod: OrderPaymentMethod.CASH,
      totalCents: 2190,
      currency: "eur",
      paidAt: null,
      payments: [
        {
          id: "payment-cash",
          provider: PaymentProvider.CASH,
          status: PaymentStatus.PENDING,
          amountCents: 2190,
        },
      ],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);

    await expect(
      service().cancelPendingCashOrderForIncident({
        orderId: "order-guest-cash",
        reason: CashTrustIncidentReason.NO_PICKUP,
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      paymentId: "payment-cash",
    });

    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: "payment-cash" },
      data: { status: PaymentStatus.FAILED },
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: "order-guest-cash" },
      data: { status: OrderStatus.CANCELLED },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: {
        orderId: "order-guest-cash",
        fromStatus: OrderStatus.READY,
        toStatus: OrderStatus.CANCELLED,
        changedById: "admin-1",
        note: "Incidencia de efectivo: no recogio el pedido",
      },
    });
    expect(prisma.customerCashTrust.findUnique).not.toHaveBeenCalled();
    expect(prisma.customerCashTrust.update).not.toHaveBeenCalled();
    expect(prisma.cashTrustEvent.create).not.toHaveBeenCalled();
  });

  it("rejects cash incident cancellation when the cash payment is already collected", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-cash",
      userId: "user-1",
      status: OrderStatus.READY,
      paymentMethod: OrderPaymentMethod.CASH,
      paidAt: new Date("2026-10-11T12:00:00.000Z"),
      payments: [
        {
          id: "payment-cash",
          provider: PaymentProvider.CASH,
          status: PaymentStatus.SUCCEEDED,
          amountCents: 2190,
        },
      ],
    });

    await expect(
      service().cancelPendingCashOrderForIncident({
        orderId: "order-cash",
        reason: CashTrustIncidentReason.NO_SHOW_DELIVERY,
        actorId: "admin-1",
      }),
    ).rejects.toThrow(
      "No se puede cancelar por incidencia un pedido en efectivo ya cobrado.",
    );

    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(prisma.customerCashTrust.update).not.toHaveBeenCalled();
  });

  it("removes an item from a paid order and creates one partial Stripe refund", async () => {
    const paidOrder = {
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.PAID,
      currency: "eur",
      deliveryFeeCents: 0,
      discountCents: 0,
      taxRate: 0.1,
      items: [
        {
          id: "item-remove",
          productName: "Mordida Smash",
          lineTotalCents: 1190,
          removedAt: null,
        },
        {
          id: "item-keep",
          productName: "Patatas",
          lineTotalCents: 390,
          removedAt: null,
        },
      ],
      payments: [
        {
          id: "payment-1",
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1580,
          stripePaymentIntentId: "pi_paid",
        },
      ],
    };
    const summary = { id: "order-1", items: [], statusHistory: [] };
    prisma.order.findUnique.mockResolvedValue(paidOrder);
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);
    prisma.paymentRefund.aggregate.mockResolvedValue({
      _sum: { amountCents: 1190 },
    });

    await expect(
      service().removeOrderItemWithRefund({
        orderId: "order-1",
        itemId: "item-remove",
        reason: "Sin stock",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      refundedCents: 1190,
      stripeRefundId: "re_123",
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_intent: "pi_paid",
        amount: 1190,
        metadata: expect.objectContaining({
          orderItemId: "item-remove",
          removedReason: "Sin stock",
        }),
      }),
      { idempotencyKey: "order-item-remove:item-remove" },
    );
    expect(prisma.orderItem.update).toHaveBeenCalledWith({
      where: { id: "item-remove" },
      data: expect.objectContaining({
        removedReason: "Sin stock",
        refundedCents: 1190,
        stripeRefundId: "re_123",
      }),
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: "order-1" },
      data: expect.objectContaining({
        subtotalCents: 390,
        totalCents: 390,
      }),
    });
  });

  it("refunds the discounted line total when removing a promotional item", async () => {
    const paidOrder = {
      id: "order-promo",
      orderNumber: "MT-0002",
      status: OrderStatus.PAID,
      currency: "eur",
      deliveryFeeCents: 0,
      discountCents: 0,
      taxRate: 0.1,
      items: [
        {
          id: "item-promo",
          productName: "Mordida Smash",
          originalLineTotalCents: 1190,
          lineTotalCents: 952,
          promotionDiscountCents: 238,
          removedAt: null,
        },
        {
          id: "item-keep",
          productName: "Patatas",
          lineTotalCents: 390,
          removedAt: null,
        },
      ],
      payments: [
        {
          id: "payment-promo",
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1342,
          stripePaymentIntentId: "pi_promo",
        },
      ],
    };
    const summary = { id: "order-promo", items: [], statusHistory: [] };
    prisma.order.findUnique.mockResolvedValue(paidOrder);
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);
    prisma.paymentRefund.aggregate.mockResolvedValue({
      _sum: { amountCents: 952 },
    });
    stripe.refunds.create.mockResolvedValue({ id: "re_promo" });

    await expect(
      service().removeOrderItemWithRefund({
        orderId: "order-promo",
        itemId: "item-promo",
        reason: "Sin stock",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      refundedCents: 952,
      stripeRefundId: "re_promo",
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_intent: "pi_promo",
        amount: 952,
        metadata: expect.objectContaining({
          orderItemId: "item-promo",
          productName: "Mordida Smash",
        }),
      }),
      { idempotencyKey: "order-item-remove:item-promo" },
    );
    expect(prisma.orderItem.update).toHaveBeenCalledWith({
      where: { id: "item-promo" },
      data: expect.objectContaining({
        refundedCents: 952,
        stripeRefundId: "re_promo",
      }),
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: "order-promo" },
      data: expect.objectContaining({
        subtotalCents: 390,
        totalCents: 390,
      }),
    });
  });

  it("does not create another Stripe refund for an already removed item", async () => {
    const removedAt = new Date();
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      status: OrderStatus.PAID,
      items: [
        {
          id: "item-remove",
          productName: "Mordida Smash",
          lineTotalCents: 1190,
          removedAt,
          refundedCents: 1190,
          stripeRefundId: "re_existing",
        },
      ],
      payments: [],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue({
      id: "order-1",
      items: [],
      statusHistory: [],
    });

    await expect(
      service().removeOrderItemWithRefund({
        orderId: "order-1",
        itemId: "item-remove",
        reason: "Sin stock",
        actorId: "admin-1",
      }),
    ).resolves.toMatchObject({
      refundedCents: 1190,
      stripeRefundId: "re_existing",
    });

    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it("cancels a paid order with one full Stripe refund", async () => {
    const paidOrder = {
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.PAID,
      currency: "eur",
      stripePaymentIntentId: null,
      items: [],
      refunds: [],
      payments: [
        {
          id: "payment-1",
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1440,
          stripePaymentIntentId: "pi_paid",
        },
      ],
    };
    const summary = {
      id: "order-1",
      status: OrderStatus.CANCELLED,
      totalCents: 0,
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue(paidOrder);
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);
    prisma.paymentRefund.aggregate.mockResolvedValue({
      _sum: { amountCents: 1440 },
    });
    stripe.refunds.create.mockResolvedValue({ id: "re_full" });

    await expect(
      service().cancelPaidOrderWithRefund({
        orderId: "order-1",
        reason: "Cliente solicita cancelacion",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      refundedCents: 1440,
      stripeRefundId: "re_full",
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_intent: "pi_paid",
        amount: 1440,
        metadata: expect.objectContaining({
          orderId: "order-1",
          cancelReason: "Cliente solicita cancelacion",
        }),
      }),
      { idempotencyKey: "order-cancel:order-1" },
    );
    expect(prisma.paymentRefund.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { stripeRefundId: "re_full" },
        create: expect.objectContaining({
          orderId: "order-1",
          paymentId: "payment-1",
          amountCents: 1440,
          stripePaymentIntentId: "pi_paid",
          reason: "Cliente solicita cancelacion",
        }),
      }),
    );
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: "payment-1" },
      data: { status: PaymentStatus.REFUNDED },
    });
    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: "order-1" },
      data: {
        status: OrderStatus.CANCELLED,
        subtotalCents: 0,
        deliveryFeeCents: 0,
        taxCents: 0,
        totalCents: 0,
      },
    });
    expect(prisma.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: "order-1",
        fromStatus: OrderStatus.PAID,
        toStatus: OrderStatus.CANCELLED,
        changedById: "admin-1",
      }),
    });
  });

  it("refunds only the charged amount when cancelling a promotional order", async () => {
    const paidOrder = {
      id: "order-promo",
      orderNumber: "MT-0003",
      status: OrderStatus.CONFIRMED,
      currency: "eur",
      stripePaymentIntentId: null,
      items: [
        {
          id: "item-promo",
          productName: "Mordida Smash",
          originalLineTotalCents: 2380,
          lineTotalCents: 1904,
          promotionDiscountCents: 476,
          removedAt: null,
        },
      ],
      refunds: [],
      payments: [
        {
          id: "payment-promo",
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1904,
          stripePaymentIntentId: "pi_promo",
        },
      ],
    };
    const summary = {
      id: "order-promo",
      status: OrderStatus.CANCELLED,
      totalCents: 0,
      items: [],
      statusHistory: [],
    };
    prisma.order.findUnique.mockResolvedValue(paidOrder);
    prisma.order.findUniqueOrThrow.mockResolvedValue(summary);
    prisma.paymentRefund.aggregate.mockResolvedValue({
      _sum: { amountCents: 1904 },
    });
    stripe.refunds.create.mockResolvedValue({ id: "re_promo_full" });

    await expect(
      service().cancelPaidOrderWithRefund({
        orderId: "order-promo",
        reason: "Cliente solicita cancelacion",
        actorId: "admin-1",
      }),
    ).resolves.toEqual({
      order: summary,
      refundedCents: 1904,
      stripeRefundId: "re_promo_full",
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_intent: "pi_promo",
        amount: 1904,
      }),
      { idempotencyKey: "order-cancel:order-promo" },
    );
    expect(prisma.paymentRefund.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          amountCents: 1904,
          stripePaymentIntentId: "pi_promo",
        }),
      }),
    );
  });

  it("subtracts previous partial refunds before cancelling a paid order", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.CONFIRMED,
      currency: "eur",
      stripePaymentIntentId: "pi_paid",
      items: [],
      refunds: [
        {
          id: "refund-partial",
          orderItemId: "item-1",
          amountCents: 390,
          stripeRefundId: "re_partial",
        },
      ],
      payments: [
        {
          id: "payment-1",
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1580,
          stripePaymentIntentId: "pi_paid",
        },
      ],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue({
      id: "order-1",
      status: OrderStatus.CANCELLED,
      items: [],
      statusHistory: [],
    });
    prisma.paymentRefund.aggregate.mockResolvedValue({
      _sum: { amountCents: 1580 },
    });

    await service().cancelPaidOrderWithRefund({
      orderId: "order-1",
      reason: "Cancelacion tras ajuste",
      actorId: "admin-1",
    });

    expect(stripe.refunds.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1190,
      }),
      { idempotencyKey: "order-cancel:order-1" },
    );
  });

  it("does not create another Stripe refund when full cancellation is retried", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      status: OrderStatus.CANCELLED,
      refunds: [
        {
          id: "refund-full",
          orderItemId: null,
          amountCents: 1440,
          stripeRefundId: "re_full",
        },
      ],
      payments: [],
    });
    prisma.order.findUniqueOrThrow.mockResolvedValue({
      id: "order-1",
      status: OrderStatus.CANCELLED,
      items: [],
      statusHistory: [],
    });

    await expect(
      service().cancelPaidOrderWithRefund({
        orderId: "order-1",
        reason: "Cliente solicita cancelacion",
        actorId: "admin-1",
      }),
    ).resolves.toMatchObject({
      refundedCents: 1440,
      stripeRefundId: "re_full",
    });

    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it("rejects full cancellation when the order has no succeeded Stripe payment", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.PAID,
      currency: "eur",
      stripePaymentIntentId: null,
      refunds: [],
      items: [],
      payments: [],
    });

    await expect(
      service().cancelPaidOrderWithRefund({
        orderId: "order-1",
        reason: "Cliente solicita cancelacion",
        actorId: "admin-1",
      }),
    ).rejects.toThrow("Este pedido no tiene un pago real de Stripe asociado.");

    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it("rejects delivered orders from the full cancellation flow", async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.DELIVERED,
      currency: "eur",
      stripePaymentIntentId: "pi_paid",
      refunds: [],
      items: [],
      payments: [
        {
          id: "payment-1",
          status: PaymentStatus.SUCCEEDED,
          amountCents: 1440,
          stripePaymentIntentId: "pi_paid",
        },
      ],
    });

    await expect(
      service().cancelPaidOrderWithRefund({
        orderId: "order-1",
        reason: "Cliente solicita cancelacion",
        actorId: "admin-1",
      }),
    ).rejects.toThrow(
      "Solo se pueden cancelar con reembolso pedidos pagados y no entregados.",
    );

    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  describe("recoverUnsentReceipts", () => {
    const orderSummary = {
      id: "order-1",
      orderNumber: "MT-0001",
      status: OrderStatus.PAID,
      customerEmail: "test@example.com",
      customerName: "Test",
      customerPhone: "000000000",
      deliveryMethod: "PICKUP",
      subtotalCents: 1100,
      taxCents: 0,
      totalCents: 1100,
      taxRate: 0,
      items: [],
    };

    it("recovers receipts for processed events that were never sent", async () => {
      prisma.stripeEvent.findMany.mockResolvedValue([
        { id: "evt_1", receiptOrderId: "order-1", processedAt: new Date(), receiptSentAt: null, type: "checkout.session.completed" },
        { id: "evt_2", receiptOrderId: "order-2", processedAt: new Date(), receiptSentAt: null, type: "checkout.session.async_payment_succeeded" },
      ]);
      prisma.stripeEvent.findUnique.mockResolvedValue({ id: "evt_1", type: "checkout.session.completed" });
      prisma.order.findUniqueOrThrow.mockResolvedValue(orderSummary);
      mailService.sendOrderReceiptEmail.mockResolvedValue(undefined);

      const result = await service().recoverUnsentReceipts();

      expect(result.recovered).toBe(2);
      expect(result.failed).toBe(0);
      expect(mailService.sendOrderReceiptEmail).toHaveBeenCalledTimes(2);
      expect(prisma.stripeEvent.update).toHaveBeenCalledWith({
        where: { id: "evt_1" },
        data: { receiptSentAt: expect.any(Date) },
      });
    });

    it("does not recover events that already have receiptSentAt", async () => {
      prisma.stripeEvent.findMany.mockResolvedValue([
        { id: "evt_1", receiptOrderId: "order-1", processedAt: new Date(), receiptSentAt: new Date(), type: "checkout.session.completed" },
      ]);

      const result = await service().recoverUnsentReceipts();

      expect(result.recovered).toBe(0);
      expect(result.failed).toBe(0);
      expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();
    });

    it("does not recover events that are not yet processed", async () => {
      prisma.stripeEvent.findMany.mockResolvedValue([
        { id: "evt_1", receiptOrderId: "order-1", processedAt: null, receiptSentAt: null, type: "checkout.session.completed" },
      ]);

      const result = await service().recoverUnsentReceipts();

      expect(result.recovered).toBe(0);
      expect(result.failed).toBe(0);
      expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();
    });

    it("counts events without receiptOrderId as failed", async () => {
      prisma.stripeEvent.findMany.mockResolvedValue([
        { id: "evt_1", receiptOrderId: null, processedAt: new Date(), receiptSentAt: null, type: "checkout.session.completed" },
      ]);

      const result = await service().recoverUnsentReceipts();

      expect(result.recovered).toBe(0);
      expect(result.failed).toBe(1);
      expect(mailService.sendOrderReceiptEmail).not.toHaveBeenCalled();
    });
  });
});
