import { ImageResponse } from "next/og";

export const alt = "Connex — Connect your next deal. Your pipeline. Their listings. One screen.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#FFFFFF", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 56, height: 56, background: "#0A0A0A", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{ width: 26, height: 26, borderTop: "4px solid #FFFFFF", borderLeft: "4px solid #FFFFFF", borderRight: "4px solid #E10600", borderBottom: "4px solid #E10600" }} />
          </div>
          <div style={{ fontSize: 40, fontWeight: 700, color: "#0A0A0A", display: "flex" }}>connex<span style={{ color: "#E10600" }}>.</span></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 24, fontWeight: 600, letterSpacing: 3, color: "#0A0A0A" }}><div style={{ width: 44, height: 4, background: "#E10600" }} />REAL-ESTATE CRM</div>
          <div style={{ fontSize: 88, fontWeight: 700, color: "#0A0A0A", letterSpacing: -3, marginTop: 18 }}>Connect your next deal.</div>
          <div style={{ fontSize: 34, color: "rgba(10,10,10,.6)", marginTop: 12 }}>Your pipeline. Their listings. One screen.</div>
        </div>
      </div>
    ),
    size,
  );
}
