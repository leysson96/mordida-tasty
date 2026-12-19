// Run via verify-postgres-native.mjs --service-pause after building the API.
const assert = require("node:assert/strict");
const { realpathSync } = require("node:fs");
const { join } = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { SettingsService } = require("../apps/api/dist/src/settings/settings.service");
const { OrdersService } = require("../apps/api/dist/src/orders/orders.service");
const { PaymentsService } = require("../apps/api/dist/src/payments/payments.service");
const { PromotionsService } = require("../apps/api/dist/src/promotions/promotions.service");

assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
const db = new PrismaClient();
async function verify() {
  const [cluster] = await db.$queryRaw`SELECT current_setting('data_directory') AS path`;
  assert.equal(realpathSync(cluster.path), realpathSync(join(process.cwd(), "data")));
  assert.equal(await db.order.count(), 0);
  const config = { get: key => key === "APP_TIMEZONE" ? "Europe/Madrid" : undefined };
  const settings = new SettingsService(db, config);
  const orders = new OrdersService(db, settings, undefined, undefined, config, new PromotionsService(db, config));
  const payments = new PaymentsService(db, orders, undefined, config, settings);
  const hours = await settings.getOpeningHours();
  for (const day of Object.keys(hours.weekly)) hours.weekly[day] = [{ open: "00:00", close: "23:59" }];
  await settings.setOpeningHours(hours);
  const product = await db.product.create({ data: {
    name: "Prueba", slug: "prueba", description: "Prueba", priceCents: 500,
    category: { create: { name: "Carta", slug: "carta" } },
  } });
  const dto = {
    deliveryMethod: "PICKUP", customerName: "Prueba local", customerEmail: "local@example.test",
    customerPhone: "+34611752804", items: [{ productId: product.id, quantity: 1 }],
    expectedTotalCents: 500, acceptLegal: true,
  };
  const recent = await orders.createOrder(dto, "before-pause");
  await settings.setOrdersPause({ paused: true, reason: "Pausa de cocina" });
  for (const paymentMethod of ["CASH", "CARD"]) {
    await assert.rejects(orders.createOrder({ ...dto, paymentMethod }, paymentMethod), /Pausa de cocina/);
  }
  await assert.rejects(payments.createCheckoutSession({
    orderId: recent.id, trackingToken: recent.trackingToken,
  }), /Pausa de cocina/);
  assert.equal(await db.payment.count(), 0);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: recent.id } })).status, "CREATED");

  await settings.setOrdersPause({ paused: false, reason: "" });
  await db.product.update({ where: { id: product.id }, data: { priceCents: 600 } });
  await assert.rejects(orders.createOrder(dto, "old-price"), /El total ha cambiado/);
  assert.equal(await db.order.count(), 1);
  const confirmed = await orders.createOrder({ ...dto, expectedTotalCents: 600 }, "confirmed");
  assert.equal(confirmed.totalCents, 600);
  console.log("PASS: paused cash/card orders, recent checkout, unchanged payment state, new price requires confirmation.");
}
verify().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
