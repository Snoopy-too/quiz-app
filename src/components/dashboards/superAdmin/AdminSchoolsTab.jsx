import { Edit2, Trash2, Plus } from "lucide-react";

export default function AdminSchoolsTab({
  schools,
  schoolCountsById,
  onOpenCreateSchoolModal,
  onOpenEditSchoolModal,
  onDeleteSchool,
}) {
  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-gray-800">Manage Schools</h2>
        <button
          type="button"
          onClick={onOpenCreateSchoolModal}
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
              <tr>
                <td colSpan="5" className="p-8 text-center text-gray-500">
                  No schools yet. Create one to get started.
                </td>
              </tr>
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
                    <td className="p-4 text-sm text-gray-600">
                      {new Date(school.created_at).toLocaleDateString()}
                    </td>
                    <td className="p-4">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenEditSchoolModal(school)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded"
                          title="Edit School"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSchool(school)}
                          className="p-2 text-red-600 hover:bg-red-50 rounded"
                          title="Delete School"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
