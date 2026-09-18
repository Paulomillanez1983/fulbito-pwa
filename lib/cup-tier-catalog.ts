export type CupTier = "local" | "regional" | "provincial" | "world";

export const formatLabels = {
  league: "Liga por fechas",
  world_cup: "Mundial barrial",
  knockout: "Copa eliminatoria"
};

export const cupTierCatalog: Array<{
  id: CupTier;
  label: string;
  eyebrow: string;
  trophyLabel: string;
  title: string;
  description: string;
}> = [
  {
    id: "local",
    label: "Copa del Hincha",
    eyebrow: "Cancha",
    trophyLabel: "Copa del Hincha",
    title: "Campeon de cancha",
    description: "El campeon local queda listo para recibir invitacion regional si acepta seguir compitiendo."
  },
  {
    id: "regional",
    label: "Regional 50 km",
    eyebrow: "Workgroup",
    trophyLabel: "Regional",
    title: "Campeones cercanos",
    description: "Reune campeones de canchas dentro de 50 km, con ida y vuelta para mover ambas sedes."
  },
  {
    id: "provincial",
    label: "Provincial",
    eyebrow: "Ascenso",
    trophyLabel: "Provincial",
    title: "Campeones regionales",
    description: "Los ganadores regionales pueden entrar a una copa provincial con historial permanente."
  },
  {
    id: "world",
    label: "Fulbito Cup",
    eyebrow: "Maximo logro",
    trophyLabel: "Fulbito Cup",
    title: "Copa Fulbito nacional",
    description: "La competencia mayor: campeones provinciales compiten por el titulo anual de Fulbito."
  }
];
