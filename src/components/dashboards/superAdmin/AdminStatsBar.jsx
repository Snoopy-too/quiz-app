import { Users, UserCheck, UserX } from "lucide-react";

const STAT_CARDS = [
  { key: "total", label: "Total Users", textClass: "text-blue-700", Icon: Users },
  { key: "teachers", label: "Teachers", textClass: "text-blue-600", Icon: UserCheck },
  { key: "students", label: "Students", textClass: "text-green-600", Icon: Users },
  { key: "admins", label: "Admins", textClass: "text-orange-600", Icon: UserCheck },
  { key: "pending", label: "Pending", textClass: "text-red-600", Icon: UserX },
];

export default function AdminStatsBar({ stats }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
      {STAT_CARDS.map(({ key, label, textClass, Icon }) => (
        <div key={key} className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-600 text-sm">{label}</p>
              <p className={`text-3xl font-bold ${textClass}`}>{stats[key]}</p>
            </div>
            <Icon className={textClass} size={40} />
          </div>
        </div>
      ))}
    </div>
  );
}
