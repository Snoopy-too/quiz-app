// src/components/dashboards/SuperAdminDashboard.jsx

import { useCallback, useEffect, useMemo, useState } from "react";
import { Users, School } from "lucide-react";
import {
  approveUserAccount,
  createSchool,
  createUserViaAdminSignup,
  deleteSchool,
  deleteUserAccountAdmin,
  fetchAllSchools,
  fetchAllUsers,
  sortAdminUsers,
  updateSchool,
  updateUserRecord,
} from "../../infrastructure/adminRepository";
import AdminStatsBar from "./superAdmin/AdminStatsBar";
import AdminUsersTable from "./superAdmin/AdminUsersTable";
import AdminSchoolsTab from "./superAdmin/AdminSchoolsTab";
import AdminUserModals from "./superAdmin/AdminUserModals";

export default function SuperAdminDashboard({ setView, appState: _appState, setSelectedTeacherId }) {
  const [users, setUsers] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("users");

  // Filters, sorting, and bulk selection
  const [searchTerm, setSearchTerm] = useState("");
  const [filterRole, setFilterRole] = useState("all");
  const [filterSchool, setFilterSchool] = useState("all");
  const [sortColumn, setSortColumn] = useState("created_at");
  const [sortDirection, setSortDirection] = useState("desc");
  const [selectedUserIds, setSelectedUserIds] = useState(() => new Set());

  // Modal state
  const [modalState, setModalState] = useState({ type: null, user: null, school: null });
  const [alertModal, setAlertModal] = useState({ isOpen: false, title: "", message: "", type: "info" });
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: "", message: "", onConfirm: null });

  const closeModal = () => setModalState({ type: null, user: null, school: null });
  const showAlert = (title, message, type = "info") => setAlertModal({ isOpen: true, title, message, type });

  const refreshSchools = useCallback(async () => {
    try {
      setSchools(await fetchAllSchools());
    } catch (err) {
      console.error("Error fetching schools:", err);
    }
  }, []);

  const refreshUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setUsers(await fetchAllUsers());
    } catch (err) {
      console.error("Error fetching users:", err);
      setError("Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialData() {
      const [usersResult, schoolsResult] = await Promise.allSettled([fetchAllUsers(), fetchAllSchools()]);
      if (cancelled) return;
      if (usersResult.status === "fulfilled") {
        setUsers(usersResult.value);
        setError("");
      } else {
        console.error("Error fetching users:", usersResult.reason);
        setError("Failed to load users");
      }
      if (schoolsResult.status === "fulfilled") setSchools(schoolsResult.value);
      else console.error("Error fetching schools:", schoolsResult.reason);
      setLoading(false);
    }
    loadInitialData();
    return () => {
      cancelled = true;
    };
  }, []);

  // Derived O(1) lookup maps, stats, filtered & sorted users
  const teachers = useMemo(() => users.filter((u) => u.role === "teacher"), [users]);

  const schoolNameById = useMemo(() => {
    const map = new Map();
    for (const s of schools) map.set(s.id, s.name);
    return map;
  }, [schools]);

  const userNameById = useMemo(() => {
    const map = new Map();
    for (const u of users) map.set(u.id, u.name);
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
    return { total: users.length, teachers: teachersCount, students: studentsCount, admins: adminsCount, pending: pendingCount };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const searchLower = searchTerm.toLowerCase();
    return users.filter((user) => {
      const matchesSearch = !searchLower || user.name?.toLowerCase().includes(searchLower) || user.email?.toLowerCase().includes(searchLower);
      const matchesRole = filterRole === "all" || user.role === filterRole;
      const matchesSchool = filterSchool === "all" || user.school_id === filterSchool || (filterSchool === "none" && !user.school_id);
      return matchesSearch && matchesRole && matchesSchool;
    });
  }, [users, searchTerm, filterRole, filterSchool]);

  const sortedUsers = useMemo(
    () => sortAdminUsers(filteredUsers, sortColumn, sortDirection, userNameById, schoolNameById),
    [filteredUsers, sortColumn, sortDirection, userNameById, schoolNameById],
  );

  const selectedUsers = useMemo(() => users.filter((u) => selectedUserIds.has(u.id)), [users, selectedUserIds]);

  const runAction = async (action, successMessage, errorPrefix, { reloadUsers = true, reloadSchools = false, close = true } = {}) => {
    try {
      const result = await action();
      const message = typeof successMessage === "function" ? successMessage(result) : successMessage;
      showAlert("Success", message, "success");
      if (close) closeModal();
      if (reloadSchools) refreshSchools();
      if (reloadUsers) refreshUsers();
    } catch (err) {
      showAlert("Error", `${errorPrefix}: ${err.message}`, "error");
    }
  };

  const handleSort = (column) => {
    if (sortColumn === column) setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const toggleSelectUser = (userId) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (sortedUsers.length === 0) return;
    const allSelected = sortedUsers.every((u) => selectedUserIds.has(u.id));
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (allSelected) sortedUsers.forEach((u) => next.delete(u.id));
      else sortedUsers.forEach((u) => next.add(u.id));
      return next;
    });
  };

  const handleCreateSchool = (name) => {
    const schoolName = name.trim();
    if (!schoolName) return;
    return runAction(() => createSchool({ name: schoolName }), "School created successfully!", "Error creating school", { reloadUsers: false, reloadSchools: true });
  };

  const handleEditSchool = (schoolId, name) => {
    const schoolName = name.trim();
    if (!schoolName || !schoolId) return;
    return runAction(() => updateSchool(schoolId, { name: schoolName }), "School updated successfully!", "Error updating school", { reloadSchools: true });
  };

  const handleDeleteSchool = (school) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete School",
      message: `Are you sure you want to delete the school "${school.name}"?\n\nAll users assigned to this school will have their school assignment cleared.`,
      onConfirm: () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        return runAction(() => deleteSchool(school.id), "School deleted successfully.", "Error deleting school", { reloadSchools: true, close: false });
      },
    });
  };

  const handleCreateUser = (form) => {
    if (form.password !== form.confirmPassword) {
      showAlert("Password Mismatch", "Passwords do not match", "error");
      return;
    }
    return runAction(() => createUserViaAdminSignup(form), "User created successfully!", "Error creating user");
  };

  const handleEditUser = (userId, form) =>
    runAction(() => updateUserRecord(userId, form), "User updated successfully!", "Error updating user");

  const handleApproveUser = (userId) =>
    runAction(() => approveUserAccount(userId, true), "User approved successfully!", "Error approving user", { close: false });

  const handleDeleteUser = (userId, userEmail) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete User",
      message: `Are you sure you want to delete user: ${userEmail}?\n\nThis will delete:\n- User account\n- All their quizzes and questions\n- All quiz sessions\n- All participation records\n\nThis action cannot be undone!`,
      onConfirm: () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        return runAction(
          () => deleteUserAccountAdmin(userId),
          ({ purgedAuthAccount }) =>
            purgedAuthAccount
              ? "User account deleted completely."
              : "User deleted from database. Note: Auth account still exists.",
          "Error deleting user",
          { close: false },
        );
      },
    });
  };

  const handleChangePassword = (passwordForm) => {
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showAlert("Password Mismatch", "Passwords do not match", "error");
      return;
    }
    showAlert("Password Reset Info", "Password reset requires Supabase Admin API or email reset link.\n\nTo reset password:\n1. Go to Supabase Dashboard\n2. Authentication > Users\n3. Click user\n4. Send password reset email", "info");
    closeModal();
  };

  return (
    <div className="min-h-screen bg-canvas">
      <div className="w-full">
        <nav className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-blue-700">Super Admin Dashboard</h1>
            <div className="flex gap-2">
              <button type="button" onClick={() => setActiveTab("users")} className={`px-4 py-2 rounded-lg text-sm font-medium transition ${activeTab === "users" ? "bg-blue-700 text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"}`}>
                <Users size={16} className="inline mr-1" /> Users
              </button>
              <button type="button" onClick={() => setActiveTab("schools")} className={`px-4 py-2 rounded-lg text-sm font-medium transition ${activeTab === "schools" ? "bg-blue-700 text-white" : "bg-gray-200 text-gray-700 hover:bg-gray-300"}`}>
                <School size={16} className="inline mr-1" /> Schools
              </button>
            </div>
          </div>
        </nav>

        <div className="container mx-auto p-6">
          {activeTab === "schools" && (
            <AdminSchoolsTab
              schools={schools}
              schoolCountsById={schoolCountsById}
              onOpenCreateSchoolModal={() => setModalState({ type: "createSchool", user: null, school: null })}
              onOpenEditSchoolModal={(school) => setModalState({ type: "editSchool", user: null, school })}
              onDeleteSchool={handleDeleteSchool}
            />
          )}

          {activeTab === "users" && (
            <>
              <AdminStatsBar stats={stats} />
              <AdminUsersTable
                users={users}
                sortedUsers={sortedUsers}
                filteredUsersCount={filteredUsers.length}
                schools={schools}
                loading={loading}
                error={error}
                searchTerm={searchTerm}
                onSearchChange={setSearchTerm}
                filterRole={filterRole}
                onFilterRoleChange={setFilterRole}
                filterSchool={filterSchool}
                onFilterSchoolChange={setFilterSchool}
                sortColumn={sortColumn}
                sortDirection={sortDirection}
                onSort={handleSort}
                selectedUserIds={selectedUserIds}
                onToggleSelectUser={toggleSelectUser}
                onToggleSelectAll={toggleSelectAll}
                onSelectAllFiltered={() => setSelectedUserIds(new Set(sortedUsers.map((u) => u.id)))}
                onClearSelection={() => setSelectedUserIds(new Set())}
                schoolNameById={schoolNameById}
                userNameById={userNameById}
                onOpenCreateModal={() => setModalState({ type: "createUser", user: null, school: null })}
                onOpenBulkEditModal={() => setModalState({ type: "bulkEdit", user: null, school: null })}
                onOpenEditModal={(user) => setModalState({ type: "editUser", user, school: null })}
                onApproveUser={handleApproveUser}
                onOpenPasswordModal={(user) => setModalState({ type: "password", user, school: null })}
                onDeleteUser={handleDeleteUser}
                onViewTeacherReports={(teacherId) => {
                  setSelectedTeacherId(teacherId);
                  setView("reports");
                }}
              />
            </>
          )}

          <AdminUserModals
            schools={schools}
            teachers={teachers}
            schoolNameById={schoolNameById}
            selectedUsers={selectedUsers}
            selectedUser={modalState.user}
            selectedSchool={modalState.school}
            showCreateModal={modalState.type === "createUser"}
            onCloseCreateModal={closeModal}
            onCreateUser={handleCreateUser}
            showEditModal={modalState.type === "editUser"}
            onCloseEditModal={closeModal}
            onEditUser={handleEditUser}
            showPasswordModal={modalState.type === "password"}
            onClosePasswordModal={closeModal}
            onChangePassword={handleChangePassword}
            showCreateSchoolModal={modalState.type === "createSchool"}
            onCloseCreateSchoolModal={closeModal}
            onCreateSchool={handleCreateSchool}
            showEditSchoolModal={modalState.type === "editSchool"}
            onCloseEditSchoolModal={closeModal}
            onEditSchool={handleEditSchool}
            showBulkEditModal={modalState.type === "bulkEdit"}
            onCloseBulkEditModal={closeModal}
            onBulkEditSuccess={() => {
              setSelectedUserIds(new Set());
              refreshUsers();
            }}
            alertModal={alertModal}
            setAlertModal={setAlertModal}
            confirmModal={confirmModal}
            setConfirmModal={setConfirmModal}
          />
        </div>
      </div>
    </div>
  );
}
