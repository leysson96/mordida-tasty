import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { AuthSessionScope, Role } from "@prisma/client";
import {
  GuestOrCustomerJwtAuthGuard,
  JwtAuthGuard,
  OptionalJwtAuthGuard,
} from "./jwt-auth.guard";

describe("JWT session guards", () => {
  const request: Record<string, unknown> = {
    headers: { authorization: "Bearer signed-token" },
    path: "/customers/me",
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;
  const jwtService = {
    verifyAsync: jest.fn(),
  };
  const prisma = {
    authSession: { findUnique: jest.fn() },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    delete request.user;
    request.headers = { authorization: "Bearer signed-token" };
    request.path = "/customers/me";
    delete request.cookies;
    jwtService.verifyAsync.mockResolvedValue({
      sub: "user-1",
      email: "cliente@mordida.test",
      role: Role.CLIENTE,
      sid: "session-1",
    });
    prisma.authSession.findUnique.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
      scope: AuthSessionScope.CUSTOMER,
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 120_000),
      revokedAt: null,
      user: {
        id: "user-1",
        email: "cliente@mordida.test",
        role: Role.CLIENTE,
        active: true,
      },
    });
  });

  it("accepts a signed token backed by an active server session", async () => {
    await expect(
      new JwtAuthGuard(jwtService as never, prisma as never).canActivate(
        context,
      ),
    ).resolves.toBe(true);

    expect(prisma.authSession.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "session-1" },
      }),
    );
    expect(request.user).toEqual(
      expect.objectContaining({ sessionId: "session-1", id: "user-1" }),
    );
  });

  it.each([
    "/privacy/admin/data-deletion-requests",
    "/privacy/admin/data-deletion-requests/request-1/resolve",
  ])(
    "uses the staff cookie for the protected privacy route %s",
    async (path) => {
      request.path = path;
      request.headers = {};
      request.cookies = {
        mordida_admin_session: "staff-token",
        mordida_session: "customer-token",
      };
      jwtService.verifyAsync.mockResolvedValue({
        sub: "user-1",
        email: "cliente@mordida.test",
        role: Role.ADMIN,
        sid: "session-1",
      });
      const session = await prisma.authSession.findUnique();
      prisma.authSession.findUnique.mockResolvedValue({
        ...session,
        scope: AuthSessionScope.STAFF,
        user: { ...session.user, role: Role.ADMIN },
      });
      await expect(
        new JwtAuthGuard(jwtService as never, prisma as never).canActivate(
          context,
        ),
      ).resolves.toBe(true);
      expect(jwtService.verifyAsync).toHaveBeenCalledWith("staff-token");
      expect(jwtService.verifyAsync).not.toHaveBeenCalledWith("customer-token");
    },
  );

  it.each([
    "/privacy/data-deletion-requests",
    "/privacy/administrator",
    "/admin-other",
  ])("does not accept staff cookies on unrelated route %s", async (path) => {
    request.path = path;
    request.headers = {};
    request.cookies = { mordida_admin_session: "staff-token" };
    await expect(
      new JwtAuthGuard(jwtService as never, prisma as never).canActivate(
        context,
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it.each<
    [
      string,
      {
        revokedAt?: Date;
        expiresAt?: Date;
        absoluteExpiresAt?: Date;
        user?: { active: boolean };
      },
    ]
  >([
    ["revoked", { revokedAt: new Date() }],
    ["expired", { expiresAt: new Date(Date.now() - 1_000) }],
    ["absolute expiry", { absoluteExpiresAt: new Date(Date.now() - 1_000) }],
    ["disabled user", { user: { active: false } }],
  ])("rejects a %s session", async (_label, override) => {
    const active = await prisma.authSession.findUnique();
    prisma.authSession.findUnique.mockResolvedValue({
      ...active,
      ...override,
      user: { ...active.user, ...(override.user ?? {}) },
    });

    await expect(
      new JwtAuthGuard(jwtService as never, prisma as never).canActivate(
        context,
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it("rejects legacy JWTs without a server session id", async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: "user-1",
      email: "cliente@mordida.test",
      role: Role.CLIENTE,
    });

    await expect(
      new JwtAuthGuard(jwtService as never, prisma as never).canActivate(
        context,
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.authSession.findUnique).not.toHaveBeenCalled();
  });

  it("treats a revoked session as anonymous on optional routes", async () => {
    prisma.authSession.findUnique.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
      scope: AuthSessionScope.CUSTOMER,
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 120_000),
      revokedAt: new Date(),
      user: { active: true },
    });

    await expect(
      new OptionalJwtAuthGuard(
        jwtService as never,
        prisma as never,
      ).canActivate(context),
    ).resolves.toBe(true);
    expect(request.user).toBeUndefined();
  });

  it("allows a real guest without a customer token", async () => {
    request.headers = {};

    await expect(
      new GuestOrCustomerJwtAuthGuard(
        jwtService as never,
        prisma as never,
      ).canActivate(context),
    ).resolves.toBe(true);

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(request.user).toBeUndefined();
  });

  it("rejects an invalid customer token instead of treating it as a guest", async () => {
    jwtService.verifyAsync.mockRejectedValue(new Error("expired"));

    await expect(
      new GuestOrCustomerJwtAuthGuard(
        jwtService as never,
        prisma as never,
      ).canActivate(context),
    ).rejects.toThrow(UnauthorizedException);

    expect(request.user).toBeUndefined();
  });

  it("rejects a staff session on a guest-or-customer route", async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: "staff-1",
      email: "staff@mordida.test",
      role: Role.ADMIN,
      sid: "session-1",
    });
    prisma.authSession.findUnique.mockResolvedValue({
      id: "session-1",
      userId: "staff-1",
      scope: AuthSessionScope.STAFF,
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 120_000),
      revokedAt: null,
      user: {
        id: "staff-1",
        email: "staff@mordida.test",
        role: Role.ADMIN,
        active: true,
      },
    });

    await expect(
      new GuestOrCustomerJwtAuthGuard(
        jwtService as never,
        prisma as never,
      ).canActivate(context),
    ).rejects.toThrow(UnauthorizedException);
  });

  it("does not use an admin cookie as a customer session", async () => {
    request.headers = {};
    request.cookies = { mordida_admin_session: "admin-token" };

    await expect(
      new GuestOrCustomerJwtAuthGuard(
        jwtService as never,
        prisma as never,
      ).canActivate(context),
    ).resolves.toBe(true);

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it("does not use a customer cookie on an admin route", async () => {
    request.headers = {};
    request.path = "/admin/orders";
    request.cookies = { mordida_session: "customer-token" };

    await expect(
      new JwtAuthGuard(jwtService as never, prisma as never).canActivate(
        context,
      ),
    ).rejects.toThrow("Authentication token is required.");

    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });
});
