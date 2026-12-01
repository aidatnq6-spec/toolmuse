"use client";
import { useEffect, useState } from "react";
import { Button, Card, ErrorText, Field, Spinner, api, inputClass, jsonInit } from "@/components/ui";
import type { StepProps } from "@/components/wizard/Wizard";

type Edit = { id: string; description: string; camera: string; action: string; dialogue: string };
const toEdits = (scenes: StepProps["data"]["scenes"]): Edit[] =>
  scenes.map(({ id, description, camera, action, dialogue }) => ({ id, description, camera, action, dialogue }));

export function StepScript({ data, refresh, next }: StepProps) {
  const [edits, setEdits] = useState<Edit[]>(() => toEdits(data.scenes));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const scripting = data.project.status === "scripting";
  const jobError = data.scriptJob?.status === "failed" ? data.scriptJob.error : undefined;
  const sceneIds = data.scenes.map((s) => s.id).join();

  // Reload the editor when a new script arrives.
  useEffect(() => setEdits(toEdits(data.scenes)), [sceneIds]); // eslint-disable-line react-hooks/exhaustive-deps

  async function generate() {
    if (data.scenes.length && !confirm("Lập lại kịch bản sẽ xóa các cảnh, ảnh và video hiện có. Tiếp tục?")) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/projects/${data.project.id}/script`, { method: "POST" });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveAndNext() {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/projects/${data.project.id}/script`, jsonInit("PUT", { scenes: edits }));
      await refresh();
      next();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const update = (i: number, k: keyof Edit, v: string) => setEdits((p) => p.map((e, j) => (j === i ? { ...e, [k]: v } : e)));

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-muted">
          {scripting ? "Muse đang viết kịch bản…" : data.scenes.length ? "Bạn có thể sửa mô tả và lời thoại từng cảnh." : "Bấm để Muse viết kịch bản theo cấu hình."}
        </p>
        {scripting ? <Spinner /> : (
          <Button variant={data.scenes.length ? "secondary" : "primary"} busy={busy} disabled={!data.project.configValid} onClick={generate}>
            {data.scenes.length ? "Lập lại kịch bản" : "Lập kịch bản"}
          </Button>
        )}
      </Card>
      <ErrorText>{error ?? jobError}</ErrorText>
      {!scripting &&
        edits.map((e, i) => (
          <Card key={e.id} className="grid gap-3 sm:grid-cols-2">
            <p className="font-medium sm:col-span-2">Cảnh {i + 1}</p>
            <Field label="Mô tả hình ảnh">
              <textarea className={inputClass} rows={3} value={e.description} onChange={(ev) => update(i, "description", ev.target.value)} />
            </Field>
            <Field label="Lời thoại">
              <textarea className={inputClass} rows={3} value={e.dialogue} onChange={(ev) => update(i, "dialogue", ev.target.value)} />
            </Field>
            <Field label="Góc máy">
              <input className={inputClass} value={e.camera} onChange={(ev) => update(i, "camera", ev.target.value)} />
            </Field>
            <Field label="Hành động">
              <input className={inputClass} value={e.action} onChange={(ev) => update(i, "action", ev.target.value)} />
            </Field>
          </Card>
        ))}
      {!scripting && edits.length > 0 && (
        <Button className="self-end" busy={busy} onClick={saveAndNext}>
          Lưu và tiếp tục
        </Button>
      )}
    </div>
  );
}
