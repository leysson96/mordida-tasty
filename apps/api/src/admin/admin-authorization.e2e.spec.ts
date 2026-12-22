import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import {
  AuthSessionScope,
  CashTrustIncidentReason,
  DeliveryMethod,
  OrderStatus,
  Role,
} from "@prisma/client";
import { AuditService } from "../audit/audit.service";
import { AdminTwoFactorGuard } from "../common/guards/admin-two-factor.guard";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { RolesGuard } from "../common/guards/roles.guard";
import { OrdersService } from "../orders/orders.service";
import { PaymentsService } from "../payments/payments.service";
import { PrismaService } from "../prisma/prisma.service";
import { ProductsService } from "../products/products.service";
import { PromotionsService } from "../promotions/promotions.service";
import { DeliveryZonesService } from "../settings/delivery-zones.service";
import { SettingsService } from "../settings/settings.service";
import { UploadsService } from "../uploads/uploads.service";
import { AdminController } from "./admin.controller";
import { AdminStaffController } from "./admin-staff.controller";
import { StaffService } from "./staff.service";

const request = require("supertest");

describe("Admin authorization E2E", () => {
  let app: INestApplication;

  const usersByToken = new Map([
    [
      "client-token",
      {
        id: "client-1",
        email: "cliente@mordidatasty.es",
        role: Role.CLIENTE,
        active: true,
        twoFactorEnabled: false,
      },
    ],
    [
      "kitchen-token",
      {
        id: "kitchen-1",
        email: "cocina@mordidatasty.es",
        role: Role.KITCHEN,
        active: true,
        twoFactorEnabled: true,
      },
    ],
    [
      "admin-token",
      {
        id: "admin-1",
        email: "admin@mordidatasty.es",
        role: Role.ADMIN,
        active: true,
        twoFactorEnabled: true,
      },
    ],
    [
      "admin-without-2fa-token",
      {
        id: "admin-no-2fa",
        email: "admin-sin-2fa@mordidatasty.es",
        role: Role.ADMIN,
        active: true,
        twoFactorEnabled: false,
      },
    ],
  ]);

  const jwtService = {
    verifyAsync: jest.fn(),
  };

  const prismaService = {
    user: {
      findUnique: jest.fn(),
    },
    authSession: {
      findUnique: jest.fn(),
    },
  };

  const ordersService = {
    dashboardToday: jest.fn(),
    salesReport: jest.fn(),
    listAdminOrders: jest.fn(),
    listKitchenOrders: jest.fn(),
    transitionOrder: jest.fn(),
  };

  const paymentsService = {
    removeOrderItemWithRefund: jest.fn(),
    cancelPaidOrderWithRefund: jest.fn(),
    cancelPendingCashOrderForIncident: jest.fn(),
  };

  const productsService = {
    listAdminProducts: jest.fn(),
    createProduct: jest.fn(),
    updateProduct: jest.fn(),
    toggleAvailability: jest.fn(),
    createOptionGroup: jest.fn(),
    updateOptionGroup: jest.fn(),
    deactivateOptionGroup: jest.fn(),
    createOptionChoice: jest.fn(),
    updateOptionChoice: jest.fn(),
    deactivateOptionChoice: jest.fn(),
    listAdminCategories: jest.fn(),
    createCategory: jest.fn(),
    updateCategory: jest.fn(),
    deactivateCategory: jest.fn(),
  };

  const promotionsService = {
    listAdminDiscounts: jest.fn(),
    createAdminDiscount: jest.fn(),
    updateAdminDiscount: jest.fn(),
    deactivateAdminDiscount: jest.fn(),
  };

  const settingsService = {
    getLegalDraft: jest.fn(),
    saveLegalDraft: jest.fn(),
    publishLegalDraft: jest.fn(),
    getTaxRate: jest.fn(),
    getOpeningHours: jest.fn(),
    getDeliveryFeeCents: jest.fn(),
    getServiceStatus: jest.fn(),
    getSiteContent: jest.fn(),
    getPromotionCampaign: jest.fn(),
    getLoyaltyProgram: jest.fn(),
    getOrdersPause: jest.fn(),
    listSpecialClosures: jest.fn(),
    setTaxRate: jest.fn(),
    setDeliveryFeeCents: jest.fn(),
    setOpeningHours: jest.fn(),
    setOrdersPause: jest.fn(),
    setLoyaltyProgram: jest.fn(),
    setPromotionCampaign: jest.fn(),
    listAdminZones: jest.fn(),
    listSpecialClosuresAdmin: jest.fn(),
    createSpecialClosure: jest.fn(),
    updateSpecialClosure: jest.fn(),
    deactivateSpecialClosure: jest.fn(),
    setSiteContent: jest.fn(),
  };

  const deliveryZonesService = {
    listAdminZones: jest.fn(),
    createZone: jest.fn(),
    updateZone: jest.fn(),
    deactivateZone: jest.fn(),
  };

  const uploadsService = {
    saveImage: jest.fn(),
  };

  const auditService = {
    log: jest.fn(),
  };

  const staffService = {
    listStaff: jest.fn(),
    createStaff: jest.fn(),
    updateStaff: jest.fn(),
    setStaffActive: jest.fn(),
    resetTwoFactor: jest.fn(),
    requestPasswordReset: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    jwtService.verifyAsync.mockImplementation(async (token: string) => {
      const user = usersByToken.get(token);
      if (!user) {
        throw new Error("Invalid token");
      }

      return {
        sub: user.id,
        email: user.email,
        role: user.role,
        sid: `session-${user.id}`,
      };
    });

    prismaService.authSession.findUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) => {
        const matching = [...usersByToken.entries()].find(
          ([, user]) => `session-${user.id}` === where.id,
        );
        if (!matching) {
          return null;
        }

        const user = matching[1];
        return {
          id: `session-${user.id}`,
          userId: user.id,
          scope:
            user.role === Role.CLIENTE
              ? AuthSessionScope.CUSTOMER
              : AuthSessionScope.STAFF,
          expiresAt: new Date(Date.now() + 60_000),
          absoluteExpiresAt: new Date(Date.now() + 120_000),
          revokedAt: null,
          user,
        };
      },
    );
    prismaService.user.findUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        [...usersByToken.values()].find((user) => user.id === where.id) ??
        null,
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [AdminController, AdminStaffController],
      providers: [
        JwtAuthGuard,
        AdminTwoFactorGuard,
        RolesGuard,
        { provide: JwtService, useValue: jwtService },
        { provide: PrismaService, useValue: prismaService },
        { provide: OrdersService, useValue: ordersService },
        { provide: PaymentsService, useValue: paymentsService },
        { provide: ProductsService, useValue: productsService },
        { provide: PromotionsService, useValue: promotionsService },
        { provide: SettingsService, useValue: settingsService },
        { provide: DeliveryZonesService, useValue: deliveryZonesService },
        { provide: UploadsService, useValue: uploadsService },
        { provide: AuditService, useValue: auditService },
        { provide: StaffService, useValue: staffService },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  function bearer(token: string) {
    return `Bearer ${token}`;
  }

  it("restricts both legal draft routes to administrators with 2FA", async () => {
    const path = "/admin/settings/legal-draft";
    for (const method of ["get", "put"] as const) {
      await request(app.getHttpServer())[method](path).expect(401);
      for (const token of ["client-token", "kitchen-token", "admin-without-2fa-token"]) {
        await request(app.getHttpServer())[method](path).set("Authorization", bearer(token)).expect(403);
      }
    }
    expect(settingsService.getLegalDraft).not.toHaveBeenCalled();
    expect(settingsService.saveLegalDraft).not.toHaveBeenCalled();
  });

  it("publishes only the reviewed revision with explicit administrator approval", async () => {
    const path = "/admin/settings/legal-publication";
    const body = { revision: 1, approved: true };
    const put = () => request(app.getHttpServer()).put(path);
    await put().send(body).expect(401);
    for (const token of ["client-token", "kitchen-token", "admin-without-2fa-token"]) {
      await put().set("Authorization", bearer(token)).send(body).expect(403);
    }
    const auth = bearer("admin-token");
    for (const invalid of [{ revision: 1 }, { revision: 0, approved: true }, { revision: 1, approved: false }]) {
      await put().set("Authorization", auth).send(invalid).expect(400);
    }
    expect(settingsService.publishLegalDraft).not.toHaveBeenCalled();
    await put().set("Authorization", auth).send(body).expect(200);
    expect(settingsService.publishLegalDraft).toHaveBeenCalledWith(1, "admin-1");
  });

  it("allows incomplete draft text but requires the full typed snapshot and revision", async () => {
    const path = "/admin/settings/legal-draft";
    const auth = bearer("admin-token");
    const draft = { revision: 0, legalName: "Prueba", taxId: "", fiscalAddress: "",
      contactEmail: "", registryDetails: "", privacy: "", terms: "", legalNotice: "" };
    settingsService.getLegalDraft.mockResolvedValue(draft);
    await request(app.getHttpServer()).get(path).set("Authorization", auth).expect(200, draft);
    await request(app.getHttpServer()).put(path).set("Authorization", auth).send({ revision: 0 }).expect(400);
    await request(app.getHttpServer()).put(path).set("Authorization", auth).send({ ...draft, revision: -1 }).expect(400);
    expect(settingsService.saveLegalDraft).not.toHaveBeenCalled();
    settingsService.saveLegalDraft.mockResolvedValue({ ...draft, revision: 1 });
    await request(app.getHttpServer()).put(path).set("Authorization", auth).send(draft).expect(200, { ...draft, revision: 1 });
  });

  it("returns 401 when an admin route is called without a session", async () => {
    await request(app.getHttpServer()).get("/admin/products").expect(401);

    expect(productsService.listAdminProducts).not.toHaveBeenCalled();
  });

  it("blocks client tokens from admin routes", async () => {
    await request(app.getHttpServer())
      .get("/admin/products")
      .set("Authorization", bearer("client-token"))
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/settings/orders-pause")
      .set("Authorization", bearer("client-token"))
      .send({ paused: true, reason: "Prueba" })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/settings/loyalty")
      .set("Authorization", bearer("client-token"))
      .send({ enabled: false })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/settings/promotion")
      .set("Authorization", bearer("client-token"))
      .send({ enabled: false })
      .expect(403);

    await request(app.getHttpServer())
      .post("/admin/discounts")
      .set("Authorization", bearer("client-token"))
      .send({ name: "No autorizado" })
      .expect(403);

    expect(productsService.listAdminProducts).not.toHaveBeenCalled();
    expect(settingsService.setOrdersPause).not.toHaveBeenCalled();
    expect(settingsService.setLoyaltyProgram).not.toHaveBeenCalled();
    expect(settingsService.setPromotionCampaign).not.toHaveBeenCalled();
    expect(promotionsService.createAdminDiscount).not.toHaveBeenCalled();
  });

  it("blocks kitchen tokens from admin-only management routes", async () => {
    await request(app.getHttpServer())
      .post("/admin/products")
      .set("Authorization", bearer("kitchen-token"))
      .send({
        categoryId: "category-1",
        name: "Producto privado",
        description: "No debe crearse desde cocina.",
        priceCents: 1000,
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/settings/delivery-fee")
      .set("Authorization", bearer("kitchen-token"))
      .send({ deliveryFeeCents: 350 })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/settings/loyalty")
      .set("Authorization", bearer("kitchen-token"))
      .send({ enabled: true, goalOrders: 5 })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/settings/promotion")
      .set("Authorization", bearer("kitchen-token"))
      .send({ enabled: true, title: "No autorizado" })
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/discounts/discount-1")
      .set("Authorization", bearer("kitchen-token"))
      .send({ active: true })
      .expect(403);

    await request(app.getHttpServer())
      .delete("/admin/discounts/discount-1")
      .set("Authorization", bearer("kitchen-token"))
      .expect(403);

    await request(app.getHttpServer())
      .patch("/admin/orders/order-1/cash-incident-cancel")
      .set("Authorization", bearer("kitchen-token"))
      .send({ reason: CashTrustIncidentReason.NO_PICKUP })
      .expect(403);

    await request(app.getHttpServer())
      .post("/admin/users")
      .set("Authorization", bearer("kitchen-token"))
      .send({
        name: "Nuevo staff",
        email: "staff@mordidatasty.es",
        password: "TempPassword123!",
        role: Role.KITCHEN,
      })
      .expect(403);

    expect(productsService.createProduct).not.toHaveBeenCalled();
    expect(settingsService.setDeliveryFeeCents).not.toHaveBeenCalled();
    expect(settingsService.setLoyaltyProgram).not.toHaveBeenCalled();
    expect(settingsService.setPromotionCampaign).not.toHaveBeenCalled();
    expect(promotionsService.updateAdminDiscount).not.toHaveBeenCalled();
    expect(promotionsService.deactivateAdminDiscount).not.toHaveBeenCalled();
    expect(
      paymentsService.cancelPendingCashOrderForIncident,
    ).not.toHaveBeenCalled();
    expect(staffService.createStaff).not.toHaveBeenCalled();
  });

  it("allows kitchen tokens only for kitchen-safe order status changes", async () => {
    ordersService.transitionOrder.mockResolvedValue({
      id: "order-1",
      deliveryMethod: DeliveryMethod.PICKUP,
      status: OrderStatus.READY,
    });

    await request(app.getHttpServer())
      .patch("/admin/orders/order-1/status")
      .set("Authorization", bearer("kitchen-token"))
      .send({ status: OrderStatus.READY, note: "Listo para entregar" })
      .expect(200);

    await request(app.getHttpServer())
      .patch("/admin/orders/order-1/status")
      .set("Authorization", bearer("kitchen-token"))
      .send({ status: OrderStatus.CANCELLED, note: "No autorizado" })
      .expect(403);

    expect(ordersService.transitionOrder).toHaveBeenCalledTimes(1);
    expect(ordersService.transitionOrder).toHaveBeenCalledWith(
      "order-1",
      OrderStatus.READY,
      "kitchen-1",
      "Listo para entregar",
    );
  });

  it("blocks admin tokens until 2FA is enabled", async () => {
    await request(app.getHttpServer())
      .get("/admin/products")
      .set("Authorization", bearer("admin-without-2fa-token"))
      .expect(403);

    expect(productsService.listAdminProducts).not.toHaveBeenCalled();
  });

  it("allows fully authorized admin tokens on admin routes", async () => {
    productsService.listAdminProducts.mockResolvedValue([]);
    promotionsService.listAdminDiscounts.mockResolvedValue([]);

    await request(app.getHttpServer())
      .get("/admin/products")
      .set("Authorization", bearer("admin-token"))
      .expect(200, []);

    expect(productsService.listAdminProducts).toHaveBeenCalledTimes(1);

    await request(app.getHttpServer())
      .get("/admin/discounts")
      .set("Authorization", bearer("admin-token"))
      .expect(200, []);

    expect(promotionsService.listAdminDiscounts).toHaveBeenCalledTimes(1);
  });
});
