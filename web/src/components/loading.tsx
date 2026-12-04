import { Banner, BannerTitle } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

/** What a page shows before its data is there: the failure in words (with retry or sign-in), or that it is loading. */
export function Loading({ error, onRetry, signedOut }: { error: string | undefined; onRetry?: () => void; signedOut?: boolean }) {
  if (error) {
    return (
      <Banner status="error">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BannerTitle>{error}</BannerTitle>
          {signedOut ? (
            <Button asChild size="compact" variant="secondary">
              <a href="/auth/login">Sign in again</a>
            </Button>
          ) : onRetry ? (
            <Button type="button" size="compact" variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
        </div>
      </Banner>
    );
  }
  return <PageSkeleton />;
}

/** Content-proportioned skeleton matching the studio's Step + Card layout so pages do not collapse while loading. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <span className="sr-only">Loading</span>
      <div className="h-20 rounded-xl border border-border bg-card/60 p-5">
        <div className="h-3 w-24 rounded bg-(--tint)" />
        <div className="mt-2.5 h-3.5 w-3/4 max-w-md rounded bg-(--tint)" />
      </div>
      <div className="grid gap-3 pt-4">
        <div className="h-4 w-32 rounded bg-(--tint)" />
        <div className="h-24 rounded-xl border border-border bg-card/60" />
        <div className="h-24 rounded-xl border border-border bg-card/60" />
      </div>
    </div>
  );
}

/** A link to another site. It opens in a new tab, and the new page gets no handle on this one. */
export function OutLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="t-interactive break-all underline underline-offset-4 hover:text-foreground">
      {children}
    </a>
  );
}
