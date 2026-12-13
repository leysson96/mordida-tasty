import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  CashTrustEventType,
  CashTrustIncidentReason,
  CashTrustStatus,
  LoyaltyRedemptionStatus,
  OrderPaymentMethod,
  Order,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { Request } from "express";
import Stripe from "stripe";
import {
  CASH_TRUST_INITIAL_REQUIRED_ORDERS,
  CASH_TRUST_RECOVERY_REQUIRED_ORDERS,
} from "../cash-trust/cash-trust.service";
import { AppEnv } from "../config/env";
import {
  paidOrBeyondStatuses,
  removableOrderItemStatuses,
} from "../orders/order-state";
import { OrdersService } from "../orders/orders.service";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { CreateCheckoutSessionDto } from "./dto/create-checkout-session.dto";

const doNotFulfillAfterPaymentStatuses: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.EXPIRED,
];

const orderSummaryInclude = {
  items: {
    orderBy: { createdAt: "asc" },
    include: {
      options: {
        orderBy: { createdAt: "asc" },
      },
    },
  },
  statusHistory: {
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.OrderInclude;

const orderWithPaymentsInclude = {
  items: true,
  payments: true,
} satisfies Prisma.OrderInclude;

const orderWithPaymentsAndRefundsInclude = {
  items: true,
  payments: true,
  refunds: true,
} satisfies Prisma.OrderInclude;

const fullyRefundableOrderStatuses: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.CONFIRMED,
  OrderStatus.PREPARING,
  OrderStatus.READY,
];

const consumedLoyaltyStatuses: LoyaltyRedemptionStatus[] = [
  LoyaltyRedemptionStatus.RESERVED,
  LoyaltyRedemptionStatus.APPLIED,
];

const noLongerPayableStatuses: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.EXPIRED,
];

const nonCollectableCashOrderStatuses: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.EXPIRED,
  OrderStatus.PAYMENT_FAILED,
];

