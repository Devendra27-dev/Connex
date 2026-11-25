"use client";
import { ErrorState } from "@/components/ui/misc";
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState message={error.message || "Unexpected error"} onRetry={reset} />;
}
