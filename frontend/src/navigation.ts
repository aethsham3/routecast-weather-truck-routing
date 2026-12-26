export type Page = "landing" | "planner";

// Landing (overview) and planner dashboard are separate views, deep-linkable
// by hash so the dashboard can be opened directly at #planner.
export function pageFromHash(hash: string): Page {
  return hash === "#planner" ? "planner" : "landing";
}
export function hashForPage(page: Page): string {
  return page === "planner" ? "#planner" : "#overview";
}
