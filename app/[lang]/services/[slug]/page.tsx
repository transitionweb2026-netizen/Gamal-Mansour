import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "@/lib/i18n";
import { serviceMetadata } from "@/lib/seo";
import { getSite } from "@/lib/content/store";
import { ServicePageView } from "@/components/sections/services";

export const dynamicParams = false;

/** One static page per published service (Dashboard › Services), in both languages. */
export function generateStaticParams() {
  return getSite()
    .collections.services.filter((s) => s.visible)
    .map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/services/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  return hasLocale(lang) ? serviceMetadata(slug, lang) : {};
}

export default async function ServicePage({ params }: PageProps<"/[lang]/services/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const view = ServicePageView({ slug, lang });
  if (!view) notFound();
  return view;
}
