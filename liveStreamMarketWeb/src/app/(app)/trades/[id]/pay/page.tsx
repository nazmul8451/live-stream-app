import { redirect } from "next/navigation";
import { Suspense } from "react";

/**
 * Paying for a trade now happens on the trade page itself (fee, packing,
 * shipping and any cash, as in the app). Old links land there.
 */
export default function Page({ params }: PageProps<"/trades/[id]/pay">) {
  return (
    <Suspense fallback={null}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: PageProps<"/trades/[id]/pay">["params"] }): Promise<null> {
  const { id } = await params;
  redirect(`/trades/${id}`);
}
