let cv: HTMLCanvasElement | null = null;

/** the width (px) a line of semi-bold UI text takes, for sizing a label or a text box to what it says */
export function textWidth(text: string, px: number, farsi = false): number {
  if (typeof document === "undefined") return text.length * px * 0.6;
  cv ??= document.createElement("canvas");
  const c = cv.getContext("2d");
  if (!c) return text.length * px * 0.6;
  c.font = `600 ${px}px ${farsi ? "Estedad, Inter" : "Inter, Estedad"}, sans-serif`;
  return Math.ceil(c.measureText(text).width);
}
