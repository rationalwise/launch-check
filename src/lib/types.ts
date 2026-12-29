export type Status = "fail" | "warn" | "pass" | "skip";

export type Result = {
  id: string;
  title: string;
  status: Status;
  // what we saw, in plain words
  found: string;
  // what to do about it, only when something is wrong
  fix?: string;
};

// everything we collected from the site, so the checks never touch the network
export type Snapshot = {
  url: string;
  status: number;
  headers: Record<string, string>;
  html: string;
  responseMs: number;
  scripts: { url: string; body: string }[];
  skippedScripts: number;
  // null means we couldn't find out
  httpRedirects: boolean | null;
  publicSourceMap: string | null;
  robotsTxt: string | null;
  hasFavicon: boolean;
  unknownPageStatus: number | null;
};

export type Verdict = "stop" | "caution" | "go";

export type Report = {
  url: string;
  checkedAt: string;
  verdict: Verdict;
  results: Result[];
  skippedScripts: number;
};
