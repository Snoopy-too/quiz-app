import { useEffect, useRef } from "react";
import {
  UserPlus,
  Edit2,
  Trash2,
  Key,
  Users,
  UserCheck,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  BarChart3,
} from "lucide-react";
import { formatTeacherCode } from "../../../utils/teacherCode";

const SORTABLE_COLUMNS = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "role", label: "Role" },
  { key: "student_id", label: "Student ID" },
  { key: "school_id", label: "School" },
  { key: "teacher_id", label: "Teacher" },
  { key: "status", label: "Status" },
  { key: "created_at", label: "Created" },
];

function SortIcon({ column, sortColumn, sortDirection }) {
  if (sortColumn !== column) {
    return <ArrowUpDown size={14} className="text-gray-400" />;
  }
  return sortDirection === "asc" ? (
    <ArrowUp size={14} className="text-blue-600" />
  ) : (
    <ArrowDown size={14} className="text-blue-600" />
  );
}

export default function AdminUsersTable({
  users,
  sortedUsers,
  filteredUsersCount,
  schools,
  loading,
  error,
  searchTerm,
  onSearchChange,
  filterRole,
  onFilterRoleChange,
  filterSchool,
  onFilterSchoolChange,
  sortColumn,
  sortDirection,
  onSort,
  selectedUserIds,
  onToggleSelectUser,
  onToggleSelectAll,
  onSelectAllFiltered,
  onClearSelection,
  schoolNameById,
  userNameById,
  onOpenCreateModal,
  onOpenBulkEditModal,
  onOpenEditModal,
  onApproveUser,
  onOpenPasswordModal,
  onDeleteUser,
  onViewTeacherReports,
}) {
  const selectAllRef = useRef(null);

  const allSelected =
    sortedUsers.length > 0 && sortedUsers.every((u) => selectedUserIds.has(u.id));
  const someSelected = sortedUsers.some((u) => selectedUserIds.has(u.id));

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  const selectedStudentCount = users.filter(
    (u) => selectedUserIds.has(u.id) && u.role === "student",
  ).length;
  const selectedStaffCount = users.filter(
    (u) => selectedUserIds.has(u.id) && u.role !== "student",
  ).length;

  return (
    <>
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
                onChange={(e) => onSearchChange(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border rounded-lg focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <select
              value={filterRole}
              onChange={(e) => onFilterRoleChange(e.target.value)}
              className="border rounded-lg px-4 py-2 focus:ring-2 focus:ring-cyan-500"
            >
              <option value="all">All Roles</option>
              <option value="student">Students</option>
              <option value="teacher">Teachers</option>
              <option value="superadmin">Admins</option>
            </select>

            <select
              value={filterSchool}
              onChange={(e) => onFilterSchoolChange(e.target.value)}
              className="border rounded-lg px-4 py-2 focus:ring-2 focus:ring-cyan-500"
            >
              <option value="all">All Schools</option>
              <option value="none">No School Assigned</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3">
            {selectedUserIds.size > 0 && (
              <button
                type="button"
                onClick={onOpenBulkEditModal}
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 flex items-center gap-2 shadow-sm font-medium transition"
              >
                <Users size={18} />
                Bulk Edit ({selectedUserIds.size})
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreateModal}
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
                {selectedStudentCount} students, {selectedStaffCount} staff/admins
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSelectAllFiltered}
              className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-white border border-indigo-300 rounded hover:bg-indigo-100 transition"
            >
              Select All Filtered ({sortedUsers.length})
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-100 transition"
            >
              Clear Selection
            </button>
            <button
              type="button"
              onClick={onOpenBulkEditModal}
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
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Select all users"
                      className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                      checked={allSelected}
                      onChange={onToggleSelectAll}
                    />
                  </th>
                  {SORTABLE_COLUMNS.map((col) => (
                    <th key={col.key} className="p-0 text-left">
                      <button
                        type="button"
                        onClick={() => onSort(col.key)}
                        className="w-full p-4 text-left text-sm font-semibold text-gray-700 hover:bg-gray-200 transition select-none flex items-center gap-2"
                      >
                        {col.label}{" "}
                        <SortIcon
                          column={col.key}
                          sortColumn={sortColumn}
                          sortDirection={sortDirection}
                        />
                      </button>
                    </th>
                  ))}
                  <th className="p-4 text-left text-sm font-semibold text-gray-700">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {sortedUsers.map((user) => {
                  const schoolName = user.school_id ? schoolNameById.get(user.school_id) || "—" : "—";
                  const teacherName = user.teacher_id
                    ? userNameById.get(user.teacher_id) || "—"
                    : "—";

                  return (
                    <tr
                      key={user.id}
                      className={`hover:bg-gray-50 transition ${
                        selectedUserIds.has(user.id) ? "bg-indigo-50/60" : ""
                      }`}
                    >
                      <td className="p-4 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select ${user.name || user.email}`}
                          className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                          checked={selectedUserIds.has(user.id)}
                          onChange={() => onToggleSelectUser(user.id)}
                        />
                      </td>
                      <td className="p-4">{user.name || "N/A"}</td>
                      <td className="p-4">{user.email}</td>
                      <td className="p-4">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-semibold ${
                            user.role === "teacher"
                              ? "bg-blue-100 text-blue-800"
                              : user.role === "student"
                                ? "bg-green-100 text-green-800"
                                : "bg-orange-100 text-orange-800"
                          }`}
                        >
                          {user.role}
                        </span>
                      </td>
                      <td className="p-4">{user.student_id || "N/A"}</td>
                      <td className="p-4">
                        <span className="text-sm">{schoolName}</span>
                      </td>
                      <td className="p-4">
                        {user.role === "student" ? (
                          user.teacher_id ? (
                            <span className="text-sm font-medium text-gray-900">{teacherName}</span>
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
                            <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded">
                              Verified
                            </span>
                          ) : (
                            <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs rounded">
                              Unverified
                            </span>
                          )}
                          {user.approved ? (
                            <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded">
                              Approved
                            </span>
                          ) : (
                            <span className="px-2 py-1 bg-red-100 text-red-800 text-xs rounded">
                              Pending
                            </span>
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
                              type="button"
                              onClick={() => onViewTeacherReports(user.id)}
                              className="p-2 text-green-600 hover:bg-green-50 rounded"
                              title="View Teacher Reports"
                            >
                              <BarChart3 size={18} />
                            </button>
                          )}
                          {!user.approved && (
                            <button
                              type="button"
                              onClick={() => onApproveUser(user.id)}
                              className="p-2 text-green-600 hover:bg-green-50 rounded"
                              title="Approve User"
                            >
                              <UserCheck size={18} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenEditModal(user)}
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded"
                            title="Edit User"
                          >
                            <Edit2 size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPasswordModal(user)}
                            className="p-2 text-blue-700 hover:bg-blue-50 rounded"
                            title="Reset Password"
                          >
                            <Key size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteUser(user.id, user.email)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded"
                            title="Delete User"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {filteredUsersCount === 0 && (
              <div className="text-center py-8 text-gray-500">
                No users found matching your search criteria.
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
