import { openPglite } from "@/server/db/pglite";
import { dbContract } from "../support/db-contract";

dbContract("PGlite", () => openPglite());
