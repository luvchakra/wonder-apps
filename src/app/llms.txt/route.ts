import { site } from "@/content/site";
import { toolPath, tools } from "@/content/tools";

export const dynamic = "force-static";

/** A plain list of the tools for AI assistants (llmstxt.org). It says only what the pages say. */
export function GET() {
  const lines = tools.map((t) => `- [${t.name}](${site.url}${toolPath(t.slug)}): ${t.description}`);
  const text = `# ${site.name} free tools

> Free online tools for photos, PDFs, forms and small businesses. They run in the visitor's browser: files are never uploaded, and there is no sign-up and no watermark.

## Tools

${lines.join("\n")}
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
