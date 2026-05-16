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

export default function PrivacyPolicy() {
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
          <h1 className="text-4xl font-bold text-white">Privacy Policy</h1>
          <p className="text-white/40 text-sm">Last updated: {LAST_UPDATED}</p>
        </div>

        <p className="text-white/65 leading-relaxed">
          WinWi ("we", "our", or "us") is committed to protecting your personal information. This
          Privacy Policy explains how we collect, use, disclose, and safeguard your data when you use
          our website and services at <strong className="text-white">winwi.site</strong> (the
          "Platform"). Please read this policy carefully. By using the Platform, you agree to the
          practices described here.
        </p>

        <Section title="1. Information We Collect">
          <p><strong className="text-white">Account information:</strong> When you register, we collect your first name, last name, email address, and a hashed version of your password. We never store your password in plain text.</p>
          <p><strong className="text-white">Usage data:</strong> We automatically collect information about how you interact with the Platform, including pages viewed, offers clicked, tasks completed, withdrawal requests submitted, and the time and duration of those activities.</p>
          <p><strong className="text-white">Device and technical data:</strong> We collect your IP address, browser type, operating system, device identifiers, and referring URLs. This information is used for fraud prevention, security, and platform analytics.</p>
          <p><strong className="text-white">Financial data:</strong> When you request a withdrawal, we collect your chosen payment method and wallet address or payment account identifier. We do not collect or store credit card or bank account numbers.</p>
          <p><strong className="text-white">Communications:</strong> If you contact our support team, we retain the content of your messages and related metadata.</p>
        </Section>

        <Section title="2. How We Use Your Information">
          <p>We use the information we collect to:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li>Create and manage your account and authenticate your sessions</li>
            <li>Credit your account with points when you complete eligible offers and tasks</li>
            <li>Process and review withdrawal requests</li>
            <li>Detect, prevent, and investigate fraud, abuse, and violations of our Terms of Service</li>
            <li>Improve the Platform, its features, and user experience</li>
            <li>Send service notifications, account alerts, and support responses</li>
            <li>Comply with legal obligations and enforce our policies</li>
            <li>Conduct internal analytics and generate aggregate, non-identifiable statistics</li>
          </ul>
        </Section>

        <Section title="3. Third-Party Offerwall Partners">
          <p>
            The Platform integrates with third-party offerwall networks including, but not limited to,
            <strong className="text-white"> AdToWall, Playtime Ads, FlexWall, Zadfly, Offery, Pixylabs, Adswedmedia, Taskwall,</strong> and <strong className="text-white">UpWall</strong>.
            These partners operate independently and have their own privacy policies governing data collected
            when you interact with their offers.
          </p>
          <p>
            When you access an offerwall, your user identifier and, in some cases, your IP address may be
            shared with the relevant partner to attribute completed offers to your account. We recommend reviewing
            the privacy policy of each offerwall provider before engaging with their offers.
          </p>
          <p>
            We may also share your account identifier and IP address with fraud-scoring services (such as
            Scamalytics) solely for the purpose of detecting and preventing fraudulent activity.
          </p>
        </Section>

        <Section title="4. Cookies and Tracking Technologies">
          <p>
            We use cookies and similar technologies to maintain your session, remember preferences, and
            analyze usage. Session cookies are essential for keeping you logged in. Analytics and fraud
            prevention cookies help us secure the Platform and understand usage patterns.
          </p>
          <p>
            For full details, please see our <Link href="/cookie-policy"><span className="text-emerald-400 hover:underline cursor-pointer">Cookie Policy</span></Link>.
          </p>
        </Section>

        <Section title="5. Data Sharing and Disclosure">
          <p>We do not sell your personal information to third parties. We may share your data in the following limited circumstances:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li><strong className="text-white">Service providers:</strong> Trusted vendors who help us operate the Platform (e.g., database hosting, email delivery), subject to confidentiality obligations</li>
            <li><strong className="text-white">Offerwall partners:</strong> As described in Section 3, to attribute completed offers</li>
            <li><strong className="text-white">Legal requirements:</strong> When required by law, court order, or governmental authority</li>
            <li><strong className="text-white">Protection of rights:</strong> To enforce our Terms of Service, protect the safety of users, or prevent fraud</li>
            <li><strong className="text-white">Business transfer:</strong> In the event of a merger, acquisition, or sale of assets, your data may be transferred to the successor entity</li>
          </ul>
        </Section>

        <Section title="6. Data Retention">
          <p>
            We retain your personal information for as long as your account is active or as needed to provide
            our services. You may request deletion of your account at any time by contacting us. Following account
            deletion, we may retain certain data for a limited period as required by law, for fraud prevention,
            or to resolve disputes.
          </p>
          <p>
            Transaction records, conversion logs, and withdrawal history may be retained for up to 7 years for
            legal and financial compliance purposes.
          </p>
        </Section>

        <Section title="7. Data Security">
          <p>
            We implement industry-standard technical and organizational measures to protect your personal
            information against unauthorized access, loss, or alteration. These include encrypted database
            connections (TLS/SSL), hashed password storage (bcrypt), session-based authentication, and
            rate limiting on sensitive endpoints.
          </p>
          <p>
            No method of transmission over the internet or electronic storage is 100% secure. While we strive
            to protect your data, we cannot guarantee absolute security.
          </p>
        </Section>

        <Section title="8. Your Rights">
          <p>Depending on your jurisdiction, you may have the following rights regarding your personal data:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li><strong className="text-white">Access:</strong> Request a copy of the personal data we hold about you</li>
            <li><strong className="text-white">Correction:</strong> Request correction of inaccurate or incomplete data</li>
            <li><strong className="text-white">Deletion:</strong> Request deletion of your personal data, subject to legal retention requirements</li>
            <li><strong className="text-white">Restriction:</strong> Request that we restrict processing of your data in certain circumstances</li>
            <li><strong className="text-white">Data portability:</strong> Request a machine-readable copy of your data</li>
            <li><strong className="text-white">Objection:</strong> Object to certain types of processing, including direct marketing</li>
          </ul>
          <p>To exercise any of these rights, contact us at <strong className="text-white">privacy@winwi.site</strong>.</p>
        </Section>

        <Section title="9. Children's Privacy">
          <p>
            The Platform is not directed to individuals under the age of 18. We do not knowingly collect
            personal information from minors. If you believe we have inadvertently collected data from a minor,
            please contact us immediately and we will take steps to delete such information.
          </p>
        </Section>

        <Section title="10. International Users">
          <p>
            WinWi is operated globally. By using the Platform, you consent to the transfer and processing of
            your personal information in countries that may have different data protection laws than your country
            of residence. We take appropriate safeguards to ensure your data is protected in accordance with
            this Privacy Policy.
          </p>
        </Section>

        <Section title="11. Changes to This Policy">
          <p>
            We may update this Privacy Policy from time to time. When we do, we will update the "Last updated"
            date at the top of this page. We encourage you to review this policy periodically. Continued use
            of the Platform after changes are posted constitutes your acceptance of the revised policy.
          </p>
        </Section>

        <Section title="12. Contact Us">
          <p>If you have questions, concerns, or requests regarding this Privacy Policy, please contact us:</p>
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
