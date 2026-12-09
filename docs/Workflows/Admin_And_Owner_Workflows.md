- Admin/Owner Workflows
  - The acting owner or admin must have an active membership in the community for the moderation functions below.

  - The owner removes a community message
    - Call `delete_community_message(p_message_id)` for the message. It is deleted; a missing or unauthorized message produces an error.

  - The owner removes a community member
    - Call `remove_community_member(p_community_id, p_user_id)` for a non-owner membership. Its status becomes `declined` rather than deleting the membership.
    - If the member was active, their items are unlinked from this community and they lose member access to its messages and items.

  - The owner removes a community item
    - Call `remove_community_item(p_community_id, p_item_id)`. This removes the item's link to that community, not the item itself or its links to other communities. A missing link produces an error.

  - An admin removes a community message
    - Call `delete_community_message(p_message_id)` for the message in the admin's community. Regular members cannot delete their own community messages.

  - An admin removes a normal community member
    - Call `remove_community_member(p_community_id, p_user_id)` for a non-owner membership. Its status becomes `declined`; an active member's items are unlinked from the community and member access is lost.

  - An admin cannot remove another community admin
    - An admin cannot remove another admin

  - An admin cannot remove community owner
    - An admin cannot remove community owner

  - An admin removes a community item
    - Call `remove_community_item(p_community_id, p_item_id)`. The item is unlinked from this community, not deleted.

  - The owner 'unbans' a community member
    - Call `set_community_member_status(p_community_id, p_user_id, p_status)` for the declined non-owner membership. Set `p_status` to `pending` to require review, or `active` to restore membership immediately.
  
  - An admin 'unbans' a community member
    - An admin is not permitted to 'unban' a community member
