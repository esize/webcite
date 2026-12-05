import { ImageResponse } from "next/og";
import { BRAND_COLOR, SITE_NAME } from "./site";

export const OG_SIZE = { width: 1200, height: 630 };

/** A link preview card: the WebCite mark, a large title and a line under it. */
export function ogCard({ title, subtitle, headers }: { title: string; subtitle: string; headers?: Record<string, string> }) {
  const fontSize = title.length > 80 ? 56 : title.length > 40 ? 68 : 84;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#fafafa",
          color: "#171717",
          borderTop: `16px solid ${BRAND_COLOR}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 16,
              background: BRAND_COLOR,
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 40,
              fontWeight: 700,
            }}
          >
            W
          </div>
          <div style={{ fontSize: 40, fontWeight: 700 }}>{SITE_NAME}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1 }}>
            {title.length > 140 ? `${title.slice(0, 139)}…` : title}
          </div>
          <div style={{ fontSize: 32, color: "#525252" }}>{subtitle}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE, headers },
  );
}
