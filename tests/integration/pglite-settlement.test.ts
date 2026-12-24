import { openPglite } from "@/server/db/pglite";
import { settlementContract } from "../support/settlement-contract";

settlementContract("PGlite", () => openPglite(), { rounds: 3 });
