import type { AppRole } from "@/lib/types";

export const allowedAdminEmails = ["paulomillanez@gmail.com"];

export function isAllowedAdminEmail(email?: string | null) {
  return allowedAdminEmails.includes((email ?? "").trim().toLowerCase());
}

export function hasAllowedAdminAccess(roles: AppRole[], email?: string | null) {
  return roles.includes("admin") && isAllowedAdminEmail(email);
}
