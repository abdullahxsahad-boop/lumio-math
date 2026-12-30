export interface AdminIdentity {
  profileId: string;
  authUserId: string;
  schoolId: string;
}

export interface StaffIdentity extends AdminIdentity {
  role: "admin" | "teacher";
}

export async function requireStaff(request: Request): Promise<StaffIdentity | Response> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "SUPABASE_SERVER_CONFIGURATION_MISSING" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "AUTHENTICATION_REQUIRED" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: authorization },
  });
  if (!authResponse.ok) {
    return new Response(JSON.stringify({ error: "INVALID_SESSION" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const authUser = await authResponse.json();
  if (typeof authUser.id !== "string") {
    return new Response(JSON.stringify({ error: "INVALID_SESSION" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const profileUrl = new URL(`${supabaseUrl}/rest/v1/profiles`);
  profileUrl.searchParams.set("auth_user_id", `eq.${authUser.id}`);
  profileUrl.searchParams.set("select", "id,role,school_id");
  profileUrl.searchParams.set("limit", "1");
  const profileResponse = await fetch(profileUrl, {
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
  });
  if (!profileResponse.ok) {
    return new Response(JSON.stringify({ error: "PROFILE_LOOKUP_FAILED" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  const profiles = await profileResponse.json();
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (
    !profile ||
    (profile.role !== "admin" && profile.role !== "teacher") ||
    typeof profile.id !== "string" ||
    typeof profile.school_id !== "string"
  ) {
    return new Response(JSON.stringify({ error: "STAFF_PERMISSION_REQUIRED" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  return {
    profileId: profile.id,
    authUserId: authUser.id,
    schoolId: profile.school_id,
    role: profile.role,
  };
}

export async function requireAdmin(request: Request): Promise<AdminIdentity | Response> {
  const staff = await requireStaff(request);
  if (staff instanceof Response) return staff;
  if (staff.role !== "admin") {
    return new Response(JSON.stringify({ error: "ADMIN_PERMISSION_REQUIRED" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  return { profileId: staff.profileId, authUserId: staff.authUserId, schoolId: staff.schoolId };
}
