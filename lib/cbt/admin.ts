import { createHash, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

export const ADMIN_COOKIE = "cbt_admin";

export function adminPassword(): string {
  return process.env.CBT_ADMIN_PASSWORD || "";
}

export function adminToken(): string {
  return createHash("sha256")
    .update(`dkps-cbt:${adminPassword()}`)
    .digest("hex");
}

export function isAdmin(request: Request): boolean {
  if (!adminPassword()) return false;
  const cookie = request.headers.get("cookie") || "";
  const match = cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${ADMIN_COOKIE}=`));
  if (!match) return false;
  const supplied=Buffer.from(match.slice(ADMIN_COOKIE.length+1));
  const expected=Buffer.from(adminToken());
  return supplied.length===expected.length && timingSafeEqual(supplied,expected);
}

export function unauthorized() {
  return NextResponse.json(
    { status: "unauthorized" },
    { status: 401 }
  );
}

export function loginResponse(success: boolean) {
  const res = NextResponse.json({ status: success ? "ok" : "invalid" });
  if (success && adminPassword()) {
    res.cookies.set(ADMIN_COOKIE, adminToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 8,
    });
  }
  return res;
}

export function logoutResponse() {
  const res = NextResponse.json({ status: "ok" });
  res.cookies.set(ADMIN_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
