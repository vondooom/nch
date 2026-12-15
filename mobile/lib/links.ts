// Public web pages for the app stores and Settings. One base URL so moving
// the site is a one-line change. Pages live in /workspace/nch/legal-site.

export const LEGAL_BASE_URL = "https://localhunts-legal.vercel.app";

export const SUPPORT_EMAIL = "c@mthr.io";

export const LINKS = {
  privacy: `${LEGAL_BASE_URL}/privacy.html`,
  terms: `${LEGAL_BASE_URL}/terms.html`,
  support: `${LEGAL_BASE_URL}/support.html`,
  deleteAccount: `${LEGAL_BASE_URL}/delete-account.html`,
} as const;
