const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** What the contact form sends to the WonderApps mailbox. `interested` holds product names. */
export function contactEmail(data: { name: string; email: string; organisation?: string; role: string; message: string }, interested: string[]) {
  const subject = `[WonderApps] ${data.role} enquiry from ${data.name}${interested.length ? ` · ${interested.join(", ")}` : ""}`;

  const text = [
    `Name: ${data.name}`,
    `Email: ${data.email}`,
    `Organisation: ${data.organisation || "—"}`,
    `Role: ${data.role}`,
    `Interested in: ${interested.length ? interested.join(", ") : "—"}`,
    "",
    data.message,
    "",
    `— Sent from the WonderApps contact form · ${new Date().toISOString()}`,
  ].join("\n");

  const html = `
    <div style="font-family:-apple-system,Segoe UI,Inter,sans-serif;max-width:640px;margin:0 auto;color:#1d1d1f">
      <h2 style="margin:0 0 16px;font-size:20px">New ${escape(data.role)} enquiry</h2>
      <table style="border-collapse:collapse;width:100%;font-size:15px">
        <tr><td style="padding:6px 0;color:#6e6e73;width:140px">Name</td><td>${escape(data.name)}</td></tr>
        <tr><td style="padding:6px 0;color:#6e6e73">Email</td><td><a href="mailto:${escape(data.email)}">${escape(data.email)}</a></td></tr>
        <tr><td style="padding:6px 0;color:#6e6e73">Organisation</td><td>${escape(data.organisation || "—")}</td></tr>
        <tr><td style="padding:6px 0;color:#6e6e73">Interested in</td><td>${escape(interested.join(", ") || "—")}</td></tr>
      </table>
      <div style="margin-top:20px;padding:16px;border-radius:12px;background:#f5f5f7;white-space:pre-wrap;line-height:1.5">${escape(data.message)}</div>
      <p style="margin-top:20px;font-size:12px;color:#86868b">Sent from the WonderApps contact form · ${new Date().toUTCString()}</p>
    </div>`;

  return { subject, text, html };
}
