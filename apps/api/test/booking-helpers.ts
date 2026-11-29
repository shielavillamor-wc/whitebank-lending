import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { applicationBody, auth, tokenFor } from './helpers';
import { F2 } from './review-helpers';

type Http = ReturnType<INestApplication['getHttpServer']>;

/** Drives F1 and F2 to each booking stage through the API, asserting success. */
export class Flow {
  constructor(
    private readonly app: INestApplication,
    private readonly http: Http,
    readonly tokens: { officer: string; rina: string; marco: string; ella: string },
  ) {}

  static async create(app: INestApplication) {
    const tokens = {
      officer: await tokenFor(app, 'paolo.tan'),
      rina: await tokenFor(app, 'rina.aquino'),
      marco: await tokenFor(app, 'marco.bautista'),
      ella: await tokenFor(app, 'ella.reyes'),
    };
    return new Flow(app, app.getHttpServer(), tokens);
  }

  post(path: string, token: string) {
    return request(this.http).post(path).set(auth(token)).send();
  }

  get(path: string, token: string) {
    return request(this.http).get(path).set(auth(token));
  }

  /** F1: Maria Santos ₱150,000 / 24, auto-approved. */
  async f1Approved(ids: Record<string, string>): Promise<string> {
    const res = await request(this.http).post('/applications').set(auth(this.tokens.officer)).send(applicationBody(ids['Maria Santos'])).expect(201);
    return res.body.id as string;
  }

  /** F2: Joel Reyes approved by Rina at ₱120,000 / 36. */
  async f2Approved(ids: Record<string, string>): Promise<string> {
    const f2 = new F2(this.http, this.tokens.officer);
    const id = await f2.pending(ids['Joel Reyes']);
    await f2.decide(id, { action: 'APPROVE', overrideAcknowledged: true }, this.tokens.rina).expect(201);
    return id;
  }

  accept(id: string, token = this.tokens.marco) {
    return this.post(`/applications/${id}/simulated-acceptance`, token);
  }

  submit(id: string, token = this.tokens.marco) {
    return this.post(`/applications/${id}/booking`, token);
  }

  approve(id: string, token = this.tokens.ella) {
    return this.post(`/applications/${id}/booking/approve`, token);
  }

  retry(id: string, token = this.tokens.marco) {
    return this.post(`/applications/${id}/booking/retry`, token);
  }

  async signed(id: string) {
    await this.accept(id).expect(201);
    return id;
  }

  async submitted(id: string) {
    await this.signed(id);
    await this.submit(id).expect(201);
    return id;
  }
}
