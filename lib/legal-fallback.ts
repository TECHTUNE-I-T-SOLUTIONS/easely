import type { LegalDocument } from "@/lib/legal-documents"

/**
 * Store-submitted URLs must keep resolving before the legal_documents table is seeded.
 * These fallbacks are used only when no published document exists.
 */
const fallback = (
  slug: string,
  title: string,
  summary: string,
  body: string,
  category: LegalDocument["category"],
): LegalDocument => ({
  id: `fallback-${slug}`,
  slug,
  title,
  summary,
  body,
  category,
  status: "published",
  version: 1,
  effective_at: new Date("2026-12-01T00:00:00.000Z").toISOString(),
  published_at: new Date("2026-12-01T00:00:00.000Z").toISOString(),
  requires_acknowledgement: false,
  is_public: true,
  sort_order: 0,
})

export const LEGAL_FALLBACKS: Record<string, LegalDocument> = {
  terms: fallback(
    "terms",
    "Terms of Use",
    "The rules for using Charter Keke, including eligibility, fares, payments and conduct.",
    `## 1. Acceptance of Terms

By accessing and using Charter Keke, you accept and agree to be bound by these Terms of Use. If you do not agree, please do not use our services.

## 2. Eligibility

You must be at least 18 years old, have a valid phone number, provide accurate registration information and agree to receive ride notifications.

## 3. User Accounts

You are responsible for your account credentials and all activity under your account. Report unauthorized use immediately.

## 4. Ride Services

Charter Keke connects riders with independent drivers. We do not provide transportation services directly. Fares shown before confirmation apply.

## 5. Payments

Payments are processed securely. By using the service you authorize charges for requested rides, including applicable cancellation fees.

## 6. Code of Conduct

Treat others with respect, comply with the law, and report safety concerns immediately.

## 7. Contact

Questions? Email support@charterkeke.com or call +234 808 319 1228.`,
    "terms",
  ),
  privacy: fallback(
    "privacy",
    "Privacy Policy",
    "What information Charter Keke collects, why we use it, who we share it with and your choices.",
    `## 1. Information We Collect

We collect account details, ride history, location during active rides, device information and transaction records.

## 2. How We Use Your Information

We use your information to provide rides, match drivers, process payments, keep the platform safe, prevent fraud, meet legal obligations and send service updates.

## 3. Information Sharing

We share ride details with your assigned driver or rider, payment data with our processor, and information with authorities where required by law or needed for safety.

## 4. Data Security

We use technical and organizational controls to protect your information. No system is completely secure, so protect your credentials.

## 5. Your Rights

You may request access, correction or deletion of your personal data, subject to legal retention requirements. Some preferences are managed in the app.

## 6. Contact

For privacy questions, email support@charterkeke.com.`,
    "privacy",
  ),
  cookies: fallback(
    "cookies",
    "Cookie Policy",
    "How cookies and similar technologies are used on the Charter Keke website.",
    `## What Are Cookies

Cookies are small files stored on your device that help the site remember preferences and understand usage.

## How We Use Cookies

We use cookies to keep you signed in, remember preferences, prevent fraud and measure site usage.

## Types of Cookies

- **Essential cookies** are required for the site and your account to work.
- **Preference cookies** remember choices such as theme and language.
- **Analytics cookies** help us improve the site.

## Managing Cookies

You can control cookies in your browser settings. Blocking essential cookies may prevent parts of the site from working.

## Contact

For questions, email support@charterkeke.com.`,
    "cookies",
  ),
}

export function getLegalFallback(slug: string): LegalDocument | null {
  return LEGAL_FALLBACKS[slug] || null
}
