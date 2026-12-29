import * as React from "react"

const MOBILE_BREAKPOINT = 768

/** `limite`: ancho en px desde el que deja de ser movil */
export function useIsMobile(limite = MOBILE_BREAKPOINT) {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${limite - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < limite)
    }
    mql.addEventListener("change", onChange)
    setIsMobile(window.innerWidth < limite)
    return () => mql.removeEventListener("change", onChange)
  }, [limite])

  return !!isMobile
}
