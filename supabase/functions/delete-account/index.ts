import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'Sign in to delete your account.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { error: 'Account deletion is not configured on the server.' });
  }

  const accessToken = authorization.slice('Bearer '.length);
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !user) return json(401, { error: 'Your session is invalid. Sign in again and retry.' });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const failIfError = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };

  try {
    // Remove the user's invoice attachments from their own storage folder.
    const invoicePaths: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: files, error } = await admin.storage
        .from('invoice-images')
        .list(user.id, { limit: 1000, offset });
      failIfError(error);
      invoicePaths.push(...(files || []).filter((file) => file.name && file.id).map((file) => `${user.id}/${file.name}`));
      if (!files || files.length < 1000) break;
    }
    if (invoicePaths.length) {
      for (let index = 0; index < invoicePaths.length; index += 1000) {
        const { error } = await admin.storage.from('invoice-images').remove(invoicePaths.slice(index, index + 1000));
        failIfError(error);
      }
    }

    // Avatar filenames are stored with the user's id as their prefix.
    const avatarPaths: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: files, error } = await admin.storage.from('avatars').list('', { limit: 1000, offset });
      failIfError(error);
      avatarPaths.push(...(files || []).filter((file) => file.name?.startsWith(`${user.id}_`)).map((file) => file.name));
      if (!files || files.length < 1000) break;
    }
    if (avatarPaths.length) {
      for (let index = 0; index < avatarPaths.length; index += 1000) {
        const { error } = await admin.storage.from('avatars').remove(avatarPaths.slice(index, index + 1000));
        failIfError(error);
      }
    }

    // Delete records in dependency order before removing the auth user.
    const deletions = [
      admin.from('invoices').delete().eq('user_id', user.id),
      admin.from('tasks').delete().eq('user_id', user.id),
      admin.from('notifications').delete().eq('user_id', user.id),
      admin.from('profiles').delete().eq('id', user.id),
      admin.from('vendors').delete().eq('created_by', user.id),
    ];
    for (const deletion of deletions) {
      const { error } = await deletion;
      failIfError(error);
    }

    const { error: deleteUserError } = await admin.auth.admin.deleteUser(user.id);
    failIfError(deleteUserError);
    return json(200, { success: true });
  } catch (error) {
    console.error('Account deletion failed:', error);
    return json(500, { error: 'Some account data could not be removed. Contact support before retrying.' });
  }
});
