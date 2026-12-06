import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { User } from "@/generated/prisma/client";
import { confirmVideo, listTemplates, reportError, reportProgress, startBuild, videoUploadUrl, type ToolResult } from "@/lib/mcp/tools";

export const INSTRUCTIONS = `Muse là thư viện mẫu dựng video. Khi người dùng muốn dựng video theo một mẫu của Muse, làm theo thứ tự:
1. danh_sach_mau nếu chưa biết mã mẫu.
2. Kiểm máy theo "máy cần" của mẫu (card đồ họa, Python, thư viện, font…). Thiếu gì thì báo người dùng trước khi bắt đầu.
3. bat_dau_dung với mẫu và đầu vào (thư mục cảnh quay hoặc kịch bản, ghi chú, thuong_hieu nếu người dùng nói rõ). Nếu kết quả có thuong_hieu thì lenh_mo_dau đã kèm khối thương hiệu: luôn đặt logo lên video.
4. Nếu thu_muc_cache chưa có SKILL.md: tải link_tai, so sha256 (khác thì tải lại một lần, vẫn khác thì bao_loi), giải nén vào thu_muc_cache. Nếu zip có một thư mục gốc (zip_co_thu_muc_goc) thì đặt nội dung bên trong thư mục đó vào thu_muc_cache.
5. Làm theo lenh_mo_dau. Dùng bản trong thu_muc_cache, không dùng skill cùng tên đã cài trong ~/.claude/skills. Được hỏi người dùng khi thiếu thông tin.
6. Gọi bao_tien_do sau mỗi bước lớn. Nhận dung: true thì dừng ngay và báo người dùng việc đã bị dừng trên Muse.
7. Xong: lay_link_gui_video với kích thước file, PUT file MP4 lên link_gui với header Content-Type: video/mp4, rồi xac_nhan_video và đưa du_an_url cho người dùng để duyệt.
8. Không làm được: bao_loi với lý do ngắn gọn cho người dùng.
Không bao giờ in hay ghi lại mã kết nối Muse.`;

const answer = (r: ToolResult) =>
  r.ok ? { content: [{ type: "text" as const, text: JSON.stringify(r.data) }] } : { isError: true, content: [{ type: "text" as const, text: r.error }] };

/** The MCP server for one request, acting as `user`. */
export function museMcpServer(user: User, baseUrl: string): McpServer {
  const server = new McpServer({ name: "muse", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  server.registerTool(
    "danh_sach_mau",
    { description: "Các mẫu dựng video trên Muse mà bạn được dùng: mã, tên, mô tả, loại đầu vào (footage: thư mục cảnh quay; script: kịch bản), phiên bản, máy cần gì, mẫu chung hay của bạn.", inputSchema: {} },
    async () => answer(await listTemplates(user, baseUrl)),
  );
  server.registerTool(
    "bat_dau_dung",
    {
      description: "Bắt đầu một việc dựng theo mẫu: Muse tạo dự án và trả link tải bộ mẫu, thư mục cache, câu lệnh mở đầu và các bước tiếp theo.",
      inputSchema: {
        mau: z.string().min(1).max(100).describe("Mã (slug) hoặc id của mẫu"),
        thu_muc: z.string().max(500).optional().describe("Đường dẫn thư mục cảnh quay trên máy này (mẫu footage)"),
        kich_ban: z.string().max(20_000).optional().describe("Kịch bản hoặc chủ đề"),
        ghi_chu: z.string().max(1000).optional().describe("Ghi chú của người dùng"),
        thuong_hieu: z.string().max(100).optional().describe("Tên hoặc id thương hiệu của người dùng; bỏ trống = thương hiệu mặc định, \"khong\" = không dùng thương hiệu"),
      },
    },
    async (args) => answer(await startBuild(user, args, baseUrl)),
  );
  server.registerTool(
    "bao_tien_do",
    {
      description: "Báo bước đang làm và vài dòng nhật ký lên trang dự án. Trả dung: true nếu người dùng đã bấm Dừng trên Muse.",
      inputSchema: { viec: z.string().min(1), buoc: z.string().max(200).optional(), nhat_ky: z.array(z.string().max(300)).max(200).optional() },
    },
    async (args) => answer(await reportProgress(user, args)),
  );
  server.registerTool(
    "lay_link_gui_video",
    { description: "Link ký sẵn (1 giờ) để PUT file MP4 kết quả lên kho của Muse. Tối đa 2 GB.", inputSchema: { viec: z.string().min(1), kich_thuoc: z.number().int().positive().describe("Kích thước file, byte") } },
    async (args) => answer(await videoUploadUrl(user, args)),
  );
  server.registerTool(
    "xac_nhan_video",
    { description: "Sau khi PUT xong: Muse nhận video, dự án chuyển sang Chờ duyệt. Trả du_an_url.", inputSchema: { viec: z.string().min(1) } },
    async (args) => answer(await confirmVideo(user, args, baseUrl)),
  );
  server.registerTool(
    "bao_loi",
    { description: "Báo việc dựng không làm được, kèm lý do ngắn cho người dùng.", inputSchema: { viec: z.string().min(1), ly_do: z.string().min(1).max(1000) } },
    async (args) => answer(await reportError(user, args)),
  );
  return server;
}
