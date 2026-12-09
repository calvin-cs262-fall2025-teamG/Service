// Tests expected admin and owner workflows
//
// Prerequisites: `supabase start` and `supabase db reset`.
// Run: npm run test:database-functions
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
const ADMIN_EMAIL = "jamie@example.com";
const MEMBER_EMAIL = "morgan@example.com";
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

describe("admin and owner workflows (local Supabase)", () => {
  let owner: SupabaseClient;
  let admin: SupabaseClient;
  let member: SupabaseClient;
  let ownerId: string;
  let adminId: string;
  let memberId: string;
  const communityIds: string[] = [];
  const itemIds: string[] = [];

  before(async () => {
    [owner, admin, member] = await Promise.all([
      signIn(OWNER_EMAIL),
      signIn(ADMIN_EMAIL),
      signIn(MEMBER_EMAIL),
    ]);
    ownerId = (await rpc<{ id: string }>(owner, "get_my_profile")).id;
    adminId = (await rpc<{ id: string }>(admin, "get_my_profile")).id;
    memberId = (await rpc<{ id: string }>(member, "get_my_profile")).id;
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
      p_data: { name: `Admin-owner workflow ${crypto.randomUUID()}` },
    });
    communityIds.push(community.id);
    return community.id;
  }

  async function addActiveMember(
    client: SupabaseClient,
    communityId: string,
    userId: string,
  ): Promise<void> {
    const pending = await rpc<{ user_id: string; status: string }>(
      client,
      "request_join_community",
      { p_community_id: communityId },
    );
    assert.equal(pending.user_id, userId);
    assert.equal(pending.status, "pending");
    const approved = await rpc<{ status: string }>(owner, "approve_community_member", {
      p_community_id: communityId,
      p_user_id: userId,
    });
    assert.equal(approved.status, "active");
  }

  async function makeAdmin(communityId: string): Promise<void> {
    await addActiveMember(admin, communityId, adminId);
    const updated = await rpc<{ role: string; status: string }>(
      owner,
      "set_community_member_role",
      { p_community_id: communityId, p_user_id: adminId, p_role: "admin" },
    );
    assert.equal(updated.role, "admin");
    assert.equal(updated.status, "active");
  }

  async function membership(communityId: string, userId: string) {
    const { data, error } = await service
      .from("community_members")
      .select("role,status")
      .match({ community_id: communityId, user_id: userId })
      .maybeSingle();
    assert.ifError(error);
    return data;
  }

  async function itemLink(communityId: string, itemId: string) {
    const { data, error } = await service
      .from("community_items")
      .select("item_id")
      .match({ community_id: communityId, item_id: itemId })
      .maybeSingle();
    assert.ifError(error);
    return data;
  }

  async function itemExists(itemId: string): Promise<boolean> {
    const { data, error } = await service
      .from("items")
      .select("id")
      .eq("id", itemId)
      .maybeSingle();
    assert.ifError(error);
    return data !== null;
  }

  async function createItem(client: SupabaseClient, name: string, communityIds: string[]) {
    const item = await rpc<{ id: string }>(client, "create_item", {
      p_data: { name, community_ids: communityIds },
    });
    itemIds.push(item.id);
    return item.id;
  }

  it("lets owners and admins delete community messages, rejects unauthorized and missing messages", async () => {
    const communityId = await createCommunity();
    await makeAdmin(communityId);
    await addActiveMember(member, communityId, memberId);

    const ownerMessage = await rpc<{ id: string }>(owner, "create_community_message", {
      p_community_id: communityId,
      p_content: "Owner message for admin-owner workflow test",
    });
    await rpc(admin, "delete_community_message", { p_message_id: ownerMessage.id });
    const { data: deletedByAdmin, error: deletedByAdminError } = await service
      .from("community_messages")
      .select("id")
      .eq("id", ownerMessage.id)
      .maybeSingle();
    assert.ifError(deletedByAdminError);
    assert.equal(deletedByAdmin, null);

    const adminMessage = await rpc<{ id: string }>(admin, "create_community_message", {
      p_community_id: communityId,
      p_content: "Admin message for owner workflow test",
    });
    await rpc(owner, "delete_community_message", { p_message_id: adminMessage.id });
    const { data: deletedByOwner, error: deletedByOwnerError } = await service
      .from("community_messages")
      .select("id")
      .eq("id", adminMessage.id)
      .maybeSingle();
    assert.ifError(deletedByOwnerError);
    assert.equal(deletedByOwner, null);

    const memberMessage = await rpc<{ id: string }>(member, "create_community_message", {
      p_community_id: communityId,
      p_content: "Member message protected from self-deletion",
    });
    const denied = await member.rpc("delete_community_message", {
      p_message_id: memberMessage.id,
    });
    assert.ok(denied.error, "regular members must not delete their own community messages");
    const { data: retainedMessage, error: retainedMessageError } = await service
      .from("community_messages")
      .select("id")
      .eq("id", memberMessage.id)
      .maybeSingle();
    assert.ifError(retainedMessageError);
    assert.equal(retainedMessage?.id, memberMessage.id);

    const missing = await owner.rpc("delete_community_message", {
      p_message_id: crypto.randomUUID(),
    });
    assert.ok(missing.error, "deleting a missing message must return an error");
  });

  it("lets the owner remove an active member, declining them and unlinking only this community's items", async () => {
    const communityId = await createCommunity();
    const otherCommunityId = await createCommunity();
    await addActiveMember(member, communityId, memberId);
    await addActiveMember(member, otherCommunityId, memberId);
    const memberItemId = await createItem(member, "Member item removed from one community", [
      communityId,
      otherCommunityId,
    ]);
    const message = await rpc<{ id: string }>(member, "create_community_message", {
      p_community_id: communityId,
      p_content: "Message before member removal",
    });

    await rpc(owner, "remove_community_member", {
      p_community_id: communityId,
      p_user_id: memberId,
    });

    assert.deepEqual(await membership(communityId, memberId), {
      role: "member",
      status: "declined",
    });
    assert.equal(await itemLink(communityId, memberItemId), null);
    assert.equal((await itemLink(otherCommunityId, memberItemId))?.item_id, memberItemId);
    assert.equal(await itemExists(memberItemId), true);
    assert.equal((await membership(otherCommunityId, memberId))?.status, "active");
    assert.ok(
      (await rpc<Array<{ id: string }>>(member, "get_community_items", {
        p_community_id: otherCommunityId,
      })).some((item) => item.id === memberItemId),
    );
    assert.deepEqual(
      await rpc<Array<{ id: string }>>(member, "get_community_messages", {
        p_community_id: communityId,
      }),
      [],
    );
    assert.deepEqual(
      await rpc<Array<{ id: string }>>(member, "get_community_items", {
        p_community_id: communityId,
      }),
      [],
    );
    const { data: retainedMessage, error: retainedMessageError } = await service
      .from("community_messages")
      .select("id")
      .eq("id", message.id)
      .maybeSingle();
    assert.ifError(retainedMessageError);
    assert.equal(retainedMessage?.id, message.id);
  });

  it("lets an active admin remove a normal member with the same declined and unlink effects", async () => {
    const communityId = await createCommunity();
    const otherCommunityId = await createCommunity();
    await makeAdmin(communityId);
    await addActiveMember(member, communityId, memberId);
    await addActiveMember(member, otherCommunityId, memberId);
    const memberItemId = await createItem(member, "Admin-removed member item", [
      communityId,
      otherCommunityId,
    ]);

    await rpc(admin, "remove_community_member", {
      p_community_id: communityId,
      p_user_id: memberId,
    });

    assert.deepEqual(await membership(communityId, memberId), {
      role: "member",
      status: "declined",
    });
    assert.equal(await itemLink(communityId, memberItemId), null);
    assert.equal((await itemLink(otherCommunityId, memberItemId))?.item_id, memberItemId);
    assert.equal(await itemExists(memberItemId), true);
  });

  it("prevents admins from removing another admin or the owner", async () => {
    const communityId = await createCommunity();
    await makeAdmin(communityId);
    await addActiveMember(member, communityId, memberId);
    const promoted = await rpc<{ role: string; status: string }>(
      owner,
      "set_community_member_role",
      { p_community_id: communityId, p_user_id: memberId, p_role: "admin" },
    );
    assert.equal(promoted.role, "admin");
    assert.equal(promoted.status, "active");

    const peerAdminDenied = await admin.rpc("remove_community_member", {
      p_community_id: communityId,
      p_user_id: memberId,
    });
    assert.ok(peerAdminDenied.error, "an admin must not remove another admin");
    assert.deepEqual(await membership(communityId, memberId), {
      role: "admin",
      status: "active",
    });

    const ownerDenied = await admin.rpc("remove_community_member", {
      p_community_id: communityId,
      p_user_id: ownerId,
    });
    assert.ok(ownerDenied.error, "an admin must not remove the owner");
    assert.deepEqual(await membership(communityId, ownerId), {
      role: "owner",
      status: "active",
    });
  });

  it("lets owners and active admins remove community item links without deleting the item", async () => {
    const ownerCommunityId = await createCommunity();
    const adminCommunityId = await createCommunity();
    await makeAdmin(adminCommunityId);
    const ownerItemId = await createItem(owner, "Owner-removed community item", [
      ownerCommunityId,
      adminCommunityId,
    ]);

    await rpc(owner, "remove_community_item", {
      p_community_id: ownerCommunityId,
      p_item_id: ownerItemId,
    });
    assert.equal(await itemLink(ownerCommunityId, ownerItemId), null);
    assert.equal((await itemLink(adminCommunityId, ownerItemId))?.item_id, ownerItemId);
    assert.equal(await itemExists(ownerItemId), true);

    await rpc(admin, "remove_community_item", {
      p_community_id: adminCommunityId,
      p_item_id: ownerItemId,
    });
    assert.equal(await itemLink(adminCommunityId, ownerItemId), null);
    assert.equal(await itemExists(ownerItemId), true);

    const missingLink = await admin.rpc("remove_community_item", {
      p_community_id: adminCommunityId,
      p_item_id: ownerItemId,
    });
    assert.ok(missingLink.error, "removing a missing community-item link must return an error");
  });

  it("requires active admin membership and only lets owners restore declined members", async () => {
    const communityId = await createCommunity();
    await makeAdmin(communityId);
    await addActiveMember(member, communityId, memberId);

    await rpc<void>(owner, "remove_community_member", {
      p_community_id: communityId,
      p_user_id: memberId,
    });
    assert.equal((await membership(communityId, memberId))?.status, "declined");

    const adminUnbanDenied = await admin.rpc("set_community_member_status", {
      p_community_id: communityId,
      p_user_id: memberId,
      p_status: "pending",
    });
    assert.ok(adminUnbanDenied.error, "an admin must not restore a declined member");
    assert.equal((await membership(communityId, memberId))?.status, "declined");

    const pending = await rpc<{ status: string }>(owner, "set_community_member_status", {
      p_community_id: communityId,
      p_user_id: memberId,
      p_status: "pending",
    });
    assert.equal(pending.status, "pending");
    assert.deepEqual(await membership(communityId, memberId), {
      role: "member",
      status: "pending",
    });
    assert.equal(await rpc<boolean>(member, "is_community_member", {
      target_community_id: communityId,
    }), false);

    await rpc(owner, "set_community_member_status", {
      p_community_id: communityId,
      p_user_id: memberId,
      p_status: "declined",
    });
    const active = await rpc<{ status: string }>(owner, "set_community_member_status", {
      p_community_id: communityId,
      p_user_id: memberId,
      p_status: "active",
    });
    assert.equal(active.status, "active");
    assert.deepEqual(await membership(communityId, memberId), {
      role: "member",
      status: "active",
    });
    assert.equal(await rpc<boolean>(member, "is_community_member", {
      target_community_id: communityId,
    }), true);

    await rpc(owner, "set_community_member_status", {
      p_community_id: communityId,
      p_user_id: adminId,
      p_status: "declined",
    });
    const itemId = await createItem(owner, "Item retained after inactive-admin denial", [communityId]);
    const inactiveAdminDenied = await admin.rpc("remove_community_item", {
      p_community_id: communityId,
      p_item_id: itemId,
    });
    assert.ok(inactiveAdminDenied.error, "an inactive admin must not moderate the community");
    assert.equal((await itemLink(communityId, itemId))?.item_id, itemId);
  });
});