import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { Parser } from "htmlparser2";
import { UserError } from "@/lib/google/errors";

export type Article = { title: string; text: string };

export const MAX_ARTICLE = 20_000;
const MIN_ARTICLE = 200;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
/** Real pages nest well under 100 tags; parsing time grows with the square of this. */
const MAX_DEPTH = 1000;
const TIMEOUT_MS = 20_000;

const PASTE = "hãy dán nội dung bài viết vào thay cho link";
const fail = (reason: string, cause?: unknown) => new UserError(`${reason}, ${PASTE}`, cause);

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, bits, "ipv4");
// Tunnels that can carry an internal IPv4 address.
blocked.addSubnet("2001::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

/** True only for internet addresses: a user's link must never reach this server's own network. */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  return family === 6 && globalV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

const SKIP = new Set(["script", "style", "noscript", "template", "svg", "nav", "header", "footer", "aside", "form", "button", "select", "textarea", "iframe"]);
const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "li", "blockquote"]);

/** Readable text of a page: paragraphs inside <article> when it has enough of them, else every paragraph. */
export function extractArticle(html: string): Article {
  const all: string[] = [];
  const inside: string[] = [];
  let title = "";
  let ogTitle = "";
  let inTitle = false;
  let skip = 0;
  let article = 0;
  let block = 0;
  let depth = 0;
  let buf: string[] = [];
  const flush = () => {
    const line = buf.join("").replace(/\s+/g, " ").trim();
    buf = [];
    if (!line) return;
    all.push(line);
    if (article) inside.push(line);
  };
  const parser = new Parser({
    onopentag(name, attrs) {
      if (++depth > MAX_DEPTH) throw fail("Không đọc được trang này");
      if (name === "meta" && attrs.property === "og:title") ogTitle ||= attrs.content ?? "";
      if (name === "title") inTitle = true;
      if (SKIP.has(name)) skip++;
      if (name === "article") article++;
      if (BLOCKS.has(name)) {
        flush();
        block++;
      }
      if (name === "br") buf.push(" ");
    },
    ontext(text) {
      if (inTitle && !skip) title += text;
      else if (block && !skip) buf.push(text);
    },
    onclosetag(name) {
      depth--;
      if (name === "title") inTitle = false;
      if (BLOCKS.has(name)) {
        flush();
        block--;
      }
      if (name === "article") article--;
      if (SKIP.has(name)) skip--;
    },
  });
  parser.end(html);
  const text = inside.join("\n").length >= MIN_ARTICLE ? inside.join("\n") : all.join("\n");
  return { title: (ogTitle || title).replace(/\s+/g, " ").trim(), text: text.slice(0, MAX_ARTICLE) };
}

type Reply = { redirect: string } | { html: string };

function get(url: URL, allowed: (ip: string) => boolean, signal: AbortSignal): Promise<Reply> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !allowed(host)) return Promise.reject(new Error("internal address"));
  // Checked on the address actually connected to, so a name cannot resolve differently the second time.
  const lookup: LookupFunction = (name, options, cb) =>
    dnsLookup(name, { ...options, all: true }, (err, found) => {
      if (err) return cb(err, "", 0);
      if (!found.length || found.some((a) => !allowed(a.address))) return cb(new Error("internal address"), "", 0);
      if (options.all) (cb as unknown as (e: null, a: typeof found) => void)(null, found);
      else cb(null, found[0].address, found[0].family);
    });
  return new Promise((ok, no) => {
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      { lookup, signal, agent: false, headers: { "user-agent": "Mozilla/5.0", accept: "text/html", "accept-encoding": "gzip, br, deflate" } },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy();
          return ok({ redirect: res.headers.location });
        }
        if (status !== 200 || !/html/i.test(res.headers["content-type"] ?? "")) {
          res.destroy();
          return no(fail("Link này không phải trang bài viết đọc được"));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          chunks.push(c);
          if (size > MAX_BYTES) {
            no(fail("Trang này quá lớn"));
            res.destroy();
          }
        });
        res.on("error", no);
        res.on("end", () => {
          try {
            const body = Buffer.concat(chunks);
            const opts = { maxOutputLength: MAX_BYTES };
            const enc = res.headers["content-encoding"];
            const plain = enc === "gzip" ? gunzipSync(body, opts) : enc === "br" ? brotliDecompressSync(body, opts) : enc === "deflate" ? inflateSync(body, opts) : body;
            ok({ html: plain.toString("utf8") });
          } catch (err) {
            no(err);
          }
        });
      },
    );
    req.on("error", no);
  });
}

/** Downloads a web article. `allowed` decides which IP addresses may be contacted (tests only override it). */
export async function fetchArticle(link: string, allowed: (ip: string) => boolean = isPublicAddress): Promise<Article> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let url = new URL(link);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (url.protocol !== "http:" && url.protocol !== "https:") throw fail("Link không hợp lệ");
      const reply = await get(url, allowed, signal);
      if ("redirect" in reply) {
        url = new URL(reply.redirect, url);
        continue;
      }
      const article = extractArticle(reply.html);
      if (article.text.length < MIN_ARTICLE) throw fail("Không tìm thấy nội dung bài viết trong link này");
      return article;
    }
    throw fail("Link này chuyển hướng quá nhiều lần");
  } catch (err) {
    throw err instanceof UserError ? err : fail("Không mở được link bài viết", err);
  }
}
