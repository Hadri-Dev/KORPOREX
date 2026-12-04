"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import NextLink from "next/link";
import { Link } from "@/i18n/navigation";
import LanguageSwitcher from "@/components/layout/LanguageSwitcher";

const linkHrefs = [
  { href: "/services", labelKey: "services" },
  { href: "/nuans", labelKey: "nuansReport" },
  { href: "/trademark-search", labelKey: "trademarkSearch" },
  { href: "/order", labelKey: "pricing" },
  { href: "/about", labelKey: "about" },
  { href: "/faq", labelKey: "faq" },
  { href: "/guides", labelKey: "resources" },
  { href: "/contact", labelKey: "contact" },
] as const;

function KLogo() {
  return (
    <div className="w-9 h-9 bg-navy-900 flex items-center justify-center shrink-0">
      <span className="font-serif font-bold text-gold-500 text-xl leading-none select-none">
        K
      </span>
    </div>
  );
}

export default function Navbar() {
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const [open, setOpen] = useState(false);

  return (
    <header className="fixed inset-x-0 top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-gray-100 h-[72px]">
      <nav className="max-w-7xl mx-auto px-6 h-full flex items-center justify-between">
        {/* Plain next/link to the unprefixed root so the brand mark always
            returns to the English home from any locale. The locale-aware Link
            with locale="en" would emit /en, which 307-redirects to / and tripped
            Ahrefs' "links to redirect" audit on every page. */}
        <NextLink href="/" className="flex items-center gap-2.5 shrink-0">
          <KLogo />
          <span className="font-serif text-[1.2rem] font-bold text-navy-900 tracking-[0.12em] hidden sm:block">
            KORPOREX
          </span>
        </NextLink>

        <div className="hidden lg:flex items-center gap-7">
          {linkHrefs.map(({ href, labelKey }) => (
            <Link
              key={href}
              href={href}
              className="text-sm font-semibold text-black hover:text-gold-500 transition-colors tracking-wide"
            >
              {tNav(labelKey)}
            </Link>
          ))}
        </div>

        <div className="hidden lg:flex items-center gap-3">
          <LanguageSwitcher />
          <Link
            href="/incorporate"
            className="inline-flex items-center bg-navy-900 text-white text-sm font-medium px-5 py-2.5 tracking-wide hover:bg-navy-800 transition-colors"
          >
            {tCommon("incorporateNow")}
          </Link>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <LanguageSwitcher />
          <button
            className="text-gray-700 p-1"
            onClick={() => setOpen(!open)}
            aria-label={tNav("toggleMenu")}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="lg:hidden absolute inset-x-0 top-[72px] bg-white border-b border-gray-100 px-6 py-6 shadow-lg z-50">
          {linkHrefs.map(({ href, labelKey }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className="block py-3 text-base font-semibold text-black hover:text-gold-500 border-b border-gray-50 last:border-0"
            >
              {tNav(labelKey)}
            </Link>
          ))}
          <Link
            href="/incorporate"
            onClick={() => setOpen(false)}
            className="block mt-4 bg-navy-900 text-white text-sm font-medium px-5 py-3 tracking-wide text-center"
          >
            {tCommon("incorporateNow")}
          </Link>
        </div>
      )}
    </header>
  );
}
