import { expect, test } from "@playwright/test";
import { mockMordidaApi } from "./mordida-fixtures";

const key = "mordida_cart";
test("full storage block permits necessary-only consent, shopping and card checkout", async ({ page }) => {
  const state = await mockMordidaApi(page, { cookieConsent: null });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() { throw new DOMException(`${name} blocked`, "SecurityError"); },
      });
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Solo necesarias" }).click({ timeout: 8000 });
  await expect(page.getByRole("status").filter({ hasText: "No se puede guardar el carrito" })).toBeVisible();
  await page.getByTitle("Anadir al carrito").first().click();
  await page.getByRole("link", { name: "Carrito con 1 productos" }).click();
  await page.getByTitle("Aumentar").click();
  await page.getByRole("link", { name: "Continuar" }).click();
  await page.getByLabel(/Acepto la/i).check();
  await page.getByRole("button", { name: /^Pagar$/i }).click();
  await expect(page).toHaveURL(/checkout\.stripe\.test\/pay\/cs_test_mock/);
  expect(state.createdOrders).toBe(1);
  expect(state.checkoutRequests).toBe(1);
  await page.goto("/seguimiento/MT-20260911-0001?t=track-token-e2e");
  await expect(page.getByRole("heading", { name: "Pagado" })).toBeVisible();
  expect(errors).toEqual([]);
});
const legacyLine = {
  productId: "old-product", slug: "anterior", name: "Producto anterior",
  quantity: 2, priceCents: 500,
};

for (const [label, stored, restored] of [
  ["legacy cart", JSON.stringify([legacyLine]), true],
  ["mixed cart", JSON.stringify([null, legacyLine, { ...legacyLine, options: [null] }]), true],
  ["broken JSON", "{", false],
  ["wrong structure", "{}", false],
] as const) {
  test(`recovers ${label} and persists changes`, async ({ page }) => {
    await mockMordidaApi(page);
    await page.addInitScript(({ key, stored }) => {
      if (!sessionStorage.seeded) {
        localStorage.setItem(key, stored);
        sessionStorage.seeded = "1";
      }
    }, { key, stored });
    await page.goto("/");
    const count = restored ? 3 : 1;
    await page.getByTitle("Anadir al carrito").first().click();
    await page.getByRole("link", { name: `Carrito con ${count} productos` }).click();
    await expect(page.getByRole("heading", { name: legacyLine.name })).toHaveCount(restored ? 1 : 0);
    await page.getByTitle("Aumentar").first().click();
    await page.reload();
    await expect(page.getByRole("link", { name: `Carrito con ${count + 1} productos` })).toBeVisible();
  });
}

for (const method of ["getItem", "setItem"] as const) {
  test(`cart stays usable when ${method} fails`, async ({ page }) => {
    await mockMordidaApi(page);
    await page.addInitScript(({ key, method, legacyLine }) => {
      localStorage.setItem(key, JSON.stringify([legacyLine]));
      const read = Storage.prototype.getItem;
      const write = Storage.prototype.setItem;
      if (method === "getItem") {
        Storage.prototype.getItem = function (name) {
          if (name === key) throw new DOMException("Denied", "SecurityError");
          return read.call(this, name);
        };
      } else {
        Storage.prototype.setItem = function (name, value) {
          if (name === key) throw new DOMException("Full", "QuotaExceededError");
          write.call(this, name, value);
        };
      }
    }, { key, method, legacyLine });
    await page.goto("/");
    await expect(page.getByRole("status").filter({ hasText: "No se puede guardar el carrito" })).toBeVisible();
    await page.getByTitle("Anadir al carrito").first().click();
    const count = method === "getItem" ? 1 : 3;
    await page.getByRole("link", { name: `Carrito con ${count} productos` }).click();
    await page.getByTitle("Aumentar").last().click();
    await expect(page.getByRole("link", { name: `Carrito con ${count + 1} productos` })).toBeVisible();
    await expect(page.getByTitle("Eliminar").last()).toBeVisible();
    expect(await page.evaluate(key => localStorage[key], key)).toBe(JSON.stringify([legacyLine]));
  });
}
