import { systemRouter } from "./_core/systemRouter";
import { router } from "./_core/trpc";
import { authRouter } from "./routers/auth";
import { brandsRouter } from "./routers/brands";
import { dashboardRouter } from "./routers/dashboard";
import { libraryRouter } from "./routers/library";
import { pipelineRouter } from "./routers/pipeline";
import { settingsRouter } from "./routers/settings";
import { teamRouter } from "./routers/team";
import { trendingRouter } from "./routers/trending";

export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  brands: brandsRouter,
  pipeline: pipelineRouter,
  trending: trendingRouter,
  library: libraryRouter,
  team: teamRouter,
  settings: settingsRouter,
  dashboard: dashboardRouter,
});

export type AppRouter = typeof appRouter;
