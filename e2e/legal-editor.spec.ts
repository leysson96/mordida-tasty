import { expect, test } from "@playwright/test";
import { mockMordidaApi } from "./mordida-fixtures";

test("a stale preview requires a fresh review before publication", async ({ page }) => {
  await mockMordidaApi(page);
  const draft = { revision: 1, legalName: "Prueba", taxId: "Prueba", fiscalAddress: "Prueba",
    contactEmail: "legal@example.test", registryDetails: "", privacy: "Privacidad inicial",
    terms: "Condiciones iniciales", legalNotice: "Aviso inicial" };
  await page.route("**/settings/legal/status", r => r.fulfill({ json: { publication: null } }));
  await page.route("**/admin/settings/legal-draft", r => r.fulfill({ json: draft }));
  await page.route("**/admin/settings/legal-publication", async r => {
    const body = r.request().postDataJSON();
    expect(body.approved).toBe(true);
    if (body.revision === 1) {
      draft.revision++;
      draft.privacy = "Privacidad actualizada";
      await r.fulfill({ status: 409, json: { message: "Revisa el borrador actual antes de publicar." } });
    } else {
      expect(body.revision).toBe(2);
      await r.fulfill({ json: { ...draft, publishedAt: new Date().toISOString() } });
    }
  });
  await page.goto("/admin/menu/informacion-legal");
  const review = page.getByRole("button", { name: "Revisar borrador" });
  const publish = page.getByRole("button", { name: "Publicar los tres documentos" });
  await review.click();
  await expect(publish).toBeDisabled();
  await page.getByRole("checkbox").check();
  await publish.click();
  await expect(page.getByRole("alert")).toContainText("Revisa el borrador actual");
  await expect(publish).toBeDisabled();
  await page.getByRole("button", { name: "Cerrar y recargar" }).click();
  await review.click();
  await expect(page.getByText("Privacidad actualizada")).toBeVisible();
  await expect(publish).toBeDisabled();
  await page.getByRole("checkbox").check();
  await publish.click();
  await expect(page.getByRole("status")).toContainText("Los tres documentos se han publicado.");
});

test("legal editor keeps one block open and saves only the private draft", async ({ page }) => {
  await mockMordidaApi(page);
  let draft = { revision: 0, legalName: "", taxId: "", fiscalAddress: "", contactEmail: "",
    registryDetails: "", privacy: "", terms: "", legalNotice: "" };
  await page.route("**/admin/settings/legal-draft", route => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      expect(body.revision).toBe(draft.revision);
      draft = { ...body, revision: draft.revision + 1 };
    }
    return route.fulfill({ json: draft });
  });
  await page.goto("/admin/menu");
  await expect(page.getByRole("link", { name: "Información legal" })).toHaveCount(0);
  await page.getByRole("button", { name: /Portada/i }).click();
  await page.getByRole("link", { name: "Información legal" }).click();
  const dialog = page.getByRole("dialog");
  for (const [section, label] of [
    ["Datos del titular", "Nombre o razón social"], ["Privacidad", "Texto de Privacidad"],
    ["Condiciones de venta", "Texto de Condiciones de venta"], ["Aviso legal", "Texto de Aviso legal"],
  ]) {
    const edit = page.getByRole("button", { name: `Editar ${section}` });
    await edit.click();
    await expect(dialog).toHaveCount(1);
    await dialog.getByLabel(label).fill("Cambio sin guardar");
    page.once("dialog", prompt => prompt.dismiss());
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog.getByLabel(label)).toHaveValue("Cambio sin guardar");
    page.once("dialog", prompt => prompt.accept());
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await edit.click();
    await expect(dialog.getByLabel(label)).toHaveValue("");
    await dialog.getByLabel(label).fill(`Prueba: ${section}`);
    await dialog.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("status")).toContainText(`${section}: borrador guardado`);
    await expect(edit).toBeFocused();
  }
  await page.reload();
  await page.getByRole("button", { name: "Editar Privacidad" }).click();
  await expect(dialog.getByLabel("Texto de Privacidad")).toHaveValue("Prueba: Privacidad");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Volver a Menú" }).click();
  await expect(page).toHaveURL(/\/admin\/menu$/);
  expect(draft.revision).toBe(4);
});
