const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");
const { createRequire } = require("node:module");
const { randomBytes, randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { PrismaClient } = require("@prisma/client");

const repo = path.resolve(__dirname, "..");
const webRequire = createRequire(path.join(repo, "apps/web/package.json"));
const apiRequire = createRequire(path.join(repo, "apps/api/package.json"));
const database = new URL(process.env.DATABASE_URL || "invalid:");
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.username, "mordida_fixture");
assert.equal(database.pathname, "/mordida_crm_fixture");
assert.ok(process.env.MORDIDA_CRM_TEST_CLUSTER);
const dataDirectory = fs.realpathSync(process.env.MORDIDA_CRM_TEST_CLUSTER);
const inside = path.relative(
  fs.realpathSync(path.join(repo, "tmp/postgres-native-tests")),
  dataDirectory,
);
assert.ok(inside && !inside.startsWith("..") && !path.isAbsolute(inside));
process.chdir(path.dirname(dataDirectory));
assert.equal(fs.existsSync(".env"), false);
assert.equal(fs.existsSync("../../.env"), false);
const prisma = new PrismaClient({
  datasources: { db: { url: database.href } },
});
let app;
let browser;
let next;
let currentPage;
const screenshotDir = path.join(
  repo,
  "tmp/crm-browser-results",
  String(Date.now()),
);

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function stopChild(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const stopped = new Promise((resolve) => child.once("exit", resolve));
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      windowsHide: true,
      stdio: "ignore",
    });
  } else child.kill("SIGTERM");
  await Promise.race([stopped, delay(5000)]);
  assert.ok(
    child.exitCode !== null || child.signalCode !== null,
    "Test web server did not stop",
  );
}

