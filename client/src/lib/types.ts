import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type BrandListItem = RouterOutputs["brands"]["list"][number];
export type BoardReel = RouterOutputs["pipeline"]["board"]["reels"][number];
export type ReelDetail = RouterOutputs["pipeline"]["reel"];
export type TopicRow = RouterOutputs["trending"]["topics"][number];
export type LibraryFile = RouterOutputs["library"]["list"]["files"][number];
