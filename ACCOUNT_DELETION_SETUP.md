# Account deletion setup

The Settings page calls the `delete-account` Supabase Edge Function. Deploy it to the same Supabase project used by the app before enabling the flow in production:

```sh
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy delete-account
```

The function uses the Supabase `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` secrets provided to Edge Functions. Keep the service role key server-side; never add it to a `REACT_APP_*` variable or frontend code.

The function validates the caller's access token, removes files from the user's invoice folder and avatar files, deletes that user's invoices, tasks, notifications, profile, and vendors they created, then deletes the Supabase Auth user. It stops and returns an error if any cleanup step fails, so deletion is not silently reported as complete.

If the project uses additional account-owned tables or storage buckets, add them to the cleanup function before deployment and check that their foreign keys do not prevent user deletion.
