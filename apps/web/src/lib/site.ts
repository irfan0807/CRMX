/**
 * Details that belong to whoever runs this CRMX installation. They are set when the web app is
 * built. What isn't set is said to be missing rather than made up.
 */
const text = (value: string | undefined) => value?.trim() || undefined;
const link = (value: string | undefined) => (text(value)?.startsWith('https://') ? text(value) : undefined);

export const TERMS_URL = link(process.env.NEXT_PUBLIC_TERMS_URL);
export const PRIVACY_URL = link(process.env.NEXT_PUBLIC_PRIVACY_URL);
export const SUPPORT_EMAIL = text(process.env.NEXT_PUBLIC_SUPPORT_EMAIL);
