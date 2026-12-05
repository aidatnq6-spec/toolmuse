import type { TemplateInfo } from "@/lib/build/catalog";

export const concept02: TemplateInfo = {
  id: "concept-02-lam-phat-long",
  name: "Concept 02 · Lâm Phát Long",
  subtitle: "Chữ 3 tầng né mặt",
  badge: "Standalone GPU",
  version: "1.6.0",
  order: 20,
  starterPrompt: "/concept-02-lam-phat-long Dựng video từ đường dẫn thư mục:",
  input: "footage",
  needsResolve: false,
};

export const animation02: TemplateInfo = {
  id: "video-ai-animation-dang-02",
  name: "video-ai-animation-dang-02",
  subtitle: "Neon Stickman",
  badge: "",
  version: "",
  order: 1000,
  starterPrompt: "/video-ai-animation-dang-02",
  input: "script",
  needsResolve: false,
};

export const machine = { claude: true, gpu: "NVIDIA GeForce RTX 4070", resolveRunning: false };

export const bearer = (token: string | null, body?: unknown) =>
  new Request("http://localhost/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
