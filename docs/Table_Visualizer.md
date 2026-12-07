## Table `profiles`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `display_name` | `text` |  |
| `avatar_path` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |

## Table `items`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `owner_id` | `uuid` |  |
| `name` | `text` |  |
| `description` | `text` |  Nullable |
| `category` | `text` |  Nullable |
| `image_path` | `text` |  Nullable |
| `status` | `text` |  |
| `return_date` | `date` |  Nullable |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |

## Table `borrowing_requests`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `item_id` | `uuid` |  |
| `requester_id` | `uuid` |  |
| `status` | `text` |  |
| `requested_at` | `timestamptz` |  |
| `decided_at` | `timestamptz` |  Nullable |

## Table `borrowing_history`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `request_id` | `uuid` |  Unique |
| `borrowed_at` | `timestamptz` |  |
| `returned_at` | `timestamptz` |  Nullable |

## Table `direct_messages`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `sender_id` | `uuid` |  |
| `receiver_id` | `uuid` |  |
| `item_id` | `uuid` |  Nullable |
| `content` | `text` |  |
| `created_at` | `timestamptz` |  |

## Table `communities`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `name` | `text` |  |
| `owner_id` | `uuid` |  |
| `created_at` | `timestamptz` |  |
| `updated_at` | `timestamptz` |  |
| `description` | `text` |  Nullable |
| `avatar_path` | `text` |  Nullable |

## Table `community_members`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `community_id` | `uuid` | Primary |
| `user_id` | `uuid` | Primary |
| `role` | `text` |  |
| `status` | `text` |  |
| `created_at` | `timestamptz` |  |

## Table `community_messages`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `sender_id` | `uuid` |  |
| `community_id` | `uuid` |  |
| `item_id` | `uuid` |  Nullable |
| `content` | `text` |  |
| `created_at` | `timestamptz` |  |

## Table `storage_cleanup_queue`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `int8` | Primary Identity |
| `bucket` | `text` |  |
| `path` | `text` |  |
| `reason` | `text` |  |
| `attempts` | `int4` |  |
| `last_error` | `text` |  Nullable |
| `created_at` | `timestamptz` |  |
| `processed_at` | `timestamptz` |  Nullable |

## Table `community_items`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `item_id` | `uuid` | Primary |
| `community_id` | `uuid` | Primary |
| `created_at` | `timestamptz` |  |

## RLS Policies

### `profiles`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Members can view profiles.` | SELECT | authenticated | PERMISSIVE | `true` | — |
| `Users can create only their own profile.` | INSERT | authenticated | PERMISSIVE | — | `(( SELECT auth.uid() AS uid) = id)` |
| `Users can update only their own profile.` | UPDATE | authenticated | PERMISSIVE | `(( SELECT auth.uid() AS uid) = id)` | `(( SELECT auth.uid() AS uid) = id)` |

### `items`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Users can create items only as themselves.` | INSERT | authenticated | PERMISSIVE | — | `(( SELECT auth.uid() AS uid) = owner_id)` |
| `Users can update only their own items.` | UPDATE | authenticated | PERMISSIVE | `(( SELECT auth.uid() AS uid) = owner_id)` | `(( SELECT auth.uid() AS uid) = owner_id)` |
| `Users can delete only their own items.` | DELETE | authenticated | PERMISSIVE | `(( SELECT auth.uid() AS uid) = owner_id)` | — |
| `Members can view items in their communities.` | SELECT | authenticated | PERMISSIVE | `((owner_id = ( SELECT auth.uid() AS uid)) OR is_item_visible_to_member(id))` | — |

### `borrowing_requests`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Requesters and item owners can view a borrowing request.` | SELECT | authenticated | PERMISSIVE | `((( SELECT auth.uid() AS uid) = requester_id) OR (EXISTS ( SELECT 1    FROM items   WHERE ((items.id = borrowing_requests.item_id) AND (items.owner_id = ( SELECT auth.uid() AS uid))))))` | — |
| `Users can create borrowing requests only as themselves.` | INSERT | authenticated | PERMISSIVE | — | `(( SELECT auth.uid() AS uid) = requester_id)` |
| `Item owners can approve or decline requests.` | UPDATE | authenticated | PERMISSIVE | `(EXISTS ( SELECT 1    FROM items   WHERE ((items.id = borrowing_requests.item_id) AND (items.owner_id = ( SELECT auth.uid() AS uid)))))` | `(EXISTS ( SELECT 1    FROM items   WHERE ((items.id = borrowing_requests.item_id) AND (items.owner_id = ( SELECT auth.uid() AS uid)))))` |
| `Requesters can cancel their own requests.` | UPDATE | authenticated | PERMISSIVE | `(( SELECT auth.uid() AS uid) = requester_id)` | `((( SELECT auth.uid() AS uid) = requester_id) AND (status = 'cancelled'::text))` |

