import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandPrivacySection } from '@/modules/brand/ui/legal-sections';
import { billingPagesOn } from '@/shared/config/billing-pages';
import { publicPage } from '@/shared/config/page-metadata';
import { LegalPage } from '@/shared/ui/legal-page';
import { CONTACT_EMAIL, GITHUB_URL } from '@/shared/config/site';

export const metadata: Metadata = publicPage({
  path: '/privacy',
  title: 'Privacy Policy',
  description:
    'What Xomoni stores and why: your X password, posts, likes and archive never leave your computer. An account is optional; without one, nothing is sent to us. What you tell the brand book is kept on our server and never sold. No ads, no tracking cookies.',
  ownCard: true,
});

/**
 * `/privacy`: the privacy policy. While the server shows the pages for paid plans (`BILLING_PAGES=1`, #420), it also
 * names Polar and what Xomoni keeps about a plan, as a draft until the maintainer approves it. Its brand book section,
 * `#brand-book`, is the brand module's (#547), in force for anyone who uses the brand book.
 */
export default function PrivacyPage() {
  const billing = billingPagesOn();
  return (
    <LegalPage
      title="Privacy Policy"
      updated="December 14, 2026"
      draft={
        billing ? 'The parts about paid plans wait for the maintainer’s approval, and aren’t in force yet.' : undefined
      }
    >
      <p>
        Xomoni is a free, open-source tool made by Omid Pirdehi that manages your digital footprint, starting with your
        own X account. It has two parts: a browser extension that does the work on your computer, and this website,
        where you can follow that work from any device. This policy explains what each part stores and why. The source
        code for both is public on <a href={GITHUB_URL}>GitHub</a>, so you can check every claim below.
      </p>

      <h2>The short version</h2>
      <ul>
        <li>
          <strong>
            Your X password, session cookies, posts, replies, likes, archive and activity log never leave your computer.
          </strong>
        </li>
        <li>An account is optional. Without one, nothing is sent to us at all.</li>
        <li>
          If you create an account, we store your email address (and name, if you give one), the browsers you connect,
          summaries of your jobs and, only while you have them on, your daily numbers. Nothing else from the extension
          reaches us.
        </li>
        <li>
          If you use the brand book, what you tell it and what Xomoni makes from it are kept on our server. You can read
          it, and so can Xomoni’s technical and support team, only to support you and to develop the product, with every
          view logged. We never sell it or give it to any other company, organisation or authority, unless a court order
          legally requires it. Your answers are sent to our AI processor, Z.ai, to write your results. You can download
          or delete it at any time. <a href="#brand-book">More about the brand book</a>.
        </li>
        <li>No ads, no selling of data, no tracking or analytics cookies.</li>
        {billing && (
          <li>
            If you buy a paid plan, Polar takes the payment as our merchant of record. We never see your card, and we
            keep only your plan.
          </li>
        )}
        <li>You can delete your account and everything we hold at any time from your account page.</li>
        <li>
          Xomoni is a research project with no guarantee. You use it at your own risk, and what happens to your X
          account is your responsibility.
        </li>
      </ul>

      <h2>A research project, used at your own risk</h2>
      <p>
        Xomoni is an open-source research project. It explores ways for a person to clean up their own X account through
        X’s website while staying well within the limits X announces. By using it, you accept that:
      </p>
      <ul>
        <li>
          It comes with no guarantee. Nothing promises that X won’t limit, lock or suspend your account, or that every
          feature works.
        </li>
        <li>
          You decide what to run and when. The consequences for your X account, including anything X does to it, are
          your responsibility, not the author’s.
        </li>
        <li>Deletions on X are permanent, and Xomoni can’t bring anything back.</li>
      </ul>
      <p>
        The <Link href="/terms">Terms of Use</Link> and the <Link href="/risks">risks page</Link> set this out in full.
      </p>

      <h2>What stays on your computer</h2>
      <p>
        The extension works inside your own logged-in X tab. It keeps its inventory of your posts and likes, the
        activity log, your settings and any archive you import in your browser’s local storage (IndexedDB). It reads the
        responses X sends to your browser to confirm each action and to respect X’s rate limits. None of this is sent to
        Xomoni or anyone else. Xomoni never asks for, reads or stores your X password, and it does not read your X
        session cookies.
      </p>
      <p>
        Xomoni also keeps the replies other people wrote to your posts, as X showed them to you, so you can see who
        replies to you: at most the last 90 days and 5,000 replies per X account, on your computer only. When you move
        your data to another copy of Xomoni, the file you export is saved where you choose. Xomoni never uploads it.
      </p>
      <p>
        The vault on the extension’s Vault page keeps the files X gives you, when you import them yourself: your X
        archive and X’s analytics exports of your posts and days, with a list of each import and a timeline of your
        account. They stay in the same local storage on your computer. Xomoni reads such a file only when you give it
        one, on the Vault page or in the Library, and never sends it anywhere. <em>Export my vault</em> saves the vault
        as one ZIP in your Downloads, which Xomoni never uploads. Replies others wrote to you go into it only if you
        tick them.
      </p>

      <h2>What xomoni.com shows from the extension in the same browser</h2>
      <p>
        When you are signed in to this website and to the extension in the same browser, with the same Xomoni account,
        pages here can ask the extension for your Library, Watch, account health, settings and comments, and for how
        many rows your vault holds and how recent its files are (never the files or what they say), and show them. That
        data goes from the extension to the page inside your browser. It never passes through our servers. The page
        keeps it in memory only while it is open: it isn’t stored, logged or sent to anyone.
      </p>
      <p>
        Actions you take here reach the extension the same way, inside your browser. Settings changed here stay within
        Xomoni’s safety limits, and any work on X is always confirmed by you in the extension, never on this website.
      </p>

      <h2>What we store if you sign in</h2>
      <p>You can create a Xomoni account with your email address and a password, or with Google. We then store:</p>
      <ul>
        <li>
          <strong>Your sign-in details:</strong> your email address, the name you entered (optional) and your password
          as a one-way hash, never the password itself. If you use Google, we receive your name, email address, profile
          picture and Google account ID instead. We use them to sign you in and to show who is signed in.
        </li>
        <li>
          <strong>Security records:</strong> when your account was created, confirmed and last signed in, and whether
          your email address is confirmed.
        </li>
        <li>
          <strong>Authenticator apps, only if you turn on two-step verification:</strong> the name you give each app,
          when you added it, and the shared key your app makes its codes from. We use them only to check the codes you
          enter when you sign in. Removing an app, or deleting your account, deletes them.
        </li>
        <li>
          <strong>Connected browsers:</strong> a name such as “Chrome on macOS”, the extension version and when it last
          checked in. You connect a browser in one click on this website, in the same browser, which hands the extension
          a one-time code, or by typing that code from your dashboard into the extension. We keep the code and the
          browser’s key only as one-way hashes, and the key can only report job status and, if you turn them on, your
          daily numbers.
        </li>
        <li>
          <strong>Job summaries:</strong> the job’s title (for example “Delete posts before Jan 2024”), its type, state
          and phase, counts (matched, deleted, skipped, failed, scanned), timestamps, the X handle the job ran on, and
          the account’s risk level (a number from 0 to 4). Never the text of a post or a message from X.
        </li>
        <li>
          <strong>Daily numbers, only if you turn them on:</strong> one row per X account per day, made only of counts:
          followers, following, posts and likes as X showed them that day; how many posts, replies, reposts and quotes
          you published; the likes, replies, reposts, quotes and views your posts received, as far as the extension saw
          them; and how many items Xomoni removed. Never the text, ID or link of a post, and never anyone else’s name.
          They are off until you turn on <em>Show my numbers on xomoni.com</em> in the extension or on your dashboard.
          Turning it off deletes every day already sent, and deleting your account deletes them too. The extension
          collects them only from pages X already showed you: it never asks X for them.
        </li>
        {billing && (
          <li>
            <strong>Your plan, only if you buy one:</strong> the plan (Free, Plus or Pro), its status, when it ends or
            renews, whether you cancelled it, whether you have a founding price, and Polar’s ids for you as a customer
            and for your subscription. We also keep a record of each payment notice Polar sends us: its id, its type,
            when it arrived and what it changed, never its contents. Never your card, your billing address or anything
            about your X account. The extension learns your plan from xomoni.com when it checks in. Deleting your
            account deletes your plan.
          </li>
        )}
      </ul>
      <p>
        We use this data only to show you your dashboard. Job summaries and daily numbers contain counts, not the
        content or IDs of your posts.
      </p>

      <BrandPrivacySection />

      <h2>Emails we send</h2>
      <p>
        We send emails about your account: confirming your address, resetting your password, confirming an email change,
        and security notices when your password, email, sign-in methods or authenticator apps change. No newsletters or
        marketing.
      </p>
      <p>
        If you ask for it in Reports, and only while your daily numbers are on, we also send you a weekly email of your
        numbers from the week before: counts only, never your posts or anyone’s names. Every one has a link that stops
        it without signing in, and turning your daily numbers off stops it too.
      </p>
      <p>
        If you ask for it in Settings, we also email you when X warns one of your X accounts and Xomoni stops there: the
        account’s @handle and when Xomoni may go on, nothing X showed and nothing you posted. At most one every six
        hours, and every one has a link that stops it without signing in. While it is on, and only then, we keep for
        each of your X accounts the highest risk level Xomoni reported in the last day, and each alert we queue, for a
        week after it was sent or dropped. Turning the alert off deletes the levels at once, and an X account with no
        job left loses its level within minutes.
      </p>
      <h2>Cookies</h2>
      <p>
        This website sets only the cookies it needs to keep you signed in, and, while you are, one more that holds only
        your account’s id, so each page opens in the theme you chose. There are no advertising, analytics or third-party
        tracking cookies. The sign-in, sign-up and password forms use Cloudflare Turnstile to block automated abuse; it
        checks your browser without tracking you across sites.
      </p>

      <h2>Service providers</h2>
      <ul>
        <li>
          <strong>Supabase</strong> hosts the database and sign-in service (servers in the United States).
        </li>
        <li>
          <strong>Vercel</strong> hosts this website and keeps short-lived request logs to operate it.
        </li>
        <li>
          <strong>Google</strong> handles “Sign in with Google”. Xomoni requests only your basic profile and email.
        </li>
        <li>
          <strong>Z.ai</strong> runs the AI models that write the brand book’s analyses, book and coach answers, if you
          use the brand book. It receives what the <a href="#brand-book">brand book section</a> above says, and
          processes it in Singapore.
        </li>
        <li>
          <strong>Resend</strong> delivers our account emails, and the weekly email and the alert when X warns your
          account if you asked for them (servers in the United States). It receives your email address and the message.
        </li>
        <li>
          <strong>Cloudflare</strong> runs Turnstile on the sign-in, sign-up and password forms, and hosts our domain’s
          DNS and email forwarding.
        </li>
        {billing && (
          <li>
            <strong>Polar</strong> sells our paid plans as merchant of record: it takes the payment, keeps your card and
            billing details, charges taxes, issues receipts and handles refunds. It receives what you enter at checkout,
            such as your email address and card, and a random id for your Xomoni account, never anything about your X
            account. Polar’s privacy policy covers what you give it.
          </li>
        )}
      </ul>
      <p>
        Xomoni’s use of information received from Google APIs adheres to the Google API Services User Data Policy,
        including the Limited Use requirements. We do not sell or share your data with anyone else, and we do not use it
        for advertising.
      </p>

      <h2>Keeping and deleting your data</h2>
      <p>
        We keep account data until you delete it. Disconnecting a browser in the dashboard removes that browser and its
        job summaries. Turning your daily numbers off deletes every day already sent.{' '}
        <strong>Delete my brand data</strong> on your account page removes your brand data immediately and keeps your
        account. <strong>Delete my Xomoni account</strong> removes your account, browsers, job summaries, daily numbers
        and brand data immediately, with everything kept for the alert when X warns your account; copies may remain in
        our providers’ backups for a short period before they expire. Removing the extension deletes the data it stored
        in your browser.
      </p>
      {billing && (
        <p>
          If you bought a plan, deleting your account cancels your subscription at Polar first. Polar keeps the payment
          records the law requires it to keep, such as for taxes.
        </p>
      )}

      <h2>Your rights</h2>
      <p>
        You can see and delete your data yourself from the dashboard and your account page, and download your brand data
        there as one JSON file. For any other request, including a copy of the rest of your data, email{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>

      <h2>Children</h2>
      <p>
        Xomoni is not intended for anyone under 13, or under the minimum age to use X where you live. The brand book is
        for people 18 or over.
      </p>

      <h2>Changes</h2>
      <p>
        If this policy changes, the new version will be posted here with a new date. Significant changes will also be
        noted in the project’s release notes on GitHub.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about privacy: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
