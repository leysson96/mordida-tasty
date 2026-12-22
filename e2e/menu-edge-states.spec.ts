import { expect, test } from "@playwright/test";
import { mockMordidaApi } from "./mordida-fixtures";

test.beforeEach(async ({ page }) => {
  // Friday inside the active fixture window; expiry is controlled by each scenario.
  await page.clock.setFixedTime(new Date("2026-10-30T12:00:00.000Z"));
});

test("inactive and expired promotions stay hidden while menu works", async ({
  page,
}) => {
  for (const scenario of ["disabled", "expired"] as const) {
    await mockMordidaApi(page, { promotions: scenario });
    await page.goto("/");

    await expect(
      page.getByRole("region", { name: "Promociones activas" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Mordida Smash", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("10,71 €")).toHaveCount(0);
  }
});

test("promotion outside valid weekday is visible as notice without discounted price", async ({
  page,
}) => {
  await mockMordidaApi(page, { promotions: "outsideWeekday" });
  await page.goto("/");

  const promoRegion = page.getByRole("region", { name: "Promociones activas" });
  const productCard = page.locator(".product-card", {
    hasText: "Mordida Smash",
  });

  await expect(promoRegion).toBeVisible();
  await expect(promoRegion.getByText("Valido domingo")).toBeVisible();
  await expect(productCard.getByText("11,90 €")).toBeVisible();
  await expect(productCard.locator(".price-before")).toHaveCount(0);
  await expect(productCard.locator(".price-final")).toHaveCount(0);
});

test("promotion with unavailable product is hidden and product cannot be added", async ({
  page,
}) => {
  await mockMordidaApi(page, { promotions: "unavailable" });
  await page.goto("/");

  const productCard = page.locator(".product-card", {
    hasText: "Mordida Smash",
  });

  await expect(
    page.getByRole("region", { name: "Promociones activas" }),
  ).toHaveCount(0);
  await expect(productCard.getByText("Agotado")).toBeVisible();
  await expect(productCard.getByTitle("Añadir al carrito")).toBeDisabled();
});

test("empty menu shows a stable empty state", async ({ page }) => {
  await mockMordidaApi(page, { promotions: "empty" });
  await page.goto("/");

  await expect(
    page.getByText("La carta todavía no tiene productos disponibles."),
  ).toBeVisible();
  await expect(page.locator(".product-card")).toHaveCount(0);
});

for (const failingPath of ["/menu", "/settings/public"] as const) {
  test(`slow or failed ${failingPath} can be retried independently`, async ({ page }, testInfo) => {
    await mockMordidaApi(page);
    const menuFails = failingPath === "/menu";
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    let fail = true;
    let otherRequests = 0;
    await page.route(`**${menuFails ? "/settings/public" : "/menu"}`, route => {
      otherRequests++;
      return route.fallback();
    });
    await page.route(`**${failingPath}`, async route => {
      await pending;
      if (fail) await route.abort("failed");
      else await route.fallback();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const card = page.locator(".product-card").filter({ hasText: "Mordida Smash" });
    const service = page.locator(".hero-service");
    try {
      if (menuFails) {
        await expect(service).toContainText("Abierto ahora");
        await expect(page.getByRole("status").filter({ hasText: "Cargando carta" })).toBeVisible();
      } else {
        await expect(card).toBeVisible();
        await expect(service).toContainText("Estado sin confirmar");
      }
    } finally {
      release();
    }

    const retry = page.getByRole("button", {
      name: menuFails ? "Reintentar carta" : "Reintentar consulta del servicio",
    });
    await expect(retry).toBeVisible();
    if (!menuFails) {
      await card.getByTitle("Añadir al carrito").click();
      await expect(page.getByRole("link", { name: /Carrito con 1 productos/ })).toBeVisible();
      await expect(page.getByRole("link", { name: "Ver la carta" })).toBeVisible();
    }
    await retry.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(menuFails ? "carta.png" : "servicio.png") });
    const previousCount = otherRequests;
    fail = false;
    await retry.click();
    await expect(card).toBeVisible();
    await expect(service).toContainText("Abierto ahora");
    await expect(retry).toHaveCount(0);
    expect(otherRequests).toBe(previousCount);
  });
}