### `borrowing_history`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Requesters and item owners can view borrowing history.` | SELECT | authenticated | PERMISSIVE | `(EXISTS ( SELECT 1    FROM (borrowing_requests      JOIN items ON ((items.id = borrowing_requests.item_id)))   WHERE ((borrowing_requests.id = borrowing_history.request_id) AND ((borrowing_requests.requester_id = ( SELECT auth.uid() AS uid)) OR (items.owner_id = ( SELECT auth.uid() AS uid))))))` | — |

### `direct_messages`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Conversation participants can view their messages.` | SELECT | authenticated | PERMISSIVE | `((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = receiver_id))` | — |
| `Users can send messages only as themselves.` | INSERT | authenticated | PERMISSIVE | — | `(( SELECT auth.uid() AS uid) = sender_id)` |

### `communities`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Members can view communities.` | SELECT | authenticated | PERMISSIVE | `true` | — |
| `Users can create communities only as themselves.` | INSERT | authenticated | PERMISSIVE | — | `(( SELECT auth.uid() AS uid) = owner_id)` |
| `Community owners can update their communities.` | UPDATE | authenticated | PERMISSIVE | `(( SELECT auth.uid() AS uid) = owner_id)` | `(( SELECT auth.uid() AS uid) = owner_id)` |
| `Community owners can delete their communities.` | DELETE | authenticated | PERMISSIVE | `(( SELECT auth.uid() AS uid) = owner_id)` | — |

### `community_members`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Members can view memberships in their communities.` | SELECT | authenticated | PERMISSIVE | `((( SELECT auth.uid() AS uid) = user_id) OR is_community_member(community_id) OR (EXISTS ( SELECT 1    FROM communities   WHERE ((communities.id = community_members.community_id) AND (communities.owner_id = ( SELECT auth.uid() AS uid))))))` | — |
| `Users can request membership only as themselves.` | INSERT | authenticated | PERMISSIVE | — | `((( SELECT auth.uid() AS uid) = user_id) AND (role = 'member'::text) AND (status = 'pending'::text))` |
| `Community owners and admins can manage memberships.` | UPDATE | authenticated | PERMISSIVE | `(is_community_admin(community_id) OR (EXISTS ( SELECT 1    FROM communities   WHERE ((communities.id = community_members.community_id) AND (communities.owner_id = ( SELECT auth.uid() AS uid))))))` | `(is_community_admin(community_id) OR (EXISTS ( SELECT 1    FROM communities   WHERE ((communities.id = community_members.community_id) AND (communities.owner_id = ( SELECT auth.uid() AS uid))))))` |
| `Users can leave; owners and admins can remove members.` | DELETE | authenticated | PERMISSIVE | `((( SELECT auth.uid() AS uid) = user_id) OR is_community_admin(community_id) OR (EXISTS ( SELECT 1    FROM communities   WHERE ((communities.id = community_members.community_id) AND (communities.owner_id = ( SELECT auth.uid() AS uid))))))` | — |

### `community_messages`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Active community members can view community messages.` | SELECT | authenticated | PERMISSIVE | `is_community_member(community_id)` | — |
| `Users can send community_messages only as themselves.` | INSERT | authenticated | PERMISSIVE | — | `(( SELECT auth.uid() AS uid) = sender_id)` |

### `community_items`

| Policy | Command | Roles | Action | USING | WITH CHECK |
|--------|---------|-------|--------|-------|------------|
| `Members can view community items.` | SELECT | authenticated | PERMISSIVE | `(is_community_member(community_id) OR is_item_owner(item_id))` | — |
| `Owners can add their items to communities they belong to.` | INSERT | authenticated | PERMISSIVE | — | `(is_item_owner(item_id) AND is_community_member(community_id))` |
| `Owners can remove their items from communities.` | DELETE | authenticated | PERMISSIVE | `is_item_owner(item_id)` | — |

