import type { Report, Status } from "@/lib/types";

const words = {
  stop: "Do not launch yet",
  caution: "Nearly ready",
  go: "No problems found",
};

// The tag that hangs on scaffolding: red means keep off, yellow means take care, green means go.
export default function Tag({ report, busy }: { report: Report | null; busy: boolean }) {
  const count = (status: Status) => report?.results.filter((r) => r.status === status).length;
  const rows: [string, string | number | undefined][] = [
    ["Site", report && new URL(report.url).host],
    ["Fix first", count("fail")],
    ["Worth fixing", count("warn")],
    ["Fine", count("pass")],
  ].map(([label, value]) => [label as string, value ?? undefined]);

  return (
    <div className={`hanger ${report ? "arrived" : ""}`}>
      <svg className="string" viewBox="0 0 40 120" aria-hidden="true">
        <path d="M20 0 C8 40 9 80 20 118 C31 80 32 40 20 0" />
      </svg>
      <div className={`tag ${report?.verdict ?? "blank"}`}>
        <span className="hole" aria-hidden="true" />
        <p className="verdict">{report ? words[report.verdict] : busy ? "Checking your app" : "Not checked"}</p>
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value ?? <span className="visually-hidden">Not known yet</span>}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
