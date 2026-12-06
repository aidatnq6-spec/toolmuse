"use client";
import { settingsHref } from "@/lib/settings-tabs";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { ErrorText, api } from "@/components/ui";
import type { UsableTemplate } from "@/lib/library/templates";

/** What to tell Claude to build one of Muse's templates; the user adds the folder or script after it. */
export const claudePrompt = (t: Pick<UsableTemplate, "name" | "input">) =>
  t.input === "footage" ? `Dựng video theo mẫu "${t.name}" của Muse từ thư mục: ` : `Dựng video theo mẫu "${t.name}" của Muse với kịch bản: `;

/** "Mẫu trên Muse" on Tạo Video: the templates this user can build in Claude Code. Hidden for people without access. */
export function LibraryTemplates() {
  const [templates, setTemplates] = useState<UsableTemplate[] | null>();
  const [hasKey, setHasKey] = useState(true);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    fetch("/api/library/usable")
      .then(async (res) => {
        if (res.status === 403) return setTemplates(null);
        if (!res.ok) throw new Error("Không đọc được mẫu trên Muse");
        const body = (await res.json()) as { templates: UsableTemplate[]; expired?: boolean };
        setTemplates(body.templates);
        setExpired(!!body.expired);
        const key = await api<{ hasKey: boolean }>("/api/mcp-key");
        setHasKey(key.hasKey);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Không đọc được mẫu trên Muse"));
  }, []);

  if (templates === null || (templates === undefined && !error)) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="mr-auto font-semibold">Mẫu trên Muse · dựng trong Claude Code</h3>
        {!hasKey && (
          <Link href={settingsHref("ket-noi-claude")} className="text-sm font-medium text-accent underline">
            Kết nối Claude trước
          </Link>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {expired && (
        <p className="rounded-xl bg-card-2 px-3 py-2 text-sm">
          Thuê bao Muse đã hết hạn: câu lệnh vẫn sao chép được nhưng Claude sẽ không dựng.{" "}
          <Link href="/cai-dat#thue-bao" className="font-semibold text-accent underline">
            Gia hạn
          </Link>
        </p>
      )}
      {templates?.length === 0 && <p className="text-sm text-muted">Chưa có mẫu nào trên Muse.</p>}
      <ul className="flex flex-col gap-2">
        {templates?.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
            <div className="mr-auto min-w-0">
              <p className="font-medium [overflow-wrap:anywhere]">
                {t.name}
                {t.mine && <span className="ml-2 rounded-full bg-ok-soft px-2 py-0.5 text-xs text-ok">của bạn</span>}
              </p>
              {t.subtitle && <p className="text-sm text-muted">{t.subtitle}</p>}
              {t.requirements.length > 0 && <p className="text-xs text-muted">Máy cần: {t.requirements.join(" · ")}</p>}
            </div>
            <CopyButton text={claudePrompt(t)} label="Sao chép câu lệnh" />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">Dán câu lệnh vào Claude Code, thêm thư mục hoặc kịch bản rồi gửi. Video xong sẽ hiện ở Dự án.</p>
    </section>
  );
}
