- Leave Community Workflows
  - A member chooses to leave a community.
    - A member chooses to leave and calls `leave_community(p_community_id)`. The function removes the current user's membership.
    - All pending borrowing requests to and from that user are set to denied.
    - All approved borrowing requests are kept.
    - Any items they own that were shared in that community are also unlinked from it.
  
  - A owner chooses to leave a community.
    - A member chooses to leave and calls `leave_community(p_community_id)`. The function removes the current user's membership; a community owner cannot leave until ownership is transferred.
    - Any items they own that were shared in that community are also unlinked from it.