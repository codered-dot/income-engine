// Stage 8: live one-time payment links for the three GEO audit tiers.
// Created in Stripe (livemode) on 2026-12-16:
//  - Small:  €149, delivery in 24 hours
//  - Middle: €299, delivery in 3 days
//  - High:   €499, delivery in 5 days
// Product names include the tier name and the delivery time. No subscriptions.
export const AUDIT_TIERS = Object.freeze({
  small: {
    tier: 'small',
    name: 'GEO Audit Small (up to 10 pages) — 24-hour delivery',
    priceEur: 149,
    deliveryDays: 1,
    deliveryLabelEn: '24-hour delivery',
    deliveryLabelDe: 'Lieferung in 24 Stunden',
    productId: 'prod_Vore1oPkizoh6G',
    priceId: 'price_1UnDv7V05gWq3LvXQo5pyT2N',
    paymentLinkId: 'plink_1UnDvFV05gWq3LvX0NlzIvct',
    url: 'https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l'
  },
  middle: {
    tier: 'middle',
    name: 'GEO Audit Middle (priority fixes + re-check) — 3-day delivery',
    priceEur: 299,
    deliveryDays: 3,
    deliveryLabelEn: '3-day delivery',
    deliveryLabelDe: 'Lieferung in 3 Tagen',
    productId: 'prod_VoreMOaQC2JAAj',
    priceId: 'price_1UnDv7V05gWq3LvXsiV5mbsa',
    paymentLinkId: 'plink_1UnDvFV05gWq3LvXjArfBzbr',
    url: 'https://buy.stripe.com/fZuaF0fiqfQI9CVbC84ko1k'
  },
  high: {
    tier: 'high',
    name: 'GEO Audit High (fixes + 30-day monitoring) — 5-day delivery',
    priceEur: 499,
    deliveryDays: 5,
    deliveryLabelEn: '5-day delivery',
    deliveryLabelDe: 'Lieferung in 5 Tagen',
    productId: 'prod_VoreQV4wAWYO4x',
    priceId: 'price_1UnDv7V05gWq3LvXesxvamss',
    paymentLinkId: 'plink_1UnDvFV05gWq3LvX5QIjrvvi',
    url: 'https://buy.stripe.com/fZuaF0c6e4802at8pW4ko1m'
  }
});

export const SMALL_AUDIT_LINK = AUDIT_TIERS.small.url;

export const PAYMENT_LINE_EN =
  `If you want a paid start today, book the small GEO audit (€149, 24-hour delivery) here: ${SMALL_AUDIT_LINK}`;

export const PAYMENT_LINE_DE =
  `Wenn Sie direkt mit einem bezahlten Schritt starten möchten, buchen Sie hier das kleine GEO-Audit (149 €, Lieferung in 24 Stunden): ${SMALL_AUDIT_LINK}`;
