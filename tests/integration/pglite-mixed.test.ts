import { openPglite } from "@/server/db/pglite";
import { mixedContract } from "../support/mixed-contract";

mixedContract("PGlite", () => openPglite());
