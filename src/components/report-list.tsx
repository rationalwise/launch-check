import type { Report, Status } from "@/lib/types";

const groups: { status: Status; heading: string }[] = [
  { status: "fail", heading: "Fix first" },
  { status: "warn", heading: "Worth fixing" },
  { status: "pass", heading: "Fine" },
  { status: "skip", heading: "Not checked" },
];

const marks: Record<Status, string> = {
  fail: "M6 6l12 12M18 6L6 18",
  warn: "M12 4.5v9M12 17.5v3",
  pass: "M5 12.5l5 5L19 7",
  skip: "M6 12h12",
};

export default function ReportList({ report, isSample }: { report: Report; isSample: boolean }) {
  return (
    <>
      {isSample && <p className="note">This is a sample report for an invented flower shop.</p>}
      {report.skippedScripts > 0 && (
        <p className="note">
          {report.skippedScripts} of the page&rsquo;s script files couldn&rsquo;t be read, so check those by hand.
        </p>
      )}
      {groups.map(({ status, heading }) => {
        const results = report.results.filter((result) => result.status === status);
        if (!results.length) return null;
        return (
          <section key={status} className={`group ${status}`}>
            <h2>{heading}</h2>
            <ul>
              {results.map((result) => (
                <li key={result.id}>
                  <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={marks[status]} />
                  </svg>
                  <div>
                    <h3>{result.title}</h3>
                    <p>{result.found}</p>
                    {result.fix && <p className="fix">{result.fix}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section className="limits">
        <h2>Check these yourself</h2>
        <p>These can&rsquo;t be seen from outside, so test them by hand.</p>
        <ul className="by-hand">
          <li>Sign in as one customer and try to open another customer&rsquo;s data.</li>
          <li>Sign up with a new email address and see if the welcome and password emails arrive.</li>
          <li>Pay with a real card, then refund it.</li>
          <li>Restore a backup of your database once, before you need to.</li>
        </ul>
      </section>
    </>
  );
}
