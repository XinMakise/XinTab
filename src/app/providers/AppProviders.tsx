import type { PropsWithChildren } from "react";

import { ErrorBoundary } from "@/shared/ui/ErrorBoundary";
import { Toaster } from "@/shared/ui/primitives/toaster";
import { TooltipProvider } from "@/shared/ui/primitives/tooltip";

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <Toaster />
        {children}
      </TooltipProvider>
    </ErrorBoundary>
  );
}

