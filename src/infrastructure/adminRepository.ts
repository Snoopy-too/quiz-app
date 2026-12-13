import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabase } from "../supabaseClient";
import type { Database } from "./database.types";
import { generateTeacherCode } from "../utils/teacherCode";

export type SchoolRecord = Database["public"]["Tables"]["schools"]["Row"];
type UserRow = Database["public"]["Tables"]["users"]["Row"];

export type AdminUserRecord = UserRow & {
  schools?: { id: string; name: string } | null;
};

export const UserRoleSchema = z.enum(["student", "teacher", "superadmin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const CreateUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: UserRoleSchema,
  student_id: z.string().trim().optional().nullable(),
  school_id: z.string().trim().optional().nullable(),
});

export const UpdateUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("Valid email is required"),
  role: UserRoleSchema,
  student_id: z.string().trim().optional().nullable(),
  school_id: z.string().trim().optional().nullable(),
  teacher_id: z.string().trim().optional().nullable(),
  approved: z.boolean(),
  verified: z.boolean(),
});

export const SchoolPayloadSchema = z.object({
  name: z.string().trim().min(1, "School name is required"),
});

const NonEmptyIdSchema = z.string().trim().min(1, "Record ID is required");
const EmailSchema = z.string().trim().email("Valid email is required");

export type CreateUserInput = z.input<typeof CreateUserSchema>;
export type UpdateUserInput = z.input<typeof UpdateUserSchema>;
export type SchoolInput = z.input<typeof SchoolPayloadSchema>;

function isMissingRpcError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  return error.code === "42883" || error.code === "PGRST202";
}

export async function fetchAllUsers(): Promise<AdminUserRecord[]> {
  const { data, error } = await supabase
    .from("users")
    .select("*, schools(id, name)")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as AdminUserRecord[];
}

export async function fetchAllSchools(): Promise<SchoolRecord[]> {
  const { data, error } = await supabase
    .from("schools")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw error;
  return (data ?? []) as SchoolRecord[];
}

export async function createUserViaAdminSignup(input: CreateUserInput): Promise<void> {
  const parsed = CreateUserSchema.parse(input);

  // Use a non-persisting client so the SuperAdmin's active session stays intact.
  const tempClient = createClient<Database>(
    (import.meta.env.VITE_SUPABASE_URL ?? "") as string,
    (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "") as string,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );

  const { data: authData, error: authError } = await tempClient.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: {
      data: {
        name: parsed.name,
        role: parsed.role,
      },
    },
  });

  if (authError) throw authError;
  if (!authData?.user?.id) {
    throw new Error("User creation did not return a valid user ID.");
  }

  const teacherCode = parsed.role === "teacher" ? generateTeacherCode() : null;

  const { error: profileError } = await supabase.from("users").insert([
    {
      id: authData.user.id,
      name: parsed.name,
      email: parsed.email,
      role: parsed.role,
      student_id: parsed.student_id || null,
      school_id: parsed.school_id || null,
      teacher_code: teacherCode,
      verified: true,
      approved: true,
    },
  ]);

  if (profileError) throw profileError;
}

export async function updateUserRecord(userId: string, input: UpdateUserInput): Promise<void> {
  const id = NonEmptyIdSchema.parse(userId);
  const parsed = UpdateUserSchema.parse(input);

  const { data, error } = await supabase
    .from("users")
    .update({
      name: parsed.name,
      email: parsed.email,
      role: parsed.role,
      student_id: parsed.student_id || null,
      school_id: parsed.school_id || null,
      teacher_id: parsed.role === "student" ? parsed.teacher_id || null : null,
      approved: parsed.approved,
      verified: parsed.verified,
    })
    .eq("id", id)
    .select();

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("No rows were updated. You may not have permission to update this user.");
  }
}

export async function approveUserAccount(userId: string, approved = true): Promise<void> {
  const id = NonEmptyIdSchema.parse(userId);
  const { error } = await supabase
    .from("users")
    .update({ approved: z.boolean().parse(approved) })
    .eq("id", id);

  if (error) throw error;
}

export async function deleteUserAccountAdmin(
  targetUserId: string,
): Promise<{ purgedAuthAccount: boolean }> {
  const id = NonEmptyIdSchema.parse(targetUserId);

  const { error: rpcError } = await supabase.rpc("delete_user_account_admin", {
    p_target_user_id: id,
  });

  let purgedAuthAccount = true;
  if (rpcError) {
    if (isMissingRpcError(rpcError)) {
      purgedAuthAccount = false;
      const { error: deleteError } = await supabase.from("users").delete().eq("id", id);
      if (deleteError) throw deleteError;
    } else {
      throw rpcError;
    }
  }

  return { purgedAuthAccount };
}

export async function createSchool(input: SchoolInput): Promise<void> {
  const parsed = SchoolPayloadSchema.parse(input);
  const { error } = await supabase.from("schools").insert([{ name: parsed.name }]);
  if (error) throw error;
}

export async function updateSchool(schoolId: string, input: SchoolInput): Promise<void> {
  const id = NonEmptyIdSchema.parse(schoolId);
  const parsed = SchoolPayloadSchema.parse(input);
  const { error } = await supabase.from("schools").update({ name: parsed.name }).eq("id", id);
  if (error) throw error;
}

export async function deleteSchool(schoolId: string): Promise<void> {
  const id = NonEmptyIdSchema.parse(schoolId);
  const { error } = await supabase.from("schools").delete().eq("id", id);
  if (error) throw error;
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const validEmail = EmailSchema.parse(email);
  const { error } = await supabase.auth.resetPasswordForEmail(validEmail);
  if (error) throw error;
}

export function sortAdminUsers(
  filteredUsers: AdminUserRecord[],
  sortColumn: string,
  sortDirection: "asc" | "desc",
  userNameById: Map<string, string | null>,
  schoolNameById: Map<string, string>,
): AdminUserRecord[] {
  return [...filteredUsers].sort((a, b) => {
    let aVal: unknown = a[sortColumn as keyof AdminUserRecord];
    let bVal: unknown = b[sortColumn as keyof AdminUserRecord];

    if (sortColumn === "teacher_id") {
      aVal = a.teacher_id ? userNameById.get(a.teacher_id) || "—" : "—";
      bVal = b.teacher_id ? userNameById.get(b.teacher_id) || "—" : "—";
    }
    if (sortColumn === "school_id") {
      aVal = a.school_id ? schoolNameById.get(a.school_id) || "—" : "—";
      bVal = b.school_id ? schoolNameById.get(b.school_id) || "—" : "—";
    }
    if (aVal == null) aVal = "";
    if (bVal == null) bVal = "";

    if (sortColumn === "created_at") {
      aVal = new Date((aVal as string) || 0).getTime();
      bVal = new Date((bVal as string) || 0).getTime();
    }
    if (sortColumn === "status") {
      aVal = (a.verified ? 2 : 0) + (a.approved ? 1 : 0);
      bVal = (b.verified ? 2 : 0) + (b.approved ? 1 : 0);
    }
    if (typeof aVal === "string" && typeof bVal === "string") {
      aVal = aVal.toLowerCase();
      bVal = bVal.toLowerCase();
    }

    if ((aVal as string | number) < (bVal as string | number)) {
      return sortDirection === "asc" ? -1 : 1;
    }
    if ((aVal as string | number) > (bVal as string | number)) {
      return sortDirection === "asc" ? 1 : -1;
    }
    return 0;
  });
}
