import { ImageResponse } from "next/og";

// The card that LinkedIn, WhatsApp, X, Slack and others show when the link is shared.
export const alt = "Divider: split shared expenses with friends. No ads, no daily limits.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = {
  ink: "#09090c",
  card: "#141419",
  card2: "#1c1c23",
  line: "#272730",
  text: "#f5f5f7",
  muted: "#8d8d99",
  brand: "#ff3b5c",
  brand2: "#ff7a45",
  owed: "#2ad39b",
  owe: "#ffab4c",
};

type Font = { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" };

// Every character the card uses, apart from ₹: printable ASCII plus − and ·.
const GLYPHS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("") + "−·";

/**
 * A Google font as one file holding just the given glyphs. Outfit (the app's font)
 * has no ₹, so ₹ comes from Noto Sans, the way phones fill it in from a system font.
 */
async function googleFont(family: string, name: string, weight: 400 | 700, text: string): Promise<Font[]> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`, {
        // An old browser string makes Google Fonts answer with WOFF, which the
        // image renderer can read, rather than WOFF2, which it can't.
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1) AppleWebKit/534.30 (KHTML, like Gecko) Safari/534.30" },
      })
    ).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:woff|truetype|opentype)'\)/)?.[1];
    if (!url) return [];
    return [{ name, data: await (await fetch(url)).arrayBuffer(), weight, style: "normal" }];
  } catch {
    return []; // fall back to the renderer's built-in font
  }
}

function Row({ name, note, amount, color }: { name: string; note: string; amount: string; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 0", borderTop: `1px solid ${C.line}` }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 44,
          height: 44,
          borderRadius: 22,
          background: C.card2,
          color: C.text,
          fontSize: 20,
          fontWeight: 700,
        }}
      >
        {name[0]}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <span style={{ fontSize: 21, fontWeight: 700, color: C.text }}>{name}</span>
        <span style={{ fontSize: 16, color: C.muted }}>{note}</span>
      </div>
      <span style={{ fontSize: 21, fontWeight: 700, color }}>{amount}</span>
    </div>
  );
}

export default async function OpenGraphImage() {
  const fonts = (
    await Promise.all([
      googleFont("Outfit", "Outfit", 400, GLYPHS),
      googleFont("Outfit", "Outfit", 700, GLYPHS),
      googleFont("Noto+Sans", "Rupee", 400, "₹"),
      googleFont("Noto+Sans", "Rupee", 700, "₹"),
    ])
  ).flat();

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          background: C.ink,
          ...(fonts.length ? { fontFamily: "Outfit, Rupee" } : {}),
          color: C.text,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Ambient glows, as on the welcome screen */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: 1200,
            height: 420,
            backgroundImage: "linear-gradient(180deg, rgba(255,59,92,0.16), rgba(255,59,92,0))",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: -480,
            right: -420,
            width: 1000,
            height: 1000,
            background: "radial-gradient(circle, rgba(255,122,69,0.18) 0%, rgba(255,122,69,0) 62%)",
          }}
        />

        {/* Left: the pitch */}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 0 64px 72px", width: 660 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, color: C.brand, fontSize: 22, fontWeight: 700, letterSpacing: 6 }}>
            <div style={{ width: 12, height: 12, borderRadius: 6, background: C.brand }} />
            DIVIDER
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", flexDirection: "column", fontSize: 72, fontWeight: 700, lineHeight: 1.04, letterSpacing: -2 }}>
              <span>Split expenses.</span>
              <span
                style={{
                  backgroundImage: `linear-gradient(90deg, ${C.brand}, ${C.brand2})`,
                  backgroundClip: "text",
                  color: "transparent",
                }}
              >
                Settle up faster.
              </span>
            </div>
            <div style={{ marginTop: 22, fontSize: 27, lineHeight: 1.35, color: C.muted }}>
              Groups, invite links and the fewest payments to settle up. No ads, no daily limits.
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                display: "flex",
                padding: "14px 26px",
                borderRadius: 999,
                backgroundImage: `linear-gradient(90deg, ${C.brand}, ${C.brand2})`,
                fontSize: 22,
                fontWeight: 700,
                color: "#fff",
              }}
            >
              Try the demo
            </div>
            <span style={{ fontSize: 22, color: C.muted }}>No sign-up needed</span>
          </div>
        </div>

        {/* Right: a slice of the demo's home screen, with its real numbers */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flex: 1, paddingRight: 64 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 430,
              padding: 18,
              borderRadius: 36,
              background: C.card,
              border: `1px solid ${C.line}`,
              boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                padding: "22px 24px",
                borderRadius: 26,
                backgroundImage: `linear-gradient(135deg, ${C.brand}, ${C.brand2})`,
                color: "#fff",
              }}
            >
              <span style={{ fontSize: 18, opacity: 0.85 }}>Overall, you owe</span>
              <span style={{ fontSize: 50, fontWeight: 700, letterSpacing: -1.5 }}>₹8,172.01</span>
              <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
                {[
                  ["YOU GET BACK", "₹5,511.66"],
                  ["YOU PAY BACK", "₹13,683.67"],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    style={{ display: "flex", flexDirection: "column", flex: 1, padding: "10px 14px", borderRadius: 16, background: "rgba(0,0,0,0.16)" }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.5, opacity: 0.8 }}>{label}</span>
                    <span style={{ fontSize: 22, fontWeight: 700 }}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", padding: "10px 8px 0" }}>
              <Row name="Priya" note="owes you" amount="₹5,058.33" color={C.owed} />
              <Row name="Rahul" note="owes you" amount="₹453.33" color={C.owed} />
              <Row name="Aman" note="you owe" amount="₹13,263.67" color={C.owe} />
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