const cashTrustIncidentLabels: Record<CashTrustIncidentReason, string> = {
  [CashTrustIncidentReason.NO_PICKUP]: "no recogio el pedido",
  [CashTrustIncidentReason.NO_SHOW_DELIVERY]: "no aparecio en la entrega",
};

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly stripe?: Stripe;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly settingsService: SettingsService,
  ) {
    const secretKey = this.configService.get("STRIPE_SECRET_KEY", {
      infer: true,
    });
    if (secretKey) {
      this.stripe = new Stripe(secretKey);
    }
  }

  async createCheckoutSession(dto: CreateCheckoutSessionDto) {
    const order = await this.ordersService.getForCheckout(dto.orderId);
    const payableItems = order.items.filter((item) => !item.removedAt);

    if (order.trackingToken !== dto.trackingToken) {
      throw new NotFoundException("Order not found.");
    }

    if (order.paymentMethod === OrderPaymentMethod.CASH) {
      throw new BadRequestException(
        "Este pedido se pagara en efectivo y no necesita Stripe.",
      );
    }

    if (paidOrBeyondStatuses.includes(order.status)) {
      throw new BadRequestException("Order is already paid.");
    }

    if (noLongerPayableStatuses.includes(order.status)) {
      throw new BadRequestException("Order is no longer payable.");
    }

    if (order.loyaltyRedemption?.status === LoyaltyRedemptionStatus.RELEASED) {
      throw new BadRequestException(
        "El premio de este pedido ya no está reservado. Revisa tu carrito antes de volver a pagar.",
      );
    }

    if (payableItems.length === 0) {
      throw new BadRequestException("El pedido no tiene productos activos.");
    }

    await this.ensureCheckoutAllowedByServiceStatus(order);

    if (order.totalCents <= 0) {
      await this.ordersService.transitionOrder(
        order.id,
        OrderStatus.PENDING_PAYMENT,
        undefined,
        "Pedido cubierto por premio de fidelidad",
      );
      await this.ordersService.transitionOrder(
        order.id,
        OrderStatus.PAID,
        undefined,
        "Pedido cubierto por premio de fidelidad",
      );
      await this.sendOrderReceipt(order.id);

      return {
        orderNumber: order.orderNumber,
        checkoutUrl: this.stripeSuccessUrl(order),
      };
    }

    const stripe = this.requireStripe();
    const discounts = await this.stripeDiscountsForOrder(stripe, order);

    await this.ordersService.transitionOrder(
      order.id,
      OrderStatus.PENDING_PAYMENT,
      undefined,
      "Checkout session requested",
    );

    const stripeMetadata = this.stripeOrderMetadata(order);
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: order.id,
        customer_email: order.customerEmail,
        success_url: this.stripeSuccessUrl(order),
        cancel_url: this.frontendUrl(
          this.configService.get("STRIPE_CANCEL_PATH", { infer: true }),
        ),
        metadata: stripeMetadata,
        payment_intent_data: {
          metadata: stripeMetadata,
        },
        ...(discounts ? { discounts } : {}),
        line_items: [
          ...payableItems.map((item) => ({
            quantity: item.quantity,
            price_data: {
              currency: order.currency,
              unit_amount: item.unitPriceCents,
              product_data: {
                name: this.stripeLineItemName(item),
              },
            },
          })),
          ...(order.deliveryFeeCents > 0
            ? [
                {
                  quantity: 1,
                  price_data: {
                    currency: order.currency,
                    unit_amount: order.deliveryFeeCents,
                    product_data: {
                      name: "Envio",
                    },
                  },
                },
              ]
            : []),
        ],
      },
      {
        idempotencyKey: `checkout:${order.id}`,
      },
    );

    await this.prisma.$transaction([
      this.prisma.order.update({
        where: { id: order.id },
        data: {
          stripeSessionId: session.id,
          stripePaymentIntentId: this.stringId(session.payment_intent),
          expiresAt: session.expires_at
            ? new Date(session.expires_at * 1000)
            : undefined,
        },
      }),
      this.prisma.payment.upsert({
        where: { stripeSessionId: session.id },
        update: {
          status: PaymentStatus.PENDING,
          stripePaymentIntentId: this.stringId(session.payment_intent),
        },
        create: {
          orderId: order.id,
          status: PaymentStatus.PENDING,
          amountCents: order.totalCents,
          currency: order.currency,
          stripeSessionId: session.id,
          stripePaymentIntentId: this.stringId(session.payment_intent),
        },
      }),
    ]);

    return {
      orderNumber: order.orderNumber,
      checkoutUrl: session.url,
    };
  }

  async markCashPaymentCollected(input: { orderId: string; actorId: string }) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: input.orderId },
          include: orderWithPaymentsInclude,
        });

        if (!order) {
          throw new NotFoundException("Order not found.");
        }

        if (order.paymentMethod !== OrderPaymentMethod.CASH) {
          throw new BadRequestException(
            "Solo se pueden marcar como cobrados pedidos en efectivo.",
          );
        }

        if (nonCollectableCashOrderStatuses.includes(order.status)) {
          throw new BadRequestException(
            "No se puede cobrar un pedido cancelado, expirado o fallido.",
          );
        }

        const cashPayments = order.payments.filter(
          (payment) => payment.provider === PaymentProvider.CASH,
        );
        const succeededPayment = cashPayments.find(
          (payment) => payment.status === PaymentStatus.SUCCEEDED,
        );

        if (succeededPayment && order.paidAt) {
          return {
            order: await tx.order.findUniqueOrThrow({
              where: { id: order.id },
              include: orderSummaryInclude,
            }),
            paymentId: succeededPayment.id,
            amountCents: succeededPayment.amountCents,
          };
        }

        const pendingPayment = cashPayments.find(
          (payment) => payment.status === PaymentStatus.PENDING,
        );

        let paymentId = succeededPayment?.id;
        let amountCents = succeededPayment?.amountCents ?? order.totalCents;

        if (pendingPayment) {
          await tx.payment.update({
            where: { id: pendingPayment.id },
            data: { status: PaymentStatus.SUCCEEDED },
          });
          paymentId = pendingPayment.id;
          amountCents = pendingPayment.amountCents;
        } else if (!succeededPayment && cashPayments.length === 0) {
          const payment = await tx.payment.create({
            data: {
              orderId: order.id,
              provider: PaymentProvider.CASH,
              status: PaymentStatus.SUCCEEDED,
              amountCents: order.totalCents,
              currency: order.currency,
            },
          });
          paymentId = payment.id;
          amountCents = payment.amountCents;
        } else if (!succeededPayment) {
          throw new BadRequestException(
            "El pago en efectivo no esta pendiente de cobro.",
          );
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            paidAt: order.paidAt ?? new Date(),
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: order.status,
            changedById: input.actorId,
            note: "Pago en efectivo cobrado.",
          },
        });

        return {
          order: await tx.order.findUniqueOrThrow({
            where: { id: order.id },
            include: orderSummaryInclude,
          }),
          paymentId,
          amountCents,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return result;
  }

  async cancelPendingCashOrderForIncident(input: {
    orderId: string;
    reason: CashTrustIncidentReason;
    note?: string;
    actorId: string;
  }) {
    const note = input.note?.trim();
    const result = await this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: input.orderId },
          include: orderWithPaymentsInclude,
        });

        if (!order) {
          throw new NotFoundException("Order not found.");
        }

        if (order.paymentMethod !== OrderPaymentMethod.CASH) {
          throw new BadRequestException(
            "Solo se pueden cancelar por incidencia pedidos en efectivo.",
          );
        }

        if (
          order.status === OrderStatus.CANCELLED ||
          order.status === OrderStatus.EXPIRED ||
          order.status === OrderStatus.PAYMENT_FAILED ||
          order.status === OrderStatus.DELIVERED
        ) {
          throw new BadRequestException(
            "Solo se pueden cancelar por incidencia pedidos activos pendientes.",
          );
        }

        const cashPayments = order.payments.filter(
          (payment) => payment.provider === PaymentProvider.CASH,
        );
        const succeededPayment = cashPayments.find(
          (payment) => payment.status === PaymentStatus.SUCCEEDED,
        );

        if (succeededPayment || order.paidAt) {
          throw new BadRequestException(
            "No se puede cancelar por incidencia un pedido en efectivo ya cobrado.",
          );
        }

        const pendingPayment = cashPayments.find(
          (payment) => payment.status === PaymentStatus.PENDING,
        );
        let paymentId: string | null = pendingPayment?.id ?? null;

        if (pendingPayment) {
          await tx.payment.update({
            where: { id: pendingPayment.id },
            data: { status: PaymentStatus.FAILED },
          });
        } else if (cashPayments.length === 0) {
          const failedPayment = await tx.payment.create({
            data: {
              orderId: order.id,
              provider: PaymentProvider.CASH,
              status: PaymentStatus.FAILED,
              amountCents: order.totalCents,
              currency: order.currency,
            },
          });
          paymentId = failedPayment.id;
        } else {
          throw new BadRequestException(
            "El pago en efectivo no esta pendiente de cobro.",
          );
        }

        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.CANCELLED },
        });

        await tx.loyaltyRedemption.updateMany({
          where: {
            orderId: order.id,
            status: { in: consumedLoyaltyStatuses },
          },
          data: {
            status: LoyaltyRedemptionStatus.RELEASED,
            releasedAt: new Date(),
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: OrderStatus.CANCELLED,
            changedById: input.actorId,
            note:
              note ??
              `Incidencia de efectivo: ${cashTrustIncidentLabels[input.reason]}`,
          },
        });

        if (order.userId) {
          const existingTrust = await tx.customerCashTrust.findUnique({
            where: { userId: order.userId },
          });
          const trust =
            existingTrust ??
            (await tx.customerCashTrust.create({
              data: {
                userId: order.userId,
                status: CashTrustStatus.PENDING_ACTIVATION,
                cashEnabled: false,
                successfulOrdersCount: 0,
                requiredSuccessfulOrders: CASH_TRUST_INITIAL_REQUIRED_ORDERS,
              },
            }));

          const blockedTrust = await tx.customerCashTrust.update({
            where: { id: trust.id },
            data: {
              status: CashTrustStatus.BLOCKED_INCIDENT,
              cashEnabled: false,
              successfulOrdersCount: 0,
              requiredSuccessfulOrders: CASH_TRUST_RECOVERY_REQUIRED_ORDERS,
              lastIncidentReason: input.reason,
              lastIncidentAt: new Date(),
              unlockedAt: null,
            },
          });

          await tx.cashTrustEvent.create({
            data: {
              trustId: blockedTrust.id,
              userId: blockedTrust.userId,
              orderId: order.id,
              type: CashTrustEventType.CASH_BLOCKED,
              incidentReason: input.reason,
              successfulOrdersBefore: trust.successfulOrdersCount,
              successfulOrdersAfter: 0,
              requiredSuccessfulOrders: CASH_TRUST_RECOVERY_REQUIRED_ORDERS,
              cashEnabledAfter: false,
              note,
            },
          });
        }

        return {
          order: await tx.order.findUniqueOrThrow({
            where: { id: order.id },
            include: orderSummaryInclude,
          }),
          paymentId,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return result;
  }

  async removeOrderItemWithRefund(input: {
    orderId: string;
    itemId: string;
    reason: string;
    actorId: string;
  }) {
    const reason = input.reason.trim();
    const order = await this.prisma.order.findUnique({
      where: { id: input.orderId },
      include: orderWithPaymentsInclude,
    });

    if (!order) {
      throw new NotFoundException("Order not found.");
    }

    if (order.paymentMethod === OrderPaymentMethod.CASH) {
      throw new BadRequestException(
        "Los pedidos en efectivo no tienen reembolso de Stripe.",
      );
    }

    if (!removableOrderItemStatuses.includes(order.status)) {
      throw new BadRequestException(
        "Solo se pueden quitar productos de pedidos ya pagados.",
      );
    }

    const item = order.items.find((orderItem) => orderItem.id === input.itemId);
    if (!item) {
      throw new NotFoundException("Order item not found.");
    }

    if (item.removedAt) {
      return {
        order: await this.getOrderSummary(order.id),
        refundedCents: item.refundedCents,
        stripeRefundId: item.stripeRefundId,
      };
    }

    const activeItems = order.items.filter((orderItem) => !orderItem.removedAt);
    if (activeItems.length <= 1) {
      throw new BadRequestException(
        "No se puede quitar el ultimo producto. Cancela el pedido completo y reembolsa desde Stripe.",
      );
    }

    if (item.lineTotalCents <= 0) {
      throw new BadRequestException(
        "El producto no tiene importe reembolsable.",
      );
    }

    const payment = this.findSucceededPayment(order.payments);
    const paymentIntentId =
      order.stripePaymentIntentId ?? payment?.stripePaymentIntentId;

    if (!paymentIntentId) {
      throw new BadRequestException(
        "Este pedido no tiene un pago real de Stripe asociado.",
      );
    }

    const stripe = this.requireStripe();
    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        amount: item.lineTotalCents,
        reason: "requested_by_customer",
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderItemId: item.id,
          productName: item.productName,
          removedReason: reason,
        },
      },
      {
        idempotencyKey: `order-item-remove:${item.id}`,
      },
    );

    const updated = await this.prisma.$transaction(
      async (tx) => {
        const currentOrder = await tx.order.findUnique({
          where: { id: input.orderId },
          include: orderWithPaymentsInclude,
        });

        if (!currentOrder) {
          throw new NotFoundException("Order not found.");
        }

        const currentItem = currentOrder.items.find(
          (orderItem) => orderItem.id === input.itemId,
        );
        if (!currentItem) {
          throw new NotFoundException("Order item not found.");
        }

        if (currentItem.removedAt) {
          return {
            order: await tx.order.findUniqueOrThrow({
              where: { id: currentOrder.id },
              include: orderSummaryInclude,
            }),
            refundedCents: currentItem.refundedCents,
            stripeRefundId: currentItem.stripeRefundId,
          };
        }

        const remainingItems = currentOrder.items.filter(
          (orderItem) =>
            !orderItem.removedAt && orderItem.id !== currentItem.id,
        );

        if (remainingItems.length === 0) {
          throw new BadRequestException(
            "No se puede quitar el ultimo producto. Cancela el pedido completo y reembolsa desde Stripe.",
          );
        }

        const matchingPayment = this.findSucceededPayment(
          currentOrder.payments,
        );
        const subtotalCents = remainingItems.reduce(
          (sum, orderItem) => sum + orderItem.lineTotalCents,
          0,
        );
        const totalCents = Math.max(
          0,
          subtotalCents +
            currentOrder.deliveryFeeCents -
            currentOrder.discountCents,
        );
        const taxCents = this.includedTaxCents(
          totalCents,
          Number(currentOrder.taxRate),
        );

        await tx.orderItem.update({
          where: { id: currentItem.id },
          data: {
            removedAt: new Date(),
            removedReason: reason,
            removedById: input.actorId,
            refundedCents: currentItem.lineTotalCents,
            stripeRefundId: refund.id,
          },
        });

        await tx.paymentRefund.upsert({
          where: { stripeRefundId: refund.id },
          update: {
            amountCents: currentItem.lineTotalCents,
            reason,
          },
          create: {
            orderId: currentOrder.id,
            orderItemId: currentItem.id,
            paymentId: matchingPayment?.id,
            amountCents: currentItem.lineTotalCents,
            currency: currentOrder.currency,
            stripeRefundId: refund.id,
            stripePaymentIntentId: paymentIntentId,
            reason,
          },
        });

        const refunded = await tx.paymentRefund.aggregate({
          where: { orderId: currentOrder.id },
          _sum: { amountCents: true },
        });

        if (
          matchingPayment &&
          (refunded._sum.amountCents ?? 0) >= matchingPayment.amountCents
        ) {
          await tx.payment.update({
            where: { id: matchingPayment.id },
            data: { status: PaymentStatus.REFUNDED },
          });
        }

        await tx.order.update({
          where: { id: currentOrder.id },
          data: {
            subtotalCents,
            totalCents,
            taxCents,
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: currentOrder.id,
            fromStatus: currentOrder.status,
            toStatus: currentOrder.status,
            changedById: input.actorId,
            note: `Producto quitado: ${currentItem.productName}. Reembolso parcial ${currentItem.lineTotalCents} centimos.`,
          },
        });

        return {
          order: await tx.order.findUniqueOrThrow({
            where: { id: currentOrder.id },
            include: orderSummaryInclude,
          }),
          refundedCents: currentItem.lineTotalCents,
          stripeRefundId: refund.id,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return updated;
  }

  async cancelPaidOrderWithRefund(input: {
    orderId: string;
    reason: string;
    actorId: string;
  }) {
    const reason = input.reason.trim();
    const order = await this.prisma.order.findUnique({
      where: { id: input.orderId },
      include: orderWithPaymentsAndRefundsInclude,
    });

    if (!order) {
      throw new NotFoundException("Order not found.");
    }

    if (order.paymentMethod === OrderPaymentMethod.CASH) {
      throw new BadRequestException(
        "Los pedidos en efectivo no tienen reembolso de Stripe.",
      );
    }

    const existingFullRefund = order.refunds.find(
      (refund) => !refund.orderItemId,
    );
    if (existingFullRefund && order.status === OrderStatus.CANCELLED) {
      return {
        order: await this.getOrderSummary(order.id),
        refundedCents: existingFullRefund.amountCents,
        stripeRefundId: existingFullRefund.stripeRefundId,
      };
    }

    if (!fullyRefundableOrderStatuses.includes(order.status)) {
      throw new BadRequestException(
        "Solo se pueden cancelar con reembolso pedidos pagados y no entregados.",
      );
    }

    const payment = this.findSucceededPayment(order.payments);
    const paymentIntentId =
      order.stripePaymentIntentId ?? payment?.stripePaymentIntentId;

    if (!payment || !paymentIntentId) {
      throw new BadRequestException(
        "Este pedido no tiene un pago real de Stripe asociado.",
      );
    }

    const refundedAlreadyCents = order.refunds.reduce(
      (sum, refund) => sum + refund.amountCents,
      0,
    );
    const refundableCents = payment.amountCents - refundedAlreadyCents;

    if (refundableCents <= 0) {
      throw new BadRequestException(
        "Este pedido no tiene importe pendiente de reembolso.",
      );
    }

    const stripe = this.requireStripe();
    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        amount: refundableCents,
        reason: "requested_by_customer",
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          cancelReason: reason,
        },
      },
      {
        idempotencyKey: `order-cancel:${order.id}`,
      },
    );

    const updated = await this.prisma.$transaction(
      async (tx) => {
        const currentOrder = await tx.order.findUnique({
          where: { id: input.orderId },
          include: orderWithPaymentsAndRefundsInclude,
        });

        if (!currentOrder) {
          throw new NotFoundException("Order not found.");
        }

        const currentFullRefund = currentOrder.refunds.find(
          (item) => !item.orderItemId,
        );
        if (
          currentFullRefund &&
          currentOrder.status === OrderStatus.CANCELLED
        ) {
          return {
            order: await tx.order.findUniqueOrThrow({
              where: { id: currentOrder.id },
              include: orderSummaryInclude,
            }),
            refundedCents: currentFullRefund.amountCents,
            stripeRefundId: currentFullRefund.stripeRefundId,
          };
        }

        if (!fullyRefundableOrderStatuses.includes(currentOrder.status)) {
          throw new BadRequestException(
            "Solo se pueden cancelar con reembolso pedidos pagados y no entregados.",
          );
        }

        const matchingPayment = this.findSucceededPayment(
          currentOrder.payments,
        );
        if (!matchingPayment) {
          throw new BadRequestException(
            "Este pedido no tiene un pago real de Stripe asociado.",
          );
        }

        await tx.paymentRefund.upsert({
          where: { stripeRefundId: refund.id },
          update: {
            amountCents: refundableCents,
            reason,
          },
          create: {
            orderId: currentOrder.id,
            paymentId: matchingPayment.id,
            amountCents: refundableCents,
            currency: currentOrder.currency,
            stripeRefundId: refund.id,
            stripePaymentIntentId: paymentIntentId,
            reason,
          },
        });

        const refunded = await tx.paymentRefund.aggregate({
          where: { orderId: currentOrder.id },
          _sum: { amountCents: true },
        });

        if ((refunded._sum.amountCents ?? 0) >= matchingPayment.amountCents) {
          await tx.payment.update({
            where: { id: matchingPayment.id },
            data: { status: PaymentStatus.REFUNDED },
          });
        }

        await tx.order.update({
          where: { id: currentOrder.id },
          data: {
            status: OrderStatus.CANCELLED,
            subtotalCents: 0,
            deliveryFeeCents: 0,
            taxCents: 0,
            totalCents: 0,
          },
        });

        await tx.loyaltyRedemption.updateMany({
          where: {
            orderId: currentOrder.id,
            status: { in: consumedLoyaltyStatuses },
          },
          data: {
            status: LoyaltyRedemptionStatus.RELEASED,
            releasedAt: new Date(),
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: currentOrder.id,
            fromStatus: currentOrder.status,
            toStatus: OrderStatus.CANCELLED,
            changedById: input.actorId,
            note: `Pedido cancelado con reembolso ${refundableCents} centimos. Motivo: ${reason}`,
          },
        });

        return {
          order: await tx.order.findUniqueOrThrow({
            where: { id: currentOrder.id },
            include: orderSummaryInclude,
          }),
          refundedCents: refundableCents,
          stripeRefundId: refund.id,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return updated;
  }

  async handleWebhook(request: Request & { rawBody?: Buffer }) {
    const stripe = this.requireStripe();
    const webhookSecret = this.configService.get("STRIPE_WEBHOOK_SECRET", {
      infer: true,
    });
    const signature = request.headers["stripe-signature"];

    if (!webhookSecret) {
      throw new InternalServerErrorException(
        "Stripe webhook secret is not configured.",
      );
    }

    if (!request.rawBody || !signature) {
      throw new BadRequestException(
        "Missing Stripe webhook signature or raw body.",
      );
    }

    const event = stripe.webhooks.constructEvent(
      request.rawBody,
      Array.isArray(signature) ? signature[0] : signature,
      webhookSecret,
    );

    const storedEvent = await this.prisma.stripeEvent.findUnique({
      where: { id: event.id },
    });
    if (storedEvent) {
      return { received: true, duplicate: true };
    }

    const recorded = await this.recordStripeEvent(event);
    if (!recorded) {
      return { received: true, duplicate: true };
    }

    try {
      await this.processEvent(event);
      await this.prisma.stripeEvent.update({
        where: { id: event.id },
        data: { processedAt: new Date() },
      });
    } catch (error) {
      await this.prisma.stripeEvent
        .delete({ where: { id: event.id } })
        .catch((cleanupError: unknown) => {
          this.logger.error(
            `Failed to release Stripe event ${event.id} after webhook error.`,
            cleanupError instanceof Error
              ? cleanupError.stack
              : String(cleanupError),
          );
        });
      throw error;
    }

    return { received: true };
  }

  private async processEvent(event: Stripe.Event) {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed":
        await this.handleCheckoutResult(
          event.data.object,
          event.id,
          event.type,
        );
        return;
      case "checkout.session.expired":
        await this.handleCheckoutExpired(
          event.data.object as Stripe.Checkout.Session,
        );
        return;
      case "payment_intent.payment_failed":
        await this.handlePaymentFailed(
          event.data.object as Stripe.PaymentIntent,
        );
        return;
      default:
        return;
    }
  }

  private async handleCheckoutResult(
    session: Stripe.Checkout.Session,
    eventId: string,
    type:
      | "checkout.session.completed"
      | "checkout.session.async_payment_succeeded"
      | "checkout.session.async_payment_failed",
  ) {
    const order = await this.findOrderFromSession(session);
    const paymentIntentId = this.stringId(session.payment_intent);
    const failed = type === "checkout.session.async_payment_failed";
    const waiting =
      type === "checkout.session.completed" && session.payment_status === "unpaid";

    // Completing Checkout does not mean a delayed payment has settled.
    if (
      order.paymentMethod !== OrderPaymentMethod.CARD ||
      session.id !== order.stripeSessionId ||
      session.amount_total !== order.totalCents ||
      session.currency?.toLowerCase() !== order.currency.toLowerCase() ||
      (order.stripePaymentIntentId && order.stripePaymentIntentId !== paymentIntentId) ||
      (!waiting && !paymentIntentId) ||
      (!waiting && session.payment_status !== (failed ? "unpaid" : "paid"))
    ) {
      await this.prisma.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus: order.status,
          note: "Revisar el pago en Stripe: los datos de la sesión no coinciden con el pedido.",
        },
      });
      return;
    }

    if (waiting || !paymentIntentId || order.paidAt || paidOrBeyondStatuses.includes(order.status)) {
      return;
    }
    if (failed) {
      await this.recordPaymentFailure(order, paymentIntentId);
      return;
    }

    const sendReceipt = await this.prisma.$transaction(async (tx) => {
      // Only one confirmation may advance the same pending order.
      const claimed = await tx.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
          paidAt: null,
          stripeSessionId: session.id,
          stripePaymentIntentId: order.stripePaymentIntentId,
          totalCents: order.totalCents,
          currency: order.currency,
        },
        data: { stripePaymentIntentId: paymentIntentId },
      });
      if (!claimed.count) {
        const current = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
        });
        if (current.paidAt || paidOrBeyondStatuses.includes(current.status)) {
          return false;
        }
        // A concurrent failure or cancellation needs fresh validation on retry.
        throw new InternalServerErrorException("Order changed during settlement.");
      }

      await tx.payment.upsert({
        where: { stripeSessionId: session.id },
        update: {
          status: PaymentStatus.SUCCEEDED,
          stripePaymentIntentId: paymentIntentId,
        },
        create: {
          orderId: order.id,
          status: PaymentStatus.SUCCEEDED,
          amountCents: order.totalCents,
          currency: order.currency,
          stripeSessionId: session.id,
          stripePaymentIntentId: paymentIntentId,
        },
      });

      if (doNotFulfillAfterPaymentStatuses.includes(order.status)) {
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: order.status,
            note: `Pago recibido despues de ${order.status}. Revisar reembolso manual en Stripe: ${session.id}`,
          },
        });
        return false;
      }

      await tx.stripeEvent.update({
        where: { id: eventId },
        data: { receiptOrderId: order.id },
      });

      await this.ordersService.transitionOrder(
        order.id,
        OrderStatus.PAID,
        undefined,
        `Stripe checkout completed: ${session.id}`,
        tx,
      );
      return true;
    });
    if (sendReceipt) await this.sendOrderReceipt(order.id, eventId);
  }

  private async handleCheckoutExpired(session: Stripe.Checkout.Session) {
    const order = await this.findOrderFromSession(session);
    if (
      order.stripeSessionId !== session.id ||
      order.paidAt ||
      paidOrBeyondStatuses.includes(order.status) ||
      doNotFulfillAfterPaymentStatuses.includes(order.status)
    ) {
      return;
    }

    const expired = await this.prisma.payment.updateMany({
      where: {
        orderId: order.id,
        stripeSessionId: session.id,
        // A retry can resume after the payment was expired but before the order was closed.
        status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.EXPIRED] },
      },
      data: { status: PaymentStatus.EXPIRED },
    });
    if (!expired.count) return;

    await this.ordersService.transitionOrder(
      order.id,
      OrderStatus.EXPIRED,
      undefined,
      `Stripe checkout expired: ${session.id}`,
    );
  }

  private async handlePaymentFailed(paymentIntent: Stripe.PaymentIntent) {
    const order = await this.findOrderFromPaymentIntent(paymentIntent);
    if (order) await this.recordPaymentFailure(order, paymentIntent.id);
  }

  private async recordPaymentFailure(order: Order, paymentIntentId: string) {
    if (
      !order.stripeSessionId ||
      order.status !== OrderStatus.PENDING_PAYMENT ||
      order.paidAt ||
      (order.stripePaymentIntentId &&
        order.stripePaymentIntentId !== paymentIntentId)
    ) {
      return;
    }

    const stripeSessionId = order.stripeSessionId;
    const pendingPayment = {
      orderId: order.id,
      provider: PaymentProvider.STRIPE,
      stripeSessionId,
      status: PaymentStatus.PENDING,
      OR: [
        { stripePaymentIntentId: paymentIntentId },
        { stripePaymentIntentId: null },
      ],
    };

    await this.prisma.$transaction(async (tx) => {
      // Recheck the active attempt under the order write lock, before any effects.
      const changed = await tx.order.updateMany({
        where: {
          id: order.id,
          status: OrderStatus.PENDING_PAYMENT,
          paidAt: null,
          stripeSessionId,
          stripePaymentIntentId: order.stripePaymentIntentId,
          payments: { some: pendingPayment },
        },
        data: {
          status: OrderStatus.PAYMENT_FAILED,
          stripePaymentIntentId: paymentIntentId,
        },
      });
      if (!changed.count) return;

      await tx.payment.update({
        where: pendingPayment,
        data: {
          status: PaymentStatus.FAILED,
          stripePaymentIntentId: paymentIntentId,
        },
      });
      // The failed attempt is retryable; keep the reward reserved until checkout closes.
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: OrderStatus.PENDING_PAYMENT,
          toStatus: OrderStatus.PAYMENT_FAILED,
          note: `Stripe payment failed: ${paymentIntentId}`,
        },
      });
    });
  }

  private async findOrderFromSession(session: Stripe.Checkout.Session) {
    const orderId =
      session.metadata?.orderId ?? session.client_reference_id ?? undefined;
    const order = orderId
      ? await this.prisma.order.findUnique({ where: { id: orderId } })
      : await this.prisma.order.findUnique({
          where: { stripeSessionId: session.id },
        });

    if (!order) {
      throw new NotFoundException(
        `Order not found for Stripe session ${session.id}.`,
      );
    }

    return order;
  }

  private async recordStripeEvent(event: Stripe.Event) {
    try {
      await this.prisma.stripeEvent.create({
        data: {
          id: event.id,
          type: event.type,
        },
      });
      return true;
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        return false;
      }
      throw error;
    }
  }

  private async findOrderFromPaymentIntent(paymentIntent: Stripe.PaymentIntent) {
    const order = await this.prisma.order.findFirst({
      where: { stripePaymentIntentId: paymentIntent.id },
    });

    if (order) {
      return order;
    }

    const { orderId, orderNumber, trackingToken } = paymentIntent.metadata ?? {};
    if (!orderId || !orderNumber || !trackingToken) {
      return null;
    }

    return this.prisma.order.findFirst({
      where: {
        id: orderId,
        orderNumber,
        trackingToken,
      },
    });
  }

  private requireStripe() {
    if (!this.stripe) {
      throw new InternalServerErrorException("Stripe no esta configurado.");
    }
    return this.stripe;
  }

  private async ensureCheckoutAllowedByServiceStatus(order: {
    id: string;
    status: OrderStatus;
    createdAt: Date;
    stripeSessionId: string | null;
  }) {
    const serviceStatus = await this.settingsService.getServiceStatus();
    if (serviceStatus.openNow || this.isWithinCheckoutGrace(order.createdAt)) {
      return;
    }

    const reason =
      serviceStatus.reason ?? "Los pedidos estan cerrados ahora mismo.";
    const graceMinutes =
      this.configService.get("CHECKOUT_GRACE_MINUTES", { infer: true }) ?? 15;

    if (!order.stripeSessionId && order.status !== OrderStatus.CANCELLED) {
      await this.ordersService.transitionOrder(
        order.id,
        OrderStatus.EXPIRED,
        undefined,
        `Checkout rechazado fuera de ventana de gracia (${graceMinutes} min). ${reason}`,
      );
    }

    throw new BadRequestException(
      "El plazo para pagar este pedido ha expirado porque la tienda esta cerrada.",
    );
  }

  private isWithinCheckoutGrace(createdAt: Date) {
    const graceMinutes =
      this.configService.get("CHECKOUT_GRACE_MINUTES", { infer: true }) ?? 15;
    const graceMilliseconds = graceMinutes * 60_000;

    return Date.now() - createdAt.getTime() <= graceMilliseconds;
  }

  private async stripeDiscountsForOrder(
    stripe: Stripe,
    order: { id: string; currency: string; discountCents: number },
  ) {
    const discountCents = order.discountCents ?? 0;
    if (discountCents <= 0) {
      return undefined;
    }

    const coupon = await stripe.coupons.create(
      {
        amount_off: discountCents,
        currency: order.currency,
        duration: "once",
        name: "Mordida Club",
      },
      { idempotencyKey: `loyalty-coupon:${order.id}` },
    );

    return [{ coupon: coupon.id }];
  }

  private frontendUrl(path: string) {
    return new URL(
      path,
      this.configService.get("FRONTEND_URL", { infer: true }),
    ).toString();
  }

  private stripeSuccessUrl(order: {
    orderNumber: string;
    trackingToken: string;
  }) {
    const path = this.configService
      .get("STRIPE_SUCCESS_PATH", { infer: true })
      .replace("{ORDER_NUMBER}", encodeURIComponent(order.orderNumber))
      .replace("{TRACKING_TOKEN}", encodeURIComponent(order.trackingToken));

    return this.frontendUrl(path);
  }

  private stripeOrderMetadata(order: {
    id: string;
    orderNumber: string;
    trackingToken: string;
  }): Stripe.MetadataParam {
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
    };
  }

  private stringId(value: string | Stripe.PaymentIntent | null) {
    if (!value) {
      return undefined;
    }
    return typeof value === "string" ? value : value.id;
  }

  private stripeLineItemName(item: {
    productName: string;
    options?: Array<{ groupName: string; choiceName: string }>;
  }) {
    const optionText = item.options
      ?.map((option) => `${option.groupName}: ${option.choiceName}`)
      .join(", ");

    return optionText
      ? `${item.productName} (${optionText})`
      : item.productName;
  }

  private findSucceededPayment<
    T extends { status: PaymentStatus; stripePaymentIntentId: string | null },
  >(payments: T[]) {
    return payments.find(
      (payment) =>
        payment.status === PaymentStatus.SUCCEEDED &&
        payment.stripePaymentIntentId,
    );
  }

  private isUniqueConstraintError(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    );
  }

  private async getOrderSummary(orderId: string) {
    return this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: orderSummaryInclude,
    });
  }

  private async sendOrderReceipt(
    orderId: string,
    stripeEventId?: string,
  ): Promise<boolean> {
    try {
      const order = await this.getOrderSummary(orderId);
      await this.mailService.sendOrderReceiptEmail(order);
      if (stripeEventId) {
        await this.prisma.stripeEvent.update({
          where: { id: stripeEventId },
          data: { receiptSentAt: new Date() },
        });
      }
      return true;
    } catch (error) {
      this.logger.error(
        `Order receipt email failed for ${orderId}`,
        error instanceof Error ? error.stack : undefined,
      );
      return false;
    }
  }

  async recoverUnsentReceipts(): Promise<{ recovered: number; failed: number }> {
    const pending = await this.prisma.stripeEvent.findMany({
      where: {
        processedAt: { not: null },
        receiptSentAt: null,
        type: {
          in: [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
          ],
        },
      },
      orderBy: { createdAt: "asc" },
    });

    let recovered = 0;
    let failed = 0;

    for (const event of pending) {
      // Defensa adicional por si el almacén no filtra (mocks, réplicas, etc.).
      if (event.receiptSentAt) continue;
      if (!event.processedAt) continue;
      if (!event.receiptOrderId) {
        failed++;
        continue;
      }
      const sent = await this.sendOrderReceipt(event.receiptOrderId, event.id);
      if (sent) recovered++;
      else failed++;
    }

    return { recovered, failed };
  }

  private includedTaxCents(totalCents: number, taxRate: number) {
    if (taxRate <= 0) {
      return 0;
    }
    return Math.round(totalCents - totalCents / (1 + taxRate));
  }
}
