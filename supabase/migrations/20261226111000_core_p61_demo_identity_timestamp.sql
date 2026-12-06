-- Repair the update timestamp on demo identities created before Auth user defaults were restored.
UPDATE auth.identities AS identity
SET updated_at = coalesce(identity.updated_at, account.created_at)
FROM auth.users AS account
WHERE identity.user_id = account.id
  AND account.email ~* '@demo[.]homeish[.]invalid$'
  AND identity.updated_at IS NULL;
