import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppAd } from "@/components/AppAd";
import { CategoryRibbon } from "@/components/tools/CategoryRibbon";
import { ExamSizes } from "@/components/tools/ExamSizes";
import { FilePromise } from "@/components/tools/FilePromise";
import { SupportLine } from "@/components/tools/SupportLine";
import { ToolLinks } from "@/components/tools/ToolLinks";
import { ToolMount } from "@/components/tools/ToolMount";
import { ToolScreen } from "@/components/tools/screens";
import { askedSizes } from "@/content/asked-sizes";
import { site } from "@/content/site";
import { CHECKED, examFor, exams } from "@/content/exams";
import { EXAM_HUB, parentOf, toolPath, tools } from "@/content/tools";
import { waysOfWise } from "@/content/ways-of-wise";
import { getSocialAccounts, getStartup } from "@/lib/content/load";
import { pageMeta, TOOLS_IMAGE } from "@/lib/page-meta";

type Params = { slug: string };

export const dynamicParams = false;
export const generateStaticParams = (): Params[] => tools.map(({ slug }) => ({ slug }));

const find = async (params: Promise<Params>) => {
  const { slug } = await params;
  return tools.find((t) => t.slug === slug);
};

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const t = await find(params);
  return t ? pageMeta({ title: t.title, description: t.description, path: toolPath(t.slug), image: TOOLS_IMAGE }) : {};
}

export default async function Tool({ params }: { params: Promise<Params> }) {
  const t = await find(params);
  if (!t) notFound();
  const app = t.app === waysOfWise.slug ? waysOfWise : await getStartup(t.app);
  const asked = askedSizes.filter((a) => a.tools.includes(t.slug));
  const exam = examFor(t.slug);
  const data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: t.name,
    url: `${site.url}${toolPath(t.slug)}`,
    description: t.description,
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  return (
    <div className="theme-light bg-bg pt-[var(--nav-h)] text-fg">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
      <CategoryRibbon tool={parentOf(t) ?? t.slug} />
      <div className="container pt-7 pb-24 sm:pt-12">
        <h1 className="headline balance text-[clamp(2.1rem,5.5vw,3.5rem)]">{t.h1}</h1>
        <p className="lede mt-4 max-w-2xl text-lg text-fg-muted">{t.intro}</p>
        <FilePromise className="mt-4 mb-6" />
        <ToolMount key={t.slug} tool={t.tool} kind={t.preset}>
          <ToolScreen page={t} />
        </ToolMount>
        <noscript>
          <p className="font-medium">This tool needs JavaScript, because your files are processed in your browser.</p>
        </noscript>

        {exam ? <ExamSizes exams={[exam]} /> : t.slug === EXAM_HUB ? <ExamSizes exams={exams} /> : null}

        {app ? <AppAd app={app} accounts={(await getSocialAccounts()).filter((a) => a.app === app.slug)} className="app-poster-wide mt-12" /> : null}
        <SupportLine className="mt-5" />

        <div className="mt-14 grid gap-12 md:grid-cols-5">
          <section className="md:col-span-2" aria-labelledby="how-title">
            <h2 id="how-title" className="title text-2xl">
              How to use it
            </h2>
            <ol className="mt-4 list-decimal space-y-2.5 pl-5 leading-relaxed">
              {t.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>
          <section className="md:col-span-3" aria-labelledby="questions-title">
            <h2 id="questions-title" className="title text-2xl">
              Questions
            </h2>
            <div className="mt-2 divide-y divide-line border-b border-line">
              {t.faq.map((f) => (
                <details key={f.q}>
                  <summary className="cursor-pointer py-3.5 font-medium">{f.q}</summary>
                  <p className="pb-4 leading-relaxed text-fg-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>

        {asked.length ? (
          <section className="mt-14" aria-labelledby="asked-title">
            <h2 id="asked-title" className="title text-2xl">
              What forms ask for
            </h2>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {asked.map((a) => (
                <li key={a.form + a.what} className="py-3.5 leading-relaxed">
                  <b className="font-semibold">
                    {a.what}: {a.size}
                  </b>
                  <span className="block text-fg-muted">
                    {a.form} (
                    <a href={a.source} target="_blank" rel="noopener" className="underline underline-offset-4">
                      official instructions
                    </a>
                    )
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[15px] text-fg-muted">Read on {CHECKED}. Limits change, so follow the notice for your own form.</p>
          </section>
        ) : null}

        <section className="mt-16" aria-labelledby="related-title">
          <h2 id="related-title" className="title text-2xl">
            Related tools
          </h2>
          <ToolLinks slugs={t.related} className="mt-4" />
        </section>
      </div>
    </div>
  );
}
