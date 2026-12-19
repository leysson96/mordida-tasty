import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  CashTrustStatus,
  DeliveryMethod,
  LoyaltyRedemptionStatus,
  LoyaltyRewardType,
  OrderPaymentMethod,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { randomBytes } from "node:crypto";
import { AuthenticatedUser } from "../common/decorators/current-user.decorator";
import {
  normalizeCustomerEmail,
  normalizeCustomerPhone,
  normalizeCustomerPostalCode,
} from "../common/customer-identifier";
import { orderCustomerIndexData } from "../common/order-customer-index";
import { AppEnv } from "../config/env";
import { recordCashTrustSuccessfulOrder } from "../cash-trust/cash-trust.service";
import { LEGAL_VERSION } from "../legal/legal-version";
import { MailService } from "../mail/mail.service";
import { DeliveryZonesService } from "../settings/delivery-zones.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  DiscountForResolution,
  PromotionsService,
  ResolvedLineDiscount,
} from "../promotions/promotions.service";
import { SettingsService } from "../settings/settings.service";
import { CreateOrderDto, CreateOrderItemDto } from "./dto/create-order.dto";
import { QuoteOrderDto } from "./dto/quote-order.dto";
import {
  activeKitchenStatuses,
  assertOrderTransition,
  revenueOrderStatuses,
} from "./order-state";

const orderInclude = {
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
  loyaltyRedemption: true,
} satisfies Prisma.OrderInclude;

const paymentReportOrderInclude = {
  payments: {
    select: {
      provider: true,
      status: true,
    },
  },
} satisfies Prisma.OrderInclude;

const salesReportOrderInclude = {
  items: true,
  payments: {
    select: {
      provider: true,
      status: true,
    },
  },
} satisfies Prisma.OrderInclude;

const checkoutProductInclude = {
  optionGroups: {
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      choices: {
        where: { active: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      },
    },
  },
} satisfies Prisma.ProductInclude;

type CheckoutProduct = Prisma.ProductGetPayload<{
  include: typeof checkoutProductInclude;
}>;

type OrderWithDetails = Prisma.OrderGetPayload<{
  include: typeof orderInclude;
}>;

type PaymentReportOrder = Prisma.OrderGetPayload<{
  include: typeof paymentReportOrderInclude;
}>;

type SalesReportOrder = Prisma.OrderGetPayload<{
  include: typeof salesReportOrderInclude;
}>;

interface AdminOrderListOptions {
  status?: OrderStatus;
  today?: boolean;
  q?: string;
  from?: string;
  to?: string;
  deliveryMethod?: DeliveryMethod;
  paymentMethod?: OrderPaymentMethod;
  page?: string;
  pageSize?: string;
}

interface AdminOrderPagination {
  skip: number;
  take: number;
  page: number;
  pageSize: number;
}

export interface AdminOrderHistoryResult {
  orders: OrderWithDetails[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface CheckoutOrderLine {
  productId: string;
  categoryId: string;
  productName: string;
  originalUnitPriceCents: number;
  unitPriceCents: number;
  discountedUnitPriceCents: number;
  quantity: number;
  originalLineTotalCents: number;
  promotionDiscountId?: string;
  promotionDiscountName?: string;
  promotionDiscountType?: ResolvedLineDiscount["discountType"];
  promotionDiscountValue?: number;
  promotionDiscountPriority?: number;
  promotionDiscountUnitCents: number;
  promotionDiscountCents: number;
  lineTotalCents: number;
  options: Array<{
    groupName: string;
    choiceName: string;
    priceCents: number;
  }>;
}

interface LoyaltyRewardApplication {
  userId: string;
  rewardType: LoyaltyRewardType;
  rewardLabel: string;
  discountCents: number;
  goalOrdersSnapshot: number;
  completedOrdersSnapshot: number;
}

const consumedLoyaltyStatuses: LoyaltyRedemptionStatus[] = [
  LoyaltyRedemptionStatus.RESERVED,
  LoyaltyRedemptionStatus.APPLIED,
];
const loyaltyReleaseStatuses: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.EXPIRED,
];
const cancelledReportStatuses: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.PAYMENT_FAILED,
  OrderStatus.EXPIRED,
];

export interface ReportMoneyBucket {
  orderCount: number;
  amountCents: number;
}

