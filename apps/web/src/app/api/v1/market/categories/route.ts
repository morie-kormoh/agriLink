import { v1Public } from "@/server/api/v1";
import { listCategories } from "@/server/market/catalogue";

/** GET /market/categories — public. */
export const GET = v1Public(async () => ({ data: await listCategories() }));
