import { Suspense } from "react";
import { ShowShipping } from "./ShowShipping";

/** Same shape as checkout: `params` is read inside the boundary so the shell stays static. */
export default function Page({ params }: PageProps<"/sell/shows/[id]">) {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: PageProps<"/sell/shows/[id]">["params"] }) {
  const { id } = await params;
  return <ShowShipping streamId={id} />;
}

function RouteFallback() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <span
        role="status"
        aria-label="Loading"
        className="size-6 animate-spin rounded-full border-2 border-ink-dim border-t-transparent"
      />
    </div>
  );
}
