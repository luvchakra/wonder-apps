"use client";

/** Opens the browser's print window, where "Save as PDF" is a choice on Windows and Android. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} style={{ minHeight: 44, padding: "0 20px", borderRadius: 999, background: "#111827", color: "#fff", fontSize: 15, fontWeight: 600 }}>
      Save as PDF
    </button>
  );
}