async function main() {
  const [identity] =
    await prisma.$queryRaw`SELECT current_database() AS database, current_setting('data_directory') AS data`;
  assert.equal(identity.database, "mordida_crm_fixture");
  assert.equal(fs.realpathSync(identity.data), dataDirectory);
  const webPort = await freePort();
  const webUrl = `http://127.0.0.1:${webPort}`;
  const key = randomBytes(32).toString("base64");
  Object.assign(process.env, {
    NODE_ENV: "test",
    JWT_SECRET: randomBytes(48).toString("hex"),
    TOTP_ENCRYPTION_KEY: key,
    FRONTEND_URL: webUrl,
    CORS_ORIGIN: webUrl,
    API_PUBLIC_URL: "http://127.0.0.1:1",
    CRM_GUEST_SQL_ENABLED: "false",
    SESSION_COOKIE_DOMAIN: "",
    SESSION_COOKIE_SAME_SITE: "lax",
    STRIPE_SECRET_KEY: "",
    STRIPE_WEBHOOK_SECRET: "",
    BREVO_API_KEY: "",
    SMTP_HOST: "",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
    SMTP_FROM: "fixture@example.test",
    CLOUDINARY_CLOUD_NAME: "",
    CLOUDINARY_API_KEY: "",
    CLOUDINARY_API_SECRET: "",
    UPLOAD_DIR: path.join(path.dirname(dataDirectory), "uploads-fixture"),
  });
  apiRequire("reflect-metadata");
  const { NestFactory } = apiRequire("@nestjs/core");
  const { ValidationPipe } = apiRequire("@nestjs/common");
  const { ConfigService } = apiRequire("@nestjs/config");
  const guestReader = require("../apps/api/dist/src/admin-customers/guest-customer-page");
  const readGuestCustomerPage = guestReader.readGuestCustomerPage;
  let sqlPages = 0;
  guestReader.readGuestCustomerPage = async (...args) => {
    const result = await readGuestCustomerPage(...args);
    if (result !== null) sqlPages++;
    return result;
  };
  const { AppModule } = require("../apps/api/dist/src/app.module");
  const {
    TotpCryptoService,
  } = require("../apps/api/dist/src/auth/totp-crypto.service");
  const {
    prepareGuestCustomerSql,
  } = require("../apps/api/dist/src/admin-customers/guest-customer-sql-readiness");
  const {
    orderCustomerIndexData,
    repairOrderCustomerIndex,
  } = require("../apps/api/dist/src/common/order-customer-index");
  const { authenticator } = apiRequire("otplib");
  const secret = authenticator.generateSecret();
  const password = "Fixture-" + randomBytes(18).toString("hex");
  const passwordHash = await apiRequire("argon2").hash(password);
  const encrypted = new TotpCryptoService({ get: () => key }).encrypt(secret);
  const staff = await prisma.user.create({
    data: {
      email: `crm-admin-${randomUUID()}@example.test`,
      name: "CRM TEST ADMIN",
      role: "ADMIN",
      passwordHash,
      active: true,
      emailVerifiedAt: new Date(),
      twoFactorEnabled: true,
      twoFactorSecret: encrypted,
    },
  });
  const kitchen = await prisma.user.create({
    data: {
      email: `crm-kitchen-${randomUUID()}@example.test`,
      name: "CRM TEST KITCHEN",
      role: "KITCHEN",
      passwordHash,
      active: true,
      emailVerifiedAt: new Date(),
      twoFactorEnabled: true,
      twoFactorSecret: encrypted,
    },
  });
  const customer = await prisma.user.create({
    data: {
      email: "crm-real-registered@example.test",
      name: "CRM REGISTERED REAL",
      role: "CLIENTE",
      passwordHash,
      active: true,
      emailVerifiedAt: new Date(),
    },
  });
  function order(i, changes = {}) {
    const id = randomUUID();
    return {
      id,
      orderNumber: `CRM-REAL-${id}`,
      trackingToken: randomBytes(24).toString("hex"),
      customerEmail: `crm-real-${String(i).padStart(2, "0")}@example.test`,
      customerPhone: "+34611752804",
      customerName: `CRM REAL ${String(i).padStart(2, "0")}`,
      deliveryPostalCode: "15001",
      deliveryMethod: "PICKUP",
      paymentMethod: "CARD",
      status: "DELIVERED",
      subtotalCents: 1000,
      discountCents: 0,
      deliveryFeeCents: 0,
      taxCents: 0,
      totalCents: 1000,
      taxRate: "0.00",
      createdAt: new Date("2026-10-01T10:00:00Z"),
      ...changes,
    };
  }
  await prisma.order.deleteMany(); // Only after checking the runner-owned cluster above.
  const rows = Array.from({ length: 30 }, (_, i) => order(i + 1));
  rows.push(
    order(1, {
      customerName: "CRM REAL 01 latest",
      totalCents: 500,
      subtotalCents: 500,
      deliveryPostalCode: "28001",
      createdAt: new Date("2026-10-02T10:00:00Z"),
    }),
  );
  const registeredOrder = order(99, {
    userId: customer.id,
    customerEmail: customer.email,
    customerName: customer.name,
  });
  rows.push(registeredOrder);
  await prisma.order.createMany({ data: rows });
  await prepareGuestCustomerSql(prisma);
  assert.equal((await repairOrderCustomerIndex(prisma)).complete, true);

  // Real application module/providers/guards. Test-only bootstrap binds loopback.
  app = await NestFactory.create(AppModule, { rawBody: true, logger: false });
  app.use(apiRequire("cookie-parser")());
  app.use(apiRequire("helmet")());
  app.enableCors({ origin: webUrl, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.listen(0, "127.0.0.1");
  const apiUrl = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  const config = app.get(ConfigService);
  config.set("API_PUBLIC_URL", apiUrl);
  next = spawn(
    process.execPath,
    [
      webRequire.resolve("next/dist/bin/next"),
      "dev",
      "apps/web",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(webPort),
    ],
    {
      cwd: repo,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_ENV: "development",
        NEXT_PUBLIC_API_URL: apiUrl,
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
        NEXT_PUBLIC_GOOGLE_ADS_ID: "",
        NEXT_PUBLIC_GTM_ID: "",
      },
    },
  );
  next.stdout.on("data", () => {});
  next.stderr.on("data", () => {});
  let listening = false;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      listening =
        (await fetch(webUrl, { signal: AbortSignal.timeout(2000) })).status <
        500;
    } catch {
      listening = false;
    }
    if (listening) break;
    if (next.exitCode !== null) throw new Error("Test Next server exited");
    await delay(250);
  }
  assert.ok(listening, "Test Next server unavailable");
  const { chromium, expect } = webRequire("@playwright/test");
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    timeout: 30000,
  });
  fs.mkdirSync(screenshotDir, { recursive: true });
  const anon = await browser.newContext();
  assert.equal(
    (await anon.request.get(apiUrl + "/admin/customers")).status(),
    401,
  );
  await anon.close();
  async function login(context, user) {
    const result = await context.request.post(apiUrl + "/admin/auth/login", {
      headers: { Origin: webUrl },
      data: {
        email: user.email,
        password,
        totpCode: authenticator.generate(secret),
      },
    });
    assert.equal(result.status(), 201, "Real admin login failed");
    assert.equal((await result.json()).user.id, user.id);
  }
  const forbidden = await browser.newContext();
  await login(forbidden, kitchen);
  assert.equal(
    (await forbidden.request.get(apiUrl + "/admin/customers")).status(),
    403,
  );
  assert.equal(
    (
      await forbidden.request.get(
        apiUrl + "/privacy/admin/data-deletion-requests",
      )
    ).status(),
    403,
  );
  await forbidden.close();
  const context = await browser.newContext();
  await login(context, staff);
  const page = await context.newPage();
  currentPage = page;
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const baselines = new Map();
  let checks = 0;
  for (const enabled of [false, true]) {
    config.set("CRM_GUEST_SQL_ENABLED", enabled);
    assert.equal(config.get("CRM_GUEST_SQL_ENABLED"), enabled);
    for (const [label, viewport] of [
      ["desktop", { width: 1440, height: 1000 }],
      ["tablet", { width: 900, height: 1100 }],
      ["mobile", { width: 393, height: 851 }],
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(webUrl + "/admin/clientes");
      await expect(
        page.getByRole("heading", { name: "Clientes", exact: true }),
      ).toBeVisible();
      const previousSqlPages = sqlPages;
      await Promise.all([
        page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.pathname === "/admin/customers" &&
            url.searchParams.get("source") === "GUEST" &&
            response.ok();
        }),
        page.getByRole("tab", { name: "Invitados", exact: true }).click(),
      ]);
      assert.equal(sqlPages, previousSqlPages + (enabled ? 1 : 0));
      await expect(page.getByText("1-25 de 30", { exact: true })).toBeVisible();
      await page
        .getByRole("button", { name: "Pagina siguiente", exact: true })
        .click();
      await expect(
        page.getByText("26-30 de 30", { exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Buscar cliente", { exact: true })
        .fill("CRM REAL 01");
      await expect(page.getByText("1-1 de 1", { exact: true })).toBeVisible();
      await expect(
        page.getByText("CRM REAL 01 latest", { exact: true }),
      ).toBeVisible();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        true,
      );
      const response = await context.request.get(
        apiUrl + "/admin/customers?source=GUEST&q=CRM%20REAL%2001",
      );
      assert.equal(response.status(), 200);
      const result = await response.json();
      assert.equal(result.items[0].totalSpentCents, 1500);
      assert.equal(result.items[0].postalCode, "28001");
      assert.equal(result.items[0].deliveredOrders, 2);
      assert.equal(
        JSON.stringify(result).includes("crm-real-01@example.test"),
        false,
      );
      if (!enabled) baselines.set(label, result);
      else assert.deepEqual(result, baselines.get(label));
      await page.screenshot({
        path: path.join(
          screenshotDir,
          `${label}-${enabled ? "sql" : "legacy"}.png`,
        ),
        fullPage: true,
      });
      checks++;
    }
  }
  await prisma.orderCustomerIndex.delete({ where: { orderId: rows[0].id } });
  const previousSqlPages = sqlPages;
  const fallback = await context.request.get(
    apiUrl + "/admin/customers?source=GUEST&q=CRM%20REAL%2001",
  );
  assert.deepEqual(await fallback.json(), baselines.get("desktop"));
  assert.equal(sqlPages, previousSqlPages);
  assert.equal((await repairOrderCustomerIndex(prisma)).complete, true);
  const newOrder = order(31);
  await prisma.order.create({
    data: {
      ...newOrder,
      customerIndex: { create: orderCustomerIndexData(newOrder) },
    },
  });
  await page.getByLabel("Buscar cliente", { exact: true }).fill("");
  await page
    .getByRole("button", { name: "Actualizar clientes", exact: true })
    .click();
  await expect(page.getByText("1-25 de 31", { exact: true })).toBeVisible();
  const deletion = await prisma.dataDeletionRequest.create({
    data: {
      email: customer.email,
      userId: customer.id,
      status: "VERIFIED",
      identityVerifiedAt: new Date(),
      identityVerificationNote: "Synthetic fixture identity verified",
    },
  });
  const resolved = await context.request.patch(
    apiUrl + `/privacy/admin/data-deletion-requests/${deletion.id}/resolve`,
    {
      headers: { Origin: webUrl },
      data: { decision: "ANONYMIZE", note: "Synthetic fixture approval" },
    },
  );
  assert.equal(resolved.status(), 200, "Real privacy endpoint failed");
  const anonymousIndex = await prisma.orderCustomerIndex.findUniqueOrThrow({
    where: { orderId: registeredOrder.id },
  });
  assert.equal(
    anonymousIndex.email,
    `deleted+${customer.id}@anonymized.invalid`,
  );
  assert.equal(anonymousIndex.phone, "eliminado");
  assert.equal(
    (
      await prisma.order.findUniqueOrThrow({
        where: { id: registeredOrder.id },
      })
    ).totalCents,
    registeredOrder.totalCents,
  );
  const anonymousDetail = await context.request.get(
    apiUrl + `/admin/customers/${customer.id}`,
  );
  assert.equal(anonymousDetail.status(), 200);
  const detailBody = await anonymousDetail.text();
  assert.equal(detailBody.includes(customer.email), false);
  assert.equal(detailBody.includes(customer.name), false);
  const privateSearch = await context.request.get(
    apiUrl + "/admin/customers?source=GUEST&q=crm-real-registered",
  );
  assert.equal((await privateSearch.json()).pagination.total, 0);
  assert.equal((await repairOrderCustomerIndex(prisma)).inserted, 0);
  await prisma.authSession.updateMany({
    where: { userId: staff.id },
    data: { revokedAt: new Date() },
  });
  assert.equal(
    (await context.request.get(apiUrl + "/admin/customers")).status(),
    401,
  );
  await page.reload();
  await expect(page).toHaveURL(/\/admin\/login/);
  assert.deepEqual(errors, []);
  const report = {
    generatedAt: new Date().toISOString(),
    result: "PASS",
    realStack: "Chrome -> Next -> Nest AppModule -> PostgreSQL",
    mockedCrmEndpoints: 0,
    viewportFlagComparisons: checks,
    sqlPages,
    checks: [
      "real login/2FA",
      "401",
      "403",
      "pagination",
      "active reader by flag and index coverage",
      "search",
      "exact totals",
      "masked identity",
      "fallback/repair",
      "new order",
      "privacy",
      "revocation",
    ],
    screenshotDir,
  };
  fs.writeFileSync(
    path.join(screenshotDir, "result.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
}

main()
  .catch(async (error) => {
    if (currentPage && !currentPage.isClosed()) {
      fs.mkdirSync(screenshotDir, { recursive: true });
      await currentPage
        .screenshot({
          path: path.join(screenshotDir, "failure.png"),
          fullPage: true,
        })
        .catch(() => undefined);
      const snapshot = await currentPage
        .locator("body")
        .ariaSnapshot()
        .catch(() => "Snapshot unavailable");
      fs.writeFileSync(
        path.join(screenshotDir, "failure.txt"),
        error.message + "\n" + snapshot,
      );
    }
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await browser?.close();
    } finally {
      try {
        await stopChild(next);
      } finally {
        try {
          await app?.close();
        } finally {
          await prisma.$disconnect();
        }
      }
    }
  });
