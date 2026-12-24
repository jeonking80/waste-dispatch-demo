import { open } from "../support/open-postgres";
import { settlementContract } from "../support/settlement-contract";

settlementContract("서버형 PostgreSQL", open, { rounds: 30 });
