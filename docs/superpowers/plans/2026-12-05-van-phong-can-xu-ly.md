# Văn phòng 3D "Cần xử lý" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Opening the 3D office shows at once which videos are failing or waiting for review.

**Architecture:** A pure function `projectFaults()` decides which failures still matter; `buildOfficeSnapshot()` turns faults and review-stage projects into one `attention` list plus `errorCount` per room. The client draws a strip above the 3D scene and a red mark on the room's first robot. No schema change.

**Tech Stack:** Next.js 15, Prisma 7 / Postgres, react-three-fiber, vitest (run from PowerShell).

**Spec:** `docs/superpowers/specs/2026-12-05-van-phong-can-xu-ly-design.md`

## Global Constraints
- All user-facing text is Vietnamese.
- The snapshot never contains prompts, dialogue, config, storage keys or URLs; emails are masked.
- One row per project; errors before reviews; newest first in each group.

## Review Focus
1. Script re-run failed, but a video was finished afterwards: no error row.
2. Render failed, then the script was redone (scenes have no clips yet): no stale render error.
3. Image failed but the scene has a Flow clip: no error row.
4. First script failed, project is still a draft with no scenes: the error row still shows.
5. Project belongs to another account: row shows, `mine` is false, no "Mở" link.

### Task 1: Faults and attention list
**Files:** Modify `src/lib/admin/office.ts`, `src/app/api/admin/office/route.ts`. Test: `tests/lib/office-attention.test.ts`, existing office tests.

**Produces:**
- `type Fault = { room: "script" | "image" | "video" | "render"; message: string; sceneIndex: number | null }`
- `projectFaults(p: FaultInput): Fault[]`, earliest step first
- `type AttentionItem = { projectId; title; userEmail; mine: boolean; kind: "error" | "review"; message: string | null; sceneIndex: number | null; more: number; at: string }`
- `OfficeSnapshot.attention: AttentionItem[]`, `OfficeRoom.errorCount: number`
- `buildOfficeSnapshot(viewerId: string | null, now?: Date)`

- [ ] Write failing tests: each fault kind, the five Review Focus cases, ordering, error wins over review, no leaked data
- [ ] Run them (FAIL), implement, run again with the existing office tests (PASS)

### Task 2: Strip and red mark
**Files:** Create `src/components/office/AttentionBar.tsx`. Modify `OfficeView.tsx`, `OfficeScene.tsx`, `Agent.tsx`.

- [ ] Strip: "🔴 Lỗi (n)" rows then "🟡 Chờ duyệt (n)" rows, "Mở" link only when `mine`; empty text "Không có video nào lỗi hay chờ duyệt"
- [ ] Red mark with the error count above the first robot of a room whose `errorCount > 0`
- [ ] `npm run lint`, `npx tsc --noEmit`, full test run, then look at the real page in a browser
