export interface StudentFilterRecord {
  id: string;
  name?: string | null;
  email?: string | null;
  student_id?: string | null;
  role?: string | null;
  teacher_id?: string | null;
  school_id?: string | null;
  approved?: boolean | null;
  verified?: boolean | null;
  created_at?: string | null;
}

export type StudentFilterStatus =
  | "my_students"
  | "approved"
  | "pending"
  | "unverified"
  | "unlinked";

export const VALID_STUDENT_FILTERS = new Set<string>([
  "my_students",
  "approved",
  "pending",
  "unverified",
  "unlinked",
]);

export interface FilterAndSortStudentsOptions {
  activeTab?: string;
  teacherId?: string | null;
  schoolId?: string | null;
  searchQuery?: string;
  statusFilter?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  quizCounts?: Readonly<Record<string, number>>;
}

export interface SplitPendingStudentsResult<T extends StudentFilterRecord> {
  myStudents: T[];
  unlinkedStudents: T[];
  pendingStudents: T[];
}

export interface StudentExportRows {
  headers: string[];
  rows: (string | number)[][];
}

/**
 * Splits loaded student records into teacher-linked students, unlinked
 * same-school students, and pending-approval students for the active teacher.
 */
export function splitPendingStudents<T extends StudentFilterRecord>(
  students: readonly T[],
  teacherId: string | null | undefined,
  schoolId?: string | null,
): SplitPendingStudentsResult<T> {
  const myStudents: T[] = [];
  const unlinkedStudents: T[] = [];
  const pendingStudents: T[] = [];

  for (const student of students) {
    if (teacherId && student.teacher_id === teacherId) {
      myStudents.push(student);
      if (!student.approved) {
        pendingStudents.push(student);
      }
    } else if (
      student.teacher_id === null &&
      (schoolId === undefined ? true : Boolean(schoolId) && student.school_id === schoolId)
    ) {
      unlinkedStudents.push(student);
    }
  }

  return { myStudents, unlinkedStudents, pendingStudents };
}

/**
 * Filters and sorts student rows purely for the active tab, search query,
 * approval/verification status filter, and sort column/order.
 */
export function filterAndSortStudents<T extends StudentFilterRecord>(
  students: readonly T[],
  options: FilterAndSortStudentsOptions = {},
): T[] {
  const {
    activeTab = "my_students",
    teacherId = null,
    schoolId = null,
    searchQuery = "",
    statusFilter,
    sortBy = "name",
    sortOrder = "asc",
    quizCounts = {},
  } = options;

  const effectiveFilter = statusFilter ?? activeTab;
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = (student: T): boolean => {
    if (!normalizedQuery) return true;
    return (
      Boolean(student.name?.toLowerCase().includes(normalizedQuery)) ||
      Boolean(student.email?.toLowerCase().includes(normalizedQuery)) ||
      Boolean(student.student_id?.toLowerCase().includes(normalizedQuery))
    );
  };

  const filtered = students.filter((student) => {
    if (activeTab === "unlinked" || effectiveFilter === "unlinked") {
      if (student.teacher_id !== null) return false;
      if (schoolId && student.school_id !== schoolId) return false;
      return matchesSearch(student);
    }

    if (!teacherId || student.teacher_id !== teacherId) {
      return false;
    }

    if (!matchesSearch(student)) {
      return false;
    }

    switch (effectiveFilter) {
      case "approved":
        return Boolean(student.approved && student.verified);
      case "pending":
        return !student.approved;
      case "unverified":
        return !student.verified;
      case "my_students":
      default:
        return true;
    }
  });

  return filtered.sort((a, b) => {
    let valueA: string | number;
    let valueB: string | number;

    switch (sortBy) {
      case "name":
        valueA = (a.name || "").toLowerCase();
        valueB = (b.name || "").toLowerCase();
        break;
      case "studentId":
        valueA = (a.student_id || "").toLowerCase();
        valueB = (b.student_id || "").toLowerCase();
        break;
      case "joined":
        valueA = a.created_at ? new Date(a.created_at).getTime() : 0;
        valueB = b.created_at ? new Date(b.created_at).getTime() : 0;
        break;
      case "quizzesTaken":
        valueA = quizCounts[a.id] || 0;
        valueB = quizCounts[b.id] || 0;
        break;
      default:
        return 0;
    }

    if (valueA < valueB) return sortOrder === "asc" ? -1 : 1;
    if (valueA > valueB) return sortOrder === "asc" ? 1 : -1;
    return 0;
  });
}

/**
 * Formats student records and participation counts into headers and cell rows
 * ready for `downloadCsvFile` / `serializeCsv` (which neutralizes CWE-1236).
 */
export function buildStudentExportRows(
  students: readonly StudentFilterRecord[],
  studentStats: Readonly<Record<string, number>> = {},
): StudentExportRows {
  const headers = [
    "Name",
    "Email",
    "Student ID",
    "Status",
    "Email Verified",
    "Quizzes Taken",
    "Joined",
  ];

  const rows = students.map((student) => [
    student.name || "",
    student.email || "",
    student.student_id || "",
    student.approved ? "Approved" : "Pending",
    student.verified ? "Yes" : "No",
    studentStats[student.id] ?? 0,
    student.created_at || "",
  ]);

  return { headers, rows };
}
