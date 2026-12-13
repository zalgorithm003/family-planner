import { createHash } from 'node:crypto';
import { award } from '../src/services/ledger.js';
import { listProfiles } from '../src/services/profiles.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/http/app.js';
import { makeCtx } from './helpers.js';
import type { AppContext } from '../src/context.js';
import type { BootstrapDTO, PlanDTO } from '@planner/shared';

let app: FastifyInstance;
let ctx: AppContext;
let boot: BootstrapDTO;
let adminHeaders: Record<string, string>;

beforeAll(async () => {
  ({ ctx } = makeCtx());
  app = await buildApp(ctx, { logger: false });
  boot = (await app.inject('/api/bootstrap')).json();
  const login = await app.inject({ method: 'POST', url: '/api/admin/login', payload: { pin: '4321' } });
  adminHeaders = { authorization: `Bearer ${login.json().token}` };
});
afterAll(() => app.close());

const kid = () => boot.profiles.find((p) => p.role === 'member')!;
const parent = () => boot.profiles.find((p) => p.role === 'manager')!;

describe('API', () => {
  it('bootstraps without leaking secrets', async () => {
    const res = await app.inject('/api/bootstrap');
    expect(res.statusCode).toBe(200);
    const body = res.body;
    expect(body).not.toMatch(/telegramBotToken"/);
    expect(body).not.toMatch(/apiToken"/);
    expect(boot.profiles).toHaveLength(4);
    expect(boot.mustChangePin).toBe(false);
  });

  it('rejects wrong PINs and validates input', async () => {
    expect(
      (await app.inject({ method: 'POST', url: '/api/admin/login', payload: { pin: '0000' } })).statusCode,
    ).toBe(401);
    expect(
      (await app.inject({ method: 'POST', url: '/api/admin/login', payload: { pin: 'abc' } })).statusCode,
    ).toBe(400);
  });

  it('protects admin routes', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/admin/backups' })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'GET', url: '/api/admin/backups', headers: adminHeaders })).statusCode,
    ).toBe(200);
  });

  it('exposes plugin names without exposing source and protects plugin management', async () => {
    const publicList = await app.inject('/api/plugins');
    expect(publicList.statusCode).toBe(200);
    expect(publicList.json()).toEqual([]);
    expect((await app.inject('/api/admin/plugins')).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'GET', url: '/api/admin/plugins', headers: adminHeaders })).statusCode,
    ).toBe(200);
  });

  it('lets a member complete their own task but not edit the plan', async () => {
    const plan: PlanDTO = (await app.inject(`/api/profiles/${kid().id}/plan`)).json();
    const task = plan.tasks[0]!;
    const headers = { 'x-actor-profile': kid().id };
    const done = await app.inject({
      method: 'PUT',
      url: `/api/tasks/${task.id}/state`,
      headers,
      payload: { done: true },
    });
    expect(done.statusCode).toBe(200);
    expect(done.json().task.done).toBe(true);

    const edit = await app.inject({
      method: 'PATCH',
      url: `/api/tasks/${task.id}`,
      headers,
      payload: { icon: '🔥' },
    });
    expect(edit.statusCode).toBe(403);
  });

  it("stops a member completing someone else's plan", async () => {
    const other = boot.profiles.filter((p) => p.role === 'member')[1]!;
    const plan: PlanDTO = (await app.inject(`/api/profiles/${other.id}/plan`)).json();
    const res = await app.inject({
      method: 'PUT',
      url: `/api/tasks/${plan.tasks[0]!.id}/state`,
      headers: { 'x-actor-profile': kid().id },
      payload: { done: true },
    });
    expect(res.statusCode).toBe(403);
  });

  it('lets managers edit tasks and supports audit undo of a delete', async () => {
    const headers = { 'x-actor-profile': parent().id };
    const plan: PlanDTO = (await app.inject(`/api/profiles/${kid().id}/plan`)).json();
    const victim = plan.tasks[1]!;
    expect((await app.inject({ method: 'DELETE', url: `/api/tasks/${victim.id}`, headers })).statusCode).toBe(
      200,
    );

    const audit = (
      await app.inject({ method: 'GET', url: '/api/admin/audit', headers: adminHeaders })
    ).json() as { id: string; type: string; undoable: boolean }[];
    const entry = audit.find((a) => a.type === 'delete-task')!;
    expect(entry.undoable).toBe(true);
    expect(
      (await app.inject({ method: 'POST', url: `/api/admin/audit/${entry.id}/undo`, headers: adminHeaders }))
        .statusCode,
    ).toBe(200);

    const after: PlanDTO = (await app.inject(`/api/profiles/${kid().id}/plan`)).json();
    expect(after.tasks.some((t) => t.id === victim.id)).toBe(true);
  });

  it('sets habit checks idempotently and refuses future dates', async () => {
    const plan: PlanDTO = (await app.inject(`/api/profiles/${kid().id}/plan`)).json();
    const habit = plan.habits[0]!;
    const headers = { 'x-actor-profile': kid().id };
    const url = `/api/habits/${habit.id}/checks/${plan.today}`;
    await app.inject({ method: 'PUT', url, headers, payload: { checked: true } });
    await app.inject({ method: 'PUT', url, headers, payload: { checked: true } });
    const stars = (await app.inject('/api/bootstrap'))
      .json()
      .profiles.find((p: { id: string }) => p.id === kid().id).stars;
    const again = await app.inject({ method: 'PUT', url, headers, payload: { checked: true } });
    expect(again.statusCode).toBe(200);
    expect(
      (await app.inject('/api/bootstrap')).json().profiles.find((p: { id: string }) => p.id === kid().id)
        .stars,
    ).toBe(stars);
    const future = await app.inject({
      method: 'PUT',
      url: `/api/habits/${habit.id}/checks/2027-01-01`,
      headers,
      payload: { checked: true },
    });
    expect(future.statusCode).toBe(400);
  });

  it('upgrades a legacy SHA-256 PIN hash on first login', async () => {
    const { ctx: c2 } = makeCtx();
    c2.db
      .prepare("UPDATE kv SET value = ? WHERE key = 'admin'")
      .run(JSON.stringify({ pinHash: createHash('sha256').update('9999').digest('hex'), mustChange: false }));
    const a2 = await buildApp(c2, { logger: false });
    const ok = await a2.inject({ method: 'POST', url: '/api/admin/login', payload: { pin: '9999' } });
    expect(ok.statusCode).toBe(200);
    expect(
      JSON.parse((c2.db.prepare("SELECT value FROM kv WHERE key = 'admin'").get() as { value: string }).value)
        .pinHash,
    ).toMatch(/^scrypt\$/);
    await a2.close();
  });

  it('allows self-service star exchange and protects another profile quote', async () => {
    const { ctx: exchangeCtx } = makeCtx();
    const exchangeProfiles = listProfiles(exchangeCtx);
    const member = exchangeProfiles.find((profile) => profile.role === 'member')!;
    const otherMember = exchangeProfiles.filter((profile) => profile.role === 'member')[1]!;
    award(exchangeCtx, member.id, 'star', 10, 'api-test');
    const exchangeApp = await buildApp(exchangeCtx, { logger: false });
    const headers = { 'x-actor-profile': member.id };

    const quote = await exchangeApp.inject({
      url: `/api/profiles/${member.id}/coin-exchange?coins=2`,
      headers,
    });
    expect(quote.statusCode).toBe(200);
    expect(quote.json().starsCost).toBe(10);

    const forbiddenQuote = await exchangeApp.inject({
      url: `/api/profiles/${otherMember.id}/coin-exchange?coins=1`,
      headers,
    });
    expect(forbiddenQuote.statusCode).toBe(403);

    const exchange = await exchangeApp.inject({
      method: 'POST',
      url: '/api/coins/exchange',
      headers,
      payload: { profileId: member.id, coins: 2 },
    });
    expect(exchange.statusCode).toBe(200);
    expect(exchange.json().starsCost).toBe(10);
    expect((await exchangeApp.inject('/api/widgets/rotation')).statusCode).toBe(200);
    await exchangeApp.close();
  });
});
