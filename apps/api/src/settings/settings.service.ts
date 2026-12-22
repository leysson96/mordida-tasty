import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { isEmail } from "class-validator";
import { Prisma } from "@prisma/client";
import { ConfigService } from "@nestjs/config";
import { normalizeRequiredImageUrl } from "../common/image-url";
import { AppEnv } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { SaveLegalDraftDto } from "./legal-draft.dto";

const legalDraftKey = "legal_content_draft";
const publishedLegalKey = "legal_content_published";

export interface TimeRange {
  open: string;
  close: string;
}

export interface OpeningHours {
  timezone: string;
  weekly: Record<string, TimeRange[]>;
}

export interface SiteContent {
  name: string;
  initials: string;
  logoMode: BrandLogoMode;
  logoImageUrl: string;
  brandSquareLogoUrl: string;
  brandHeaderLogoUrl: string;
  logoAlt: string;
  tagline: string;
  heroTitle: string;
  heroText: string;
  heroImage: string;
  featuredProductSlug: string;
  featuredProductName: string;
  menuIntroText: string;
  fontFamily: string;
  instagramUrl: string;
  whatsappPhone: string;
  locationTitle: string;
  locationText: string;
  businessAddress: string;
  businessCity: string;
  businessPostalCode: string;
  googleMapsUrl: string;
  aboutTitle: string;
  aboutText: string;
}

export type BrandLogoMode = "INITIALS" | "ICON" | "LOGO";

export interface PromotionCampaign {
  enabled: boolean;
  badge: string;
  title: string;
  description: string;
  productSlug: string;
  discountId: string;
  imageUrl: string;
  startsOn: string;
  endsOn: string;
  ctaLabel: string;
}

export interface OrdersPause {
  paused: boolean;
  reason: string;
}

export type LoyaltyRewardType = "DISCOUNT_PERCENT" | "FREE_PRODUCT";

export interface LoyaltyProgram {
  enabled: boolean;
  goalOrders: number;
  rewardType: LoyaltyRewardType;
  discountPercent: number;
  freeProductName: string;
  title: string;
  description: string;
}

export type TicketPaperWidth = "58mm" | "80mm";
export type TicketFontSize = "small" | "normal" | "large";

export interface TicketPrintConfig {
  paperWidth: TicketPaperWidth;
  fontSize: TicketFontSize;
  copies: number;
  showCustomer: boolean;
  showDelivery: boolean;
  showItemOptions: boolean;
  showTaxLine: boolean;
  footerText: string;
}

export interface PublicSpecialClosure {
  startsAt: Date;
  endsAt: Date;
  reason: string;
}

export interface ServiceStatus {
  openNow: boolean;
  reason?: string;
  pause: OrdersPause;
  activeClosure?: PublicSpecialClosure;
}

export interface SpecialClosureInput {
  startsAt: string | Date;
  endsAt: string | Date;
  reason: string;
  active?: boolean;
}