export interface ReportPaymentBreakdown {
  collected: ReportMoneyBucket;
  collectedCash: ReportMoneyBucket;
  collectedCard: ReportMoneyBucket;
  pendingCash: ReportMoneyBucket;
  cancelled: ReportMoneyBucket;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsService: SettingsService,
    private readonly deliveryZonesService: DeliveryZonesService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly promotionsService: PromotionsService,
  ) {}

  async createOrder(
    dto: CreateOrderDto,
    idempotencyKey: string | undefined,
    user?: AuthenticatedUser,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException("Idempotency-Key header is required.");
    }

    const customerPhone = normalizeCustomerPhone(dto.customerPhone);
    const deliveryPhone = normalizeCustomerPhone(dto.address?.phone);
    const deliveryPostalCode = normalizeCustomerPostalCode(
      dto.address?.postalCode,
    );
    if (
      !customerPhone ||
      (dto.address && (!deliveryPhone || !deliveryPostalCode))
    ) {
      throw new BadRequestException("Telefono o codigo postal no valido.");
    }

    const existing = await this.prisma.order.findUnique({
      where: { idempotencyKey },
      include: orderInclude,
    });

    if (existing) {
      return existing;
    }

    const serviceStatus = await this.settingsService.getServiceStatus();
    if (!serviceStatus.openNow) {
      throw new BadRequestException(
        serviceStatus.reason ?? "Los pedidos estan cerrados ahora mismo.",
      );
    }

    if (dto.deliveryMethod === DeliveryMethod.DELIVERY && !dto.address) {
      throw new BadRequestException("La direccion de entrega es obligatoria.");
    }

    const paymentMethod = dto.paymentMethod ?? OrderPaymentMethod.CARD;
    if (paymentMethod === OrderPaymentMethod.CASH) {
      await this.assertCashPaymentAllowed(user?.id);
    }

    const orderLines = await this.resolveCheckoutOrderLines(dto.items);
    const subtotalCents = orderLines.reduce(
      (sum, item) => sum + item.lineTotalCents,
      0,
    );
    let deliveryFeeCents = 0;
    if (dto.deliveryMethod === DeliveryMethod.DELIVERY) {
      const deliveryQuote = await this.deliveryZonesService.quoteDelivery(
        dto.address?.postalCode,
        subtotalCents,
      );

      if (!deliveryQuote.available) {
        throw new BadRequestException(
          deliveryQuote.reason ?? "No se pudo confirmar el reparto.",
        );
      }

      deliveryFeeCents = deliveryQuote.deliveryFeeCents;
    }

    const taxRate = await this.settingsService.getTaxRate();
    const loyaltyProgram = dto.useLoyaltyReward
      ? await this.settingsService.getLoyaltyProgram()
      : undefined;

    try {
      const createdOrder = await this.prisma.$transaction(
        async (tx) => {
          const loyaltyReward = await this.resolveLoyaltyReward({
            tx,
            userId: user?.id,
            program: loyaltyProgram,
            orderLines,
            subtotalCents,
          });
          const discountCents = loyaltyReward?.discountCents ?? 0;
          const totalCents = Math.max(
            0,
            subtotalCents + deliveryFeeCents - discountCents,
          );
          if (dto.expectedTotalCents !== undefined && dto.expectedTotalCents !== totalCents) {
            throw new BadRequestException(
              "El total ha cambiado. Actualiza el resumen y revisa el pedido antes de confirmar.",
            );
          }
          const taxCents = this.includedTaxCents(totalCents, taxRate);
          const cashTenderedCents =
            paymentMethod === OrderPaymentMethod.CASH &&
            dto.cashTenderedCents !== undefined
              ? dto.cashTenderedCents
              : null;

          if (
            paymentMethod === OrderPaymentMethod.CASH &&
            dto.deliveryMethod === DeliveryMethod.DELIVERY &&
            cashTenderedCents === null
          ) {
            throw new BadRequestException(
              "Indica con cuanto pagara el cliente para preparar el cambio.",
            );
          }

          if (
            paymentMethod === OrderPaymentMethod.CASH &&
            cashTenderedCents !== null &&
            cashTenderedCents < totalCents
          ) {
            throw new BadRequestException(
              "El importe en efectivo debe cubrir el total del pedido.",
            );
          }

          const cashChangeCents =
            paymentMethod === OrderPaymentMethod.CASH &&
            cashTenderedCents !== null
              ? cashTenderedCents - totalCents
              : null;
          const initialStatus =
            paymentMethod === OrderPaymentMethod.CASH
              ? OrderStatus.CONFIRMED
              : OrderStatus.CREATED;
          const statusHistoryCreate =
            paymentMethod === OrderPaymentMethod.CASH
              ? [
                  {
                    toStatus: OrderStatus.CREATED,
                    changedById: user?.id,
                    note: "Order created",
                  },
                  {
                    fromStatus: OrderStatus.CREATED,
                    toStatus: OrderStatus.CONFIRMED,
                    changedById: user?.id,
                    note: "Pago en efectivo seleccionado",
                  },
                ]
              : [
                  {
                    toStatus: OrderStatus.CREATED,
                    changedById: user?.id,
                    note: "Order created",
                  },
                ];

          const orderNumber = await this.nextOrderNumber(tx);
          const order = await tx.order.create({
            data: {
              orderNumber,
              trackingToken: this.trackingToken(),
              userId: user?.id,
              customerEmail: normalizeCustomerEmail(dto.customerEmail),
              customerIndex: {
                create: orderCustomerIndexData({
                  customerEmail: dto.customerEmail,
                  customerPhone,
                  customerName: dto.customerName,
                  deliveryPostalCode: deliveryPostalCode ?? null,
                }),
              },
              customerName: dto.customerName.trim(),
              customerPhone,
              deliveryMethod: dto.deliveryMethod,
              deliveryName: dto.address?.name.trim(),
              deliveryPhone,
              deliveryStreet: dto.address?.street.trim(),
              deliveryCity: dto.address?.city.trim(),
              deliveryPostalCode,
              deliveryNotes: dto.address?.notes?.trim(),
              status: initialStatus,
              paymentMethod,
              subtotalCents,
              discountCents,
              deliveryFeeCents,
              taxCents,
              totalCents,
              taxRate,
              cashTenderedCents,
              cashChangeCents,
              idempotencyKey,
              acceptedLegalAt: new Date(),
              legalVersion: LEGAL_VERSION,
              items: {
                create: orderLines.map((line) => ({
                  productId: line.productId,
                  productName: line.productName,
                  originalUnitPriceCents: line.originalUnitPriceCents,
                  unitPriceCents: line.unitPriceCents,
                  discountedUnitPriceCents: line.discountedUnitPriceCents,
                  quantity: line.quantity,
                  originalLineTotalCents: line.originalLineTotalCents,
                  promotionDiscountId: line.promotionDiscountId,
                  promotionDiscountName: line.promotionDiscountName,
                  promotionDiscountType: line.promotionDiscountType,
                  promotionDiscountValue: line.promotionDiscountValue,
                  promotionDiscountPriority: line.promotionDiscountPriority,
                  promotionDiscountUnitCents:
                    line.promotionDiscountUnitCents,
                  promotionDiscountCents: line.promotionDiscountCents,
                  lineTotalCents: line.lineTotalCents,
                  options:
                    line.options.length > 0
                      ? { create: line.options }
                      : undefined,
                })),
              },
              payments:
                paymentMethod === OrderPaymentMethod.CASH
                  ? {
                      create: {
                        provider: PaymentProvider.CASH,
                        status: PaymentStatus.PENDING,
                        amountCents: totalCents,
                        currency: "eur",
                      },
                    }
                  : undefined,
              loyaltyRedemption: loyaltyReward
                ? {
                    create: {
                      user: { connect: { id: loyaltyReward.userId } },
                      rewardType: loyaltyReward.rewardType,
                      status:
                        paymentMethod === OrderPaymentMethod.CASH
                          ? LoyaltyRedemptionStatus.APPLIED
                          : LoyaltyRedemptionStatus.RESERVED,
                      rewardLabel: loyaltyReward.rewardLabel,
                      discountCents: loyaltyReward.discountCents,
                      goalOrdersSnapshot: loyaltyReward.goalOrdersSnapshot,
                      completedOrdersSnapshot:
                        loyaltyReward.completedOrdersSnapshot,
                      appliedAt:
                        paymentMethod === OrderPaymentMethod.CASH
                          ? new Date()
                          : undefined,
                    },
                  }
                : undefined,
              statusHistory: {
                create: statusHistoryCreate,
              },
            },
            include: orderInclude,
          });

          return order;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (paymentMethod === OrderPaymentMethod.CASH) {
        await this.sendOrderReceiptSafely(createdOrder);
      }

      return createdOrder;
    } catch (error) {
      if (this.isUniqueError(error)) {
        return this.prisma.order.findUniqueOrThrow({
          where: { idempotencyKey },
          include: orderInclude,
        });
      }
      throw error;
    }
  }

  async quoteOrder(dto: QuoteOrderDto) {
    const orderLines = await this.resolveCheckoutOrderLines(dto.items);
    const subtotalCents = orderLines.reduce(
      (sum, item) => sum + item.lineTotalCents,
      0,
    );
    const grossSubtotalCents = orderLines.reduce(
      (sum, item) => sum + item.originalLineTotalCents,
      0,
    );
    const promotionDiscountCents = orderLines.reduce(
      (sum, item) => sum + item.promotionDiscountCents,
      0,
    );

    return {
      subtotalCents,
      grossSubtotalCents,
      promotionDiscountCents,
      items: orderLines.map((line, itemIndex) => ({
        itemIndex,
        productId: line.productId,
        productName: line.productName,
        quantity: line.quantity,
        originalUnitPriceCents: line.originalUnitPriceCents,
        unitPriceCents: line.unitPriceCents,
        discountedUnitPriceCents: line.discountedUnitPriceCents,
        originalLineTotalCents: line.originalLineTotalCents,
        promotionDiscountId: line.promotionDiscountId,
        promotionDiscountName: line.promotionDiscountName,
        promotionDiscountType: line.promotionDiscountType,
        promotionDiscountValue: line.promotionDiscountValue,
        promotionDiscountPriority: line.promotionDiscountPriority,
        promotionDiscountUnitCents: line.promotionDiscountUnitCents,
        promotionDiscountCents: line.promotionDiscountCents,
        lineTotalCents: line.lineTotalCents,
      })),
    };
  }

  private async sendOrderReceiptSafely(order: OrderWithDetails) {
    try {
      await this.mailService.sendOrderReceiptEmail(order);
    } catch (error) {
      this.logger.error(
        `Order receipt email failed for ${order.orderNumber}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  async getPublicTracking(
    orderNumber: string,
    trackingToken: string | undefined,
  ) {
    if (!trackingToken) {
      throw new BadRequestException("El enlace de seguimiento no es valido.");
    }

    const order = await this.prisma.order.findUnique({
      where: { trackingToken },
      include: orderInclude,
    });

    if (!order || order.orderNumber !== orderNumber) {
      throw new NotFoundException("Order not found.");
    }

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      deliveryMethod: order.deliveryMethod,
      paymentMethod: order.paymentMethod,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      deliveryName: order.deliveryName,
      deliveryPhone: order.deliveryPhone,
      deliveryStreet: order.deliveryStreet,
      deliveryCity: order.deliveryCity,
      deliveryPostalCode: order.deliveryPostalCode,
      deliveryNotes: order.deliveryNotes,
      subtotalCents: order.subtotalCents,
      discountCents: order.discountCents,
      deliveryFeeCents: order.deliveryFeeCents,
      taxCents: order.taxCents,
      cashTenderedCents: order.cashTenderedCents,
      cashChangeCents: order.cashChangeCents,
      totalCents: order.totalCents,
      paidAt: order.paidAt,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      items: order.items
        .filter((item) => !item.removedAt)
        .map((item) => ({
          productName: item.productName,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          originalUnitPriceCents: item.originalUnitPriceCents,
          discountedUnitPriceCents: item.discountedUnitPriceCents,
          originalLineTotalCents: item.originalLineTotalCents,
          promotionDiscountId: item.promotionDiscountId,
          promotionDiscountName: item.promotionDiscountName,
          promotionDiscountType: item.promotionDiscountType,
          promotionDiscountValue: item.promotionDiscountValue,
          promotionDiscountPriority: item.promotionDiscountPriority,
          promotionDiscountUnitCents: item.promotionDiscountUnitCents,
          promotionDiscountCents: item.promotionDiscountCents,
          lineTotalCents: item.lineTotalCents,
          options: item.options.map((option) => ({
            groupName: option.groupName,
            choiceName: option.choiceName,
            priceCents: option.priceCents,
          })),
        })),
      statusHistory: order.statusHistory.map((item) => ({
        toStatus: item.toStatus,
        note: item.note,
        createdAt: item.createdAt,
      })),
    };
  }

  async listMine(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: orderInclude,
    });
  }

  async getForCheckout(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });

    if (!order) {
      throw new NotFoundException("Order not found.");
    }

    return order;
  }

  async listAdminOrders(options: AdminOrderListOptions) {
    const where = this.adminOrderWhere(options);
    const query: Prisma.OrderFindManyArgs = {
      where,
      orderBy: { createdAt: "desc" },
      include: orderInclude,
    };
    const pagination = this.adminOrderPagination(
      options.page,
      options.pageSize,
    );
    if (pagination) {
      query.skip = pagination.skip;
      query.take = pagination.take;
    }

    return this.prisma.order.findMany(query);
  }

  async listAdminOrderHistory(
    options: AdminOrderListOptions,
  ): Promise<AdminOrderHistoryResult> {
    const where = this.adminOrderWhere(options);
    const pagination = this.adminOrderPagination(
      options.page,
      options.pageSize,
      true,
    );
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: orderInclude,
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      orders,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize)),
    };
  }

  async listKitchenOrders() {
    return this.prisma.order.findMany({
      where: {
        status: {
          in: activeKitchenStatuses,
        },
      },
      orderBy: { createdAt: "asc" },
      include: orderInclude,
    });
  }

  async dashboardToday() {
    const range = this.currentBusinessDayRange();

    const [orders, paymentOrders] = await Promise.all([
      this.prisma.order.groupBy({
        by: ["status"],
        where: {
          createdAt: { gte: range.fromDate, lt: range.toExclusiveDate },
        },
        _count: { _all: true },
      }),
      this.prisma.order.findMany({
        where: {
          createdAt: { gte: range.fromDate, lt: range.toExclusiveDate },
        },
        include: paymentReportOrderInclude,
      }),
    ]);
    const paymentBreakdown = this.paymentBreakdown(paymentOrders);

    return {
      date: range.date,
      paidRevenueCents: paymentBreakdown.collected.amountCents,
      paymentBreakdown,
      ordersByStatus: orders.reduce<Record<string, number>>((acc, item) => {
        acc[item.status] = item._count._all;
        return acc;
      }, {}),
    };
  }

  async salesReport(options: { from?: string; to?: string }) {
    const range = this.dateRange(options.from, options.to);
    const orders: SalesReportOrder[] = await this.prisma.order.findMany({
      where: {
        createdAt: {
          gte: range.fromDate,
          lt: range.toExclusiveDate,
        },
      },
      include: salesReportOrderInclude,
      orderBy: {
        createdAt: "asc",
      },
    });

    const paymentBreakdown = this.paymentBreakdown(orders);
    const collectedOrders = orders.filter((order) =>
      this.isCollectedReportOrder(order),
    );
    const totalRevenueCents = paymentBreakdown.collected.amountCents;
    const orderCount = paymentBreakdown.collected.orderCount;
    const salesByDay = this.daysBetween(range.from, range.to).map((date) => ({
      date,
      revenueCents: 0,
      orderCount: 0,
      promotionDiscountCents: 0,
      grossProductRevenueCents: 0,
    }));
    const salesByDayMap = new Map(salesByDay.map((day) => [day.date, day]));
    const productMap = new Map<
      string,
      {
        productName: string;
        quantity: number;
        revenueCents: number;
        promotionDiscountCents: number;
        grossRevenueCents: number;
      }
    >();
    let promotionDiscountCents = 0;
    let grossProductRevenueCents = 0;

    for (const order of collectedOrders) {
      const activeItems = order.items.filter(
        (orderItem) => !orderItem.removedAt,
      );
      const orderPromotionDiscountCents = activeItems.reduce(
        (sum, item) => sum + this.itemPromotionDiscountCents(item),
        0,
      );
      const orderGrossProductRevenueCents = activeItems.reduce(
        (sum, item) => sum + this.itemGrossLineTotalCents(item),
        0,
      );
      promotionDiscountCents += orderPromotionDiscountCents;
      grossProductRevenueCents += orderGrossProductRevenueCents;

      const dayKey = this.dateOnlyInTimezone(order.createdAt, range.timezone);
      const day = salesByDayMap.get(dayKey);
      if (day) {
        day.revenueCents += order.totalCents;
        day.orderCount += 1;
        day.promotionDiscountCents += orderPromotionDiscountCents;
        day.grossProductRevenueCents += orderGrossProductRevenueCents;
      }

      for (const item of activeItems) {
        const current = productMap.get(item.productName) ?? {
          productName: item.productName,
          quantity: 0,
          revenueCents: 0,
          promotionDiscountCents: 0,
          grossRevenueCents: 0,
        };
        current.quantity += item.quantity;
        current.revenueCents += item.lineTotalCents;
        current.promotionDiscountCents +=
          this.itemPromotionDiscountCents(item);
        current.grossRevenueCents += this.itemGrossLineTotalCents(item);
        productMap.set(item.productName, current);
      }
    }

    return {
      from: range.from,
      to: range.to,
      totalRevenueCents,
      orderCount,
      averageTicketCents:
        orderCount > 0 ? Math.round(totalRevenueCents / orderCount) : 0,
      promotionDiscountCents,
      grossProductRevenueCents,
      paymentBreakdown,
      salesByDay,
      topProducts: [...productMap.values()]
        .sort((a, b) => b.revenueCents - a.revenueCents)
        .slice(0, 20),
    };
  }

  async transitionOrder(
    orderId: string,
    toStatus: OrderStatus,
    actorId?: string,
    note?: string,
    transaction?: Prisma.TransactionClient,
  ) {
    const transition = async (tx: Prisma.TransactionClient) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: orderInclude,
      });

      if (!order) {
        throw new NotFoundException("Order not found.");
      }

      assertOrderTransition(order.status, toStatus);

      if (order.status === toStatus) {
        return order;
      }

      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          status: toStatus,
          paidAt:
            toStatus === OrderStatus.PAID && !order.paidAt
              ? new Date()
              : order.paidAt,
        },
        include: orderInclude,
      });

      if (toStatus === OrderStatus.PAID) {
        await tx.loyaltyRedemption.updateMany({
          where: {
            orderId: order.id,
            status: LoyaltyRedemptionStatus.RESERVED,
          },
          data: {
            status: LoyaltyRedemptionStatus.APPLIED,
            appliedAt: new Date(),
          },
        });
      }

      if (loyaltyReleaseStatuses.includes(toStatus)) {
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
      }

      const needsRewardReview =
        toStatus === OrderStatus.PAID &&
        order.loyaltyRedemption?.status === LoyaltyRedemptionStatus.RELEASED;
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: order.status,
          toStatus,
          changedById: actorId,
          note: needsRewardReview
            ? [note, "Revisar premio liberado antes del cobro."].filter(Boolean).join(" ")
            : note,
        },
      });

      if (toStatus === OrderStatus.DELIVERED && order.userId) {
        await recordCashTrustSuccessfulOrder(tx, {
          userId: order.userId,
          orderId: order.id,
        });
      }

      return updated;
    };
    return transaction ? transition(transaction) : this.prisma.$transaction(transition);
  }

  ensureCustomerCanSee(orderUserId: string | null, user?: AuthenticatedUser) {
    if (orderUserId && orderUserId !== user?.id) {
      throw new ForbiddenException("You cannot access this order.");
    }
  }

  private async assertCashPaymentAllowed(userId: string | undefined) {
    if (!userId) {
      throw new BadRequestException(
        "Inicia sesion para pagar en efectivo. Los clientes nuevos deben completar 2 pedidos con tarjeta sin incidencias.",
      );
    }

    const cashTrust = await this.prisma.customerCashTrust.findUnique({
      where: { userId },
      select: {
        status: true,
        cashEnabled: true,
        successfulOrdersCount: true,
        requiredSuccessfulOrders: true,
      },
    });

    if (cashTrust?.cashEnabled) {
      return;
    }

    const requiredSuccessfulOrders =
      cashTrust?.requiredSuccessfulOrders ?? 2;
    const successfulOrdersCount = cashTrust?.successfulOrdersCount ?? 0;
    const ordersRemaining = Math.max(
      requiredSuccessfulOrders - successfulOrdersCount,
      0,
    );

    if (cashTrust?.status === CashTrustStatus.BLOCKED_INCIDENT) {
      throw new BadRequestException(
        `El pago en efectivo esta bloqueado por una incidencia. Completa ${ordersRemaining} pedidos con tarjeta sin incidencias para recuperarlo.`,
      );
    }

    throw new BadRequestException(
      `El pago en efectivo aun no esta disponible para esta cuenta. Completa ${ordersRemaining} pedidos con tarjeta sin incidencias para activarlo.`,
    );
  }

  private async resolveCheckoutOrderLines(items: CreateOrderItemDto[]) {
    const productIds = [...new Set(items.map((item) => item.productId))];
    const products = await this.prisma.product.findMany({
      where: {
        id: { in: productIds },
        active: true,
        category: {
          active: true,
        },
      },
      include: checkoutProductInclude,
    });
    const productMap = new Map(
      products.map((product) => [product.id, product]),
    );

    for (const item of items) {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new BadRequestException(`Product not found: ${item.productId}`);
      }
      if (!product.available) {
        throw new BadRequestException(
          `Product is not available: ${product.name}`,
        );
      }
    }

    const categoryIds = [
      ...new Set(
        products
          .map((product) => product.categoryId)
          .filter(
            (categoryId): categoryId is string =>
              typeof categoryId === "string" && categoryId.length > 0,
          ),
      ),
    ];
    const activeDiscounts =
      await this.promotionsService.listActiveDiscountsForCheckout({
        productIds,
        categoryIds,
      });

    return items.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new BadRequestException(`Product not found: ${item.productId}`);
      }

      return this.buildOrderLine(item, product, activeDiscounts);
    });
  }

  private buildOrderLine(
    item: CreateOrderDto["items"][number],
    product: CheckoutProduct,
    discounts: DiscountForResolution[],
  ): CheckoutOrderLine {
    const options = this.resolveOrderItemOptions(item.options ?? [], product);
    const categoryId = product.categoryId ?? "";
    const optionUnitPriceCents = options.reduce(
      (sum, option) => sum + option.priceCents,
      0,
    );
    const originalUnitPriceCents = product.priceCents + optionUnitPriceCents;
    const originalLineTotalCents = originalUnitPriceCents * item.quantity;
    const promotionDiscount = this.promotionsService.resolveLineDiscount({
      productId: product.id,
      categoryId,
      unitPriceCents: originalUnitPriceCents,
      quantity: item.quantity,
      discounts,
    });
    const unitPriceCents =
      promotionDiscount?.discountedUnitPriceCents ?? originalUnitPriceCents;
    const lineTotalCents =
      promotionDiscount?.lineTotalCents ?? originalLineTotalCents;

    return {
      productId: product.id,
      categoryId,
      productName: product.name,
      originalUnitPriceCents,
      unitPriceCents,
      discountedUnitPriceCents: unitPriceCents,
      quantity: item.quantity,
      originalLineTotalCents,
      promotionDiscountId: promotionDiscount?.discountId,
      promotionDiscountName: promotionDiscount?.discountName,
      promotionDiscountType: promotionDiscount?.discountType,
      promotionDiscountValue: promotionDiscount?.discountValue,
      promotionDiscountPriority: promotionDiscount?.priority,
      promotionDiscountUnitCents:
        promotionDiscount?.unitDiscountCents ?? 0,
      promotionDiscountCents: promotionDiscount?.lineDiscountCents ?? 0,
      lineTotalCents,
      options,
    };
  }

  private resolveOrderItemOptions(
    selectedOptions: NonNullable<CreateOrderDto["items"][number]["options"]>,
    product: CheckoutProduct,
  ) {
    const groups = product.optionGroups;
    const groupMap = new Map(groups.map((group) => [group.id, group]));
    const selectedByGroup = new Map<string, Set<string>>();

    for (const selected of selectedOptions) {
      const group = groupMap.get(selected.groupId);
      if (!group) {
        throw new BadRequestException(
          `Grupo de opciones no disponible para ${product.name}.`,
        );
      }

      const choiceSet = selectedByGroup.get(group.id) ?? new Set<string>();
      for (const choiceId of selected.choiceIds) {
        choiceSet.add(choiceId);
      }
      selectedByGroup.set(group.id, choiceSet);
    }

    const snapshots: Array<{
      groupName: string;
      choiceName: string;
      priceCents: number;
    }> = [];

    for (const group of groups) {
      const selectedChoiceIds = [...(selectedByGroup.get(group.id) ?? [])];
      const minimumChoices = group.required
        ? Math.max(1, group.minChoices)
        : group.minChoices;

      if (selectedChoiceIds.length < minimumChoices) {
        throw new BadRequestException(
          `Selecciona al menos ${minimumChoices} opcion(es) de ${group.name}.`,
        );
      }

      if (selectedChoiceIds.length > group.maxChoices) {
        throw new BadRequestException(
          `Selecciona como maximo ${group.maxChoices} opcion(es) de ${group.name}.`,
        );
      }

      const choiceMap = new Map(
        group.choices.map((choice) => [choice.id, choice]),
      );

      for (const choiceId of selectedChoiceIds) {
        const choice = choiceMap.get(choiceId);
        if (!choice) {
          throw new BadRequestException(
            `Opcion no disponible para ${group.name}.`,
          );
        }

        snapshots.push({
          groupName: group.name,
          choiceName: choice.name,
          priceCents: choice.priceCents,
        });
      }
    }

    return snapshots;
  }

  private async resolveLoyaltyReward({
    tx,
    userId,
    program,
    orderLines,
    subtotalCents,
  }: {
    tx: Prisma.TransactionClient;
    userId?: string;
    program?: Awaited<ReturnType<SettingsService["getLoyaltyProgram"]>>;
    orderLines: CheckoutOrderLine[];
    subtotalCents: number;
  }): Promise<LoyaltyRewardApplication | undefined> {
    if (!program) {
      return undefined;
    }

    if (!userId) {
      throw new BadRequestException(
        "Inicia sesion para canjear tu premio de fidelidad.",
      );
    }

    if (!program.enabled) {
      throw new BadRequestException(
        "El programa de fidelidad no esta disponible ahora mismo.",
      );
    }

    const [completedOrders, usedRewards] = await Promise.all([
      tx.order.count({
        where: {
          userId,
          status: OrderStatus.DELIVERED,
        },
      }),
      tx.loyaltyRedemption.count({
        where: {
          userId,
          status: { in: consumedLoyaltyStatuses },
        },
      }),
    ]);
    const earnedRewards = Math.floor(completedOrders / program.goalOrders);
    if (usedRewards >= earnedRewards) {
      throw new BadRequestException(
        "Todavia no tienes premios disponibles para canjear.",
      );
    }

    const reward = this.calculateLoyaltyDiscount(
      program,
      orderLines,
      subtotalCents,
    );

    return {
      userId,
      rewardType:
        program.rewardType === "FREE_PRODUCT"
          ? LoyaltyRewardType.FREE_PRODUCT
          : LoyaltyRewardType.DISCOUNT_PERCENT,
      rewardLabel: reward.rewardLabel,
      discountCents: reward.discountCents,
      goalOrdersSnapshot: program.goalOrders,
      completedOrdersSnapshot: completedOrders,
    };
  }

  private calculateLoyaltyDiscount(
    program: Awaited<ReturnType<SettingsService["getLoyaltyProgram"]>>,
    orderLines: CheckoutOrderLine[],
    subtotalCents: number,
  ) {
    if (program.rewardType === "DISCOUNT_PERCENT") {
      const discountCents = Math.min(
        subtotalCents,
        Math.round((subtotalCents * program.discountPercent) / 100),
      );
      if (discountCents <= 0) {
        throw new BadRequestException(
          "El carrito no tiene importe suficiente para aplicar el premio.",
        );
      }

      return {
        discountCents,
        rewardLabel: `${program.discountPercent}% de descuento`,
      };
    }

    const productName = program.freeProductName.trim();
    const targetProduct = normalizeComparableText(productName);
    const matchingLine = orderLines.find(
      (line) => normalizeComparableText(line.productName) === targetProduct,
    );

    if (!targetProduct || !matchingLine) {
      throw new BadRequestException(
        `Anade ${productName || "el producto de fidelidad"} al carrito para canjear este premio.`,
      );
    }

    return {
      discountCents: Math.min(subtotalCents, matchingLine.unitPriceCents),
      rewardLabel: `${matchingLine.productName} gratis`,
    };
  }

  private async nextOrderNumber(tx: Prisma.TransactionClient) {
    const timezoneDay = this.dateOnlyInTimezone(
      new Date(),
      this.appTimezone(),
    ).replaceAll("-", "");
    const key = `ORDER_${timezoneDay}`;
    const counter = await tx.sequenceCounter.upsert({
      where: { key },
      update: { value: { increment: 1 } },
      create: { key, value: 1 },
    });

    return `MT-${timezoneDay}-${String(counter.value).padStart(4, "0")}`;
  }

  private trackingToken() {
    return randomBytes(32).toString("base64url");
  }

  private includedTaxCents(totalCents: number, taxRate: number) {
    if (taxRate <= 0) {
      return 0;
    }
    return Math.round(totalCents - totalCents / (1 + taxRate));
  }

  private itemPromotionDiscountCents(
    item: SalesReportOrder["items"][number],
  ) {
    return Math.max(0, item.promotionDiscountCents ?? 0);
  }

  private itemGrossLineTotalCents(item: SalesReportOrder["items"][number]) {
    return (
      item.originalLineTotalCents ??
      item.lineTotalCents + this.itemPromotionDiscountCents(item)
    );
  }

  private isUniqueError(error: unknown) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    );
  }

  private paymentBreakdown(
    orders: PaymentReportOrder[],
  ): ReportPaymentBreakdown {
    const breakdown: ReportPaymentBreakdown = {
      collected: { orderCount: 0, amountCents: 0 },
      collectedCash: { orderCount: 0, amountCents: 0 },
      collectedCard: { orderCount: 0, amountCents: 0 },
      pendingCash: { orderCount: 0, amountCents: 0 },
      cancelled: { orderCount: 0, amountCents: 0 },
    };

    for (const order of orders) {
      if (this.isCollectedReportOrder(order)) {
        this.addToMoneyBucket(breakdown.collected, order.totalCents);
        this.addToMoneyBucket(
          order.paymentMethod === OrderPaymentMethod.CASH
            ? breakdown.collectedCash
            : breakdown.collectedCard,
          order.totalCents,
        );
      } else if (this.isPendingCashReportOrder(order)) {
        this.addToMoneyBucket(breakdown.pendingCash, order.totalCents);
      } else if (cancelledReportStatuses.includes(order.status)) {
        this.addToMoneyBucket(breakdown.cancelled, order.totalCents);
      }
    }

    return breakdown;
  }

  private addToMoneyBucket(bucket: ReportMoneyBucket, amountCents: number) {
    bucket.orderCount += 1;
    bucket.amountCents += amountCents;
  }

  private isCollectedReportOrder(order: PaymentReportOrder) {
    if (!revenueOrderStatuses.includes(order.status)) {
      return false;
    }

    if (order.paymentMethod === OrderPaymentMethod.CASH) {
      return this.hasCollectedPayment(order, PaymentProvider.CASH);
    }

    return this.hasCollectedPayment(order, PaymentProvider.STRIPE);
  }

  private isPendingCashReportOrder(order: PaymentReportOrder) {
    return (
      order.paymentMethod === OrderPaymentMethod.CASH &&
      !cancelledReportStatuses.includes(order.status) &&
      !this.hasCollectedPayment(order, PaymentProvider.CASH)
    );
  }

  private hasCollectedPayment(
    order: PaymentReportOrder,
    provider: PaymentProvider,
  ) {
    return (
      Boolean(order.paidAt) ||
      order.payments.some(
        (payment) =>
          payment.provider === provider &&
          payment.status === PaymentStatus.SUCCEEDED,
      )
    );
  }

  private dateRange(from?: string, to?: string) {
    const timezone = this.appTimezone();
    const defaultTo = this.dateOnlyInTimezone(new Date(), timezone);
    const defaultFrom = addDaysToDateOnly(defaultTo, -29);
    const fromDateOnly = from ?? defaultFrom;
    const toDateOnly = to ?? defaultTo;

    this.assertValidDateOnly(fromDateOnly);
    this.assertValidDateOnly(toDateOnly);

    if (fromDateOnly > toDateOnly) {
      throw new BadRequestException(
        "La fecha inicial no puede ser posterior a la final.",
      );
    }

    const fromDate = this.startOfDateOnlyInTimezone(fromDateOnly, timezone);
    const toInclusiveDate = this.startOfDateOnlyInTimezone(
      toDateOnly,
      timezone,
    );
    const toExclusiveDate = this.startOfDateOnlyInTimezone(
      addDaysToDateOnly(toDateOnly, 1),
      timezone,
    );

    return {
      from: fromDateOnly,
      to: toDateOnly,
      timezone,
      fromDate,
      toInclusiveDate,
      toExclusiveDate,
    };
  }

  private currentBusinessDayRange() {
    const timezone = this.appTimezone();
    const date = this.dateOnlyInTimezone(new Date(), timezone);
    return {
      date,
      fromDate: this.startOfDateOnlyInTimezone(date, timezone),
      toExclusiveDate: this.startOfDateOnlyInTimezone(
        addDaysToDateOnly(date, 1),
        timezone,
      ),
    };
  }

  private startOfDateOnlyInTimezone(value: string, timezone: string) {
    const parts = this.parseDateOnly(value);
    const localAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
    let utc = localAsUtc;

    for (let index = 0; index < 3; index += 1) {
      const offset = this.timezoneOffsetMs(new Date(utc), timezone);
      const next = localAsUtc - offset;
      if (next === utc) {
        break;
      }
      utc = next;
    }

    return new Date(utc);
  }

  private dateOnlyInTimezone(date: Date, timezone: string) {
    const parts = this.dateTimePartsInTimezone(date, timezone);
    return formatDateOnly(parts.year, parts.month, parts.day);
  }

  private timezoneOffsetMs(date: Date, timezone: string) {
    const parts = this.dateTimePartsInTimezone(date, timezone);
    return (
      Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
      ) - date.getTime()
    );
  }

  private dateTimePartsInTimezone(date: Date, timezone: string) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);

    return {
      year: Number(parts.find((part) => part.type === "year")?.value),
      month: Number(parts.find((part) => part.type === "month")?.value),
      day: Number(parts.find((part) => part.type === "day")?.value),
      hour: Number(parts.find((part) => part.type === "hour")?.value ?? 0),
      minute: Number(parts.find((part) => part.type === "minute")?.value ?? 0),
      second: Number(parts.find((part) => part.type === "second")?.value ?? 0),
    };
  }

  private assertValidDateOnly(value: string) {
    this.parseDateOnly(value);
  }

  private adminOrderWhere(options: AdminOrderListOptions) {
    const where: Prisma.OrderWhereInput = {};
    const status = this.parseOrderStatus(options.status);
    const deliveryMethod = this.parseDeliveryMethod(options.deliveryMethod);
    const paymentMethod = this.parsePaymentMethod(options.paymentMethod);

    if (status) {
      where.status = status;
    }

    if (deliveryMethod) {
      where.deliveryMethod = deliveryMethod;
    }

    if (paymentMethod) {
      where.paymentMethod = paymentMethod;
    }

    if (options.from || options.to) {
      const range = this.dateRange(options.from, options.to);
      where.createdAt = { gte: range.fromDate, lt: range.toExclusiveDate };
    } else if (options.today) {
      const range = this.currentBusinessDayRange();
      where.createdAt = { gte: range.fromDate, lt: range.toExclusiveDate };
    }

    const q = options.q?.trim();
    if (q) {
      where.OR = [
        { orderNumber: { contains: q, mode: "insensitive" } },
        { customerEmail: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: q } },
        { deliveryName: { contains: q, mode: "insensitive" } },
        { deliveryPhone: { contains: q } },
        { deliveryPostalCode: { contains: q, mode: "insensitive" } },
      ];
    }

    return where;
  }

  private parseOrderStatus(value: OrderStatus | undefined) {
    if (!value) {
      return undefined;
    }

    if (!Object.values(OrderStatus).includes(value)) {
      throw new BadRequestException("Estado de pedido no valido.");
    }

    return value;
  }

  private parseDeliveryMethod(value: DeliveryMethod | undefined) {
    if (!value) {
      return undefined;
    }

    if (!Object.values(DeliveryMethod).includes(value)) {
      throw new BadRequestException("Metodo de entrega no valido.");
    }

    return value;
  }

  private parsePaymentMethod(value: OrderPaymentMethod | undefined) {
    if (!value) {
      return undefined;
    }

    if (!Object.values(OrderPaymentMethod).includes(value)) {
      throw new BadRequestException("Metodo de pago no valido.");
    }

    return value;
  }

  private adminOrderPagination(
    page: string | undefined,
    pageSize: string | undefined,
    required: true,
  ): AdminOrderPagination;
  private adminOrderPagination(
    page?: string,
    pageSize?: string,
    required?: false,
  ): AdminOrderPagination | undefined;
  private adminOrderPagination(
    page?: string,
    pageSize?: string,
    required = false,
  ) {
    if (!required && page === undefined && pageSize === undefined) {
      return undefined;
    }

    const parsedPage = this.parsePositiveInteger(page ?? "1", "Pagina");
    const parsedPageSize = this.parsePositiveInteger(
      pageSize ?? "50",
      "Tamano de pagina",
    );

    if (parsedPageSize > 100) {
      throw new BadRequestException("Tamano de pagina maximo: 100.");
    }

    return {
      skip: (parsedPage - 1) * parsedPageSize,
      take: parsedPageSize,
      page: parsedPage,
      pageSize: parsedPageSize,
    };
  }

  private parsePositiveInteger(value: string, field: string) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1) {
      throw new BadRequestException(`${field} no valida.`);
    }

    return number;
  }

  private parseDateOnly(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(
        "Las fechas deben usar el formato YYYY-MM-DD.",
      );
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw new BadRequestException("Fecha no valida.");
    }

    return { year, month, day };
  }

  private daysBetween(from: string, to: string) {
    const days: string[] = [];
    const cursor = dateOnlyAsUtcDate(from);
    const end = dateOnlyAsUtcDate(to);

    while (cursor <= end) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    return days;
  }

  private appTimezone() {
    return this.configService.get("APP_TIMEZONE", { infer: true });
  }
}

function addDaysToDateOnly(value: string, days: number) {
  const date = dateOnlyAsUtcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dateOnlyAsUtcDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function formatDateOnly(year: number, month: number, day: number) {
  return [year, month, day]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
}

function normalizeComparableText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}
