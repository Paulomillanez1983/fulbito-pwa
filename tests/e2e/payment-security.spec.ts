import { expect, test } from "@playwright/test";

test.describe("payment security", () => {
  test("does not create a Mercado Pago preference without a logged-in user", async ({ request }) => {
    const response = await request.post("/api/payments/mercadopago/preference", {
      data: {
        targetType: "team",
        targetId: "00000000-0000-0000-0000-000000000000",
        planCode: "team_pro",
        amount: 14999,
        title: "Equipo Pro - QA"
      }
    });

    expect(response.status()).toBe(401);
    await expect(response.text()).resolves.toContain("Google");
  });

  test("rejects unsigned Mercado Pago webhooks", async ({ request }) => {
    const response = await request.post("/api/payments/mercadopago/webhook?type=payment&data.id=123", {
      data: { type: "payment", data: { id: "123" } }
    });

    const body = await response.text();
    expect([401, 503]).toContain(response.status());
    expect(body).toMatch(/Firma invalida|Mercado Pago no esta configurado/i);
  });
});
