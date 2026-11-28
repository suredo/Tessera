// Docs: docs/code/web/package.md
// A day as the redesign's pages say one: "Nov 12", with the year only when it isn't this one
// ("Jan 1, 2020"). The drawer, Settings and the trash all use it, so a day reads the same on each.

const thisYear = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const otherYear = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export const shortDate = (when: Date, now = new Date()): string =>
  (when.getFullYear() === now.getFullYear() ? thisYear : otherYear).format(when);
