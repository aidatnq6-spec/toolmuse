import type { ProjectConfig } from "@/lib/project/options";
import type { Script } from "@/lib/google/script";
import { fixHashtagYears, normalizeHashtags } from "@/lib/google/caption";
import { upcomingTetYear } from "@/lib/project/dates";
import { legacyCtx, productLabel, promptMode, type ProductCtx } from "@/lib/project/product";

/**
 * MEDIA_MODE=offline: a template script and caption made without any Google call,
 * so the whole flow can be tested before the Google account has credit.
 */

type Particles = { soft: string; look: string; call: string };

const PARTICLES: Record<ProjectConfig["region"], Particles> = {
  nam: { soft: "nha", look: "nè", call: "mấy bà ơi" },
  bac: { soft: "nhé", look: "này", call: "cả nhà ơi" },
  tay: { soft: "nghen", look: "nè", call: "bà con ơi" },
};

const OPENERS: Record<ProjectConfig["hook"], (p: string, x: Particles) => string> = {
  auto: (p, x) => `Xem ${p} xinh chưa ${x.look}!`,
  cau_hoi: (p, x) => `${x.call[0].toUpperCase()}${x.call.slice(1)}, đã có ${p} chưa?`,
  bat_ngo: (p, x) => `Trời ơi, ${p} đẹp hơn mình nghĩ luôn ${x.look}!`,
  van_de: (p, x) => `Nhà còn trống trải quá, phải có ${p} mới được ${x.soft}.`,
  gia_soc: (p, x) => `${p} đang giá sốc ${x.look}, xem liền ${x.soft}!`,
};

const MIDDLE = [
  (p: string, x: Particles) => `Cận cảnh ${p}, chất liệu đẹp, cầm là thích liền ${x.look}.`,
  (_p: string, x: Particles) => `Đặt trong nhà là thấy sang hẳn lên ${x.soft}.`,
  (_p: string, x: Particles) => `Làm quà tặng cũng hợp lắm ${x.look}.`,
  (_p: string, x: Particles) => `Chi tiết tỉ mỉ, nhìn kỹ mới thấy đẹp ${x.look}.`,
];

const CLOSER = (p: string, x: Particles) => `Bấm giỏ hàng rinh ${p} về liền ${x.soft} ${x.call}!`;

const TITLES = { first: "Mở đầu gây chú ý", middle: ["Cận cảnh sản phẩm", "Đặt trong không gian", "Gợi ý làm quà", "Chi tiết nổi bật"], last: "Chốt đơn" };

/** Splits a verbatim script into `n` parts on sentence boundaries, keeping every word. */
function splitVerbatim(text: string, n: number): string[] {
  const sentences = text.trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
  const parts: string[][] = Array.from({ length: n }, () => []);
  sentences.forEach((s, i) => parts[Math.min(n - 1, Math.floor((i * n) / sentences.length))].push(s));
  return parts.map((p) => p.join(" "));
}

export function offlineScript(c: ProjectConfig, product: ProductCtx = legacyCtx(c)): Script {
  if (promptMode(c.templateId, product) !== "sales") return offlineIdeaScript(c, product);
  const x = PARTICLES[c.region];
  const p = productLabel(product);
  const n = c.sceneCount;
  const verbatim = c.speechMode === "nguyen_van" && c.verbatimScript ? splitVerbatim(c.verbatimScript, n) : null;

  const scenes = Array.from({ length: n }, (_, i) => {
    const isFirst = i === 0;
    const isLast = i === n - 1 && n > 1;
    const title = isFirst ? TITLES.first : isLast ? TITLES.last : TITLES.middle[(i - 1) % TITLES.middle.length];
    const line = isFirst ? OPENERS[c.hook](p, x) : isLast ? CLOSER(p, x) : MIDDLE[(i - 1) % MIDDLE.length](p, x);
    const dialogue = !c.dialogue ? "" : verbatim ? verbatim[i] : line;
    const who = c.faceMode === "pov" ? "Bàn tay người dùng" : "Nhân vật";
    return {
      title,
      description: `${who} cùng ${p}, ${title.toLowerCase()}, phong cách ${c.visualStyle.toLowerCase()}, ${c.mood.toLowerCase()}.`,
      camera: isFirst ? "Trung cảnh, nhìn thẳng camera" : isLast ? "Trung cảnh, nhân vật hướng về camera" : "Cận cảnh sản phẩm",
      action: isFirst ? "Giơ sản phẩm lên và mỉm cười" : isLast ? "Chỉ tay xuống giỏ hàng" : "Xoay sản phẩm cho thấy chi tiết",
      dialogue,
    };
  });

  return {
    globalStyle: `${c.visualStyle}, ánh sáng tự nhiên ấm áp, bối cảnh gọn gàng làm nổi bật ${p}, thần thái ${c.mood.toLowerCase()}. (Kịch bản mẫu offline)`,
    scenes,
  };
}

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase();

