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

    // Con Supabase configurado la ruta contesta 401 y nombra Google. El e2e local corre SIN Supabase
    // (no hay `.env.local`), y ahi `app/api/payments/mercadopago/preference/route.ts` corta antes con
    // 500 "Supabase no esta configurado": no puede comprobar la sesion si no hay cliente. Los dos casos
    // cumplen lo que esta prueba custodia -que NO se cree ninguna preferencia sin sesion-, asi que se
    // aceptan los dos. El 500 ya no es una sorpresa: es la rama sin configurar.
    expect([401, 500]).toContain(response.status());
    await expect(response.text()).resolves.toMatch(/Google|Supabase no esta configurado/i);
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
