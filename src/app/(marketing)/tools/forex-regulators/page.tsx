import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";

export const metadata: Metadata = {
  title: "Forex regulatory organizations — Nazbeen Academy",
  description: "Reference list of major forex/financial regulators and what to verify. Educational only; not legal advice.",
  alternates: { canonical: "/tools/forex-regulators" },
};

const REGULATORS: Array<{ region: string; name: string; abbr: string; website: string; notes: string }> = [
  { region: "United States", name: "Commodity Futures Trading Commission", abbr: "CFTC", website: "https://www.cftc.gov", notes: "Regulates commodity futures and options markets; oversees certain forex activities." },
  { region: "United States", name: "National Futures Association", abbr: "NFA", website: "https://www.nfa.futures.org", notes: "Self-regulatory organization; maintains BASIC registration/disciplinary lookup." },
  { region: "United Kingdom", name: "Financial Conduct Authority", abbr: "FCA", website: "https://www.fca.org.uk", notes: "Regulates financial services firms and markets in the UK; register lookup available." },
  { region: "European Union", name: "European Securities and Markets Authority", abbr: "ESMA", website: "https://www.esma.europa.eu", notes: "EU authority; national regulators authorize firms in member states (check the national register)." },
  { region: "Australia", name: "Australian Securities and Investments Commission", abbr: "ASIC", website: "https://asic.gov.au", notes: "Regulates companies and financial services; professional registers available." },
  { region: "Cyprus (EU)", name: "Cyprus Securities and Exchange Commission", abbr: "CySEC", website: "https://www.cysec.gov.cy", notes: "National regulator for Cyprus; maintains regulated entities register." },
  { region: "South Africa", name: "Financial Sector Conduct Authority", abbr: "FSCA", website: "https://www.fsca.co.za", notes: "Market conduct regulator; authorized FSP lookup available." },
  { region: "United Arab Emirates (Dubai)", name: "Dubai Financial Services Authority", abbr: "DFSA", website: "https://www.dfsa.ae", notes: "Regulates financial services in DIFC." },
  { region: "United Arab Emirates (Abu Dhabi)", name: "Financial Services Regulatory Authority", abbr: "FSRA (ADGM)", website: "https://www.adgm.com/financial-services-regulatory-authority", notes: "Regulates financial services in ADGM." },
  { region: "Japan", name: "Financial Services Agency / Japan FSA", abbr: "JFSA", website: "https://www.fsa.go.jp/en/", notes: "Regulates financial services in Japan; local registrations apply." },
  { region: "Canada", name: "Canadian Investment Regulatory Organization", abbr: "CIRO", website: "https://www.ciro.ca", notes: "Self-regulatory organization for investment/dealer and market integrity regulation in Canada." },
  { region: "Switzerland", name: "Swiss Financial Market Supervisory Authority", abbr: "FINMA", website: "https://www.finma.ch/en/", notes: "Supervises banks, insurers, exchanges, and other financial institutions." },
  { region: "Offshore (example)", name: "Financial Services Commission (Mauritius)", abbr: "FSC Mauritius", website: "https://www.fscmauritius.org", notes: "Mauritius regulator. Offshore regulation may offer different protections than top-tier onshore regulators." },
];

export default function ForexRegulatorsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Forex regulatory organizations"
        description="A reference list of major financial regulators relevant to forex/CFD brokers. Always verify a firm's license directly on the regulator's official register. This is educational information, not legal or investment advice."
        crumbs={[{ label: "Home", href: "/" }, { label: "Trading tools", href: "/tools" }, { label: "Regulators" }]}
      />

      <div className="mt-8 space-y-6">
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-foreground">
          <p className="font-medium">Before using a broker</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Verify the exact legal entity name and license/registration number on the regulator&apos;s official register.</li>
            <li>Check the permissions (what the firm is allowed to do) and any warnings/disciplinary actions.</li>
            <li>Confirm which entity you are actually opening an account with (group websites may list multiple entities).</li>
            <li>Understand protections and limits (client-money rules, complaints/compensation schemes vary by jurisdiction).</li>
            <li>This list is not exhaustive and regulations change. Use the official regulator website as the source of truth.</li>
          </ul>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">Region</th>
                <th className="px-4 py-3 font-medium">Regulator</th>
                <th className="px-4 py-3 font-medium">Official site</th>
                <th className="px-4 py-3 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {REGULATORS.map((r) => (
                <tr key={r.abbr} className="border-t border-border align-top">
                  <td className="px-4 py-3 text-muted-foreground">{r.region}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.abbr}</div>
                  </td>
                  <td className="px-4 py-3">
                    <a href={r.website} target="_blank" rel="noreferrer noopener" className="text-primary underline-offset-4 hover:underline">
                      {r.website.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{r.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-muted-foreground">
          Sources: official regulator websites linked above (checked by URL). Listing a regulator here does not endorse any broker. For current rules and license status, rely on the regulator&apos;s own register.
        </p>
      </div>
    </div>
  );
}
