import { Suspense } from "react";
import AroundYou from "@/discover/components/AroundYou";
import { Skeleton } from "@/discover/components/parts";
import { pageMetadata } from "@/discover/lib/metadata";
import { COUNTRIES } from "@/discover/lib/places";
import { oneOf } from "@/discover/lib/query";
import { firstSample } from "@/discover/lib/samples";

export const metadata = pageMetadata(
  "Around You",
  "What a campus or a country is listening to, from people who choose to share their artists.",
  "/discover/around",
);

async function Content({ searchParams }: Pick<PageProps<"/discover/around">, "searchParams">) {
  // Without one in the address, UW–Madison's sample chart, so there is always something to see.
  const looking = oneOf(await searchParams, "c") || firstSample();
  return <AroundYou key={looking} looking={looking} countries={COUNTRIES} />;
}

export default function AroundPage({ searchParams }: PageProps<"/discover/around">) {
  return (
    <>
      <header className="dx-head">
        <h1>Around You</h1>
        <p>
          What a campus or a country is listening to, from signed-in people who choose to share their
          artists. Charts open once enough members share, and only show artists several of them named.
        </p>
      </header>
      <Suspense fallback={<Skeleton panels={2} />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}
