const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  silver: [192, 192, 192],
  red: [255, 0, 0],
  darkred: [139, 0, 0],
  crimson: [220, 20, 60],
  firebrick: [178, 34, 34],
  indianred: [205, 92, 92],
  maroon: [128, 0, 0],
  tomato: [255, 99, 71],
  orangered: [255, 69, 0],
  orange: [255, 165, 0],
  gold: [255, 215, 0],
  yellow: [255, 255, 0],
  green: [0, 128, 0],
  darkgreen: [0, 100, 0],
  lime: [0, 255, 0],
  limegreen: [50, 205, 50],
  teal: [0, 128, 128],
  blue: [0, 0, 255],
  navy: [0, 0, 128],
  darkblue: [0, 0, 139],
  royalblue: [65, 105, 225],
  dodgerblue: [30, 144, 255],
  deepskyblue: [0, 191, 255],
  skyblue: [135, 206, 235],
  purple: [128, 0, 128],
  violet: [238, 130, 238],
  pink: [255, 192, 203],
  brown: [165, 42, 42],
};

export type ParsedColor = { css: string; rgb: [number, number, number] };

function fromHex(hex: string): [number, number, number] | null {
  const digits = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
  const values = [0, 2, 4].map((index) => Number.parseInt(digits.slice(index, index + 2), 16));
  return values.some(Number.isNaN) ? null : (values as [number, number, number]);
}

/** Accepts named, hex and rgb() colors. Anything else is ignored. */
export function parseColor(option: string | null): ParsedColor | null {
  const value = option?.trim().toLowerCase() ?? "";

  const named = NAMED[value];
  if (named) return { css: `rgb(${named.join(" ")})`, rgb: named };

  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (hex) {
    const rgb = fromHex(hex[1].slice(0, hex[1].length >= 6 ? 6 : 3));
    return rgb && { css: `rgb(${rgb.join(" ")})`, rgb };
  }

  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/.exec(value);
  if (rgb) {
    const channels = rgb.slice(1, 4).map(Number) as [number, number, number];
    if (channels.every((channel) => channel <= 255)) {
      return { css: `rgb(${channels.join(" ")})`, rgb: channels };
    }
  }
  return null;
}

/** Covers the shades of red used to mark removed text. */
export function isRed(color: ParsedColor | null): boolean {
  if (!color) return false;
  const [red, green, blue] = color.rgb;
  return red >= 120 && green <= 110 && blue <= 110 && red - Math.max(green, blue) >= 70;
}
