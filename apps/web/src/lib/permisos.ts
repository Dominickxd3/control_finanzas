import { usePerfil } from "@/lib/data";
import { NAV_GRUPOS, NAV_MAS, NAV_MOVIL, type NavItem } from "@/components/layout/nav-items";

/** Lo que ve esta persona. La API vuelve a comprobarlo: esto solo ordena la pantalla. */
export function usePermisos() {
  const perfil = usePerfil().data;
  const ve = (i: NavItem) => (!i.admin || !!perfil?.admin) && !(i.modulo && perfil?.bloqueados?.includes(i.modulo));
  const grupos = NAV_GRUPOS.map((g) => ({ ...g, items: g.items.filter(ve) })).filter((g) => g.items.length > 0);
  return {
    admin: !!perfil?.admin,
    grupos,
    movil: NAV_MOVIL.filter(ve),
    mas: NAV_MAS.filter(ve),
    /** Falso solo cuando ya se sabe que no puede */
    puede: (pathname: string) => {
      const item = NAV_GRUPOS.flatMap((g) => g.items).find((i) => i.href !== "/" && pathname.startsWith(i.href));
      return !perfil || !item || ve(item);
    },
  };
}
