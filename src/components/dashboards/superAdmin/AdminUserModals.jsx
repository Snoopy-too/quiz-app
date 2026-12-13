import { useState } from "react";
import AlertModal from "../../common/AlertModal";
import ConfirmModal from "../../common/ConfirmModal";
import BulkEditModal from "../BulkEditModal";
import { formatTeacherCode } from "../../../utils/teacherCode";

const INITIAL_CREATE_FORM = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
  role: "student",
  student_id: "",
  school_id: "",
};

function CreateSchoolFormModal({ onClose, onSubmit }) {
  const [name, setName] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(name);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-6">Create New School</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="sa-create-school-name" className="block text-sm font-medium mb-1">
              School Name
            </label>
            <input
              id="sa-create-school-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border rounded px-3 py-2"
              placeholder="e.g. Lincoln High School"
            />
          </div>
          <div className="flex gap-2 mt-6">
            <button
              type="submit"
              className="flex-1 bg-blue-700 text-white py-2 rounded hover:bg-blue-800"
            >
              Create School
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditSchoolFormModal({ school, onClose, onSubmit }) {
  const [name, setName] = useState(school.name || "");

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(school.id, name);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-6">Edit School</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="sa-edit-school-name" className="block text-sm font-medium mb-1">
              School Name
            </label>
            <input
              id="sa-edit-school-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border rounded px-3 py-2"
            />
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
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateUserFormModal({ schools, onClose, onSubmit }) {
  const [form, setForm] = useState(INITIAL_CREATE_FORM);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-6">Create New User</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="sa-create-user-name" className="block text-sm font-medium mb-1">
              Name
            </label>
            <input
              id="sa-create-user-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="sa-create-user-email" className="block text-sm font-medium mb-1">
              Email
            </label>
            <input
              id="sa-create-user-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="sa-create-user-password" className="block text-sm font-medium mb-1">
              Password
            </label>
            <input
              id="sa-create-user-password"
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            />
          </div>

          <div>
            <label
              htmlFor="sa-create-user-confirm-password"
              className="block text-sm font-medium mb-1"
            >
              Confirm Password
            </label>
            <input
              id="sa-create-user-confirm-password"
              type="password"
              required
              minLength={6}
              value={form.confirmPassword}
              onChange={(e) => setForm((prev) => ({ ...prev, confirmPassword: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="sa-create-user-role" className="block text-sm font-medium mb-1">
              Role
            </label>
            <select
              id="sa-create-user-role"
              value={form.role}
              onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            >
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="superadmin">Super Admin</option>
            </select>
          </div>

          {form.role === "student" && (
            <div>
              <label
                htmlFor="sa-create-user-student-id"
                className="block text-sm font-medium mb-1"
              >
                Student ID (Optional)
              </label>
              <input
                id="sa-create-user-student-id"
                type="text"
                value={form.student_id}
                onChange={(e) => setForm((prev) => ({ ...prev, student_id: e.target.value }))}
                className="w-full border rounded px-3 py-2"
              />
            </div>
          )}

          <div>
            <label htmlFor="sa-create-user-school" className="block text-sm font-medium mb-1">
              School
            </label>
            <select
              id="sa-create-user-school"
              value={form.school_id}
              onChange={(e) => setForm((prev) => ({ ...prev, school_id: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            >
              <option value="">— Select a School —</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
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
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditUserFormModal({ user, schools, teachers, schoolNameById, onClose, onSubmit }) {
  const [form, setForm] = useState(() => ({
    name: user.name || "",
    email: user.email || "",
    role: user.role || "",
    student_id: user.student_id || "",
    approved: user.approved || false,
    verified: user.verified || false,
    school_id: user.school_id || "",
    teacher_id: user.teacher_id || "",
  }));

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(user.id, form);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-6">Edit User: {user.email}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="sa-edit-user-name" className="block text-sm font-medium mb-1">
              Name
            </label>
            <input
              id="sa-edit-user-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="sa-edit-user-email" className="block text-sm font-medium mb-1">
              Email
            </label>
            <input
              id="sa-edit-user-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="sa-edit-user-role" className="block text-sm font-medium mb-1">
              Role
            </label>
            <select
              id="sa-edit-user-role"
              value={form.role}
              onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            >
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="superadmin">Super Admin</option>
            </select>
          </div>

          {form.role === "student" && (
            <div>
              <label htmlFor="sa-edit-user-student-id" className="block text-sm font-medium mb-1">
                Student ID
              </label>
              <input
                id="sa-edit-user-student-id"
                type="text"
                value={form.student_id}
                onChange={(e) => setForm((prev) => ({ ...prev, student_id: e.target.value }))}
                className="w-full border rounded px-3 py-2"
              />
            </div>
          )}

          {form.role === "student" && (
            <div>
              <label htmlFor="sa-edit-user-teacher" className="block text-sm font-medium mb-1">
                Assigned Teacher
              </label>
              <select
                id="sa-edit-user-teacher"
                value={form.teacher_id}
                onChange={(e) => {
                  const newTeacherId = e.target.value;
                  setForm((prev) => {
                    const updates = { teacher_id: newTeacherId };
                    if (newTeacherId && !prev.school_id) {
                      const t = teachers.find((tch) => tch.id === newTeacherId);
                      if (t?.school_id) {
                        updates.school_id = t.school_id;
                      }
                    }
                    return { ...prev, ...updates };
                  });
                }}
                className="w-full border rounded px-3 py-2"
              >
                <option value="">— Unlinked (No Teacher) —</option>
                {teachers.map((t) => {
                  const schoolLabel = t.school_id
                    ? schoolNameById.get(t.school_id) || "—"
                    : null;
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name || t.email}{" "}
                      {t.teacher_code ? `(${formatTeacherCode(t.teacher_code)})` : ""}{" "}
                      {schoolLabel ? `[${schoolLabel}]` : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="sa-edit-user-school" className="block text-sm font-medium mb-1">
              School
            </label>
            <select
              id="sa-edit-user-school"
              value={form.school_id}
              onChange={(e) => setForm((prev) => ({ ...prev, school_id: e.target.value }))}
              className="w-full border rounded px-3 py-2"
            >
              <option value="">— No School —</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-4">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.verified}
                onChange={(e) => setForm((prev) => ({ ...prev, verified: e.target.checked }))}
                className="w-4 h-4"
              />
              <span className="text-sm">Verified</span>
            </label>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.approved}
                onChange={(e) => setForm((prev) => ({ ...prev, approved: e.target.checked }))}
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
              onClick={onClose}
              className="flex-1 bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PasswordResetFormModal({ user, onClose, onSubmit }) {
  const [form, setForm] = useState({ newPassword: "", confirmPassword: "" });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit(form);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-8 max-w-md w-full">
        <h2 className="text-2xl font-bold mb-4">Reset Password</h2>
        <p className="text-gray-600 mb-6">
          User: <strong>{user.email}</strong>
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded p-4 mb-4">
            <p className="text-sm text-yellow-800">
              <strong>Note:</strong> Direct password changes require Supabase Admin API. The
              recommended method is to send a password reset email via Supabase Dashboard.
            </p>
          </div>

          <div>
            <label htmlFor="sa-pw-new" className="block text-sm font-medium mb-1">
              New Password
            </label>
            <input
              id="sa-pw-new"
              type="password"
              minLength={6}
              value={form.newPassword}
              onChange={(e) => setForm((prev) => ({ ...prev, newPassword: e.target.value }))}
              className="w-full border rounded px-3 py-2"
              disabled
            />
          </div>

          <div>
            <label htmlFor="sa-pw-confirm" className="block text-sm font-medium mb-1">
              Confirm Password
            </label>
            <input
              id="sa-pw-confirm"
              type="password"
              minLength={6}
              value={form.confirmPassword}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
              }
              className="w-full border rounded px-3 py-2"
              disabled
            />
          </div>

          <div className="flex gap-2 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="w-full bg-gray-300 text-gray-700 py-2 rounded hover:bg-gray-400"
            >
              Close
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminUserModals({
  schools,
  teachers,
  schoolNameById,
  selectedUsers,
  selectedUser,
  selectedSchool,
  showCreateModal,
  onCloseCreateModal,
  onCreateUser,
  showEditModal,
  onCloseEditModal,
  onEditUser,
  showPasswordModal,
  onClosePasswordModal,
  onChangePassword,
  showCreateSchoolModal,
  onCloseCreateSchoolModal,
  onCreateSchool,
  showEditSchoolModal,
  onCloseEditSchoolModal,
  onEditSchool,
  showBulkEditModal,
  onCloseBulkEditModal,
  onBulkEditSuccess,
  alertModal,
  setAlertModal,
  confirmModal,
  setConfirmModal,
}) {
  return (
    <>
      {showCreateSchoolModal && (
        <CreateSchoolFormModal onClose={onCloseCreateSchoolModal} onSubmit={onCreateSchool} />
      )}

      {showEditSchoolModal && selectedSchool && (
        <EditSchoolFormModal
          key={selectedSchool.id}
          school={selectedSchool}
          onClose={onCloseEditSchoolModal}
          onSubmit={onEditSchool}
        />
      )}

      {showCreateModal && (
        <CreateUserFormModal
          schools={schools}
          onClose={onCloseCreateModal}
          onSubmit={onCreateUser}
        />
      )}

      {showEditModal && selectedUser && (
        <EditUserFormModal
          key={selectedUser.id}
          user={selectedUser}
          schools={schools}
          teachers={teachers}
          schoolNameById={schoolNameById}
          onClose={onCloseEditModal}
          onSubmit={onEditUser}
        />
      )}

      {showPasswordModal && selectedUser && (
        <PasswordResetFormModal
          key={selectedUser.id}
          user={selectedUser}
          onClose={onClosePasswordModal}
          onSubmit={onChangePassword}
        />
      )}

      <BulkEditModal
        isOpen={showBulkEditModal}
        onClose={onCloseBulkEditModal}
        selectedUsers={selectedUsers}
        schools={schools}
        teachers={teachers}
        onSuccess={onBulkEditSuccess}
        setAlertModal={setAlertModal}
      />

      <AlertModal
        isOpen={alertModal.isOpen}
        title={alertModal.title}
        message={alertModal.message}
        type={alertModal.type}
        onClose={() => setAlertModal((prev) => ({ ...prev, isOpen: false }))}
      />

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        confirmStyle="danger"
      />
    </>
  );
}
