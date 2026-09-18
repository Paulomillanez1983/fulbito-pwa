import { mergePaymentPlans } from "@/lib/payments";
import type { ArenaData } from "@/lib/types";

export function venueFounderPromoCopy(data: ArenaData) {
  const plan = mergePaymentPlans(data.billingPlans, data.billingPromotions).find((item) => item.code === "featured_venue");
  const promo = plan?.promotion;
  const freeMonths = promo?.freeMonths || 3;
  const maxRedemptions = promo?.maxRedemptions ?? 1000;
  const renewalDiscount = promo?.renewalDiscountPercent ?? 50;
  const renewalYear = promo?.renewalDiscountEndsAt ? new Date(promo.renewalDiscountEndsAt).getFullYear() : 2027;
  return {
    badge: promo?.badge || "Primeras 1000 canchas",
    title: `Cancha Pro bonificada ${freeMonths} meses`,
    detail: `Primeras ${maxRedemptions} canchas o escuelas deportivas verificadas en Google Maps.`,
    renewal: `Luego ${renewalDiscount}% OFF hasta ${renewalYear}.`,
    amount: plan?.amount ?? 0
  };
}
