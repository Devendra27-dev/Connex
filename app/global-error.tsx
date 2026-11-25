"use client";
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
        <h1>Something went wrong.</h1>
        <p>Your data is safe. Please reload the page.</p>
        <button type="button" onClick={reset} style={{ height: 44, padding: "0 16px" }}>Try again</button>
      </body>
    </html>
  );
}
