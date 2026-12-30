import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { StoreProvider, useStore } from "../lib/lol/store";
import { Toaster } from "../components/ui/sonner";
import { AccountButton } from "../components/cloud/account-button";
import { AiSettingsButton } from "../components/lol/ai-settings-button";
import { LiveLocalSimHud } from "../components/lol/live-local-sim-hud";
import { RiotDecreePopup } from "../components/lol/riot-decree-popup";
import { BallonDorGalaModal } from "../components/lol/ballon-dor-gala-modal";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "LOL Esports — Simulador de Campeonatos" },
      {
        name: "description",
        content:
          "Simule campeonatos de League of Legends: CBLoL, LCS, LEC, LCK, LPL, MSI e Worlds. Edite times, marque resultados e defina o campeão.",
      },
      { name: "author", content: "LOL Esports Sim" },
      { property: "og:title", content: "LOL Esports — Simulador de Campeonatos" },
      {
        property: "og:description",
        content: "Modo sandbox de torneio para os principais campeonatos de LoL.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "twitter:title", content: "LOL Esports — Simulador de Campeonatos" },
      {
        name: "description",
        content:
          "Simule campeonatos de League of Legends: CBLoL, LCS, LEC, LCK, LPL, MSI e Worlds. Edite times, marque resultados e defina o campeão.",
      },
      {
        property: "og:description",
        content:
          "Simule campeonatos de League of Legends: CBLoL, LCS, LEC, LCK, LPL, MSI e Worlds. Edite times, marque resultados e defina o campeão.",
      },
      {
        name: "twitter:description",
        content:
          "Simule campeonatos de League of Legends: CBLoL, LCS, LEC, LCK, LPL, MSI e Worlds. Edite times, marque resultados e defina o campeão.",
      },

    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Oswald:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        {children}
        <Toaster position="bottom-right" richColors closeButton />
        <Scripts />
      </body>
    </html>
  );
}

function BallonDorGalaHost() {
  const { activeBallonDorGala, closeBallonDorGala, career } = useStore();
  const router = useRouter();
  if (!activeBallonDorGala) return null;
  return (
    <BallonDorGalaModal
      edition={activeBallonDorGala}
      history={career.ballonDorHistory ?? []}
      onClose={closeBallonDorGala}
      onOpenRanking={() => {
        void router.navigate({ to: "/ranking", search: { game: "lol", tab: "ballon" } });
      }}
    />
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <StoreProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        {/* pb-16 keeps page content clear of the fixed cloud-save pill at the bottom-left. */}
        <div className="pb-16">
          <Outlet />
        </div>
        <AccountButton />
        <LiveLocalSimHud />
        <RiotDecreePopup />
        <BallonDorGalaHost />
        <AiSettingsButton />
      </StoreProvider>
    </QueryClientProvider>
  );
}
