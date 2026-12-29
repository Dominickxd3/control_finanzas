import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { registerSW } from "virtual:pwa-register";
import "@fontsource-variable/inter";
import "./index.css";

import App from "@/App";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { queryClient } from "@/lib/query";

registerSW({ immediate: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={0}>
        <App />
      </TooltipProvider>
      <Toaster position="bottom-right" mobileOffset={{ bottom: "calc(104px + env(safe-area-inset-bottom))", left: 16, right: 16 }} duration={5000} />
    </QueryClientProvider>
  </StrictMode>,
);
