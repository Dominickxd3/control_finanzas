import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { registerSW } from "virtual:pwa-register";
import "@fontsource-variable/inter";
import "./index.css";

import App from "@/App";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { vigilarErrores } from "@/lib/errores";
import { queryClient } from "@/lib/query";

registerSW({ immediate: true });
vigilarErrores();
// Se publico una version nueva con la pagina abierta: sus partes viejas ya no existen y se vuelve a cargar, una vez
window.addEventListener("vite:preloadError", (e) => {
  const antes = Number(sessionStorage.getItem("cf_recarga") ?? 0);
  if (Date.now() - antes < 60_000) return;
  e.preventDefault();
  sessionStorage.setItem("cf_recarga", String(Date.now()));
  location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={0}>
        <App />
      </TooltipProvider>
      <Toaster position="bottom-right" mobileOffset={{ bottom: "calc(76px + env(safe-area-inset-bottom))", left: 16, right: 16 }} duration={5000} />
    </QueryClientProvider>
  </StrictMode>,
);
