/** when a board was last changed: always the date (the year too when it is not this one), then the time */
export const when = (ts: number, fa: boolean) => {
  const d = new Date(ts);
  const loc = fa ? "fa-IR-u-nu-arabext" : undefined;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString(loc, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time}`;
};
