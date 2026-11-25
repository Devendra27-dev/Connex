// Deterministic messy lead sheet for AC37. Exported so tests can generate it in-memory.
export const MESSY_HEADERS = ["Client Name", "Mobile No.", "Email", "Lead Source", "Budget", "Area Preference", "Requirement", "Status", "Date", "Remarks"];

export function makeMessyRows(n = 3000, phoneBase = 70000) {
  let s = 7;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const rows: unknown[][] = [];
  const expected = { invalidName: 0, invalidPhone: 0, fileDups: 0 };
  for (let i = 0; i < n; i++) {
    const digits = `9${String(phoneBase + i).padStart(5, "0")}${String(1000 + (i % 9000)).slice(-4)}`.slice(0, 10);
    let phone: string = pick([digits, `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`, `0${digits}`, `${digits.slice(0, 5)}-${digits.slice(5)}`, `91${digits}`]);
    let name: string = `Buyer ${i}`;
    if (i % 100 === 17) { name = ""; expected.invalidName++; }
    if (i % 150 === 33) { phone = "12345"; expected.invalidPhone++; }
    const budget = pick(["₹75L", "75 lakh", "1.2 Cr", "8500000", "₹ 82,50,000", "60-75L", "", "1.35cr"]);
    const date = pick([String(46000 + (i % 300)), "12/11/2026", "2026-10-05", "5-11-26", ""]);
    rows.push([name, phone, i % 3 ? `buyer${i}@example.com` : "", pick(["99acres", "MagicBricks", "magicbricks", "Walk in", "Referral", "Facebook"]), budget,
      pick(["Gangapur Rd", "College Road", "Pathardi Phata, Indira Nagar", ""]), pick(["2 BHK Flat", "3BHK apartment", "Shop", "Office", "Row house", ""]),
      pick(["New", "Follow up", "Site Visit", "", "Lost"]), date, i % 5 === 0 ? "Wants corner flat" : ""]);
  }
  // duplicates inside the file: copy the phone of an earlier valid row
  for (let i = 0; i < 25; i++) {
    const src = rows[201 + i * 7]; // offsets chosen to avoid the deliberately invalid rows
    rows[1000 + i * 11][1] = src[1];
    expected.fileDups++;
  }
  return { headers: MESSY_HEADERS, rows, expected };
}
