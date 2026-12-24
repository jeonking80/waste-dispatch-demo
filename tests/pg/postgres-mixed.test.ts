import { mixedContract } from "../support/mixed-contract";
import { open } from "../support/open-postgres";

mixedContract("서버형 PostgreSQL", open);
