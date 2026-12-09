// Borrowing item workflows
//
// Prerequisites: `supabase start` and `supabase db reset`.
// Run: node --experimental-strip-types --test tests/Workflows/borrow-item-workflows.test.ts
//
// Keys are read from SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY (and
// SUPABASE_API_URL), falling back to `npx supabase status -o env`. This test
// refuses to run against a non-local URL because it creates and deletes data.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

function loadConfig() {
  let url = process.env.SUPABASE_API_URL ?? "http://127.0.0.1:54321";
  let anonKey = process.env.SUPABASE_ANON_KEY;
  let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!anonKey || !serviceKey) {
    const out = execSync("npx supabase status -o env", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const env = Object.fromEntries(
      out
        .split(/\r?\n/)
        .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => [match[1], match[2]]),
    );
    url = process.env.SUPABASE_API_URL ?? env.API_URL ?? url;
    anonKey ??= env.ANON_KEY ?? env.PUBLISHABLE_KEY;
    serviceKey ??= env.SERVICE_ROLE_KEY ?? env.SECRET_KEY;
  }
  if (!anonKey || !serviceKey) {
    throw new Error("Could not determine local Supabase anon/service keys.");
  }

  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
    throw new Error(`Refusing to run database function tests against non-local URL ${url}`);
  }
  return { url, anonKey, serviceKey };
}

const config = loadConfig();
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const PASSWORD = "neighbor-demo";
const OWNER_EMAIL = "alex@example.com";
const REQUESTER_EMAIL = "jamie@example.com";
const SECOND_REQUESTER_EMAIL = "morgan@example.com";
const service = createClient(config.url, config.serviceKey, clientOptions);

async function signIn(email: string): Promise<SupabaseClient> {
  const client = createClient(config.url, config.anonKey, clientOptions);
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  assert.ifError(error);
  return client;
}

async function rpc<T>(
  client: SupabaseClient,
  functionName: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(functionName, args);
  assert.ifError(error);
  return data as T;
}

