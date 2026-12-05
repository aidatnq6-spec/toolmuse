import { isAdmin, parseAdminEmails } from "@/lib/admin/access";
import { env } from "@/lib/env";

export const SOON = "Tính năng này sắp ra mắt";

/**
 * Who may use the template library and the MCP gateway: admins and `LIBRARY_EMAILS`.
 * Part 2 (subscriptions) replaces this one check.
 */
export function canUseLibrary(user: { email: string } | null | undefined, raw: string = env.LIBRARY_EMAILS): boolean {
  return !!user && (isAdmin(user) || parseAdminEmails(raw).has(user.email.trim().toLowerCase()));
}
