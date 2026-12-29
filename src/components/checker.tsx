"use client";

import { useRef, useState, type FormEvent } from "react";
import type { Report } from "@/lib/types";
import ReportList from "./report-list";
import Tag from "./tag";

export default function Checker({ sample }: { sample: Report }) {
  const [url, setUrl] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function check(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setReport(null);
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReport(data);
      setIsSample(false);
    } catch (problem) {
      setError(problem instanceof Error && problem.message ? problem.message : "Something went wrong. Try again.");
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  function showSample() {
    setError("");
    setReport(sample);
    setIsSample(true);
  }

  return (
    <div className="sheet">
      <header>
        <p className="name">Launch Check</p>
        <h1>Find the problems before your customers do.</h1>
        <p className="lead">
          Paste your app&rsquo;s address. You get a plain list of what to fix before launch, starting with the serious
          things.
        </p>
        <form onSubmit={check} noValidate>
          <label htmlFor="url">Your app&rsquo;s address</label>
          <div className="row">
            <input
              ref={input}
              id="url"
              name="url"
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="myapp.com"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? "problem" : undefined}
            />
            <button type="submit" disabled={busy}>
              {busy ? "Checking" : "Check my app"}
            </button>
          </div>
          {error && (
            <p id="problem" className="problem" role="alert">
              {error}
            </p>
          )}
        </form>
        {!isSample && !busy && (
          <button type="button" className="quiet" onClick={showSample}>
            Show a sample report
          </button>
        )}
      </header>

      <aside aria-live="polite">
        <Tag key={report ? report.url + report.checkedAt : busy ? "busy" : "blank"} report={report} busy={busy} />
      </aside>

      <main>
        {report ? (
          <ReportList report={report} isSample={isSample} />
        ) : (
          <section className="limits">
            <h2>What it looks at</h2>
            <p>
              Only what any visitor&rsquo;s browser can see: the page, its code and its settings. It doesn&rsquo;t sign
              in, fill in forms or guess at hidden files, so it is safe to run on a live site.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
