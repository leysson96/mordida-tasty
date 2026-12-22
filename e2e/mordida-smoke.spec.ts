import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mockMordidaApi } from "./mordida-fixtures";

test("home renders menu on desktop and mobile", async ({ page }, testInfo) => {
  await mockMordidaApi(page);
  await page.goto("/");

  await expect(
    page.getByRole("heading", {
      name: /Smash burgers hechas para pedir otra mordida/i,
    }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Elige tu mordida" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Mordida Smash", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Cómo llegar/i })).toBeVisible();

  await expectHealthyPage(page);
  await capture(page, testInfo, "home");
});

test("customer registration and login flow works", async ({ page }, testInfo) => {
  await mockMordidaApi(page);
  await page.goto("/auth/registro");

  await page.getByLabel("Nombre").fill("Cliente Mordida");
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("cliente@mordida.test");
  await page.getByLabel("Telefono").fill("+34600111222");
  await page.locator('input[name="password"]').fill("SuperSegura123!");
  await page.getByLabel(/Acepto la/i).check();
  await page.getByRole("button", { name: /Crear/i }).click();

  await expect(
    page.getByText("Cuenta creada. Revisa tu email para verificarla."),
  ).toBeVisible();

  await page.goto("/auth/login");
  await page.getByLabel("Email").fill("cliente@mordida.test");
  await page.locator('input[name="password"]').fill("SuperSegura123!");
  await page.getByRole("button", { name: /Entrar/i }).click();

  await expect(page).toHaveURL(/\/cuenta$/);
  await expect(page.getByRole("heading", { name: "Cliente Mordida" })).toBeVisible();
  await expect(page.getByText("Casa")).toBeVisible();

  await expectHealthyPage(page);
  await capture(page, testInfo, "customer-account");
});

test("manual pause keeps the cart usable and requires a fresh confirmation after reopening", async ({ page }, testInfo) => {
  const state = await mockMordidaApi(page);
  state.service = "paused";
  await page.goto("/");
  await expect(page.getByText("Pedidos en pausa", { exact: false }).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("portada-en-pausa.png") });
  await page.getByRole("link", { name: "Ver la carta" }).click();
  await openCheckoutWithCart(page);
  await page.goto("/checkout");
  const pay = page.getByRole("button", { name: "Pagar", exact: true });
  await expect(pay).toBeDisabled();
  await expect(page.getByRole("status").filter({ hasText: "Pausa de cocina" })).toBeVisible();
  await capture(page, testInfo, "checkout-en-pausa");
  state.service = "open";
  state.productUnavailable = true;
  await page.getByRole("button", { name: "Actualizar resumen" }).click();
  await expect(page.getByText("Producto no disponible.")).toBeVisible();
  await expect(pay).toBeDisabled();
  state.productUnavailable = false;
  await page.getByRole("button", { name: "Actualizar resumen" }).click();
  await expect(pay).toBeEnabled();
  expect(state.createdOrders).toBe(0);
  expect(state.checkoutRequests).toBe(0);
  await page.getByLabel(/Acepto la/i).check();
  state.quoteDiscountActive = true;
  await pay.click();
  await expect(page.getByText("Los precios han cambiado.", { exact: false })).toBeVisible();
  expect(state.createdOrders).toBe(0);
  expect(state.checkoutRequests).toBe(0);
  state.service = "paused";
  await pay.click();
  await expect(pay).toBeDisabled();
  await expect(page.getByText("1 x Mordida Smash")).toBeVisible();
  expect(state.createdOrders).toBe(0);
  expect(state.checkoutRequests).toBe(0);
});

