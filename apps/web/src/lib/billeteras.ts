/* Billeteras digitales que se ofrecen, con su logo oficial (icono de su app en App Store o su web, dic. 2026).
   Los logos son marcas de sus duenos: aqui solo identifican con que se pago. */
import bim from "@/assets/billeteras/bim.webp";
import bimIcono from "@/assets/billeteras/bim-icono.webp";
import plin from "@/assets/billeteras/plin.webp";
import plinIcono from "@/assets/billeteras/plin-icono.webp";
import sip from "@/assets/billeteras/sip.webp";
import sipIcono from "@/assets/billeteras/sip-icono.webp";
import yape from "@/assets/billeteras/yape.webp";
import yapeIcono from "@/assets/billeteras/yape-icono.webp";
import type { Diseno } from "@/lib/tarjetas-catalogo";

export type Billetera = { nombre: string; patron: RegExp; diseno: Diseno; /** Sin fondo, para la tarjeta */ logo: string; /** Cuadrado, para tamaños chicos */ icono: string };

export const BILLETERAS: Billetera[] = [
  { nombre: "Yape", patron: /\byape\b/i, diseno: { fondo: ["#6b0f86", "#9a1fb0"], dibujo: "liso" }, logo: yape, icono: yapeIcono },
  { nombre: "Plin", patron: /\bplin\b/i, diseno: { fondo: ["#0b5f8a", "#0c7a86"], dibujo: "liso" }, logo: plin, icono: plinIcono },
  { nombre: "Bim", patron: /\bbim\b/i, diseno: { fondo: ["#125c50", "#1c7d6e"], dibujo: "liso" }, logo: bim, icono: bimIcono },
  { nombre: "Sip", patron: /\bsip\b/i, diseno: { fondo: ["#00aeff", "#18b9ff"], dibujo: "liso", tinta: "oscura" }, logo: sip, icono: sipIcono },
];

export const billeteraDe = (nombre: string) => BILLETERAS.find((b) => b.patron.test(nombre));