describe("borrow item workflows (local Supabase)", () => {
  let owner: SupabaseClient;
  let requester: SupabaseClient;
  let secondRequester: SupabaseClient;
  let requesterId: string;
  let secondRequesterId: string;
  const communityIds: string[] = [];
  const itemIds: string[] = [];

  before(async () => {
    [owner, requester, secondRequester] = await Promise.all([
      signIn(OWNER_EMAIL),
      signIn(REQUESTER_EMAIL),
      signIn(SECOND_REQUESTER_EMAIL),
    ]);
    requesterId = (await rpc<{ id: string }>(requester, "get_my_profile")).id;
    secondRequesterId = (await rpc<{ id: string }>(
      secondRequester,
      "get_my_profile",
    )).id;
  });

  after(async () => {
    if (itemIds.length) {
      const { error } = await service.from("items").delete().in("id", itemIds);
      assert.ifError(error);
    }
    if (communityIds.length) {
      const { error } = await service.from("communities").delete().in("id", communityIds);
      assert.ifError(error);
    }
  });

  async function createCommunity(): Promise<string> {
    const community = await rpc<{ id: string }>(owner, "create_community", {
      p_data: { name: `Borrow item workflow ${crypto.randomUUID()}` },
    });
    communityIds.push(community.id);
    return community.id;
  }

  async function addActiveMember(client: SupabaseClient, communityId: string, userId: string) {
    const pending = await rpc<{ user_id: string; status: string }>(
      client,
      "request_join_community",
      { p_community_id: communityId },
    );
    assert.equal(pending.user_id, userId);
    assert.equal(pending.status, "pending");
    const active = await rpc<{ status: string }>(owner, "approve_community_member", {
      p_community_id: communityId,
      p_user_id: userId,
    });
    assert.equal(active.status, "active");
  }

  async function createItem(communityId: string): Promise<string> {
    const item = await rpc<{ id: string }>(owner, "create_item", {
      p_data: {
        name: `Borrow workflow item ${crypto.randomUUID()}`,
        community_ids: [communityId],
      },
    });
    itemIds.push(item.id);
    return item.id;
  }

  async function requestBorrowing(client: SupabaseClient, itemId: string) {
    return rpc<{ id: string; status: string; item_id: string; requester_id: string }>(
      client,
      "create_borrowing_request",
      { p_item_id: itemId },
    );
  }

  async function borrowingRequest(requestId: string) {
    const { data, error } = await service
      .from("borrowing_requests")
      .select("id,item_id,requester_id,status,decided_at")
      .eq("id", requestId)
      .maybeSingle();
    assert.ifError(error);
    return data;
  }

  async function itemStatus(itemId: string) {
    const { data, error } = await service
      .from("items")
      .select("status")
      .eq("id", itemId)
      .single();
    assert.ifError(error);
    return data.status;
  }

  async function borrowingHistory(requestId: string) {
    const { data, error } = await service
      .from("borrowing_history")
      .select("id,request_id,borrowed_at,returned_at")
      .eq("request_id", requestId)
      .maybeSingle();
    assert.ifError(error);
    return data;
  }

  it("lets the item owner approve a pending request and records the borrowing", async () => {
    const communityId = await createCommunity();
    await addActiveMember(requester, communityId, requesterId);
    const itemId = await createItem(communityId);
    const request = await requestBorrowing(requester, itemId);

    assert.equal(request.status, "pending");
    assert.equal(request.item_id, itemId);
    assert.equal(request.requester_id, requesterId);
    assert.equal((await borrowingRequest(request.id))?.status, "pending");
    assert.equal(await itemStatus(itemId), "available");
    assert.equal(await borrowingHistory(request.id), null);

    const requesterDenied = await requester.rpc("approve_borrowing_request", {
      p_request_id: request.id,
    });
    assert.ok(requesterDenied.error, "only the item owner may approve a borrowing request");
    assert.equal((await borrowingRequest(request.id))?.status, "pending");
    assert.equal(await itemStatus(itemId), "available");
    assert.equal(await borrowingHistory(request.id), null);

    const approved = await rpc<{ id: string; status: string; decided_at: string }>(
      owner,
      "approve_borrowing_request",
      { p_request_id: request.id },
    );
    assert.equal(approved.id, request.id);
    assert.equal(approved.status, "approved");
    assert.ok(approved.decided_at);

    assert.deepEqual(await borrowingRequest(request.id), {
      id: request.id,
      item_id: itemId,
      requester_id: requesterId,
      status: "approved",
      decided_at: approved.decided_at,
    });
    assert.equal(await itemStatus(itemId), "borrowed");
    const history = await borrowingHistory(request.id);
    assert.equal(history?.request_id, request.id);
    assert.ok(history?.id);
    assert.ok(history?.borrowed_at);
    assert.equal(history?.returned_at, null);
  });

  it("lets the item owner decline one pending request without changing another request or the item", async () => {
    const communityId = await createCommunity();
    await addActiveMember(requester, communityId, requesterId);
    await addActiveMember(secondRequester, communityId, secondRequesterId);
    const itemId = await createItem(communityId);
    const declinedRequest = await requestBorrowing(requester, itemId);
    const remainingRequest = await requestBorrowing(secondRequester, itemId);
    assert.equal(declinedRequest.status, "pending");
    assert.equal(remainingRequest.status, "pending");

    const requesterDenied = await secondRequester.rpc("decline_borrowing_request", {
      p_request_id: declinedRequest.id,
    });
    assert.ok(requesterDenied.error, "only the item owner may decline a borrowing request");
    assert.equal((await borrowingRequest(declinedRequest.id))?.status, "pending");
    assert.equal((await borrowingRequest(remainingRequest.id))?.status, "pending");

    const declined = await rpc<{ id: string; status: string; decided_at: string }>(
      owner,
      "decline_borrowing_request",
      { p_request_id: declinedRequest.id },
    );
    assert.equal(declined.id, declinedRequest.id);
    assert.equal(declined.status, "declined");
    assert.ok(declined.decided_at);

    assert.deepEqual(await borrowingRequest(declinedRequest.id), {
      id: declinedRequest.id,
      item_id: itemId,
      requester_id: requesterId,
      status: "declined",
      decided_at: declined.decided_at,
    });
    assert.deepEqual(await borrowingRequest(remainingRequest.id), {
      id: remainingRequest.id,
      item_id: itemId,
      requester_id: secondRequesterId,
      status: "pending",
      decided_at: null,
    });
    assert.equal(await itemStatus(itemId), "available");
    assert.equal(await borrowingHistory(declinedRequest.id), null);
    assert.equal(await borrowingHistory(remainingRequest.id), null);
  });
});