export const legalVersions = {
  terms: "2026-06-21",
  privacy: "2026-06-21",
  liability: "2026-06-21"
} as const;

export function hasAcceptedCurrentLegalVersions(acceptances: Array<{
  terms_version: string;
  privacy_version: string;
  liability_version: string;
}>) {
  return acceptances.some((acceptance) =>
    acceptance.terms_version === legalVersions.terms &&
    acceptance.privacy_version === legalVersions.privacy &&
    acceptance.liability_version === legalVersions.liability
  );
}
