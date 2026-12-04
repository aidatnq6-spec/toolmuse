import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { extractArticle, fetchArticle, isPublicAddress } from "@/lib/project/article";

const P = "Phố cổ Hội An những ngày cuối năm đông khách hơn hẳn, nhiều quán phải mở thêm bàn ngoài hiên. ";
const page = `<html><head><title>Tiêu đề phụ</title><meta property="og:title" content="Hội An đông khách"><script>var x="<p>rác</p>"</script></head>
<body><nav><ul><li>Trang chủ</li></ul></nav><article><h1>Hội An đông khách</h1><p>${P.repeat(3)}</p><p>Giá phòng tăng <b>20%</b> &amp; kín chỗ.</p></article><p>Tin khác</p><footer><p>Bản quyền</p></footer></body></html>`;

describe("extractArticle", () => {
  it("keeps the article's text and title, and drops menus, scripts and footers", () => {
    const a = extractArticle(page);
    expect(a.title).toBe("Hội An đông khách");
    expect(a.text).toContain("Giá phòng tăng 20% & kín chỗ.");
    for (const junk of ["rác", "Trang chủ", "Tin khác", "Bản quyền"]) expect(a.text).not.toContain(junk);
  });

  it("stays fast on hostile markup", () => {
    const t = Date.now();
    extractArticle("<script".repeat(300_000));
    expect(() => extractArticle("<p><div>".repeat(100_000))).toThrow();
    expect(Date.now() - t).toBeLessThan(5000);
  });
});

describe("isPublicAddress", () => {
  it("accepts internet addresses and refuses internal ones", () => {
    for (const ip of ["8.8.8.8", "113.161.1.1", "2606:4700:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of ["127.0.0.1", "10.0.0.5", "172.18.0.2", "192.168.1.1", "169.254.169.254", "100.102.24.58", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "abc"])
      expect(isPublicAddress(ip), ip).toBe(false);
  });
});

describe("fetchArticle", () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === "/moved") return void res.writeHead(302, { location: "/post" }).end();
      if (req.url === "/loop") return void res.writeHead(302, { location: "/loop" }).end();
      if (req.url === "/inside") return void res.writeHead(302, { location: "http://10.0.0.5/secret" }).end();
      if (req.url === "/short") return void res.writeHead(200, { "content-type": "text/html" }).end("<p>Ngắn</p>");
      if (req.url === "/pdf") return void res.writeHead(200, { "content-type": "application/pdf" }).end("x");
      if (req.url === "/big") return void res.writeHead(200, { "content-type": "text/html" }).end("<p>" + "a".repeat(6 * 1024 * 1024));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-encoding": "gzip" }).end(gzipSync(page));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());
  const local = (ip: string) => ip === "127.0.0.1";

  it("reads a compressed page, following redirects", async () => {
    expect((await fetchArticle(`${base}/moved`, local)).title).toBe("Hội An đông khách");
  });

  it("never connects to an internal address, by IP, by name or by redirect", async () => {
    const port = new URL(base).port;
    for (const url of [`${base}/post`, `http://localhost:${port}/post`, `http://2130706433:${port}/post`, `http://[::ffff:127.0.0.1]:${port}/post`])
      await expect(fetchArticle(url), url).rejects.toMatchObject({ userMessage: expect.stringContaining("Không mở được link") });
    await expect(fetchArticle(`${base}/inside`, local)).rejects.toMatchObject({ userMessage: expect.stringContaining("Không mở được link") });
  });

  it("gives a Vietnamese reason for pages it cannot use", async () => {
    for (const path of ["/short", "/pdf", "/loop", "/big"])
      await expect(fetchArticle(base + path, local), path).rejects.toMatchObject({ userMessage: expect.stringContaining("dán nội dung") });
    await expect(fetchArticle("file:///etc/passwd", local)).rejects.toMatchObject({ userMessage: expect.stringContaining("dán nội dung") });
  });
});
