export const PUBLIC_WEB_BASE = "https://www.charterkeke.com"
export const STATUS_APP_BASE = "https://status.charterkeke.com"

/** Stable public URLs submitted to the app stores. Do not rename these paths. */
export const PUBLIC_LINKS = {
  home: "/",
  howItWorks: "/how-it-works",
  pricing: "/pricing",
  about: "/about",
  safety: "/safety",
  privacy: "/privacy",
  terms: "/terms",
  cookies: "/cookies",
  legal: "/legal",
  faq: "/faq",
  help: "/help",
  support: "/support",
  contact: "/contact",
  status: STATUS_APP_BASE,
} as const

export type PublicLink = (typeof PUBLIC_LINKS)[keyof typeof PUBLIC_LINKS]
