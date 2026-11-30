import { expect, type Page } from "@playwright/test";
import { API, DEMO_PASSWORD } from "./env";

export const USERS = {
  paolo: "paolo.tan",
  rina: "rina.aquino",
  marco: "marco.bautista",
  ella: "ella.reyes",
  diane: "diane.yu",
} as const;

export async function signIn(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/queue$/);
}

/** Direct API client for arranging preconditions (port 4100); the UI is tested separately. */
export class Api {
  private constructor(private readonly token: string) {}

  static async as(username: string): Promise<Api> {
    const res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password: DEMO_PASSWORD }),
    });
    if (!res.ok) throw new Error(`sign-in ${username}: ${res.status}`);
    return new Api(((await res.json()) as { accessToken: string }).accessToken);
  }

  async call<T = Record<string, any>>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
    return (text ? JSON.parse(text) : null) as T;
  }

  async applicantId(fullName: string): Promise<string> {
    const list = await this.call<Array<{ id: string; fullName: string }>>("GET", "/applicants");
    return list.find((a) => a.fullName === fullName)!.id;
  }

  async capture(fullName: string, amountCentavos: string, tenorMonths: number) {
    return this.call<{ id: string; reference: string; status: string }>("POST", "/applications", {
      applicantId: await this.applicantId(fullName), productCode: "PL", amountCentavos, tenorMonths,
      consent: { creditCheck: true, dataProcessing: true, termsAccepted: true },
    });
  }

  async setMode(service: string, mode: string) {
    await this.call("PUT", `/simulators/${service}`, { mode });
  }
}

/** Common precondition chains through the API. */
export const arrange = {
  async f1Approved() {
    return (await Api.as(USERS.paolo)).capture("Maria Santos", "15000000", 24);
  },
  async f2Referred() {
    return (await Api.as(USERS.paolo)).capture("Joel Reyes", "20000000", 36);
  },
  /** F2 after the upload: verified income ₱54,800, still REFERRED. */
  async f2Reviewed() {
    const paolo = await Api.as(USERS.paolo);
    const { id } = await paolo.capture("Joel Reyes", "20000000", 36);
    const req = await paolo.call("POST", `/applications/${id}/info-requests`, { items: ["BANK_STATEMENTS_3M"], dueInDays: 3 });
    await paolo.call("POST", `/applications/${id}/info-requests/${req.id}/simulated-upload`);
    return { id };
  },
  /** F2 with the ₱120,000 / 36-month counter-offer (O06, above threshold) waiting for an approver. */
  async f2PendingApproval() {
    const { id } = await arrange.f2Reviewed();
    await (await Api.as(USERS.paolo)).call("POST", `/applications/${id}/recommendation`, {
      action: "COUNTER_OFFER", amountCentavos: "12000000", tenorMonths: 36, overrideReason: "O06", rationale: "Thin file; lower amount keeps repayments affordable.",
    });
    return { id };
  },
  async f2Approved() {
    const { id } = await arrange.f2PendingApproval();
    await (await Api.as(USERS.rina)).call("POST", `/applications/${id}/approval-decision`, { action: "APPROVE", overrideAcknowledged: true });
    return { id };
  },
  async signedAndSubmitted(id: string) {
    const marco = await Api.as(USERS.marco);
    await marco.call("POST", `/applications/${id}/simulated-acceptance`);
    await marco.call("POST", `/applications/${id}/booking`);
  },
};

/** A visible alert with this text (Next adds its own empty role=alert route announcer). */
export function alertWith(page: Page, text: string | RegExp) {
  return page.getByRole("alert").filter({ hasText: text });
}

const SERVICES = ["credit-bureau", "aml-screening", "statement-analysis", "e-signature", "core-banking", "disbursement"];

/** Fresh cases, re-seeded staff and applicants, and every simulator back to NORMAL. */
export async function resetAll() {
  const { resetCases } = await import("./db");
  await resetCases();
  const paolo = await Api.as(USERS.paolo);
  for (const s of SERVICES) await paolo.setMode(s, "NORMAL");
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** The open confirmation dialog with this title (confirm-consequential-actions design D1). */
export function dialogNamed(page: Page, title: string) {
  return page.getByRole("dialog", { name: title });
}

/** Presses Confirm in the confirmation dialog with this title, and waits for it to close. */
export async function confirm(page: Page, title: string) {
  const dialog = dialogNamed(page, title);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(dialog).toBeHidden();
}

export async function openCase(page: Page, id: string) {
  await page.goto(`/applications/${id}`);
  await expect(page.getByTestId("reference")).toBeVisible();
}
