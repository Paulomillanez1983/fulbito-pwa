const sponsorNavigationIntervals = [4, 5, 6, 7];

export const sponsorNavigationCooldownMs = 90 * 1000;

export function pickSponsorNavigationInterval() {
  return sponsorNavigationIntervals[Math.floor(Math.random() * sponsorNavigationIntervals.length)] ?? 5;
}
