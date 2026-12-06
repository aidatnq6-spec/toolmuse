import { describe, it, expect } from "vitest";
import { settingsHref, settingsTab, tabOfHash } from "@/lib/settings-tabs";

describe("settings tabs", () => {
  it("opens Tài khoản by default and the tab named in ?muc=", () => {
    expect(settingsTab(undefined)).toBe("tai-khoan");
    expect(settingsTab("khoa-api")).toBe("khoa-api");
    expect(settingsTab("la")).toBe("tai-khoan");
  });

  it("knows which tab holds each old #section link", () => {
    expect(tabOfHash("#thue-bao")).toBe("tai-khoan");
    expect(tabOfHash("#dang-tu-dong")).toBe("dang-tu-dong");
    expect(tabOfHash("#ket-noi-claude")).toBe("dung-theo-mau");
    expect(tabOfHash("#mau-cua-toi")).toBe("dung-theo-mau");
    expect(tabOfHash("#may-dung")).toBe("dung-theo-mau");
    expect(tabOfHash("#khong-co")).toBeNull();
    expect(tabOfHash("")).toBeNull();
  });

  it("links straight to the tab of a section", () => {
    expect(settingsHref("may-dung")).toBe("/cai-dat?muc=dung-theo-mau#may-dung");
    expect(settingsHref("thue-bao")).toBe("/cai-dat?muc=tai-khoan#thue-bao");
  });
});
