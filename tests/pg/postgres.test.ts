import { dbContract } from "../support/db-contract";
import { flowContract } from "../support/flow-contract";
import { open } from "../support/open-postgres";

dbContract("서버형 PostgreSQL", open);
flowContract("서버형 PostgreSQL", open, { rounds: 100 });
