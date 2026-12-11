// Colores de las barras de Estadísticas. Viven fuera de time-bars.tsx ("use client"):
// una página de servidor que importa una constante de un módulo cliente recibe
// solo una referencia, y las barras salían todas grises.

/**
 * Un color fijo por etapa (por id: el color sigue a la etapa, no a su posición).
 * Torno (id 8, entre Material y Armar) usa un ladrillo oscuro para separarse del
 * azul y el naranja vecinos; la paleta en orden de proceso pasa el validador de
 * daltonismo (dataviz validate_palette, modo claro).
 */
export const STAGE_COLORS: Record<number, string> = {
  1: "#2a78d6", // Material
  8: "#8c2a1c", // Torno
  2: "#eb6834", // Armar
  3: "#1baf7a", // Resoldar
  4: "#eda100", // Pulir
  5: "#e87ba4", // Pintar
  6: "#008300", // Ensamblar
  7: "#6250d6", // Empacar
};
/** Actividades sin etapa (5S, empaque, arreglos…): gris neutro para no competir con las etapas. */
export const ACTIVITY_COLOR = "#8c8c8c";
