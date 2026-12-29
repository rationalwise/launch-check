import Checker from "@/components/checker";
import { buildReport } from "@/lib/checks";
import { sample } from "@/lib/sample";

// built by the same checks as a real report, so the sample can't drift from them
const sampleReport = buildReport(sample, new Date("2026-12-29T09:00:00Z"));

export default function Page() {
  return <Checker sample={sampleReport} />;
}
