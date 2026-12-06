import Link from "next/link";
import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { env } from "@/lib/env";
import { AppShell } from "@/components/AppShell";
import { NewImageForm } from "@/components/images/NewImageForm";

/** Start a new image set: what it is for, a description and optional photos. */
export default async function CreateImagesPage() {
  const user = await requireUser();
  const keyLast4 = await getUserKeyLast4(user.id);
  return (
    <AppShell>
      <div className="mx-auto max-w-[920px]">
        <h1 className="text-[22px] font-bold">Tạo Ảnh</h1>
        <p className="mb-4 text-sm text-muted">Bạn cần ảnh để làm gì?</p>
        {!keyLast4 && env.MEDIA_MODE !== "offline" && (
          <p className="mb-4 rounded-xl bg-warn-soft p-3 text-sm text-warn">
            Bạn chưa nhập API key Google. <Link href="/cai-dat" className="font-medium underline">Vào Cài đặt</Link> để nhập trước khi tạo ảnh.
          </p>
        )}
        <NewImageForm />
      </div>
    </AppShell>
  );
}
