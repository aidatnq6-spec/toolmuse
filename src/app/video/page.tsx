import { redirect } from "next/navigation";

/** Old address: videos now live under Kết quả. */
export default function OldVideosPage() {
  redirect("/ket-qua");
}
