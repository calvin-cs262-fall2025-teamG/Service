- Request Item Workflows
  - An active community member requests an item visible to them.
    - Submit `create_borrowing_request(p_item_id)`. It creates a `borrowing_requests` row for the authenticated user with `status = 'pending'`.
    - The item remains available while requests are pending, so its owner may receive more than one request.
  
  - An active community member requests an item they already have an active `borrowing_request` for.
    - A second `borrowing_request` is not created.
  
  - An active community member cancels their own request.
    - A requester can cancel only their own pending request with `cancel_borrowing_request(p_request_id)`. A pending or approved request for the same item cannot be duplicated by that requester.