export function offlineCaption(c: ProjectConfig, now = new Date(), product: ProductCtx = legacyCtx(c)): { caption: string; hashtags: string[] } {
  const x = PARTICLES[c.region];
  const mode = promptMode(c.templateId, product);
  if (mode !== "sales") {
    const lead = c.idea.trim() || "Một khoảnh khắc nhỏ thôi mà thương ghê";
    const caption = `${lead} — xem tới cuối ${x.soft} ${x.call}!${mode === "soft" ? " Món trong video: link ở giỏ hàng/bio." : ""}`;
    return { caption, hashtags: normalizeHashtags(["xuhuong", "fyp", "viral", "trending"]) };
  }
  const tet = upcomingTetYear(now);
  const caption = `${productLabel(product)} xinh xắn, chất lượng, hợp trang trí và làm quà Tết ${tet}. Bấm giỏ hàng chốt đơn liền ${x.soft} ${x.call}!`;
  const tags = [slug(c.productName), "trangtritet", `tet${tet}`, "quatet", "xuhuong", "reviewsanpham", "muasam"];
  return { caption, hashtags: fixHashtagYears(normalizeHashtags(tags), now) };
}

const IDEA_TITLES = { first: "Mở đầu gây tò mò", middle: ["Khoảnh khắc đẹp", "Bất ngờ nhỏ", "Chậm lại một chút"], last: "Kết có dư âm" };
const IDEA_MIDDLE = [
  (x: Particles) => `Nhìn khoảnh khắc này mà thương ghê ${x.look}.`,
  (x: Particles) => `Đi chậm lại một chút cho bình yên ${x.soft}.`,
  (x: Particles) => `Có những ngày chỉ cần vậy thôi ${x.look}.`,
];

/** Idea template offline: scenes built from the idea; a product, if any, only shows up in one middle scene. */
function offlineIdeaScript(c: ProjectConfig, product: ProductCtx): Script {
  const x = PARTICLES[c.region];
  const n = c.sceneCount;
  const idea = c.idea.trim() || "một khoảnh khắc đời thường";
  const soft = promptMode(c.templateId, product) === "soft";
  const verbatim = c.speechMode === "nguyen_van" && c.verbatimScript ? splitVerbatim(c.verbatimScript, n) : null;
  const who = c.faceMode === "pov" ? "Góc nhìn thứ nhất" : "Nhân vật";
  const call = `${x.call[0].toUpperCase()}${x.call.slice(1)}`;

  const scenes = Array.from({ length: n }, (_, i) => {
    const isFirst = i === 0;
    const isLast = i === n - 1 && n > 1;
    const title = isFirst ? IDEA_TITLES.first : isLast ? IDEA_TITLES.last : IDEA_TITLES.middle[(i - 1) % IDEA_TITLES.middle.length];
    const line = isFirst ? `${call}, xem cái này ${x.look}!` : isLast ? `Thấy hay thì thả tim ${x.soft} ${x.call}!` : IDEA_MIDDLE[(i - 1) % IDEA_MIDDLE.length](x);
    const showsProduct = soft && i === Math.min(1, n - 1);
    return {
      title,
      description: `${who} trong cảnh: ${idea}, ${title.toLowerCase()}${showsProduct ? `, có ${productLabel(product)} xuất hiện tự nhiên` : ""}, phong cách ${c.visualStyle.toLowerCase()}, ${c.mood.toLowerCase()}.`,
      camera: isFirst ? "Trung cảnh" : isLast ? "Toàn cảnh" : "Cận cảnh",
      action: "Nhân vật di chuyển tự nhiên",
      dialogue: !c.dialogue ? "" : verbatim ? verbatim[i] : line,
    };
  });

  return {
    globalStyle: `${c.visualStyle}, ánh sáng tự nhiên, bối cảnh theo ý tưởng: ${idea}, thần thái ${c.mood.toLowerCase()}. (Kịch bản mẫu offline)`,
    scenes,
  };
}
