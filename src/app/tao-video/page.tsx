import Link from "next/link";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/auth/require-user";
import { getUserKeyLast4 } from "@/lib/apikey";
import { AppShell } from "@/components/AppShell";
import { NewIdeaForm } from "@/components/NewIdeaForm";

/** Start a new video: four source cards and the form for the chosen one. */
export default async function CreateVideoPage() {
  const user = await requireUser();
  const keyLast4 = await getUserKeyLast4(user.id);
  return (
    <AppShell>
      <div className="mx-auto max-w-[920px]">
        <h1 className="text-[22px] font-bold">Tạo Video</h1>
        <p className="mb-4 text-sm text-muted">Bạn muốn làm video từ đâu?</p>
        {!keyLast4 && (
          <p className="mb-4 rounded-xl bg-warn-soft p-3 text-sm text-warn">
            Bạn chưa nhập API key Google. <Link href="/cai-dat" className="font-medium underline">Vào Cài đặt</Link> để nhập trước khi tạo video.
          </p>
        )}
        <NewIdeaForm sceneSeconds={env.SCENE_SECONDS} offline={env.MEDIA_MODE === "offline"} />
      </div>
    </AppShell>
  );
}
