import { redirect } from "next/navigation";
import { resultHref } from "@/lib/results";

/** Old address: image sets now live under Kết quả. */
export default function OldImagesPage() {
  redirect(resultHref("anh"));
}
