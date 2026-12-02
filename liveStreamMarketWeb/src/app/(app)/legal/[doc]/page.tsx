import { Suspense } from "react";
import { LegalDoc } from "./LegalDoc";

/** Same shape as the other dynamic routes: `params` is read inside the boundary. */
export default function Page({ params }: PageProps<"/legal/[doc]">) {
  return (
    <Suspense fallback={null}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: PageProps<"/legal/[doc]">["params"] }) {
  const { doc } = await params;
  return <LegalDoc slug={doc} />;
}