test("scheduled closure is distinguished from a manual pause", async ({ page }) => {
  const state = await mockMordidaApi(page);
  state.service = "closed";
  await openCheckoutWithCart(page);
  await expect(page.getByRole("status").filter({ hasText: "Fuera de horario" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pagar", exact: true })).toBeDisabled();
  await page.goto("/");
  await expect(page.getByText("Cerrado ahora", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver la carta" })).toBeVisible();
});

test("cash delivery checkout opens tracking", async ({ page }, testInfo) => {
  test.slow();
  const apiState = await mockMordidaApi(page);
  await openCheckoutWithCart(page);

  await expect(page.getByText("1 x Mordida Smash")).toBeVisible();
  await page.getByRole("button", { name: /Envio/i }).click();
  await page.getByRole("button", { name: /Efectivo/i }).click();
  await page.getByLabel("Paga con").fill("20");
  await page.getByLabel(/Acepto la/i).check();
  await Promise.all([
    page.waitForURL(
      /\/seguimiento\/MT-20260911-0001\?t=track-token-e2e/,
      { timeout: 30_000 },
    ),
    page.getByRole("button", { name: /Confirmar pedido/i }).click(),
  ]);

  await expect(page.getByRole("heading", { name: "Pagado" })).toBeVisible();
  await expect(page.getByText("Portal en obra")).toBeVisible();
  expect(apiState.createdOrders).toBe(1);

  await expectHealthyPage(page);
  await capture(page, testInfo, "checkout-cash-tracking");
});

test("card checkout redirects to mocked Stripe", async ({ page }, testInfo) => {
  const apiState = await mockMordidaApi(page);
  await openCheckoutWithCart(page);

  await page.getByLabel(/Acepto la/i).check();
  await page.getByRole("button", { name: /^Pagar$/i }).click();

  await expect(page).toHaveURL(/checkout\.stripe\.test\/pay\/cs_test_mock/);
  await expect(page.getByRole("heading", { name: "Stripe Checkout mock" })).toBeVisible();
  expect(apiState.createdOrders).toBe(1);
  expect(apiState.checkoutRequests).toBe(1);

  await capture(page, testInfo, "checkout-stripe-mock");
});

test("admin login with 2FA setup reaches dashboard", async ({ page }, testInfo) => {
  await mockMordidaApi(page);
  await page.goto("/admin/login");

  await page.getByLabel("Email").fill("admin@mordida.test");
  await page.locator('input[name="password"]').fill("SuperSegura123!");
  await page.getByRole("button", { name: /Entrar/i }).click();

  await expect(page).toHaveURL(/\/admin\/2fa$/);
  await expect(page.getByRole("heading", { name: "Activa 2FA" })).toBeVisible();
  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();

  await page.getByLabel("Codigo de la app").fill("123456");
  await page.getByRole("button", { name: /Activar 2FA/i }).click();

  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Pedidos de hoy" })).toBeVisible();

  await expectHealthyPage(page);
  await capture(page, testInfo, "admin-dashboard");
});

test("admin image upload and reports smoke", async ({ page }, testInfo) => {
  const apiState = await mockMordidaApi(page);

  await page.goto("/admin/menu");
  await page.getByRole("button", { name: /Portada/i }).click();
  await page.getByLabel("Foto portada").setInputFiles({
    name: "hero.png",
    mimeType: "image/png",
    buffer: tinyPng(),
  });
  await page.getByRole("button", { name: /Guardar portada/i }).click();

  await expect(page.getByText("Portada guardada.")).toBeVisible();
  expect(apiState.uploadedHeroSaved).toBe(true);

  await page.goto("/admin/reportes");
  await expect(page.getByRole("heading", { name: "Reportes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Historial de pedidos" })).toBeVisible();
  await expect(page.getByText("MT-20260911-0001")).toBeVisible();
  await page.getByRole("button", { name: /MT-20260911-0001/i }).click();
  await expect(page.getByText("Portal en obra")).toBeVisible();

  await expectHealthyPage(page);
  await capture(page, testInfo, "admin-reports");
});

test("admin stores square and horizontal brand logos", async ({ page }, testInfo) => {
  const apiState = await mockMordidaApi(page);

  await page.goto("/admin/menu");
  await page.getByRole("button", { name: /Portada/i }).click();
  await page.locator('input[name="brandSquareLogoFile"]').setInputFiles({
    name: "brand-square.png",
    mimeType: "image/png",
    buffer: tinyPng(),
  });
  await page.locator('input[name="brandHeaderLogoFile"]').setInputFiles({
    name: "brand-header.png",
    mimeType: "image/png",
    buffer: tinyPng(),
  });
  await capture(page, testInfo, "admin-brand-logos");
  await page.getByRole("button", { name: /Guardar portada/i }).click();

  await expect(page.getByText("Portada guardada.")).toBeVisible();
  expect(apiState.uploadedBrandLogosSaved).toBe(true);
});

async function openCheckoutWithCart(page: Page) {
  await page.goto("/");

  const productCard = page.locator(".product-card", {
    hasText: "Mordida Smash",
  });
  await productCard.getByTitle("Añadir al carrito").click();
  await expect(
    page.getByRole("link", { name: /Carrito con 1 productos/i }),
  ).toBeVisible();

  await page.getByRole("link", { name: /Carrito con 1 productos/i }).click();
  await expect(page.getByRole("heading", { name: "Tu pedido" })).toBeVisible();
  await page.getByRole("link", { name: "Continuar" }).click();
  await expect(
    page.getByRole("heading", { name: "Datos del pedido" }),
  ).toBeVisible();
}

async function expectHealthyPage(page: Page) {
  const bodyText = await page.locator("body").innerText();
  expect(bodyText.trim().length).toBeGreaterThan(30);

  const brokenImages = await page.locator("img").evaluateAll(async (images) => {
    await Promise.all(
      images.map(
        (image) =>
          image.complete ||
          new Promise<void>((resolve) => {
            image.addEventListener("load", () => resolve(), { once: true });
            image.addEventListener("error", () => resolve(), { once: true });
          }),
      ),
    );

    return images
      .filter((image) => image.naturalWidth === 0)
      .map((image) => image.getAttribute("alt") ?? image.currentSrc);
  });
  expect(brokenImages).toEqual([]);

  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(8);
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({
    path: testInfo.outputPath(`${name}.png`),
    fullPage: true,
  });
}

function tinyPng() {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
    "base64",
  );
}
