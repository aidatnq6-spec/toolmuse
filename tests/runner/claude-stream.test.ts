import { describe, it, expect } from "vitest";
import { parseStreamLine } from "@/runner/claude";

const assistant = (content: unknown[]) => JSON.stringify({ type: "assistant", message: { content } });

describe("parseStreamLine", () => {
  it("turns text into log lines and MUSE_STEP into the step", () => {
    expect(parseStreamLine(assistant([{ type: "text", text: "Đang đọc take\nMUSE_STEP: Cắt lời\n\n" }]))).toEqual({ step: "Cắt lời", log: ["Đang đọc take"] });
  });

  it("logs tool calls with their description", () => {
    expect(parseStreamLine(assistant([{ type: "tool_use", name: "Bash", input: { command: "python x.py", description: "Chạy engine" } }]))).toEqual({ log: ["▸ Bash: Chạy engine"] });
    expect(parseStreamLine(assistant([{ type: "tool_use", name: "Read", input: { file_path: "a" } }]))).toEqual({ log: ["▸ Read"] });
  });

  it("marks the end", () => {
    expect(parseStreamLine(JSON.stringify({ type: "result", is_error: false, result: "xong" }))).toEqual({ log: [], done: { isError: false } });
  });

  it("ignores noise", () => {
    expect(parseStreamLine("not json")).toEqual({ log: [] });
    expect(parseStreamLine(JSON.stringify({ type: "system", subtype: "init" }))).toEqual({ log: [] });
  });
});