const weekdays = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
const promotionTimezone = "Europe/Madrid";
const weekdaySet = new Set<string>(weekdays);
const publicClosureSelect = {
  id: true,
  startsAt: true,
  endsAt: true,
  reason: true,
  active: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SpecialClosureSelect;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async getLegalDraft() {
    const stored = await this.prisma.setting.findUnique({ where: { key: legalDraftKey } });
    return stored?.value ?? {
      revision: 0, legalName: "", taxId: "", fiscalAddress: "", contactEmail: "",
      registryDetails: "", privacy: "", terms: "", legalNotice: "",
    };
  }

  async saveLegalDraft(input: SaveLegalDraftDto) {
    const value = { ...input, revision: input.revision + 1 };
    const result = input.revision === 0
      ? await this.prisma.setting.createMany({
          data: [{ key: legalDraftKey, value }],
          skipDuplicates: true,
        })
      : await this.prisma.setting.updateMany({
          where: { key: legalDraftKey, value: { path: ["revision"], equals: input.revision } },
          data: { value },
        });
    if (result.count !== 1) {
      throw new ConflictException("El borrador ha cambiado. Vuelve a cargarlo antes de guardar.");
    }
    return value;
  }

  async publishLegalDraft(revision: number, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      // Saving the draft and publishing it must agree on exactly the reviewed revision.
      const [row] = await tx.$queryRaw<{ value: SaveLegalDraftDto }[]>`
        SELECT "value" FROM "Setting" WHERE "key" = ${legalDraftKey} FOR UPDATE
      `;
      if (!row || row.value.revision !== revision) {
        throw new ConflictException("Revisa el borrador actual antes de publicar.");
      }

      const existing = await tx.setting.findUnique({ where: { key: publishedLegalKey } });
      if (existing?.value && typeof existing.value === "object" &&
        !Array.isArray(existing.value) && existing.value.revision === revision) {
        return existing.value;
      }

      const draft = row.value;
      const required = {
        "Nombre o razón social": draft.legalName,
        NIF: draft.taxId,
        "Domicilio fiscal": draft.fiscalAddress,
        Privacidad: draft.privacy,
        "Condiciones de venta": draft.terms,
        "Aviso legal": draft.legalNotice,
      };
      const missing = Object.entries(required)
        .filter(([, text]) => !text.trim())
        .map(([label]) => label);
      if (!isEmail(draft.contactEmail.trim())) missing.push("Correo de contacto válido");
      if (missing.length) {
        throw new BadRequestException(`Completa estos campos antes de publicar: ${missing.join(", ")}.`);
      }

      const value = { ...draft, publishedAt: new Date().toISOString() };
      await tx.setting.upsert({
        where: { key: publishedLegalKey },
        create: { key: publishedLegalKey, value },
        update: { value },
      });
      await tx.auditLog.create({
        data: { actorId, action: "settings.legal.publish", entity: "setting",
          entityId: publishedLegalKey, metadata: { revision, approved: true } },
      });
      return value;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async getLegalPublicationStatus() {
    const stored = await this.prisma.setting.findUnique({ where: { key: publishedLegalKey } });
    const value = stored?.value;
    if (!value || typeof value !== "object" || Array.isArray(value)) return { publication: null };
    return { publication: { revision: value.revision, publishedAt: value.publishedAt } };
  }

  async getPublishedLegalContent() {
    const stored = await this.prisma.setting.findUnique({ where: { key: publishedLegalKey } });
    if (!stored) throw new NotFoundException("Todavía no hay información legal publicada.");
    return stored.value;
  }

  async getTaxRate() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "tax_rate" },
    });
    return Number(setting?.value ?? 0.1);
  }

  async setTaxRate(taxRate: number) {
    if (taxRate < 0 || taxRate > 1) {
      throw new BadRequestException("Tax rate must be between 0 and 1.");
    }

    return this.prisma.setting.upsert({
      where: { key: "tax_rate" },
      update: { value: taxRate },
      create: { key: "tax_rate", value: taxRate },
    });
  }

  async getDeliveryFeeCents() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "delivery_fee_cents" },
    });
    return Number(setting?.value ?? 0);
  }

  async setDeliveryFeeCents(deliveryFeeCents: number) {
    if (!Number.isInteger(deliveryFeeCents) || deliveryFeeCents < 0) {
      throw new BadRequestException(
        "Delivery fee must be an integer greater than or equal to 0.",
      );
    }

    return this.prisma.setting.upsert({
      where: { key: "delivery_fee_cents" },
      update: { value: deliveryFeeCents },
      create: { key: "delivery_fee_cents", value: deliveryFeeCents },
    });
  }

  async getOpeningHours() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "opening_hours" },
    });

    return this.normalizeOpeningHours(
      setting?.value ?? this.defaultOpeningHours(),
    );
  }

  async getSiteContent() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "site_content" },
    });

    return this.normalizeSiteContent(setting?.value);
  }

  async getLoyaltyProgram() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "loyalty_program" },
    });

    return this.normalizeLoyaltyProgram(setting?.value);
  }

  async getPromotionCampaign() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "promotion_campaign" },
    });

    return this.normalizePromotionCampaign(setting?.value);
  }

  async getTicketPrintConfig() {
    const setting = await this.prisma.setting.findUnique({
      where: { key: "ticket_print_config" },
    });

    return this.normalizeTicketPrintConfig(setting?.value);
  }

  async getPublicPromotionCampaign(date = new Date()) {
    const promotion = await this.getPromotionCampaign();
    if (!this.isPromotionActiveOnBusinessDate(promotion, date)) {
      return this.defaultPromotionCampaign();
    }

    return promotion;
  }

  async setLoyaltyProgram(value: Partial<LoyaltyProgram>) {
    const current = await this.getLoyaltyProgram();
    const next = this.normalizeLoyaltyProgram({ ...current, ...value });

    return this.prisma.setting
      .upsert({
        where: { key: "loyalty_program" },
        update: { value: next as unknown as Prisma.InputJsonValue },
        create: {
          key: "loyalty_program",
          value: next as unknown as Prisma.InputJsonValue,
        },
      })
      .then(() => next);
  }

  async setPromotionCampaign(value: Partial<PromotionCampaign>) {
    const current = await this.getPromotionCampaign();
    const next = this.normalizePromotionCampaign({ ...current, ...value });

    return this.prisma.setting
      .upsert({
        where: { key: "promotion_campaign" },
        update: { value: next as unknown as Prisma.InputJsonValue },
        create: {
          key: "promotion_campaign",
          value: next as unknown as Prisma.InputJsonValue,
        },
      })
      .then(() => next);
  }

  async setTicketPrintConfig(value: Partial<TicketPrintConfig>) {
    const current = await this.getTicketPrintConfig();
    const next = this.normalizeTicketPrintConfig({ ...current, ...value });

    return this.prisma.setting
      .upsert({
        where: { key: "ticket_print_config" },
        update: { value: next as unknown as Prisma.InputJsonValue },
        create: {
          key: "ticket_print_config",
          value: next as unknown as Prisma.InputJsonValue,
        },
      })
      .then(() => next);
  }

  async setSiteContent(value: Partial<SiteContent>) {
    const current = await this.getSiteContent();
    const next = this.normalizeSiteContent({ ...current, ...value });

    return this.prisma.setting
      .upsert({
        where: { key: "site_content" },
        update: { value: next as unknown as Prisma.InputJsonValue },
        create: {
          key: "site_content",
          value: next as unknown as Prisma.InputJsonValue,
        },
      })
      .then(() => next);
  }

  async setOpeningHours(value: OpeningHours) {
    const normalized = this.normalizeOpeningHours(value);
    return this.prisma.setting.upsert({
      where: { key: "opening_hours" },
      update: { value: normalized as unknown as Prisma.InputJsonValue },
      create: {
        key: "opening_hours",
        value: normalized as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async getOrdersPause(): Promise<OrdersPause> {
    const [pausedSetting, reasonSetting] = await Promise.all([
      this.prisma.setting.findUnique({ where: { key: "orders_paused" } }),
      this.prisma.setting.findUnique({
        where: { key: "orders_pause_reason" },
      }),
    ]);
    const reason = cleanText(
      typeof reasonSetting?.value === "string" ? reasonSetting.value : "",
      "",
    );

    return {
      paused: Boolean(pausedSetting?.value ?? false),
      reason,
    };
  }

  async setOrdersPause(value: OrdersPause) {
    const reason = cleanText(value.reason, "");
    const pause = {
      paused: Boolean(value.paused),
      reason: value.paused ? reason : "",
    };

    await this.prisma.$transaction([
      this.prisma.setting.upsert({
        where: { key: "orders_paused" },
        update: { value: pause.paused },
        create: { key: "orders_paused", value: pause.paused },
      }),
      this.prisma.setting.upsert({
        where: { key: "orders_pause_reason" },
        update: { value: pause.reason },
        create: { key: "orders_pause_reason", value: pause.reason },
      }),
    ]);

    return pause;
  }

  listSpecialClosures() {
    return this.prisma.specialClosure.findMany({
      orderBy: [{ active: "desc" }, { startsAt: "desc" }],
      take: 80,
      select: publicClosureSelect,
    });
  }

  createSpecialClosure(value: SpecialClosureInput, actorId?: string) {
    const closure = this.normalizeSpecialClosure(value);
    return this.prisma.specialClosure.create({
      data: {
        ...closure,
        active: value.active ?? true,
        createdById: actorId,
      },
      select: publicClosureSelect,
    });
  }

  async updateSpecialClosure(id: string, value: Partial<SpecialClosureInput>) {
    const current = await this.prisma.specialClosure.findUnique({
      where: { id },
      select: publicClosureSelect,
    });

    if (!current) {
      throw new BadRequestException("Special closure not found.");
    }

    const closure = this.normalizeSpecialClosure({
      startsAt: value.startsAt ?? current.startsAt,
      endsAt: value.endsAt ?? current.endsAt,
      reason: value.reason ?? current.reason,
      active: value.active ?? current.active,
    });

    return this.prisma.specialClosure.update({
      where: { id },
      data: {
        ...closure,
        active: value.active ?? current.active,
      },
      select: publicClosureSelect,
    });
  }

  async deactivateSpecialClosure(id: string) {
    const current = await this.prisma.specialClosure.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!current) {
      throw new BadRequestException("Special closure not found.");
    }

    return this.prisma.specialClosure.update({
      where: { id },
      data: { active: false },
      select: publicClosureSelect,
    });
  }

  async getServiceStatus(date = new Date()): Promise<ServiceStatus> {
    const [weeklyOpen, pause, activeClosure] = await Promise.all([
      this.isOpenByWeeklyHours(date),
      this.getOrdersPause(),
      this.activeSpecialClosure(date),
    ]);

    if (pause.paused) {
      return {
        openNow: false,
        reason: pause.reason || "Pedidos pausados temporalmente.",
        pause,
      };
    }

    if (activeClosure) {
      return {
        openNow: false,
        reason: activeClosure.reason,
        pause,
        activeClosure: {
          startsAt: activeClosure.startsAt,
          endsAt: activeClosure.endsAt,
          reason: activeClosure.reason,
        },
      };
    }

    if (!weeklyOpen) {
      return {
        openNow: false,
        reason: "Fuera de horario de pedidos.",
        pause,
      };
    }

    return {
      openNow: true,
      pause,
    };
  }

  async isOpenNow(date = new Date()) {
    return (await this.getServiceStatus(date)).openNow;
  }

  private async isOpenByWeeklyHours(date = new Date()) {
    const openingHours = await this.getOpeningHours();
    const timezone =
      openingHours.timezone ||
      this.configService.get("APP_TIMEZONE", { infer: true });
    const weekday = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      timeZone: timezone,
    })
      .format(date)
      .toLowerCase();
    const previousWeekday = this.previousWeekday(weekday);
    const currentMinutes = this.minutesInTimezone(date, timezone);
    const ranges = openingHours.weekly[weekday] ?? [];
    const previousRanges = openingHours.weekly[previousWeekday] ?? [];

    return (
      ranges.some((range) =>
        this.isInsideRangeOnOpeningDay(currentMinutes, range),
      ) ||
      previousRanges.some((range) =>
        this.isInsideOvernightCarryover(currentMinutes, range),
      )
    );
  }

  private activeSpecialClosure(date: Date) {
    return this.prisma.specialClosure.findFirst({
      where: {
        active: true,
        startsAt: { lte: date },
        endsAt: { gt: date },
      },
      orderBy: { startsAt: "asc" },
      select: publicClosureSelect,
    });
  }

  private defaultOpeningHours(): OpeningHours {
    const timezone = this.configService.get("APP_TIMEZONE", { infer: true });
    return {
      timezone,
      weekly: {
        monday: [{ open: "12:00", close: "23:00" }],
        tuesday: [{ open: "12:00", close: "23:00" }],
        wednesday: [{ open: "12:00", close: "23:00" }],
        thursday: [{ open: "12:00", close: "23:00" }],
        friday: [{ open: "12:00", close: "23:30" }],
        saturday: [{ open: "12:00", close: "23:30" }],
        sunday: [{ open: "12:00", close: "23:00" }],
      },
    };
  }

  private normalizeOpeningHours(value: unknown): OpeningHours {
    const defaults = this.defaultOpeningHours();
    const source = isRecord(value) ? value : defaults;
    const timezone = cleanText(source.timezone, defaults.timezone);
    this.assertValidTimezone(timezone);

    const weeklySource = isRecord(source.weekly)
      ? source.weekly
      : defaults.weekly;
    for (const day of Object.keys(weeklySource)) {
      if (!weekdaySet.has(day)) {
        throw new BadRequestException(`Invalid weekday: ${day}`);
      }
    }

    return {
      timezone,
      weekly: weekdays.reduce<Record<string, TimeRange[]>>((acc, day) => {
        const ranges = weeklySource[day];
        if (ranges === undefined) {
          acc[day] = [];
          return acc;
        }

        if (!Array.isArray(ranges)) {
          throw new BadRequestException(
            `Opening ranges for ${day} must be an array.`,
          );
        }

        acc[day] = ranges.map((range) => this.normalizeTimeRange(day, range));
        return acc;
      }, {}),
    };
  }

  private normalizeTimeRange(day: string, value: unknown): TimeRange {
    if (!isRecord(value)) {
      throw new BadRequestException(`Opening range for ${day} is invalid.`);
    }

    const open = cleanText(value.open, "");
    const close = cleanText(value.close, "");
    this.parseTime(open);
    this.parseTime(close);

    return { open, close };
  }

  private assertValidTimezone(timezone: string) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(
        new Date(),
      );
    } catch {
      throw new BadRequestException(`Invalid timezone: ${timezone}`);
    }
  }

  private defaultSiteContent(): SiteContent {
    return {
      name: "Mordida Tasty",
      initials: "MT",
      logoMode: "INITIALS",
      logoImageUrl: "",
      brandSquareLogoUrl: "",
      brandHeaderLogoUrl: "",
      logoAlt: "Mordida Tasty",
      tagline: "Smash burgers, entrantes y limonadas listas para hoy.",
      heroTitle: "Smash burgers hechas para pedir otra mordida.",
      heroText:
        "Carne marcada al momento, pan brioche tostado y salsas de la casa. Pide online para recoger o recibir en casa.",
      heroImage: "/images/menu/mordida-smash.png",
      featuredProductSlug: "mordida-smash",
      featuredProductName: "Mordida Smash",
      menuIntroText:
        "Smash jugosa, pollo crujiente y entrantes calientes para pedir sin pensarlo.",
      fontFamily:
        'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
      instagramUrl: "",
      whatsappPhone: "",
      locationTitle: "Ven a por tu mordida",
      locationText:
        "Recoge tu pedido caliente o abre la ruta en el movil cuando vengas de camino.",
      businessAddress: "",
      businessCity: "",
      businessPostalCode: "",
      googleMapsUrl: "",
      aboutTitle: "Nosotros",
      aboutText: "",
    };
  }

  private defaultLoyaltyProgram(): LoyaltyProgram {
    return {
      enabled: true,
      goalOrders: 5,
      rewardType: "DISCOUNT_PERCENT",
      discountPercent: 10,
      freeProductName: "Mordida Smash",
      title: "Mordida Club",
      description:
        "Completa pedidos entregados y desbloquea una recompensa para tu proxima visita.",
    };
  }

  private defaultPromotionCampaign(): PromotionCampaign {
    return {
      enabled: false,
      badge: "",
      title: "",
      description: "",
      productSlug: "",
      discountId: "",
      imageUrl: "",
      startsOn: "",
      endsOn: "",
      ctaLabel: "Pedir ahora",
    };
  }

  private defaultTicketPrintConfig(): TicketPrintConfig {
    return {
      paperWidth: "80mm",
      fontSize: "normal",
      copies: 1,
      showCustomer: true,
      showDelivery: true,
      showItemOptions: true,
      showTaxLine: true,
      footerText:
        "Conserva este ticket para cualquier consulta sobre tu pedido.",
    };
  }

  private normalizeLoyaltyProgram(value: unknown): LoyaltyProgram {
    const defaults = this.defaultLoyaltyProgram();
    const source = isRecord(value) ? value : {};
    const goalOrders = Number(source.goalOrders ?? defaults.goalOrders);
    const discountPercent = Number(
      source.discountPercent ?? defaults.discountPercent,
    );
    const rewardType = cleanText(
      source.rewardType,
      defaults.rewardType,
    ) as LoyaltyRewardType;

    if (!Number.isInteger(goalOrders) || goalOrders < 2 || goalOrders > 20) {
      throw new BadRequestException(
        "La meta de fidelidad debe estar entre 2 y 20 pedidos.",
      );
    }

    if (
      rewardType !== "DISCOUNT_PERCENT" &&
      rewardType !== "FREE_PRODUCT"
    ) {
      throw new BadRequestException("Tipo de recompensa no valido.");
    }

    if (
      !Number.isInteger(discountPercent) ||
      discountPercent < 1 ||
      discountPercent > 100
    ) {
      throw new BadRequestException(
        "El descuento de fidelidad debe estar entre 1 y 100.",
      );
    }

    return {
      enabled:
        typeof source.enabled === "boolean" ? source.enabled : defaults.enabled,
      goalOrders,
      rewardType,
      discountPercent,
      freeProductName: cleanText(
        source.freeProductName,
        defaults.freeProductName,
      ).slice(0, 80),
      title: cleanText(source.title, defaults.title).slice(0, 60),
      description: cleanText(source.description, defaults.description).slice(
        0,
        180,
      ),
    };
  }

  private normalizePromotionCampaign(value: unknown): PromotionCampaign {
    const defaults = this.defaultPromotionCampaign();
    const source = isRecord(value) ? value : {};
    const startsOn = cleanText(source.startsOn, "");
    const endsOn = cleanText(source.endsOn, "");
    const promotion = {
      enabled:
        typeof source.enabled === "boolean" ? source.enabled : defaults.enabled,
      badge: cleanText(source.badge, "").slice(0, 40),
      title: cleanText(source.title, "").slice(0, 90),
      description: cleanText(source.description, "").slice(0, 260),
      productSlug: cleanText(source.productSlug, "").slice(0, 130),
      discountId: cleanText(source.discountId, "").slice(0, 80),
      imageUrl: cleanText(source.imageUrl, "")
        ? this.normalizeImagePath(source.imageUrl, "")
        : "",
      startsOn: startsOn ? parseDateOnly(startsOn, "startsOn") : "",
      endsOn: endsOn ? parseDateOnly(endsOn, "endsOn") : "",
      ctaLabel: cleanText(source.ctaLabel, defaults.ctaLabel).slice(0, 40),
    };

    if (promotion.startsOn && promotion.endsOn) {
      assertDateRange(promotion.startsOn, promotion.endsOn);
    }

    if (promotion.enabled) {
      const ready =
        promotion.badge &&
        promotion.title &&
        promotion.description &&
        promotion.productSlug &&
        promotion.startsOn &&
        promotion.endsOn &&
        promotion.ctaLabel;

      if (!ready) {
        throw new BadRequestException(
          "La promocion activa necesita producto, titulo, texto, etiqueta y fechas.",
        );
      }
    }

    return promotion;
  }

  private normalizeTicketPrintConfig(value: unknown): TicketPrintConfig {
    const defaults = this.defaultTicketPrintConfig();
    const source = isRecord(value) ? value : {};
    const paperWidth = cleanText(source.paperWidth, defaults.paperWidth);
    const fontSize = cleanText(source.fontSize, defaults.fontSize);
    const copies = Number(source.copies ?? defaults.copies);

    if (paperWidth !== "58mm" && paperWidth !== "80mm") {
      throw new BadRequestException("Ancho de ticket no valido.");
    }

    if (fontSize !== "small" && fontSize !== "normal" && fontSize !== "large") {
      throw new BadRequestException("Tamano de letra no valido.");
    }

    if (!Number.isInteger(copies) || copies < 1 || copies > 3) {
      throw new BadRequestException("Las copias deben estar entre 1 y 3.");
    }

    return {
      paperWidth,
      fontSize,
      copies,
      showCustomer:
        typeof source.showCustomer === "boolean"
          ? source.showCustomer
          : defaults.showCustomer,
      showDelivery:
        typeof source.showDelivery === "boolean"
          ? source.showDelivery
          : defaults.showDelivery,
      showItemOptions:
        typeof source.showItemOptions === "boolean"
          ? source.showItemOptions
          : defaults.showItemOptions,
      showTaxLine:
        typeof source.showTaxLine === "boolean"
          ? source.showTaxLine
          : defaults.showTaxLine,
      footerText: cleanText(source.footerText, defaults.footerText).slice(
        0,
        180,
      ),
    };
  }

  private isPromotionActiveOnBusinessDate(
    promotion: PromotionCampaign,
    date: Date,
  ) {
    if (!promotion.enabled || !promotion.startsOn || !promotion.endsOn) {
      return false;
    }

    const today = dateOnlyInTimezone(date, promotionTimezone);
    return promotion.startsOn <= today && today <= promotion.endsOn;
  }

  private normalizeSiteContent(value: unknown): SiteContent {
    const defaults = this.defaultSiteContent();
    const source = isRecord(value) ? value : {};
    const name = cleanText(source.name, defaults.name);
    const logoMode = cleanText(
      source.logoMode,
      defaults.logoMode,
    ) as BrandLogoMode;
    const legacyLogoUrl = cleanText(source.logoImageUrl, "")
      ? this.normalizeImagePath(source.logoImageUrl, "")
      : "";
    const content = {
      name,
      initials: cleanText(source.initials, defaults.initials).slice(0, 8),
      logoMode,
      logoImageUrl: legacyLogoUrl,
      brandSquareLogoUrl: cleanText(source.brandSquareLogoUrl, "")
        ? this.normalizeImagePath(source.brandSquareLogoUrl, "")
        : logoMode === "ICON"
          ? legacyLogoUrl
          : "",
      brandHeaderLogoUrl: cleanText(source.brandHeaderLogoUrl, "")
        ? this.normalizeImagePath(source.brandHeaderLogoUrl, "")
        : logoMode === "LOGO"
          ? legacyLogoUrl
          : "",
      logoAlt: cleanText(source.logoAlt, name).slice(0, 80),
      tagline: cleanText(source.tagline, defaults.tagline),
      heroTitle: cleanText(source.heroTitle, defaults.heroTitle),
      heroText: cleanText(source.heroText, defaults.heroText),
      heroImage: this.normalizeImagePath(source.heroImage, defaults.heroImage),
      featuredProductSlug: cleanText(
        source.featuredProductSlug,
        defaults.featuredProductSlug,
      ),
      featuredProductName: cleanText(
        source.featuredProductName,
        defaults.featuredProductName,
      ),
      menuIntroText: cleanText(source.menuIntroText, defaults.menuIntroText),
      fontFamily: cleanText(source.fontFamily, defaults.fontFamily),
      instagramUrl: this.normalizeInstagramUrl(source.instagramUrl),
      whatsappPhone: this.normalizeWhatsAppPhone(source.whatsappPhone),
      locationTitle: cleanText(
        source.locationTitle,
        defaults.locationTitle,
      ).slice(0, 90),
      locationText: cleanText(source.locationText, defaults.locationText).slice(
        0,
        260,
      ),
      businessAddress: cleanText(
        source.businessAddress,
        defaults.businessAddress,
      ).slice(0, 180),
      businessCity: cleanText(source.businessCity, defaults.businessCity).slice(
        0,
        80,
      ),
      businessPostalCode: cleanText(
        source.businessPostalCode,
        defaults.businessPostalCode,
      ).slice(0, 20),
      googleMapsUrl: this.normalizeGoogleMapsUrl(source.googleMapsUrl),
      aboutTitle: cleanText(source.aboutTitle, defaults.aboutTitle).slice(
        0,
        90,
      ),
      aboutText: cleanText(source.aboutText, defaults.aboutText).slice(0, 700),
    };

    if (
      content.logoMode !== "INITIALS" &&
      content.logoMode !== "ICON" &&
      content.logoMode !== "LOGO"
    ) {
      throw new BadRequestException("Tipo de logo no valido.");
    }

    if (!/^[\w\s"',.-]+$/.test(content.fontFamily)) {
      throw new BadRequestException(
        "Font family contains unsupported characters.",
      );
    }

    return content;
  }

  private normalizeGoogleMapsUrl(value: unknown) {
    const input = cleanText(value, "");
    if (!input) {
      return "";
    }

    try {
      const parsed = new URL(input);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      const isGoogleMapsHost =
        host === "maps.app.goo.gl" ||
        host === "goo.gl" ||
        host.startsWith("maps.google.") ||
        host.startsWith("google.") ||
        host.endsWith(".google.com");

      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        isGoogleMapsHost
      ) {
        return parsed.toString();
      }
    } catch {
      throw new BadRequestException(
        "Google Maps debe ser un enlace valido de Google Maps.",
      );
    }

    throw new BadRequestException(
      "Google Maps debe ser un enlace valido de Google Maps.",
    );
  }

  private normalizeInstagramUrl(value: unknown) {
    const input = cleanText(value, "");
    if (!input) {
      return "";
    }

    const handle = input.replace(/^@/, "");
    if (/^[a-zA-Z0-9._]{1,30}$/.test(handle)) {
      return `https://www.instagram.com/${handle}`;
    }

    try {
      const parsed = new URL(input);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        host === "instagram.com"
      ) {
        return parsed.toString();
      }
    } catch {
      throw new BadRequestException(
        "Instagram debe ser un enlace http(s) o un usuario valido.",
      );
    }

    throw new BadRequestException(
      "Instagram debe ser un enlace http(s) o un usuario valido.",
    );
  }

  private normalizeWhatsAppPhone(value: unknown) {
    const input = cleanText(value, "");
    if (!input) {
      return "";
    }

    let phoneSource = input;
    try {
      const parsed = new URL(input);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

      if (host === "wa.me") {
        phoneSource = parsed.pathname;
      } else if (host.endsWith("whatsapp.com")) {
        phoneSource = parsed.searchParams.get("phone") ?? "";
      } else {
        throw new BadRequestException(
          "WhatsApp debe ser un numero con prefijo internacional o un enlace de WhatsApp valido.",
        );
      }
    } catch (error) {
      if (input.startsWith("http://") || input.startsWith("https://")) {
        if (error instanceof BadRequestException) {
          throw error;
        }
        throw new BadRequestException(
          "WhatsApp debe ser un numero con prefijo internacional o un enlace de WhatsApp valido.",
        );
      }
    }

    const digits = phoneSource.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) {
      throw new BadRequestException(
        "WhatsApp debe incluir prefijo internacional, por ejemplo +34600111222.",
      );
    }

    return `+${digits}`;
  }

  private normalizeImagePath(value: unknown, fallback: string) {
    return normalizeRequiredImageUrl(
      value,
      fallback,
      this.configService.get("API_PUBLIC_URL", { infer: true }),
    );
  }

  private normalizeSpecialClosure(value: SpecialClosureInput) {
    const startsAt = normalizeDate(value.startsAt, "startsAt");
    const endsAt = normalizeDate(value.endsAt, "endsAt");
    const reason = cleanText(value.reason, "");

    if (endsAt <= startsAt) {
      throw new BadRequestException(
        "La fecha final del cierre debe ser posterior a la inicial.",
      );
    }

    if (!reason) {
      throw new BadRequestException("El motivo del cierre es obligatorio.");
    }

    return {
      startsAt,
      endsAt,
      reason,
    };
  }

  private minutesInTimezone(date: Date, timezone: string) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: timezone,
    }).formatToParts(date);

    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
    const minute = Number(
      parts.find((part) => part.type === "minute")?.value ?? 0,
    );
    return hour * 60 + minute;
  }

  private previousWeekday(day: string) {
    const index = weekdays.findIndex((weekday) => weekday === day);
    if (index === -1) {
      throw new BadRequestException(`Invalid weekday: ${day}`);
    }

    return weekdays[(index + weekdays.length - 1) % weekdays.length];
  }

  private isInsideRangeOnOpeningDay(currentMinutes: number, range: TimeRange) {
    const open = this.parseTime(range.open);
    const close = this.parseTime(range.close);

    if (open <= close) {
      return currentMinutes >= open && currentMinutes <= close;
    }

    return currentMinutes >= open;
  }

  private isInsideOvernightCarryover(currentMinutes: number, range: TimeRange) {
    const open = this.parseTime(range.open);
    const close = this.parseTime(range.close);

    return open > close && currentMinutes <= close;
  }

  private parseTime(value: string) {
    if (!/^\d{2}:\d{2}$/.test(value)) {
      throw new BadRequestException(`Invalid time value: ${value}`);
    }

    const [hour, minute] = value.split(":").map(Number);
    if (
      Number.isNaN(hour) ||
      Number.isNaN(minute) ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59
    ) {
      throw new BadRequestException(`Invalid time value: ${value}`);
    }
    return hour * 60 + minute;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, fallback: string) {
  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed || fallback;
}

function normalizeDate(value: string | Date, field: string) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Invalid date value: ${field}`);
  }

  return date;
}

function parseDateOnly(value: string, field: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(`${field} must use YYYY-MM-DD.`);
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!valid) {
    throw new BadRequestException(`${field} must be a valid date.`);
  }

  return value;
}

function assertDateRange(startsOn: string, endsOn: string) {
  if (endsOn < startsOn) {
    throw new BadRequestException(
      "La fecha final de la promocion debe ser igual o posterior a la inicial.",
    );
  }
}

function dateOnlyInTimezone(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: timezone,
  }).formatToParts(date);
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";

  return `${year}-${month}-${day}`;
}
