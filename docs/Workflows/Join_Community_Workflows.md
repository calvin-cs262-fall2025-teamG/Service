- Join Community Workflows
  - An authenticated user requests to join a community they are already an active member of.
    - Use `request_join_community(p_community_id)` for the request so the user ID comes from the authenticated session. Unauthenticated requests fail.
    - Check the user's membership for that community before offering a join action:
      - `active`: show that the user is already a member; do not create another membership.
  
  - An authenticated user requests to join a community they have already requested to join.
    - Use `request_join_community(p_community_id)` for the request so the user ID comes from the authenticated session. Unauthenticated requests fail.
    - Use `request_join_community(p_community_id)` for the second request so the user ID comes from the authenticated session. Unauthenticated requests fail. Ensure that multiple requests are not created.
    - Check the user's membership for that community before offering a join action:
      - `pending`: show that the join request is awaiting an owner/admin decision.
  
  - An authenticated user requests to join a new community, and is accepted.
    - Use `request_join_community(p_community_id)` for the request so the user ID comes from the authenticated session. Unauthenticated requests fail.
    - No membership: submit a join request. Create one `community_members` row with the authenticated user's ID, `role = 'member'`, and `status = 'pending'`.
    - An owner/admin reviews pending requests with `get_pending_community_members(p_community_id)` and approves with `approve_community_member(p_community_id, p_user_id)`, changing the status to `active`.
  
  - An authenticated user requests to join a new community, but is denied.
    - Use `request_join_community(p_community_id)` for the request so the user ID comes from the authenticated session. Unauthenticated requests fail.
    - No membership: submit a join request. Create one `community_members` row with the authenticated user's ID, `role = 'member'`, and `status = 'pending'`.
    - An owner/admin reviews pending requests with `get_pending_community_members(p_community_id)` and declines with `decline_community_member(p_community_id, p_user_id)`, changing the status to `declined`.
  
  - An authenticated user requests to join a community they have been denied from.
    - Check the user's membership for that community before offering a join action:
      - `declined`: the user has been previously declined, or forcibly removed and cannot join until owner of community removes their declined status.