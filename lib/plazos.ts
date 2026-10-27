/*
 * LOS PLAZOS DEL PAGO, EN UN SOLO LUGAR (27/10/2026)
 *
 * ---------------------------------------------------------------------------
 * EL DEFECTO
 * ---------------------------------------------------------------------------
 * Había dos números para el mismo ciclo de vida, y decían cosas distintas:
 *
 *   · `lib/reserva-de-plaza.ts`  → MINUTOS_DE_ESPERA = 20   (a los 20 se libera la plaza)
 *   · `lib/health/conditions.ts` → minutosDeDemoraDeCheckout = 45  (el tablero avisa a los 45)
 *
 * Entre el minuto 20 y el 45 el tablero decía "todo normal" sobre un checkout que ya había perdido
 * la plaza del usuario. El panel era el que mentía, no el cobro.
 *
 * ---------------------------------------------------------------------------
 * POR QUE UN MODULO APARTE
 * ---------------------------------------------------------------------------
 * `minutosDeDemoraDeCheckout` lo consume `components/admin-payments-panel.tsx`, que es `"use client"`.
 * `reserva-de-plaza.ts` importa Mercado Pago del servidor, así que no se puede importar desde el
 * cliente sin arrastrar código de servidor al navegador. Este módulo no importa nada: lo pueden usar
 * los dos lados, y el número queda escrito una sola vez.
 *
 * `reserva-de-plaza.ts` lo reexporta, así que todo lo que ya importaba de ahí sigue funcionando.
 */

/** A los 20 minutos se libera la plaza y el reconciliador le pregunta a Mercado Pago. */
export const MINUTOS_DE_ESPERA = 20;

/**
 * A partir de cuándo el tablero de salud marca el checkout como demorado.
 *
 * Es el MISMO número, no otro: el momento en que la plaza se libera es exactamente el momento en que
 * hay algo que mirar. Si algún día hace falta un margen (avisar un rato después, para no marcar pagos
 * que se están aprobando justo en ese minuto), se escribe acá —una vez— y no en el panel.
 */
export const minutosDeDemoraDeCheckout = MINUTOS_DE_ESPERA;
