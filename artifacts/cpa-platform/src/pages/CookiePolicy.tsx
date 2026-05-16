import { Link } from "wouter";
import { WinWiLogo } from "@/components/WinWiLogo";
import { ArrowLeft } from "lucide-react";

const LAST_UPDATED = "January 1, 2026";

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <h2 className="text-xl font-bold text-white">{title}</h2>
    <div className="text-white/65 leading-relaxed space-y-3">{children}</div>
  </section>
);

type CookieRow = { name: string; type: string; purpose: string; duration: string };

const CookieTable = ({ rows }: { rows: CookieRow[] }) => (
  <div className="overflow-x-auto rounded-xl border border-white/10">
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-white/10 bg-white/5">
          <th className="text-left px-4 py-3 text-white font-semibold">Cookie Name</th>
          <th className="text-left px-4 py-3 text-white font-semibold">Type</th>
          <th className="text-left px-4 py-3 text-white font-semibold">Purpose</th>
          <th className="text-left px-4 py-3 text-white font-semibold">Duration</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.name} className={i % 2 === 0 ? "bg-white/[0.02]" : ""}>
            <td className="px-4 py-3 font-mono text-xs text-emerald-400">{r.name}</td>
            <td className="px-4 py-3 text-white/60">{r.type}</td>
            <td className="px-4 py-3 text-white/60">{r.purpose}</td>
            <td className="px-4 py-3 text-white/60">{r.duration}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function CookiePolicy() {
  return (
    <div className="min-h-screen bg-[#0a0f1a] text-white">
      {/* Header */}
      <header className="border-b border-white/10 sticky top-0 z-50 bg-[#0a0f1a]/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <Link href="/">
            <WinWiLogo className="h-8 w-auto cursor-pointer" />
          </Link>
          <Link href="/">
            <span className="flex items-center gap-2 text-sm text-white/50 hover:text-white transition-colors cursor-pointer">
              <ArrowLeft size={14} /> Back to Home
            </span>
          </Link>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-6 py-14 space-y-10">

        {/* Title block */}
        <div className="space-y-2">
          <h1 className="text-4xl font-bold text-white">Cookie Policy</h1>
          <p className="text-white/40 text-sm">Last updated: {LAST_UPDATED}</p>
        </div>

        <p className="text-white/65 leading-relaxed">
          This Cookie Policy explains how WinWi ("we", "our", or "us") uses cookies and similar
          tracking technologies on <strong className="text-white">winwi.site</strong> (the "Platform").
          By continuing to use the Platform, you consent to our use of cookies as described in this policy.
        </p>

        <Section title="1. What Are Cookies?">
          <p>
            Cookies are small text files that are placed on your device (computer, smartphone, or tablet)
            by a website when you visit it. They are widely used to make websites work more efficiently,
            remember your preferences, and provide information to website owners.
          </p>
          <p>
            In addition to cookies, we may use similar technologies such as web beacons, pixel tags,
            local storage, and session storage. This policy covers all such technologies collectively
            referred to as "cookies".
          </p>
        </Section>

        <Section title="2. Types of Cookies We Use">
          <p>We use the following categories of cookies:</p>

          <div className="space-y-5">

            <div className="bg-white/5 border border-white/10 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <p className="font-semibold text-white">Strictly Necessary Cookies</p>
              </div>
              <p>
                These cookies are essential for the Platform to function. They enable core functionality
                such as session management, authentication, and security. Without these cookies, the
                Platform cannot operate correctly. These cookies cannot be disabled.
              </p>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                <p className="font-semibold text-white">Functional Cookies</p>
              </div>
              <p>
                These cookies remember your preferences and settings to enhance your experience on the
                Platform, such as your chosen theme (dark/light mode) and display preferences.
              </p>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                <p className="font-semibold text-white">Analytics Cookies</p>
              </div>
              <p>
                These cookies help us understand how users interact with the Platform, which pages are
                most visited, and where users experience issues. This information is used to improve the
                Platform. Analytics data is aggregated and does not personally identify you.
              </p>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                <p className="font-semibold text-white">Security and Fraud Prevention Cookies</p>
              </div>
              <p>
                These cookies are used to detect and prevent fraudulent activity, protect user accounts,
                and maintain the integrity of the Platform's reward system. They may record behavioral
                signals and device fingerprint data used by our fraud detection systems.
              </p>
            </div>

          </div>
        </Section>

        <Section title="3. Specific Cookies We Set">
          <CookieTable rows={[
            {
              name: "winwi_sid",
              type: "Strictly Necessary",
              purpose: "Authenticates your session and keeps you logged in",
              duration: "30 days",
            },
            {
              name: "winwi_theme",
              type: "Functional",
              purpose: "Remembers your preferred display theme (dark or light mode)",
              duration: "1 year",
            },
            {
              name: "_winwi_csrf",
              type: "Strictly Necessary",
              purpose: "Protects against Cross-Site Request Forgery (CSRF) attacks",
              duration: "Session",
            },
          ]} />
        </Section>

        <Section title="4. Third-Party Cookies">
          <p>
            When you interact with offerwall partners integrated into the Platform — such as AdToWall,
            Playtime Ads, FlexWall, Zadfly, Offery, Pixylabs, Adswedmedia, Taskwall, and UpWall — those
            partners may set their own cookies on your device. These cookies are governed by the
            respective partner's privacy and cookie policy, not by this policy.
          </p>
          <p>
            We may also use fraud-scoring services (such as Scamalytics) that collect IP address and
            behavioral data via technical means to assess fraud risk. This data is not used for advertising
            purposes.
          </p>
          <p>We do not use advertising cookies or participate in behavioral advertising networks.</p>
        </Section>

        <Section title="5. How to Control Cookies">
          <p>
            You can control and manage cookies in several ways:
          </p>

          <p><strong className="text-white">Browser settings:</strong> Most browsers allow you to view, block, or delete cookies through their settings menu. Common browser cookie settings can be found at:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li><a href="https://support.google.com/chrome/answer/95647" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">Google Chrome</a></li>
            <li><a href="https://support.mozilla.org/en-US/kb/enable-and-disable-cookies-website-preferences" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">Mozilla Firefox</a></li>
            <li><a href="https://support.apple.com/en-us/HT201265" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">Safari</a></li>
            <li><a href="https://support.microsoft.com/en-us/windows/manage-cookies-in-microsoft-edge" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">Microsoft Edge</a></li>
          </ul>

          <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 text-sm">
            <p className="text-amber-300 font-semibold mb-1">Important notice</p>
            <p className="text-amber-300/70">
              Blocking strictly necessary cookies (especially session cookies) will prevent you from
              logging into your account and using core Platform features. We recommend only blocking
              optional cookies.
            </p>
          </div>
        </Section>

        <Section title="6. Do Not Track">
          <p>
            Some browsers offer a "Do Not Track" (DNT) setting that sends a signal to websites requesting
            that they not track your browsing. The Platform does not currently respond to DNT signals
            because there is no universally accepted standard for how to interpret them. We will update
            this policy if that changes.
          </p>
        </Section>

        <Section title="7. Cookie Retention">
          <p>
            Cookies are retained for the duration specified in Section 3, or until you clear them from
            your browser. Session cookies are automatically deleted when you close your browser. Persistent
            cookies remain until their expiry date or until you delete them manually.
          </p>
        </Section>

        <Section title="8. Changes to This Cookie Policy">
          <p>
            We may update this Cookie Policy from time to time to reflect changes in the cookies we use
            or for other operational, legal, or regulatory reasons. When we make changes, we will update
            the "Last updated" date at the top of this page. We encourage you to review this policy
            periodically.
          </p>
        </Section>

        <Section title="9. Contact Us">
          <p>
            If you have questions about our use of cookies, please contact us:
          </p>
          <div className="bg-white/5 border border-white/10 rounded-xl p-5 space-y-1.5 text-sm">
            <p><strong className="text-white">WinWi</strong></p>
            <p>Email: <strong className="text-emerald-400">privacy@winwi.site</strong></p>
            <p>Website: <strong className="text-emerald-400">winwi.site</strong></p>
          </div>
        </Section>

      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 mt-16 py-8 text-center text-xs text-white/30">
        <p>© {new Date().getFullYear()} WinWi. All rights reserved.</p>
        <div className="flex items-center justify-center gap-5 mt-3">
          <Link href="/privacy-policy"><span className="hover:text-white transition-colors cursor-pointer">Privacy Policy</span></Link>
          <Link href="/terms-of-service"><span className="hover:text-white transition-colors cursor-pointer">Terms of Service</span></Link>
          <Link href="/cookie-policy"><span className="hover:text-white transition-colors cursor-pointer">Cookie Policy</span></Link>
        </div>
      </footer>
    </div>
  );
}
