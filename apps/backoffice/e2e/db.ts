import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { Client } from "pg";
import { apiEnv, assertE2eDatabase, E2E_DATABASE_URL } from "./env";

const API_DIR = resolve(__dirname, "../../api");

/** Runs the API's database CLI against the e2e database only (explicit env beats apps/api/.env). */
export function apiCli(command: "run" | "seed") {
  assertE2eDatabase(E2E_DATABASE_URL);
  execFileSync(process.execPath, ["-r", "dotenv/config", "dist/database/cli.js", command], {
    cwd: API_DIR,
    env: { ...process.env, ...apiEnv() },
    stdio: "pipe",
  });
}

export async function withDb<T>(work: (c: Client) => Promise<T>): Promise<T> {
  assertE2eDatabase(E2E_DATABASE_URL);
  const c = new Client({ connectionString: E2E_DATABASE_URL });
  await c.connect();
  try {
    return await work(c);
  } finally {
    await c.end();
  }
}

/** Clears every case and the simulators' stores, restarts numbering, and re-seeds staff and applicants. */
export async function resetCases() {
  await withDb(async (c) => {
    await c.query(
      "TRUNCATE repayment_instalment, loan_account, booking, loan_offer, approval_decision, recommendation, info_request, " +
        "decision_record, case_activity, loan_application, sim_core_account, sim_payout",
    );
    await c.query("ALTER SEQUENCE application_reference_seq RESTART WITH 1001");
    await c.query("ALTER SEQUENCE sim_core_account_seq RESTART WITH 1201");
  });
  apiCli("seed");
}
