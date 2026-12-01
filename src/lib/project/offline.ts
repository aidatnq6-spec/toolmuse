import type { ProjectConfig } from "@/lib/project/options";
import type { Script } from "@/lib/google/script";
import { fixHashtagYears, normalizeHashtags } from "@/lib/google/caption";
import { upcomingTetYear } from "@/lib/project/dates";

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

export function offlineScript(c: ProjectConfig): Script {
  const x = PARTICLES[c.region];
  const p = c.productName;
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

export function offlineCaption(c: ProjectConfig, now = new Date()): { caption: string; hashtags: string[] } {
  const x = PARTICLES[c.region];
  const tet = upcomingTetYear(now);
  const caption = `${c.productName} xinh xắn, chất lượng, hợp trang trí và làm quà Tết ${tet}. Bấm giỏ hàng chốt đơn liền ${x.soft} ${x.call}!`;
  const tags = [slug(c.productName), "trangtritet", `tet${tet}`, "quatet", "xuhuong", "reviewsanpham", "muasam"];
  return { caption, hashtags: fixHashtagYears(normalizeHashtags(tags), now) };
}
