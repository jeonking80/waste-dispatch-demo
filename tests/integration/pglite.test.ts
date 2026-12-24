import { openPglite } from "@/server/db/pglite";
import { dbContract } from "../support/db-contract";
import { flowContract } from "../support/flow-contract";

dbContract("PGlite", () => openPglite());
flowContract("PGlite", () => openPglite(), { rounds: 3 });
