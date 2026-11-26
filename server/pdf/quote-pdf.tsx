import "server-only";
import path from "node:path";
import React from "react";
import { Document, Font, Image, Page, StyleSheet, Svg, Rect, Path, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatMoney } from "@/lib/money";
import { formatCalendarDate, formatDate } from "@/lib/time";
import { bhkLabel, propertyTypeLabel, sourceTypeLabel } from "@/lib/labels";
import { QUOTE_DISCLAIMER, deltaLabel, type EvidenceRow } from "@/lib/quote";

const fontDir = path.join(process.cwd(), "public", "fonts");
let registered = false;
function registerFonts() {
  if (registered) return;
  // Inter (Latin) with a Latin-Ext fallback that carries the ₹ glyph.
  Font.register({ family: "Inter", fonts: [
    { src: path.join(fontDir, "inter-latin-400-normal.woff") },
    { src: path.join(fontDir, "inter-latin-600-normal.woff"), fontWeight: 600 },
    { src: path.join(fontDir, "inter-latin-700-normal.woff"), fontWeight: 700 },
  ] });
  Font.register({ family: "InterExt", fonts: [
    { src: path.join(fontDir, "inter-latin-ext-400-normal.woff") },
    { src: path.join(fontDir, "inter-latin-ext-400-normal.woff"), fontWeight: 600 },
    { src: path.join(fontDir, "inter-latin-ext-700-normal.woff"), fontWeight: 700 },
  ] });
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}

export type QuotePdfData = {
  orgName: string; orgCity: string | null; logoDataUrl: string | null; leadName: string | null; agentName: string | null;
  propertyType: string; bhk: string | null; locations: string[]; evidence: EvidenceRow[];
  low: number | null; median: number | null; high: number | null; quoted: number; currency: string; notes: string | null; createdAt: string; tz: string;
};

const FONT = ["Inter", "InterExt"] as unknown as string;
const s = StyleSheet.create({
  page: { padding: 36, fontFamily: FONT, fontSize: 10, color: "#0A0A0A" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  brand: { flexDirection: "row", alignItems: "center" },
  wordmark: { fontSize: 15, fontWeight: 700, marginLeft: 6 },
  eyebrow: { fontSize: 8, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: "#0A0A0A" },
  bar: { width: 18, height: 2, backgroundColor: "#E10600", marginRight: 6 },
  h1: { fontSize: 18, fontWeight: 700, marginTop: 6 },
  mute: { color: "#6b6b6b" },
  stats: { flexDirection: "row", backgroundColor: "#0A0A0A", color: "#FFFFFF", borderRadius: 4, marginTop: 16 },
  stat: { flex: 1, padding: 10 },
  statLabel: { fontSize: 7, color: "#a8a8a8", textTransform: "uppercase", letterSpacing: 0.8 },
  statValue: { fontSize: 14, fontWeight: 700, marginTop: 3 },
  quote: { marginTop: 14, padding: 12, borderWidth: 1, borderColor: "#E10600", borderRadius: 4 },
  table: { marginTop: 16, borderTopWidth: 1, borderColor: "#e0e0e0" },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#eeeeee", paddingVertical: 5 },
  th: { fontSize: 7, fontWeight: 600, color: "#6b6b6b", textTransform: "uppercase" },
  footer: { position: "absolute", bottom: 28, left: 36, right: 36, fontSize: 7.5, color: "#6b6b6b", borderTopWidth: 1, borderColor: "#e0e0e0", paddingTop: 8 },
});
const cols = [2.0, 1.9, 1.1, 1.1, 1.5];
const cell = { paddingRight: 8 };

function Mark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 28 28">
      <Rect width="28" height="28" rx="5" fill="#0A0A0A" />
      <Path d="M8 20V8h12" stroke="#FFFFFF" strokeWidth={2} fill="none" />
      <Path d="M20 8v12H8" stroke="#E10600" strokeWidth={2} fill="none" />
    </Svg>
  );
}

function QuoteDoc({ d }: { d: QuotePdfData }) {
  const delta = d.median ? ((d.quoted - d.median) / d.median) * 100 : null;
  const what = [bhkLabel(d.bhk), propertyTypeLabel(d.propertyType)].filter(Boolean).join(" ");
  return (
    <Document title={`Quote — ${what} — ${d.orgName}`} author={d.orgName} creator="Connex">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View style={s.brand}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            {d.logoDataUrl ? <Image src={d.logoDataUrl} style={{ height: 26, marginRight: 8 }} /> : null}
            <Text style={{ fontSize: 13, fontWeight: 700 }}>{d.orgName}</Text>
          </View>
          <View style={s.brand}><Mark /><Text style={s.wordmark}>connex<Text style={{ color: "#E10600" }}>.</Text></Text></View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center" }}><View style={s.bar} /><Text style={s.eyebrow}>Quote with evidence</Text></View>
        <Text style={s.h1}>{what} · {d.locations.join(", ")}</Text>
        <Text style={[s.mute, { marginTop: 3 }]}>
          {d.leadName ? `Prepared for ${d.leadName} · ` : ""}{formatDate(d.createdAt, d.tz)}{d.agentName ? ` · by ${d.agentName}` : ""}{d.orgCity ? ` · ${d.orgCity}` : ""}
        </Text>
        <View style={s.stats}>
          {([["Lowest rival ask", d.low], ["Median rival ask", d.median], ["Highest rival ask", d.high]] as const).map(([l, v]) => (
            <View key={l} style={s.stat}><Text style={s.statLabel}>{l}</Text><Text style={s.statValue}>{v === null ? "—" : formatMoney(v, d.currency)}</Text></View>
          ))}
        </View>
        <View style={s.quote}>
          <Text style={s.statLabel}>Our quote</Text>
          <Text style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{formatMoney(d.quoted, d.currency)}</Text>
          <Text style={[s.mute, { marginTop: 2 }]}>{deltaLabel(delta)} · based on {d.evidence.length} rival asking price{d.evidence.length === 1 ? "" : "s"}</Text>
          {d.notes ? <Text style={{ marginTop: 6 }}>{d.notes}</Text> : null}
        </View>
        <View style={s.table}>
          <View style={s.tr}>{["Agency", "Pocket", "Asking", "Date seen", "Source"].map((h, i) => <Text key={h} style={[s.th, cell, { flex: cols[i] }]}>{h}</Text>)}</View>
          {d.evidence.map((r) => (
            <View key={r.id} style={s.tr} wrap={false}>
              <Text style={{ ...cell, flex: cols[0], fontWeight: 600 }}>{r.agency}</Text>
              <Text style={{ ...cell, flex: cols[1] }}>{r.location}{r.bhk ? ` · ${r.bhk} BHK` : ""}</Text>
              <Text style={{ ...cell, flex: cols[2] }}>{formatMoney(r.price, r.currency)}</Text>
              <Text style={{ ...cell, flex: cols[3] }}>{formatCalendarDate(r.observed_at)}</Text>
              <Text style={{ ...cell, flex: cols[4] }}>{sourceTypeLabel(r.source_type)}</Text>
            </View>
          ))}
        </View>
        <Text style={s.footer} fixed>
          {QUOTE_DISCLAIMER} Sources are the brokerage&apos;s own market notes: each row shows where and when the asking price was seen. Asking prices are not sale prices.
        </Text>
      </Page>
    </Document>
  );
}

export async function renderQuotePdf(d: QuotePdfData) {
  registerFonts();
  return renderToBuffer(<QuoteDoc d={d} />);
}
