"use client";
import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 20_000, refetchOnWindowFocus: true, retry: (n, e) => n < 2 && !/permission|not allowed|JWT/i.test(String((e as Error)?.message)) },
          mutations: { retry: 0 },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster position="top-center" toastOptions={{ classNames: { toast: "!rounded-[6px] !font-sans", error: "!border-red/40" } }} />
    </QueryClientProvider>
  );
}
