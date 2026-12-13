import { type PrismaClient } from "@prisma/client";
import {
  guestCustomerSqlReady,
  prepareGuestCustomerSql,
} from "./guest-customer-sql-readiness";

describe("CRM SQL readiness", () => {
  function rows() {
    return [
      { name: "crm_guest_name", locale: "es-u-ks-level1" },
      {
        name: "crm_guest_key",
        locale: new Intl.Collator().resolvedOptions().locale,
      },
    ].map((row) => ({
      ...row,
      indexed: true,
      provider: "i",
      deterministic: false,
      rules: null as string | null,
      storedVersion: "1",
      actualVersion: "1",
    }));
  }
  it("accepts the expected ICU definitions and current versions", async () => {
    await expect(
      guestCustomerSqlReady({ $queryRaw: jest.fn().mockResolvedValue(rows()) }),
    ).resolves.toBe(true);
  });
  it("creates only missing collations inside one transaction", async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ present: true }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(rows()),
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    await expect(
      prepareGuestCustomerSql(prisma as unknown as PrismaClient),
    ).resolves.toEqual({ ready: true, created: 2 });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(3);
  });
  it("does not run DDL again when both definitions exist", async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ present: true }])
        .mockResolvedValueOnce(rows())
        .mockResolvedValueOnce(rows()),
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    await expect(
      prepareGuestCustomerSql(prisma as unknown as PrismaClient),
    ).resolves.toEqual({ ready: true, created: 0 });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });
  it("refuses preparation before the index migration", async () => {
    const tx = {
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn().mockResolvedValue([{ present: false }]),
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    await expect(
      prepareGuestCustomerSql(prisma as unknown as PrismaClient),
    ).rejects.toThrow("migration");
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });
  it.each([
    { locale: "wrong" },
    { provider: "c" },
    { deterministic: true },
    { actualVersion: "2" },
    { storedVersion: null },
    { rules: "custom" },
    { indexed: false },
  ])("rejects incompatible metadata %j", async (changes) => {
    const values = rows();
    Object.assign(values[0], changes);
    await expect(
      guestCustomerSqlReady({ $queryRaw: jest.fn().mockResolvedValue(values) }),
    ).resolves.toBe(false);
  });
  it("rejects missing or duplicate definitions", async () => {
    for (const values of [[], rows().slice(0, 1), [rows()[0], rows()[0]]]) {
      await expect(
        guestCustomerSqlReady({
          $queryRaw: jest.fn().mockResolvedValue(values),
        }),
      ).resolves.toBe(false);
    }
  });
});
