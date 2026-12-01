import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@/generated/prisma/client";
import { getSessionUser, SESSION_COOKIE } from "@/lib/auth/session";

/** For server components/pages: the logged-in user, or redirect to /dang-nhap. */
export async function requireUser(): Promise<User> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = await getSessionUser(token);
  if (!user) redirect("/dang-nhap");
  return user;
}
