export const REPO = "https://github.com/xavio2495/caltab";
export const WARNING = "Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.";

// set at build time; the button is shown once there is a public template to copy
export const TEMPLATE_URL = process.env.NEXT_PUBLIC_TEMPLATE_URL;

export const tx = (id: string) => `https://explorer.solana.com/tx/${id}?cluster=devnet`;
export const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;
