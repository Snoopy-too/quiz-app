// src/components/dashboards/SuperAdminDashboard.jsx

import React, { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { supabase } from "../../supabaseClient";
import { UserPlus, Edit2, Trash2, Key, Users, UserCheck, UserX, Search, ArrowUpDown, ArrowUp, ArrowDown, School, Plus, BarChart3, CheckSquare, Check } from "lucide-react";
import AlertModal from "../common/AlertModal";
import ConfirmModal from "../common/ConfirmModal";
import BulkEditModal from "./BulkEditModal";
import { formatTeacherCode, generateTeacherCode } from "../../utils/teacherCode";

export default function SuperAdminDashboard({ setView, appState, setSelectedTeacherId }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [sortColumn, setSortColumn] = useState("created_at");
  const [sortDirection, setSortDirection] = useState("desc");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showBulkEditModal, setShowBulkEditModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedUserIds, setSelectedUserIds] = useState(new Set());

  // Alert/Confirm modals
  const [alertModal, setAlertModal] = useState({ isOpen: false, title: "", message: "", type: "info" });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: "", message: "", onConfirm: null });

  // Schools state
  const [schools, setSchools] = useState([]);
  const [activeTab, setActiveTab] = useState("users"); // "users" or "schools"
  const [showCreateSchoolModal, setShowCreateSchoolModal] = useState(false);
  const [showEditSchoolModal, setShowEditSchoolModal] = useState(false);
  const [createSchoolForm, setCreateSchoolForm] = useState({ name: "" });
  const [editSchoolForm, setEditSchoolForm] = useState({ name: "" });
  const [selectedSchool, setSelectedSchool] = useState(null);
  const [filterSchool, setFilterSchool] = useState("all");

  // Form states
  const [createForm, setCreateForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "student",
    student_id: "",
    school_id: ""
  });

  const [editForm, setEditForm] = useState({
    name: "",
    email: "",
    role: "",
    student_id: "",
    approved: false,
    verified: false,
    school_id: "",
    teacher_id: ""
  });

  const [passwordForm, setPasswordForm] = useState({
    newPassword: "",
    confirmPassword: ""
  });

  useEffect(() => {
    fetchUsers();
    fetchSchools();
  }, []);

  const fetchSchools = async () => {
    try {
      const { data, error } = await supabase
        .from("schools")
        .select("*")
        .order("name", { ascending: true });
      if (error) {
        console.error("Error fetching schools:", error.message);
      } else {
        setSchools(data || []);
      }
    } catch (err) {
      console.error("Unexpected error fetching schools:", err);
    }
  };

  const handleCreateSchool = async (e) => {
    e.preventDefault();
    const schoolName = createSchoolForm.name.trim();
    if (!schoolName) return;
    try {
      const { error } = await supabase.from("schools").insert([{ name: schoolName }]);
      if (error) throw error;
      setAlertModal({ isOpen: true, title: "Success", message: "School created successfully!", type: "success" });
      setShowCreateSchoolModal(false);
      setCreateSchoolForm({ name: "" });
      fetchSchools();
    } catch (error) {
      setAlertModal({ isOpen: true, title: "Error", message: "Error creating school: " + error.message, type: "error" });
    }
  };

  const handleEditSchool = async (e) => {
    e.preventDefault();
    const schoolName = editSchoolForm.name.trim();
    if (!schoolName || !selectedSchool) return;
    try {
      const { error } = await supabase.from("schools").update({ name: schoolName }).eq("id", selectedSchool.id);
      if (error) throw error;
      setAlertModal({ isOpen: true, title: "Success", message: "School updated successfully!", type: "success" });
      setShowEditSchoolModal(false);
      setSelectedSchool(null);
      fetchSchools();
      fetchUsers(); // Refresh to reflect name changes
    } catch (error) {
      setAlertModal({ isOpen: true, title: "Error", message: "Error updating school: " + error.message, type: "error" });
    }
  };

  const handleDeleteSchool = (school) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete School",
      message: `Are you sure you want to delete the school "${school.name}"?\n\nAll users assigned to this school will have their school assignment cleared.`,
      onConfirm: async () => {
        setConfirmModal({ ...confirmModal, isOpen: false });
        try {
          const { error } = await supabase.from("schools").delete().eq("id", school.id);
          if (error) throw error;
          setAlertModal({ isOpen: true, title: "Success", message: "School deleted successfully.", type: "success" });
          fetchSchools();
          fetchUsers();
        } catch (error) {
          setAlertModal({ isOpen: true, title: "Error", message: "Error deleting school: " + error.message, type: "error" });
        }
      }
    });
  };

  const fetchUsers = async () => {
    setLoading(true);
    setError("");

    try {
      const { data, error } = await supabase
        .from("users")
        .select("*, schools(id, name)")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching users:", error.message);
        setError("Failed to load users");
      } else {
        setUsers(data);
      }
    } catch (err) {
      console.error("Unexpected error:", err);
      setError("Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();

    if (createForm.password !== createForm.confirmPassword) {
      setAlertModal({
        isOpen: true,
        title: "Password Mismatch",
        message: "Passwords do not match",
        type: "error"
      });
      return;
    }

    try {
      // Create auth user via a non-persisting client so the SuperAdmin session stays intact
      const tempClient = createClient(
        import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SUPABASE_ANON_KEY,
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        }
      );

      const { data: authData, error: authError } = await tempClient.auth.signUp({
        email: createForm.email,
        password: createForm.password,
        options: {
          data: {
            name: createForm.name,
            role: createForm.role
          }
        }
      });

      if (authError) throw authError;
      if (!authData?.user?.id) {
        throw new Error("User creation did not return a valid user ID.");
      }

      const teacherCode = createForm.role === "teacher" ? generateTeacherCode() : null;

      // Create user profile
      const { error: profileError } = await supabase.from("users").insert([{
        id: authData.user.id,
        name: createForm.name,
        email: createForm.email,
        role: createForm.role,
        student_id: createForm.student_id || null,
        school_id: createForm.school_id || null,
        teacher_code: teacherCode,
        verified: true, // Admin-created users are auto-verified
        approved: true  // Admin-created users are auto-approved
      }]);

      if (profileError) throw profileError;

      setAlertModal({
        isOpen: true,
        title: "Success",
        message: "User created successfully!",
        type: "success"
      });
      setShowCreateModal(false);
      setCreateForm({ name: "", email: "", password: "", confirmPassword: "", role: "student", student_id: "", school_id: "" });
      fetchUsers();
    } catch (error) {
      setAlertModal({
        isOpen: true,
        title: "Error",
        message: "Error creating user: " + error.message,
        type: "error"
      });
    }
  };

  const handleEditUser = async (e) => {
    e.preventDefault();

    try {
      const { data, error } = await supabase
        .from("users")
        .update({
          name: editForm.name,
          email: editForm.email,
          role: editForm.role,
          student_id: editForm.student_id || null,
          school_id: editForm.school_id || null,
          teacher_id: editForm.role === "student" ? (editForm.teacher_id || null) : null,
          approved: editForm.approved,
          verified: editForm.verified
        })
        .eq("id", selectedUser.id)
        .select();

      if (error) {
        console.error("Update error:", error);
        throw error;
      }

      if (!data || data.length === 0) {
        throw new Error("No rows were updated. You may not have permission to update this user.");
      }

      setAlertModal({
        isOpen: true,
        title: "Success",
        message: "User updated successfully!",
        type: "success"
      });
      setShowEditModal(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (error) {
      console.error("Error in handleEditUser:", error);
      setAlertModal({
        isOpen: true,
        title: "Error",
        message: "Error updating user: " + error.message,
        type: "error"
      });
    }
  };

  const handleDeleteUser = (userId, userEmail) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete User",
      message: `Are you sure you want to delete user: ${userEmail}?\n\nThis will delete:\n- User account\n- All their quizzes and questions\n- All quiz sessions\n- All participation records\n\nThis action cannot be undone!`,
      onConfirm: async () => {
        setConfirmModal({ ...confirmModal, isOpen: false });
        try {
          const { error: rpcError } = await supabase.rpc("delete_user_account_admin", {
            p_target_user_id: userId
          });

          let purgedAuthAccount = true;
          if (rpcError) {
            if (rpcError.code === "42883" || rpcError.code === "PGRST202") {
              purgedAuthAccount = false;
              const { error: deleteError } = await supabase
                .from("users")
                .delete()
                .eq("id", userId);

              if (deleteError) throw deleteError;
            } else {
              throw rpcError;
            }
          }

          setAlertModal({
            isOpen: true,
            title: "Success",
            message: purgedAuthAccount
              ? "User account deleted completely."
              : "User deleted from database. Note: Auth account still exists.",
            type: "success"
          });
          fetchUsers();
        } catch (error) {
          setAlertModal({
            isOpen: true,
            title: "Error",
            message: "Error deleting user: " + error.message,
            type: "error"
          });
        }
      }
    });
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setAlertModal({
        isOpen: true,
        title: "Password Mismatch",
        message: "Passwords do not match",
        type: "error"
      });
      return;
    }

    setAlertModal({
      isOpen: true,
      title: "Password Reset Info",
      message: "Password reset requires Supabase Admin API or email reset link.\n\nTo reset password:\n1. Go to Supabase Dashboard\n2. Authentication > Users\n3. Click user\n4. Send password reset email",
      type: "info"
    });
    setShowPasswordModal(false);
  };

  const openEditModal = (user) => {
    setSelectedUser(user);
    setEditForm({
      name: user.name || "",
      email: user.email || "",
      role: user.role || "",
      student_id: user.student_id || "",
      approved: user.approved || false,
      verified: user.verified || false,
      school_id: user.school_id || "",
      teacher_id: user.teacher_id || ""
    });
    setShowEditModal(true);
  };

  const openPasswordModal = (user) => {
    setSelectedUser(user);
    setPasswordForm({ newPassword: "", confirmPassword: "" });
    setShowPasswordModal(true);
  };

  // Derived teachers list & O(1) lookup maps
  const teachers = useMemo(
    () => users.filter((u) => u.role === "teacher"),
    [users],
  );

  const schoolNameById = useMemo(() => {
    const map = new Map();
    for (const s of schools) {
      map.set(s.id, s.name);
    }
    return map;
  }, [schools]);

  const userNameById = useMemo(() => {
    const map = new Map();
    for (const u of users) {
      map.set(u.id, u.name);
    }
    return map;
  }, [users]);

  const schoolCountsById = useMemo(() => {
    const map = new Map();
    for (const u of users) {
      if (!u.school_id) continue;
      let counts = map.get(u.school_id);
      if (!counts) {
        counts = { teachers: 0, students: 0 };
        map.set(u.school_id, counts);
      }
      if (u.role === "teacher") counts.teachers += 1;
      else if (u.role === "student") counts.students += 1;
    }
    return map;
  }, [users]);

  // Helper: look up school name by ID
  const getSchoolName = (schoolId) => {
    if (!schoolId) return "—";
    return schoolNameById.get(schoolId) || "—";
  };

  // Helper: look up teacher name by ID
  const getTeacherName = (teacherId) => {
    if (!teacherId) return "—";
    return userNameById.get(teacherId) || "—";
  };

  // Selection handlers
  const toggleSelectUser = (userId) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (sortedUsers.length === 0) return;
    const allSelected = sortedUsers.every((u) => selectedUserIds.has(u.id));
    if (allSelected) {
      setSelectedUserIds((prev) => {
        const next = new Set(prev);
        sortedUsers.forEach((u) => next.delete(u.id));
        return next;
      });
    } else {
      setSelectedUserIds((prev) => {
        const next = new Set(prev);
        sortedUsers.forEach((u) => next.add(u.id));
        return next;
      });
    }
  };

  const clearSelection = () => {
    setSelectedUserIds(new Set());
  };

  // Filter users
  const filteredUsers = useMemo(() => {
    const searchLower = searchTerm.toLowerCase();
    return users.filter(user => {
      const matchesSearch = !searchLower ||
        user.name?.toLowerCase().includes(searchLower) ||
        user.email?.toLowerCase().includes(searchLower);
      const matchesRole = filterRole === "all" || user.role === filterRole;
      const matchesSchool = filterSchool === "all" || user.school_id === filterSchool || (filterSchool === "none" && !user.school_id);
      return matchesSearch && matchesRole && matchesSchool;
    });
  }, [users, searchTerm, filterRole, filterSchool]);

  // Stats
  const stats = useMemo(() => {
    let teachersCount = 0;
    let studentsCount = 0;
    let adminsCount = 0;
    let pendingCount = 0;
    for (const u of users) {
      if (u.role === "teacher") teachersCount += 1;
      else if (u.role === "student") studentsCount += 1;
      else if (u.role === "superadmin") adminsCount += 1;
      if (!u.approved || !u.verified) pendingCount += 1;
    }
    return {
      total: users.length,
      teachers: teachersCount,
      students: studentsCount,
      admins: adminsCount,
      pending: pendingCount,
    };
  }, [users]);

  // Handle column sort
  const handleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  // Get sort icon for column
  const getSortIcon = (column) => {
    if (sortColumn !== column) {
      return <ArrowUpDown size={14} className="text-gray-400" />;
    }
    return sortDirection === "asc"
      ? <ArrowUp size={14} className="text-blue-600" />
      : <ArrowDown size={14} className="text-blue-600" />;
  };

  // Sort filtered users
  const sortedUsers = useMemo(() => {
    return [...filteredUsers].sort((a, b) => {
      let aVal = a[sortColumn];
      let bVal = b[sortColumn];

      // Special handling for teacher_id
      if (sortColumn === "teacher_id") {
        aVal = a.teacher_id ? (userNameById.get(a.teacher_id) || "—") : "—";
        bVal = b.teacher_id ? (userNameById.get(b.teacher_id) || "—") : "—";
      }

      // Special handling for school_id
      if (sortColumn === "school_id") {
        aVal = a.school_id ? (schoolNameById.get(a.school_id) || "—") : "—";
        bVal = b.school_id ? (schoolNameById.get(b.school_id) || "—") : "—";
      }

      // Handle null/undefined values
      if (aVal == null) aVal = "";
      if (bVal == null) bVal = "";

      // Special handling for dates
      if (sortColumn === "created_at") {
        aVal = new Date(aVal || 0).getTime();
        bVal = new Date(bVal || 0).getTime();
      }

      // Special handling for status (combined verified + approved)
      if (sortColumn === "status") {
        aVal = (a.verified ? 2 : 0) + (a.approved ? 1 : 0);
        bVal = (b.verified ? 2 : 0) + (b.approved ? 1 : 0);
      }

      // String comparison
      if (typeof aVal === "string" && typeof bVal === "string") {
        aVal = aVal.toLowerCase();
        bVal = bVal.toLowerCase();
      }

      if (aVal < bVal) return sortDirection === "asc" ? -1 : 1;
      if (aVal > bVal) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredUsers, sortColumn, sortDirection, userNameById, schoolNameById]);

  return (
    <div className="min-h-screen bg-canvas">
      {/* Main Content */}
      <div className="w-full">
        <nav className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-blue-700">Super Admin Dashboard</h1>
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab("users")}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition ${activeTab === "users" ? "bg-blue-700 text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"}`}
              >
                <Users size={16} className="inline mr-1" /> Users
              </button>
              <button
                onClick={() => setActiveTab("schools")}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition ${activeTab === "schools" ? "bg-blue-700 text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"}`}
              >
                <School size={16} className="inline mr-1" /> Schools
              </button>
            </div>
          </div>
        </nav>

        <div className="container mx-auto p-6">

          {/* ============================== */}
          {/* SCHOOLS TAB                    */}
          {/* ============================== */}
          {activeTab === "schools" && (
            <>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-gray-800">Manage Schools</h2>
                <button
                  onClick={() => setShowCreateSchoolModal(true)}
                  className="bg-blue-700 text-white px-6 py-2 rounded-lg hover:bg-blue-800 flex items-center gap-2"
                >
                  <Plus size={20} /> Create School
                </button>
              </div>

              <div className="bg-white shadow-lg rounded-lg overflow-hidden">
                <table className="w-full">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="p-4 text-left text-sm font-semibold text-gray-700">School Name</th>
                      <th className="p-4 text-left text-sm font-semibold text-gray-700">Teachers</th>
                      <th className="p-4 text-left text-sm font-semibold text-gray-700">Students</th>
                      <th className="p-4 text-left text-sm font-semibold text-gray-700">Created</th>
                      <th className="p-4 text-left text-sm font-semibold text-gray-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {schools.length === 0 ? (
                      <tr><td colSpan="5" className="p-8 text-center text-gray-500">No schools yet. Create one to get started.</td></tr>
                    ) : (
                      schools.map((school) => {
                        const counts = schoolCountsById.get(school.id);
                        const schoolTeachers = counts?.teachers ?? 0;
                        const schoolStudents = counts?.students ?? 0;
                        return (
                          <tr key={school.id} className="hover:bg-gray-50">
                            <td className="p-4 font-medium">{school.name}</td>
                            <td className="p-4">{schoolTeachers}</td>
                            <td className="p-4">{schoolStudents}</td>
                            <td className="p-4 text-sm text-gray-600">{new Date(school.created_at).toLocaleDateString()}</td>
                            <td className="p-4">
                              <div className="flex gap-2">
                                <button
                                  onClick={() => { setSelectedSchool(school); setEditSchoolForm({ name: school.name }); setShowEditSchoolModal(true); }}
                                  className="p-2 text-blue-600 hover:bg-blue-50 rounded" title="Edit School"
                                ><Edit2 size={18} /></button>
                                <button
                                  onClick={() => handleDeleteSchool(school)}
                                  className="p-2 text-red-600 hover:bg-red-50 rounded" title="Delete School"
                                ><Trash2 size={18} /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Create School Modal */}
              {showCreateSchoolModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                  <div className="bg-white rounded-lg p-8 max-w-md w-full">
                    <h2 className="text-2xl font-bold mb-6">Create New School</h2>
                    <form onSubmit={handleCreateSchool} className="space-y-4">
                      <div>
                        <label htmlFor="sa-create-school-name" className="block text-sm font-medium mb-1">School Name</label>
                        <input
                          id="sa-create-school-name"
                          type="text" required
                          value={createSchoolForm.name}
                          onChange={(e) => setCreateSchoolForm({ name: e.target.value })}
                          className="w-full border rounded px-3 py-2"
                          placeholder="e.g. Lincoln High School"
                        />
                      </div>
                      <div className="flex gap-2 mt-6">
                        <button type="submit" className="flex-1 bg-blue-700 text-white py-2 rounded hover:bg-blue-800">Create School</button>
                        <button type="button" onClick={() => setShowCreateSchoolModal(false)} className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400">Cancel</button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Edit School Modal */}
              {showEditSchoolModal && selectedSchool && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                  <div className="bg-white rounded-lg p-8 max-w-md w-full">
                    <h2 className="text-2xl font-bold mb-6">Edit School</h2>
                    <form onSubmit={handleEditSchool} className="space-y-4">
                      <div>
                        <label htmlFor="sa-edit-school-name" className="block text-sm font-medium mb-1">School Name</label>
                        <input
                          id="sa-edit-school-name"
                          type="text" required
                          value={editSchoolForm.name}
                          onChange={(e) => setEditSchoolForm({ name: e.target.value })}
                          className="w-full border rounded px-3 py-2"
                        />
                      </div>
                      <div className="flex gap-2 mt-6">
                        <button type="submit" className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700">Save Changes</button>
                        <button type="button" onClick={() => setShowEditSchoolModal(false)} className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400">Cancel</button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ============================== */}
          {/* USERS TAB                      */}
          {/* ============================== */}
          {activeTab === "users" && (
            <>
          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-600 text-sm">Total Users</p>
                  <p className="text-3xl font-bold text-blue-700">{stats.total}</p>
                </div>
                <Users className="text-blue-700" size={40} />
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-600 text-sm">Teachers</p>
                  <p className="text-3xl font-bold text-blue-600">{stats.teachers}</p>
                </div>
                <UserCheck className="text-blue-600" size={40} />
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-600 text-sm">Students</p>
                  <p className="text-3xl font-bold text-green-600">{stats.students}</p>
                </div>
                <Users className="text-green-600" size={40} />
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-600 text-sm">Admins</p>
                  <p className="text-3xl font-bold text-orange-600">{stats.admins}</p>
                </div>
                <UserCheck className="text-orange-600" size={40} />
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-md p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-600 text-sm">Pending</p>
                  <p className="text-3xl font-bold text-red-600">{stats.pending}</p>
                </div>
                <UserX className="text-red-600" size={40} />
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="bg-white rounded-lg shadow-md p-6 mb-6">
            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
              <div className="flex gap-4 flex-1">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-3 text-gray-400" size={20} />
                  <input
                    type="text"
                    placeholder="Search by name or email..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 border rounded-lg focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <select
                  value={filterRole}
                  onChange={(e) => setFilterRole(e.target.value)}
                  className="border rounded-lg px-4 py-2 focus:ring-2 focus:ring-cyan-500"
                >
                  <option value="all">All Roles</option>
                  <option value="student">Students</option>
                  <option value="teacher">Teachers</option>
                  <option value="superadmin">Admins</option>
                </select>

                <select
                  value={filterSchool}
                  onChange={(e) => setFilterSchool(e.target.value)}
                  className="border rounded-lg px-4 py-2 focus:ring-2 focus:ring-cyan-500"
                >
                  <option value="all">All Schools</option>
                  <option value="none">No School Assigned</option>
                  {schools.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-3">
                {selectedUserIds.size > 0 && (
                  <button
                    onClick={() => setShowBulkEditModal(true)}
                    className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 flex items-center gap-2 shadow-sm font-medium transition"
                  >
                    <Users size={18} />
                    Bulk Edit ({selectedUserIds.size})
                  </button>
                )}
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="bg-blue-700 text-white px-6 py-2 rounded-lg hover:bg-blue-800 flex items-center gap-2"
                >
                  <UserPlus size={20} />
                  Create User
                </button>
              </div>
            </div>
          </div>

          {/* Bulk Selection Action Banner */}
          {selectedUserIds.size > 0 && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 mb-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center w-8 h-8 rounded-full bg-indigo-600 text-white font-bold text-sm">
                  {selectedUserIds.size}
                </span>
                <div>
                  <p className="text-sm font-semibold text-indigo-950">
                    {selectedUserIds.size} {selectedUserIds.size === 1 ? "user" : "users"} selected
                  </p>
                  <p className="text-xs text-indigo-700">
                    {users.filter(u => selectedUserIds.has(u.id) && u.role === "student").length} students,{" "}
                    {users.filter(u => selectedUserIds.has(u.id) && u.role !== "student").length} staff/admins
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUserIds(new Set(sortedUsers.map(u => u.id)));
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-white border border-indigo-300 rounded hover:bg-indigo-100 transition"
                >
                  Select All Filtered ({sortedUsers.length})
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-100 transition"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkEditModal(true)}
                  className="px-4 py-1.5 text-sm font-medium text-white bg-indigo-600 rounded hover:bg-indigo-700 transition flex items-center gap-1.5 shadow"
                >
                  <Users size={16} />
                  Bulk Edit School / Teacher
                </button>
              </div>
            </div>
          )}

          {/* Users Table */}
          {loading && <p className="text-center text-gray-600">Loading users...</p>}
          {error && <p className="text-center text-red-500">{error}</p>}

          {!loading && !error && (
            <div className="bg-white shadow-lg rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="p-4 w-12 text-center">
                        <input
                          type="checkbox"
                          aria-label="Select all users"
                          className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                          checked={sortedUsers.length > 0 && sortedUsers.every((u) => selectedUserIds.has(u.id))}
                          ref={(el) => {
                            if (el) {
                              const someSelected = sortedUsers.some((u) => selectedUserIds.has(u.id));
                              const allSelected = sortedUsers.length > 0 && sortedUsers.every((u) => selectedUserIds.has(u.id));
                              el.indeterminate = someSelected && !allSelected;
                            }
                          }}
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("name")}
                      >
                        <div className="flex items-center gap-2">
                          Name {getSortIcon("name")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("email")}
                      >
                        <div className="flex items-center gap-2">
                          Email {getSortIcon("email")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("role")}
                      >
                        <div className="flex items-center gap-2">
                          Role {getSortIcon("role")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("student_id")}
                      >
                        <div className="flex items-center gap-2">
                          Student ID {getSortIcon("student_id")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("school_id")}
                      >
                        <div className="flex items-center gap-2">
                          School {getSortIcon("school_id")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("teacher_id")}
                      >
                        <div className="flex items-center gap-2">
                          Teacher {getSortIcon("teacher_id")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("status")}
                      >
                        <div className="flex items-center gap-2">
                          Status {getSortIcon("status")}
                        </div>
                      </th>
                      <th
                        className="p-4 text-left text-sm font-semibold text-gray-700 cursor-pointer hover:bg-gray-200 transition select-none"
                        onClick={() => handleSort("created_at")}
                      >
                        <div className="flex items-center gap-2">
                          Created {getSortIcon("created_at")}
                        </div>
                      </th>
                      <th className="p-4 text-left text-sm font-semibold text-gray-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {sortedUsers.map((user) => (
                      <tr
                        key={user.id}
                        className={`hover:bg-gray-50 transition ${selectedUserIds.has(user.id) ? "bg-indigo-50/60" : ""}`}
                      >
                        <td className="p-4 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${user.name || user.email}`}
                            className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                            checked={selectedUserIds.has(user.id)}
                            onChange={() => toggleSelectUser(user.id)}
                          />
                        </td>
                        <td className="p-4">{user.name || "N/A"}</td>
                        <td className="p-4">{user.email}</td>
                        <td className="p-4">
                          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${user.role === "teacher" ? "bg-blue-100 text-blue-800" :
                              user.role === "student" ? "bg-green-100 text-green-800" :
                                "bg-orange-100 text-orange-800"
                            }`}>
                            {user.role}
                          </span>
                        </td>
                        <td className="p-4">{user.student_id || "N/A"}</td>
                        <td className="p-4">
                          <span className="text-sm">{getSchoolName(user.school_id)}</span>
                        </td>
                        <td className="p-4">
                          {user.role === "student" ? (
                            user.teacher_id ? (
                              <span className="text-sm font-medium text-gray-900">
                                {getTeacherName(user.teacher_id)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800">
                                Unlinked
                              </span>
                            )
                          ) : user.role === "teacher" ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 font-mono">
                              {user.teacher_code ? formatTeacherCode(user.teacher_code) : "Teacher"}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-sm">—</span>
                          )}
                        </td>
                        <td className="p-4">
                          <div className="flex gap-2">
                            {user.verified ? (
                              <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded">Verified</span>
                            ) : (
                              <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs rounded">Unverified</span>
                            )}
                            {user.approved ? (
                              <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded">Approved</span>
                            ) : (
                              <span className="px-2 py-1 bg-red-100 text-red-800 text-xs rounded">Pending</span>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-sm text-gray-600">
                          {user.created_at ? new Date(user.created_at).toLocaleDateString() : "N/A"}
                        </td>
                        <td className="p-4">
                          <div className="flex gap-2">
                            {user.role === "teacher" && (
                              <button
                                onClick={() => {
                                  setSelectedTeacherId(user.id);
                                  setView("reports");
                                }}
                                className="p-2 text-green-600 hover:bg-green-50 rounded"
                                title="View Teacher Reports"
                              >
                                <BarChart3 size={18} />
                              </button>
                            )}
                            <button
                              onClick={() => openEditModal(user)}
                              className="p-2 text-blue-600 hover:bg-blue-50 rounded"
                              title="Edit User"
                            >
                              <Edit2 size={18} />
                            </button>
                            <button
                              onClick={() => openPasswordModal(user)}
                              className="p-2 text-blue-700 hover:bg-blue-50 rounded"
                              title="Reset Password"
                            >
                              <Key size={18} />
                            </button>
                            <button
                              onClick={() => handleDeleteUser(user.id, user.email)}
                              className="p-2 text-red-600 hover:bg-red-50 rounded"
                              title="Delete User"
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {filteredUsers.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    No users found matching your search criteria.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Create User Modal */}
          {showCreateModal && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg p-8 max-w-md w-full">
                <h2 className="text-2xl font-bold mb-6">Create New User</h2>
                <form onSubmit={handleCreateUser} className="space-y-4">
                  <div>
                    <label htmlFor="sa-create-user-name" className="block text-sm font-medium mb-1">Name</label>
                    <input
                      id="sa-create-user-name"
                      type="text"
                      required
                      value={createForm.name}
                      onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-create-user-email" className="block text-sm font-medium mb-1">Email</label>
                    <input
                      id="sa-create-user-email"
                      type="email"
                      required
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-create-user-password" className="block text-sm font-medium mb-1">Password</label>
                    <input
                      id="sa-create-user-password"
                      type="password"
                      required
                      minLength={6}
                      value={createForm.password}
                      onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-create-user-confirm-password" className="block text-sm font-medium mb-1">Confirm Password</label>
                    <input
                      id="sa-create-user-confirm-password"
                      type="password"
                      required
                      minLength={6}
                      value={createForm.confirmPassword}
                      onChange={(e) => setCreateForm({ ...createForm, confirmPassword: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-create-user-role" className="block text-sm font-medium mb-1">Role</label>
                    <select
                      id="sa-create-user-role"
                      value={createForm.role}
                      onChange={(e) => setCreateForm({ ...createForm, role: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="student">Student</option>
                      <option value="teacher">Teacher</option>
                      <option value="superadmin">Super Admin</option>
                    </select>
                  </div>

                  {createForm.role === "student" && (
                    <div>
                      <label htmlFor="sa-create-user-student-id" className="block text-sm font-medium mb-1">Student ID (Optional)</label>
                      <input
                        id="sa-create-user-student-id"
                        type="text"
                        value={createForm.student_id}
                        onChange={(e) => setCreateForm({ ...createForm, student_id: e.target.value })}
                        className="w-full border rounded px-3 py-2"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="sa-create-user-school" className="block text-sm font-medium mb-1">School</label>
                    <select
                      id="sa-create-user-school"
                      value={createForm.school_id}
                      onChange={(e) => setCreateForm({ ...createForm, school_id: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="">— Select a School —</option>
                      {schools.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2 mt-6">
                    <button
                      type="submit"
                      className="flex-1 bg-blue-700 text-white py-2 rounded hover:bg-blue-800"
                    >
                      Create User
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(false)}
                      className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Edit User Modal */}
          {showEditModal && selectedUser && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg p-8 max-w-md w-full">
                <h2 className="text-2xl font-bold mb-6">Edit User: {selectedUser.email}</h2>
                <form onSubmit={handleEditUser} className="space-y-4">
                  <div>
                    <label htmlFor="sa-edit-user-name" className="block text-sm font-medium mb-1">Name</label>
                    <input
                      id="sa-edit-user-name"
                      type="text"
                      required
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-edit-user-email" className="block text-sm font-medium mb-1">Email</label>
                    <input
                      id="sa-edit-user-email"
                      type="email"
                      required
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-edit-user-role" className="block text-sm font-medium mb-1">Role</label>
                    <select
                      id="sa-edit-user-role"
                      value={editForm.role}
                      onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="student">Student</option>
                      <option value="teacher">Teacher</option>
                      <option value="superadmin">Super Admin</option>
                    </select>
                  </div>

                  {editForm.role === "student" && (
                    <div>
                      <label htmlFor="sa-edit-user-student-id" className="block text-sm font-medium mb-1">Student ID</label>
                      <input
                        id="sa-edit-user-student-id"
                        type="text"
                        value={editForm.student_id}
                        onChange={(e) => setEditForm({ ...editForm, student_id: e.target.value })}
                        className="w-full border rounded px-3 py-2"
                      />
                    </div>
                  )}

                  {editForm.role === "student" && (
                    <div>
                      <label htmlFor="sa-edit-user-teacher" className="block text-sm font-medium mb-1">Assigned Teacher</label>
                      <select
                        id="sa-edit-user-teacher"
                        value={editForm.teacher_id}
                        onChange={(e) => {
                          const newTeacherId = e.target.value;
                          const updates = { teacher_id: newTeacherId };
                          if (newTeacherId && !editForm.school_id) {
                            const t = teachers.find((tch) => tch.id === newTeacherId);
                            if (t?.school_id) {
                              updates.school_id = t.school_id;
                            }
                          }
                          setEditForm({ ...editForm, ...updates });
                        }}
                        className="w-full border rounded px-3 py-2"
                      >
                        <option value="">— Unlinked (No Teacher) —</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name || t.email} {t.teacher_code ? `(${formatTeacherCode(t.teacher_code)})` : ""} {t.school_id ? `[${getSchoolName(t.school_id)}]` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label htmlFor="sa-edit-user-school" className="block text-sm font-medium mb-1">School</label>
                    <select
                      id="sa-edit-user-school"
                      value={editForm.school_id}
                      onChange={(e) => setEditForm({ ...editForm, school_id: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="">— No School —</option>
                      {schools.map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-4">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editForm.verified}
                        onChange={(e) => setEditForm({ ...editForm, verified: e.target.checked })}
                        className="w-4 h-4"
                      />
                      <span className="text-sm">Verified</span>
                    </label>

                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editForm.approved}
                        onChange={(e) => setEditForm({ ...editForm, approved: e.target.checked })}
                        className="w-4 h-4"
                      />
                      <span className="text-sm">Approved</span>
                    </label>
                  </div>

                  <div className="flex gap-2 mt-6">
                    <button
                      type="submit"
                      className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700"
                    >
                      Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEditModal(false)}
                      className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Password Reset Modal */}
          {showPasswordModal && selectedUser && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg p-8 max-w-md w-full">
                <h2 className="text-2xl font-bold mb-4">Reset Password</h2>
                <p className="text-gray-600 mb-6">
                  User: <strong>{selectedUser.email}</strong>
                </p>
                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div className="bg-yellow-50 border border-yellow-200 rounded p-4 mb-4">
                    <p className="text-sm text-yellow-800">
                      <strong>Note:</strong> Direct password changes require Supabase Admin API.
                      The recommended method is to send a password reset email via Supabase Dashboard.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="sa-pw-new" className="block text-sm font-medium mb-1">New Password</label>
                    <input
                      id="sa-pw-new"
                      type="password"
                      minLength={6}
                      value={passwordForm.newPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                      disabled
                    />
                  </div>

                  <div>
                    <label htmlFor="sa-pw-confirm" className="block text-sm font-medium mb-1">Confirm Password</label>
                    <input
                      id="sa-pw-confirm"
                      type="password"
                      minLength={6}
                      value={passwordForm.confirmPassword}
                      onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                      className="w-full border rounded px-3 py-2"
                      disabled
                    />
                  </div>

                  <div className="flex gap-2 mt-6">
                    <button
                      type="button"
                      onClick={() => setShowPasswordModal(false)}
                      className="w-full bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
                    >
                      Close
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          </>
          )}

          {/* Custom Modals */}
          <BulkEditModal
            isOpen={showBulkEditModal}
            onClose={() => setShowBulkEditModal(false)}
            selectedUsers={users.filter((u) => selectedUserIds.has(u.id))}
            schools={schools}
            teachers={teachers}
            onSuccess={() => {
              clearSelection();
              fetchUsers();
            }}
            setAlertModal={setAlertModal}
          />

          <AlertModal
            isOpen={alertModal.isOpen}
            title={alertModal.title}
            message={alertModal.message}
            type={alertModal.type}
            onClose={() => setAlertModal({ ...alertModal, isOpen: false })}
          />

          <ConfirmModal
            isOpen={confirmModal.isOpen}
            title={confirmModal.title}
            message={confirmModal.message}
            onConfirm={confirmModal.onConfirm}
            onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })}
            confirmStyle="danger"
          />
        </div>
      </div>
    </div>
  );
}
