// Plan structure. Payments are deliberately not connected: `paid: false` everywhere.
export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    price: 0,
    cap: Number(process.env.FREE_MONTHLY_CAP || 50),
    historyDays: 30,
    promoLine: true,
    tagline: 'Try it on real emails.',
    features: [
      '50 tracked emails per month',
      'Open count, last open time, click count',
      'Per-email timeline with device and confidence notes',
      '30 days of history',
      'Compose line: "Sender notified with OpenTrack - Opt out"'
    ]
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 1.99,
    cap: Infinity,
    historyDays: 365,
    promoLine: false,
    tagline: 'For daily senders.',
    features: [
      'Unlimited tracked emails',
      'Full history',
      'Plain recipient notice, no OpenTrack branding in the email',
      'Click tracking with per-link detail'
    ]
  },
  business: {
    id: 'business',
    name: 'Business',
    price: 3.99,
    cap: Infinity,
    historyDays: 365,
    promoLine: false,
    tagline: 'For small teams.',
    features: [
      'Everything in Pro',
      'Up to 5 seats (one API key each)',
      'Export any email report as CSV',
      'Priority on feature requests'
    ]
  }
};

export function planFor(account) {
  return PLANS[account?.plan] || PLANS.free;
}

export const BILLING_ENABLED = false;
