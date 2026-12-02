/**
 * TEMPORARY demo data, so the marketplace and community voting can be seen
 * filled in before the server has real listings and completed trades.
 *
 * How it is used (see `src/lib/resources.ts`): when the server answers with an
 * empty list, these stand in. As soon as the server returns real data, that
 * wins and none of this shows. Votes cast on demo trades stay in the browser
 * and never reach the server.
 *
 * Photos are free-licence Unsplash images, loaded straight from Unsplash.
 *
 * To remove it for good:
 *   1. set DEMO_DATA to false (switches it off at once), or
 *   2. delete this file and the lines marked `DEMO` in `resources.ts`.
 */
import type { Product, Review, TradeVote, TradeVoteResult, User, UserSummary, VoteOption } from "./types";

export const DEMO_DATA = true;

export const isDemoId = (id: string) => id.startsWith("demo-");

/** An Unsplash photo, cropped to the 4:5 listing shape. */
const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=640&h=800&fit=crop&auto=format&q=75`;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

/* -------------------------------------------------------------- sellers -- */

const seller = (id: string, name: string, username: string, verified = true): UserSummary => ({
  _id: `demo-user-${id}`,
  name,
  username,
  sellerVerified: verified,
  verified,
});

const S = {
  arif: seller("arif", "Arif Cards", "arifcards"),
  samir: seller("samir", "Samir TCG", "samir.tcg"),
  nahid: seller("nahid", "Nahid Hossain", "nahid.h"),
  radic: seller("radic", "Radic Collector", "radic_collector"),
  maya: seller("maya", "Maya Kicks", "mayakicks", false),
  vault: seller("vault", "The Watch Vault", "watchvault"),
  lumen: seller("lumen", "Lumen Jewels", "lumenjewels"),
  retro: seller("retro", "Retro Corner", "retrocorner"),
  pixel: seller("pixel", "Pixel Trader", "pixeltrader", false),
  nora: seller("nora", "Nora Home", "norahome"),
};

/** A demo seller's profile, for the seller panel and profile page. */
export function demoSeller(id: string): User {
  const found = Object.values(S).find((s) => s._id === id);
  if (!found) throw new Error("This member could not be found.");
  const listings = DEMO_PRODUCTS.filter((p) => typeof p.sellerId === "object" && p.sellerId._id === id);
  return {
    ...found,
    roles: ["buyer", "seller"],
    followersCount: 120 + listings.length * 37,
    followingCount: 18,
    rating: 4.8,
    reviewCount: 12 + listings.length * 5,
    createdAt: daysAgo(400),
  };
}

const REVIEW_LINES = [
  "Packed like a vault and shipped the next day.",
  "Exactly as described, great communication.",
  "Item matched the photos. Would buy again.",
  "Fast shipping, fair price.",
  "Slight delay, but the seller kept me posted.",
];

/** A handful of reviews per demo seller, so the rating line has something. */
export function demoReviews(id: string): Review[] {
  const sellerIndex = Object.values(S).findIndex((s) => s._id === id);
  if (sellerIndex < 0) return [];
  const count = 4 + (sellerIndex % 4);
  const reviewers = Object.values(S).filter((s) => s._id !== id);
  return Array.from({ length: count }, (_, i) => ({
    _id: `demo-review-${id}-${i}`,
    reviewerId: reviewers[(sellerIndex + i) % reviewers.length],
    rating: (i + sellerIndex) % 5 === 4 ? 4 : 5,
    comment: REVIEW_LINES[(sellerIndex + i) % REVIEW_LINES.length],
    createdAt: daysAgo(3 + i * 9),
  }));
}

/* ------------------------------------------------------------- products -- */

type Row = [
  id: string,
  category: string,
  title: string,
  photoId: string,
  seller: UserSummary,
  price: number,
  condition: string,
  extra?: Partial<Product>,
];

/* One row per listing, grouped by the server's category names. */
const ROWS: Row[] = [
  // Trading Cards & TCG
  ["tcg-holo", "Trading Cards & TCG", "Holo rare trading card — near mint, sleeved since pull", "1611931960487-4932667079f1", S.arif, 180, "Near Mint", { allowTrade: true, lookingFor: "Other holo rares in similar condition", targetCategory: "Trading Cards & TCG", minValue: 150, maxValue: 250 }],
  ["tcg-vintage", "Trading Cards & TCG", "Vintage holo card, raw — light play", "1620939959519-2089b4a7d529", S.samir, 95, "Good", { allowTrade: true, isTradeOnly: true, lookingFor: "A graded holo of the same era, or two raw ones", targetCategory: "Trading Cards & TCG", minValue: 80, maxValue: 140 }],
  ["tcg-lot", "Trading Cards & TCG", "Bulk lot: 200+ trading cards with 15 holos", "1613771404784-3a5686aa2be3", S.samir, 60, "Good", { stock: 6, allowOffers: true, minOfferAmount: 45 }],
  ["tcg-hits", "Trading Cards & TCG", "Five-card rare hit bundle from this season's sets", "1782762042643-5b8142e68fc3", S.arif, 240, "Mint", { allowOffers: true }],
  // Sports Memorabilia
  ["sport-ball", "Sports Memorabilia", "Vintage signed baseball with certificate", "1777554709201-83eb37bd7e42", S.nahid, 450, "Excellent", { allowOffers: true }],
  ["sport-24", "Sports Memorabilia", "#24 basketball jersey, signed on the number", "1580089595767-98745d7025c5", S.nahid, 890, "Excellent", { allowTrade: true }],
  ["sport-wall", "Sports Memorabilia", "Home jersey, display-ready, hanger included", "1710988487547-a3b939a00711", S.radic, 520, "Excellent"],
  // Toys & Collectibles
  ["toy-spider", "Toys & Collectibles", "Spider-hero action figure in iron suit, complete", "1557985594-29f3ad9f5134", S.radic, 45, "Excellent", { allowTrade: true }],
  ["toy-cape", "Toys & Collectibles", "Caped hero brick minifigure, sealed", "1759663177324-bfe2866c1043", S.pixel, 18, "Mint"],
  ["toy-space", "Toys & Collectibles", "Space saga action figure, 1990s release", "1623039902375-29258147f39e", S.retro, 70, "Good", { allowTrade: true }],
  // Sneakers & Streetwear
  ["kick-red", "Sneakers & Streetwear", "Red runner, deadstock — size 10", "1542291026-7eec264c27ff", S.maya, 320, "Mint", { allowTrade: true, allowOffers: true, minOfferAmount: 260, lookingFor: "Same model in a size 9.5", targetCategory: "Sneakers & Streetwear" }],
  ["kick-green", "Sneakers & Streetwear", "Green and black low-top, worn twice — size 9", "1606107557195-0e29a4b5b4aa", S.maya, 210, "Good"],
  ["kick-high", "Sneakers & Streetwear", "White high-tops, box included — size 11", "1512374382149-233c42b6a83b", S.maya, 260, "Near Mint", { allowOffers: true }],
  ["kick-orange", "Sneakers & Streetwear", "White and orange trainer, sample pair", "1600185365926-3a2ce3cdb9eb", S.pixel, 150, "Mint"],
  // Fashion & Apparel
  ["fash-leather", "Fashion & Apparel", "Black leather biker jacket — size M", "1551028719-00167b16eac5", S.lumen, 380, "Excellent", { allowOffers: true }],
  ["fash-bomber", "Fashion & Apparel", "Brown suede bomber jacket — size L", "1591047139829-d91aecb6caea", S.lumen, 160, "Near Mint"],
  // Watches & Luxury
  ["watch-chrono", "Watches & Luxury", "Chronograph 42mm on brown leather strap", "1524805444758-089113d48a6d", S.vault, 3250, "Excellent", { allowOffers: true, minOfferAmount: 2800, isFeatured: true }],
  ["watch-auto", "Watches & Luxury", "Automatic 40mm, black dial — box and papers", "1600003014608-c2ccc1570a65", S.vault, 8900, "Near Mint", { allowOffers: true }],
  ["watch-blue", "Watches & Luxury", "Blue and gold dress watch with presentation box", "1670404160620-a3a86428560e", S.vault, 12500, "Mint"],
  // Jewelry & Accessories
  ["jewel-hoops", "Jewelry & Accessories", "Twisted gold hoop earrings, 14k", "1617038220319-276d3cfab638", S.lumen, 220, "Mint", { stock: 3, allowOffers: true, minOfferAmount: 180 }],
  ["jewel-rings", "Jewelry & Accessories", "Set of three studded gold rings", "1543294001-f7cd5d7fb516", S.lumen, 340, "Near Mint", { allowTrade: true }],
  ["jewel-chain", "Jewelry & Accessories", "Gold chain bracelet, 18k", "1602173574767-37ac01994b2a", S.lumen, 410, "Excellent"],
  // Electronics & Tech
  ["tech-wireless", "Electronics & Tech", "Wireless over-ear headphones with case", "1505740420928-5e560c06d30e", S.pixel, 180, "Near Mint"],
  ["tech-studio", "Electronics & Tech", "Studio monitor headphones, black and silver", "1583394838336-acd977736f90", S.pixel, 120, "Good", { allowTrade: true }],
  ["tech-corded", "Electronics & Tech", "Corded headphones, walnut and grey", "1484704849700-f032a568e944", S.retro, 90, "Good"],
  // Coins & Currency
  ["coin-silver", "Coins & Currency", "Lot of silver coins, mixed years", "1587403335644-fa8fef06b261", S.nahid, 95, "Fair"],
  ["coin-gold", "Coins & Currency", "Gold bullion coins, set of three", "1624365169198-38255ba54160", S.vault, 1850, "Mint", { allowOffers: true }],
  ["coin-bronze", "Coins & Currency", "Old bronze coins, collector's lot", "1586974710160-55f48f417990", S.retro, 140, "Fair"],
  // Comics, Anime & Manga
  ["comic-vintage", "Comics, Anime & Manga", "Vintage superhero comics, 12-issue run", "1618519764620-7403abdbdfe9", S.samir, 680, "Excellent", { allowTrade: true }],
  ["comic-villain", "Comics, Anime & Manga", "Villain spotlight issue, bagged and boarded", "1588497859490-85d1c17db96d", S.samir, 120, "Good"],
  ["comic-bundle", "Comics, Anime & Manga", "Superhero comics bundle, 20 issues", "1601645191163-3fc0d5d64e35", S.radic, 75, "Good"],
  // Video Games
  ["game-pad", "Video Games", "White and orange controller, limited colour", "1604846887565-640d2f52d564", S.pixel, 55, "Near Mint", { allowTrade: true }],
  ["game-console", "Video Games", "Console with controller, complete in box", "1607853202273-797f1c22a38e", S.pixel, 320, "Excellent"],
  ["game-lot", "Video Games", "Lot of five controllers, mixed brands", "1572537577590-ac6a88150100", S.retro, 110, "Good"],
  // Vintage & Antiques
  ["vint-tlr", "Vintage & Antiques", "Twin-lens reflex camera, 1950s, working", "1512390225428-a9d51c817f94", S.retro, 540, "Good", { allowOffers: true }],
  ["vint-slr", "Vintage & Antiques", "35mm SLR film camera with 50mm lens", "1520549233664-03f65c1d1327", S.retro, 220, "Good"],
  ["vint-fold", "Vintage & Antiques", "Folding camera with leather case and film", "1783410779844-1192a055a6d5", S.retro, 260, "Good", { allowTrade: true }],
  // Home & Lifestyle
  ["home-clay", "Home & Lifestyle", "Three hand-thrown clay vases", "1631125915902-d8abe9225ff2", S.nora, 85, "Mint", { stock: 4 }],
  ["home-set", "Home & Lifestyle", "Ceramic vase set in neutral tones", "1597696929736-6d13bed8e6a8", S.nora, 140, "Mint"],
  // Beauty & Personal Care
  ["beauty-glass", "Beauty & Personal Care", "Eau de parfum, 100ml, sealed", "1543422655-ac1c6ca993ed", S.nora, 65, "Mint", { stock: 5 }],
  ["beauty-bed", "Beauty & Personal Care", "Floral perfume, 50ml, used twice", "1610113233329-1c73b6f7fe98", S.lumen, 90, "Near Mint"],
  // Books, Music & Media
  ["media-red", "Books, Music & Media", "First-press vinyl record, red label", "1602848597941-0d3d3a2c1241", S.retro, 150, "Excellent", { allowTrade: true }],
  ["media-amber", "Books, Music & Media", "Translucent amber vinyl, limited pressing", "1616714109948-c74fe5029a4d", S.radic, 70, "Near Mint"],
];

/** Extra photos for a few listings, so the gallery slider can be seen. */
const MORE_PHOTOS: Record<string, string[]> = {
  "watch-chrono": ["1600003014637-ff82a275e191", "1548169874-53e85f753f1e", "1600003014755-ba31aa59c4b6"],
  "tcg-lot": ["1703023689733-6a4281149189", "1647892591880-58c55fd726d8", "1613771404721-1f92d799e49f"],
  "comic-vintage": ["1620075267033-09d12ec75b40", "1612036782180-6f0b6cd846fe"],
  "jewel-rings": ["1599458349289-18f0ee82e6ed", "1633934542430-0905ccb5f050"],
  "vint-tlr": ["1510127034890-ba27508e9f1c", "1601854266103-c1dd42130633"],
  "home-clay": ["1631125915973-e0d155a14e4e", "1677761640321-b80251be00ca"],
};

/** How each category usually ships, so the Details table is filled in. */
const SHIPPING: Record<string, Pick<Product, "packageType" | "shippingWeight">> = {
  "Trading Cards & TCG": { packageType: "small_bubble_mailer", shippingWeight: 0.2 },
  "Sports Memorabilia": { packageType: "medium_box", shippingWeight: 1.5 },
  "Toys & Collectibles": { packageType: "small_box", shippingWeight: 0.8 },
  "Sneakers & Streetwear": { packageType: "large_box", shippingWeight: 3 },
  "Fashion & Apparel": { packageType: "medium_box", shippingWeight: 2.5 },
  "Watches & Luxury": { packageType: "small_box", shippingWeight: 1 },
  "Jewelry & Accessories": { packageType: "small_box", shippingWeight: 0.3 },
  "Electronics & Tech": { packageType: "medium_box", shippingWeight: 1.8 },
  "Coins & Currency": { packageType: "plain_envelope", shippingWeight: 0.2 },
  "Comics, Anime & Manga": { packageType: "large_bubble_mailer", shippingWeight: 1.2 },
  "Video Games": { packageType: "medium_box", shippingWeight: 2.2 },
  "Vintage & Antiques": { packageType: "medium_box", shippingWeight: 2 },
  "Home & Lifestyle": { packageType: "large_box", shippingWeight: 4 },
  "Beauty & Personal Care": { packageType: "small_box", shippingWeight: 0.6 },
  "Books, Music & Media": { packageType: "custom", shippingWeight: 0.7 },
};

export const DEMO_PRODUCTS: Product[] = ROWS.map(
  ([id, category, title, photoId, sellerRef, price, condition, extra], i) => ({
    _id: `demo-product-${id}`,
    title,
    description: `${title}.\n\nShips within two days, packed and insured. Ask in chat for more photos or a video.`,
    images: [photo(photoId), ...(MORE_PHOTOS[id] ?? []).map(photo)],
    sellerId: sellerRef,
    category: { _id: `demo-cat-${category}`, name: category },
    condition,
    buyNowPrice: price,
    // The server asks every listing for an estimated value.
    estValue: Math.round(price * (i % 3 === 0 ? 1.12 : 1)),
    status: "active",
    stock: 1,
    ...SHIPPING[category],
    ...(category === "Books, Music & Media"
      ? { packageDimensions: { lengthIn: 13, widthIn: 13, heightIn: 1 } }
      : {}),
    // Spread across the last two weeks so "Newest" has a real order.
    createdAt: daysAgo((i * 7) % 15),
    ...extra,
  }),
);

/* ---------------------------------------------------------------- votes -- */

type Side = [name: string, value: string, photoId: string, trader: string];

const vote = (
  id: string,
  category: string,
  timeAgo: string,
  a: Side,
  b: Side,
  votesA: number,
  votesB: number,
): TradeVote => {
  const total = votesA + votesB;
  const percentageA = Math.round((votesA / total) * 100);
  return {
    _id: `demo-vote-${id}`,
    category,
    timeAgo,
    itemA: { name: a[0], value: a[1], image: photo(a[2]), traderName: a[3] },
    itemB: { name: b[0], value: b[1], image: photo(b[2]), traderName: b[3] },
    votesA,
    votesB,
    totalVotes: total,
    percentageA,
    percentageB: 100 - percentageA,
    hasVoted: false,
    votedOption: null,
  };
};

export const DEMO_VOTES: TradeVote[] = [
  vote("1", "Trading Cards", "2 hours ago",
    ["Holo rare, near mint", "$180", "1611931960487-4932667079f1", "arifcards"],
    ["Rare hit bundle + $60", "$240", "1782762042643-5b8142e68fc3", "samir.tcg"],
    128, 94),
  vote("2", "Sneakers", "5 hours ago",
    ["Red runner, DS", "$320", "1542291026-7eec264c27ff", "mayakicks"],
    ["White high-tops + $60", "$260", "1512374382149-233c42b6a83b", "pixeltrader"],
    61, 77),
  vote("3", "Watches", "Yesterday",
    ["Automatic 40mm", "$8,900", "1600003014608-c2ccc1570a65", "watchvault"],
    ["Chronograph + gold coins", "$5,100", "1524805444758-089113d48a6d", "nahid.h"],
    203, 156),
  vote("4", "Memorabilia", "Yesterday",
    ["Signed baseball", "$450", "1777554709201-83eb37bd7e42", "nahid.h"],
    ["Signed #24 jersey", "$890", "1580089595767-98745d7025c5", "radic_collector"],
    42, 118),
  vote("5", "Vintage", "2 days ago",
    ["Twin-lens reflex camera", "$540", "1512390225428-a9d51c817f94", "retrocorner"],
    ["Console, complete in box", "$320", "1607853202273-797f1c22a38e", "pixeltrader"],
    88, 71),
  vote("6", "Comics", "3 days ago",
    ["Vintage comics, 12 issues", "$680", "1618519764620-7403abdbdfe9", "samir.tcg"],
    ["Spider-hero figure + vinyl", "$115", "1557985594-29f3ad9f5134", "radic_collector"],
    189, 23),
];

/** Votes cast on demo trades in this tab, so the deck remembers them. */
const castLocally = new Map<string, VoteOption>();

export function demoVotes(): TradeVote[] {
  return DEMO_VOTES.map((v) => {
    const picked = castLocally.get(v._id);
    return picked ? { ...v, ...tallyWith(v, picked) } : v;
  });
}

export function castDemoVote(id: string, option: VoteOption): TradeVoteResult {
  const base = DEMO_VOTES.find((v) => v._id === id);
  if (!base) throw new Error("This trade could not be found.");
  castLocally.set(id, option);
  return { tradeVoteId: id, ...tallyWith(base, option) };
}

function tallyWith(v: TradeVote, option: VoteOption) {
  const votesA = v.votesA + (option === "A" ? 1 : 0);
  const votesB = v.votesB + (option === "B" ? 1 : 0);
  const totalVotes = votesA + votesB;
  const percentageA = Math.round((votesA / totalVotes) * 100);
  return {
    votesA,
    votesB,
    totalVotes,
    percentageA,
    percentageB: 100 - percentageA,
    hasVoted: true,
    votedOption: option,
  };
}

/* ------------------------------------------------------------- listing -- */

/** The demo listings, filtered and sorted the way the API would. */
export function demoProductPage(filters: {
  categoryName?: string;
  allowTrade?: boolean;
  sellerId?: string;
  status?: string;
  searchTerm?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}) {
  const term = filters.searchTerm?.trim().toLowerCase();
  let items = DEMO_PRODUCTS.filter((p) => {
    const category = typeof p.category === "object" ? p.category.name : "";
    const sellerId = typeof p.sellerId === "object" ? p.sellerId._id : p.sellerId;
    if (filters.categoryName && category !== filters.categoryName) return false;
    if (filters.allowTrade && !p.allowTrade) return false;
    if (filters.sellerId && sellerId !== filters.sellerId) return false;
    if (filters.status && p.status !== filters.status) return false;
    if (term && !`${p.title} ${category}`.toLowerCase().includes(term)) return false;
    return true;
  });

  const dir = filters.sortOrder === "asc" ? 1 : -1;
  items = [...items].sort((x, y) =>
    filters.sortBy === "buyNowPrice"
      ? ((x.buyNowPrice ?? 0) - (y.buyNowPrice ?? 0)) * dir
      : (x.createdAt ?? "").localeCompare(y.createdAt ?? "") * dir,
  );

  const limit = filters.limit ?? 24;
  const page = filters.page ?? 1;
  return {
    items: items.slice((page - 1) * limit, page * limit),
    total: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / limit)),
    page,
  };
}
