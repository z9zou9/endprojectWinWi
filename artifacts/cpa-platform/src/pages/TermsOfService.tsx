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

export default function TermsOfService() {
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
          <h1 className="text-4xl font-bold text-white">Terms of Service</h1>
          <p className="text-white/40 text-sm">Last updated: {LAST_UPDATED}</p>
        </div>

        <p className="text-white/65 leading-relaxed">
          These Terms of Service ("Terms") govern your access to and use of the WinWi platform
          ("Platform"), operated by WinWi ("we", "our", or "us"), accessible at{" "}
          <strong className="text-white">winwi.site</strong>. By creating an account or using the
          Platform, you agree to be bound by these Terms. If you do not agree, do not use the Platform.
        </p>

        <Section title="1. Eligibility">
          <p>To use the Platform, you must:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li>Be at least <strong className="text-white">18 years of age</strong> (or the age of legal majority in your jurisdiction, whichever is higher)</li>
            <li>Have the legal capacity to enter into a binding agreement</li>
            <li>Not be prohibited from using the Platform under applicable law</li>
            <li>Provide accurate, truthful, and complete information during registration</li>
          </ul>
          <p>
            By using the Platform, you represent and warrant that you meet all of the above eligibility
            requirements. We reserve the right to verify eligibility at any time.
          </p>
        </Section>

        <Section title="2. Account Registration">
          <p>
            You must create an account to earn points and request withdrawals. You are responsible for
            maintaining the confidentiality of your login credentials and for all activities that occur
            under your account.
          </p>
          <p>
            <strong className="text-white">One account per person:</strong> Each individual may maintain
            only one account. Creating multiple accounts ("multi-accounting") is strictly prohibited and
            will result in permanent suspension of all associated accounts and forfeiture of any
            accumulated balance.
          </p>
          <p>
            You agree to notify us immediately at <strong className="text-white">support@winwi.site</strong>{" "}
            if you suspect unauthorized access to your account. We are not liable for any loss resulting
            from your failure to keep your credentials secure.
          </p>
        </Section>

        <Section title="3. Earning Points">
          <p>
            Points are earned by completing offers, tasks, surveys, app installs, game objectives, and
            other activities made available through third-party offerwall partners integrated into the
            Platform. Points are credited to your account balance upon verified completion of an eligible
            activity.
          </p>
          <p><strong className="text-white">Point crediting:</strong> Points are credited at rates determined by the relevant offerwall partner and may be subject to a platform revenue share rate configured by WinWi administrators. Credited point values are visible within the Platform.</p>
          <p>
            <strong className="text-white">No guarantee of credit:</strong> We do not guarantee that all
            completed activities will result in point credits. Credit is subject to confirmation from the
            offerwall partner. If you believe you have not received credit for a legitimate completion,
            you may contact the relevant partner's support team or our support team at{" "}
            <strong className="text-white">support@winwi.site</strong>.
          </p>
          <p>
            <strong className="text-white">Reversal of credits:</strong> We reserve the right to reverse
            point credits that were issued in error, obtained fraudulently, or that result from a charge-back
            or reversal by the offerwall partner.
          </p>
        </Section>

        <Section title="4. Prohibited Activities">
          <p>You agree not to engage in any of the following prohibited activities:</p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li>Using VPNs, proxies, Tor, or other IP-masking technologies to falsify your location or bypass restrictions</li>
            <li>Submitting false, incomplete, or misleading information when completing offers</li>
            <li>Using automated tools, bots, scripts, macros, or click farms</li>
            <li>Creating multiple accounts (multi-accounting)</li>
            <li>Sharing accounts or selling account access to other individuals</li>
            <li>Attempting to manipulate, reverse-engineer, or exploit the Platform's reward system</li>
            <li>Using stolen identities, credit cards, or payment methods</li>
            <li>Engaging in any activity that violates applicable laws or regulations</li>
            <li>Harassing, threatening, or abusing other users or our support team</li>
            <li>Attempting to interfere with the security or integrity of the Platform</li>
          </ul>
          <p>
            Violation of any of these prohibitions may result in immediate account suspension or permanent
            ban, forfeiture of your entire point balance, and, where applicable, legal action.
          </p>
        </Section>

        <Section title="5. Withdrawals and Payouts">
          <p>
            You may request to withdraw your accumulated point balance once it meets the minimum threshold
            for your chosen payment method. Withdrawal minimums vary by method and are displayed within
            the Platform at the time of withdrawal.
          </p>
          <p>
            <strong className="text-white">Platform fee:</strong> WinWi may apply a withdrawal fee
            percentage to each payout. The applicable fee, if any, is displayed before you confirm your
            withdrawal request. The fee is deducted from the payout amount; your full requested balance
            is debited from your account.
          </p>
          <p>
            <strong className="text-white">Review and approval:</strong> All withdrawal requests are
            subject to manual review and fraud verification before processing. We reserve the right to
            request additional identity verification (KYC) before approving a withdrawal. Failure to
            provide requested verification may result in cancellation of the withdrawal request.
          </p>
          <p>
            <strong className="text-white">Processing time:</strong> Approved withdrawals are typically
            processed within 1–7 business days, depending on the payment method and volume of requests.
            We make no binding guarantee of processing time.
          </p>
          <p>
            <strong className="text-white">Daily and per-request limits:</strong> Withdrawal amounts are
            subject to per-request maximums and daily limits as configured on the Platform.
          </p>
          <p>
            <strong className="text-white">Non-cash nature of points:</strong> Points do not constitute
            currency, property, or a debt owed by WinWi until a withdrawal is approved and processed.
            Points have no cash value outside of the withdrawal mechanism provided by the Platform and
            cannot be transferred between accounts.
          </p>
        </Section>

        <Section title="6. Fraud Prevention and Account Actions">
          <p>
            We employ automated and manual fraud detection systems to identify and prevent abuse of the
            Platform. If our systems flag your account for suspicious activity, we may:
          </p>
          <ul className="list-disc list-inside space-y-1.5 pl-2">
            <li>Place your account under review and temporarily suspend offer access</li>
            <li>Cancel pending withdrawal requests pending investigation</li>
            <li>Request documentation or identity verification</li>
            <li>Permanently suspend or terminate your account</li>
            <li>Forfeit your accumulated balance if fraud is confirmed</li>
          </ul>
          <p>
            Our fraud decisions are final. While we endeavour to notify users of actions taken against
            their accounts, we are not obligated to disclose specific fraud signals or detection methods.
          </p>
        </Section>

        <Section title="7. Intellectual Property">
          <p>
            All content on the Platform, including but not limited to the WinWi name, logo, design,
            interface, text, graphics, and code, is the property of WinWi or its licensors and is
            protected by applicable intellectual property laws. You are granted a limited, non-exclusive,
            non-transferable, revocable license to access and use the Platform for personal, non-commercial
            purposes.
          </p>
          <p>
            You may not copy, reproduce, modify, distribute, or create derivative works based on any
            part of the Platform without our express written permission.
          </p>
        </Section>

        <Section title="8. Disclaimers and Limitation of Liability">
          <p>
            The Platform is provided on an "as is" and "as available" basis without warranties of any
            kind, express or implied. We do not guarantee uninterrupted access, the accuracy of point
            balances, or the availability of any particular offer or payment method.
          </p>
          <p>
            To the fullest extent permitted by applicable law, WinWi shall not be liable for any indirect,
            incidental, special, consequential, or punitive damages arising from your use of the Platform,
            including loss of earnings, loss of data, or inability to access your account.
          </p>
          <p>
            Our aggregate liability to you for any claims arising from these Terms shall not exceed the
            total amount paid out to you via the Platform in the 12 months preceding the claim.
          </p>
        </Section>

        <Section title="9. Indemnification">
          <p>
            You agree to indemnify, defend, and hold harmless WinWi and its officers, directors,
            employees, and agents from and against any claims, liabilities, damages, losses, and expenses
            (including legal fees) arising out of or related to your use of the Platform, your violation
            of these Terms, or your violation of any third-party rights.
          </p>
        </Section>

        <Section title="10. Termination">
          <p>
            You may close your account at any time by contacting us at{" "}
            <strong className="text-white">support@winwi.site</strong>. Upon termination, your right to
            use the Platform ceases immediately. Unused point balances are forfeited upon voluntary
            account closure unless a withdrawal request was submitted and approved prior to closure.
          </p>
          <p>
            We may suspend or terminate your account at any time, with or without notice, if we
            determine that you have violated these Terms or if required by law.
          </p>
        </Section>

        <Section title="11. Governing Law and Disputes">
          <p>
            These Terms are governed by and construed in accordance with applicable law. Any disputes
            arising from or related to these Terms or your use of the Platform shall first be subject
            to good-faith negotiation. If unresolved, disputes shall be submitted to binding arbitration
            in accordance with applicable arbitration rules.
          </p>
          <p>
            You waive any right to participate in a class action lawsuit or class-wide arbitration
            against WinWi.
          </p>
        </Section>

        <Section title="12. Changes to These Terms">
          <p>
            We reserve the right to modify these Terms at any time. When we make material changes, we will
            update the "Last updated" date and, where appropriate, notify users via email or an in-platform
            notification. Your continued use of the Platform after changes are posted constitutes your
            acceptance of the revised Terms.
          </p>
        </Section>

        <Section title="13. Contact Us">
          <p>For questions about these Terms of Service, please contact us:</p>
          <div className="bg-white/5 border border-white/10 rounded-xl p-5 space-y-1.5 text-sm">
            <p><strong className="text-white">WinWi</strong></p>
            <p>Email: <strong className="text-emerald-400">support@winwi.site</strong></p>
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
