import type { Metadata } from "next";
import { Landing } from "@/components/marketing/Landing";

export const metadata: Metadata = {
  title: { absolute: "ARIES — Live card auctions, trades and buy-now listings" },
  description:
    "Watch sellers auction trading cards live, buy listed items outright, or offer one of your cards in a swap. Payment is held until delivery.",
};

export default function HomePage() {
  return <Landing />;
}
