import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  getLinkableStudentIds,
  getSelectableStudentIds,
  getSelectionState,
  getUnlinkableStudentIds,
  pruneSelectedIds,
  toggleSelectAllVisible as toggleSelectAllVisibleDomain,
  toggleStudentRangeSelection,
  toggleStudentSelection,
} from "../domain/studentSelection";
import {
  VALID_STUDENT_FILTERS,
  buildStudentExportRows,
  filterAndSortStudents,
  splitPendingStudents,
} from "../domain/studentFilters";
import {
  approveStudentAccount,
  createStudentAccountViaSignup,
  deleteStudentAccountRpc,
  fetchStudentCountForTeacher,
  fetchStudentParticipationStats,
  fetchStudentPerformanceDetails,
  fetchStudentsForTeacher,
  isPermissionDeniedError,
  linkSingleStudent,
  linkStudentsBatch,
  rejectStudentAccount,
  subscribeToTeacherStudents,
  unlinkSingleStudent,
  unlinkStudentsBatch,
  updateStudentAccountRpc,
} from "../infrastructure/studentRepository";
import { downloadCsvFile } from "../utils/csv";

const INITIAL_CREATE_FORM = {
  name: "",
  email: "",
  studentId: "",
  password: "",
  confirmPassword: "",
};

function readInitialStudentFilter() {
  try {
    const param = new URLSearchParams(window.location.search).get("filter");
    if (param && VALID_STUDENT_FILTERS.has(param)) {
      return param;
    }
  } catch {
    // Ignore URL parsing errors in non-browser contexts
  }
  return "my_students";
}

export default function useManageStudents(appState) {
  const { t } = useTranslation();
  const teacherId = appState.currentUser?.id ?? null;
  const schoolId = appState.currentUser?.school_id ?? null;

  const [students, setStudents] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatusState] = useState(readInitialStudentFilter);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [alertModal, setAlertModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    type: "info",
  });
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    confirmText: "",
    confirmStyle: "danger",
    onConfirm: null,
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState(() => new Set());
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const lastSelectedIdRef = useRef(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newStudentForm, setNewStudentForm] = useState(INITIAL_CREATE_FORM);
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [createStudentError, setCreateStudentError] = useState("");
  const [createStudentSuccess, setCreateStudentSuccess] = useState(null);
  const [sortColumn, setSortColumn] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", studentId: "", password: "" });
  const [updatingStudent, setUpdatingStudent] = useState(false);
  const [highlightedIds, setHighlightedIds] = useState(() => new Set());
  const [quizCounts, setQuizCounts] = useState({});
  const knownStudentIdsRef = useRef(new Set());
  const realtimeStatusRef = useRef(null);

  const showAlert = useCallback((title, message, type = "info") => {
    setAlertModal(() => ({ isOpen: true, title, message, type }));
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const openConfirm = useCallback(
    ({ title, message, confirmText = "", confirmStyle = "danger", onConfirm }) => {
      setConfirmModal(() => ({
        isOpen: true,
        title,
        message,
        confirmText,
        confirmStyle,
        onConfirm,
      }));
    },
    [],
  );

  const highlightNewStudents = useCallback((newIds) => {
    if (newIds.length === 0) return;
    // Delay slightly to let React commit the new row to the DOM first
    setTimeout(() => {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        newIds.forEach((id) => next.add(id));
        return next;
      });
      setTimeout(() => {
        setHighlightedIds((prev) => {
          const next = new Set(prev);
          newIds.forEach((id) => next.delete(id));
          return next;
        });
      }, 3500);
    }, 100);
  }, []);

  const loadStudents = useCallback(async () => {
    if (!teacherId) return null;
    const studentsData = await fetchStudentsForTeacher(teacherId, schoolId);
    const counts = await fetchStudentParticipationStats(studentsData.map((s) => s.id));
    return { studentsData, counts };
  }, [teacherId, schoolId]);

  const applyLoadedStudents = useCallback((result) => {
    if (!result) return;
    setStudents(result.studentsData);
    knownStudentIdsRef.current = new Set(result.studentsData.map((s) => s.id));
    setQuizCounts(result.counts);
  }, []);

  const fetchStudents = useCallback(async () => {
    if (!teacherId) {
      setLoading(false);
      return;
    }

    try {
      const result = await loadStudents();
      applyLoadedStudents(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [teacherId, loadStudents, applyLoadedStudents]);

  useEffect(() => {
    if (!teacherId) return;
    let active = true;

    loadStudents()
      .then((result) => {
        if (active) applyLoadedStudents(result);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [teacherId, loadStudents, applyLoadedStudents]);

  const setFilterStatus = (nextStatus) => {
    setFilterStatusState(nextStatus);
    setSelectedStudentIds(new Set());
    lastSelectedIdRef.current = null;
    if (nextStatus === "unlinked" && teacherId) {
      fetchStudents();
    }
  };

  // Realtime subscription + visibility-gated fallback poll
  useEffect(() => {
    if (!teacherId) return;

    realtimeStatusRef.current = null;

    const unsubscribeRealtime = subscribeToTeacherStudents(teacherId, {
      onInsert: (newStudent) => {
        setStudents((prev) =>
          prev.some((s) => s.id === newStudent.id) ? prev : [newStudent, ...prev],
        );
        knownStudentIdsRef.current.add(newStudent.id);
        highlightNewStudents([newStudent.id]);
      },
      onUpdate: (updated) => {
        setStudents((prev) =>
          prev.some((s) => s.id === updated.id)
            ? prev.map((s) => (s.id === updated.id ? updated : s))
            : [updated, ...prev],
        );
        if (!knownStudentIdsRef.current.has(updated.id)) {
          knownStudentIdsRef.current.add(updated.id);
          highlightNewStudents([updated.id]);
        }
      },
      onStatusChange: (status) => {
        realtimeStatusRef.current = status;
        if (status === "SUBSCRIBED") {
          console.log("[ManageStudents] Realtime subscription active");
        }
      },
    });

    const runFallbackPoll = async () => {
      if (realtimeStatusRef.current === "SUBSCRIBED") return;
      if (typeof document !== "undefined" && document.hidden) return;

      try {
        const count = await fetchStudentCountForTeacher(teacherId, schoolId);
        if (count === null || count === knownStudentIdsRef.current.size) return;

        const data = await fetchStudentsForTeacher(teacherId, schoolId);
        const newIds = data
          .filter((s) => !knownStudentIdsRef.current.has(s.id))
          .map((s) => s.id);

        setStudents(data);
        knownStudentIdsRef.current = new Set(data.map((s) => s.id));
        highlightNewStudents(newIds);
      } catch {
        // Silent — poll failures are non-critical
      }
    };

    const pollTimer = setInterval(runFallbackPoll, 10000);
    const handleVisibilityChange = () => {
      if (!document.hidden && realtimeStatusRef.current !== "SUBSCRIBED") {
        runFallbackPoll();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      realtimeStatusRef.current = null;
      unsubscribeRealtime();
      clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [teacherId, schoolId, highlightNewStudents]);

  const removeFromSelection = (studentId) => {
    setSelectedStudentIds((prev) => {
      if (!prev.has(studentId)) return prev;
      const next = new Set(prev);
      next.delete(studentId);
      return next;
    });
  };

  const runSingleLinkAction = ({ student, title, message, confirmText, confirmStyle, action, successMessage }) => {
    openConfirm({
      title,
      message,
      confirmText,
      confirmStyle,
      onConfirm: async () => {
        try {
          await action();
          removeFromSelection(student.id);
          closeConfirm();
          showAlert(t("manageStudents.successTitle"), successMessage, "success");
          await fetchStudents();
        } catch (err) {
          closeConfirm();
          showAlert(t("manageStudents.errorTitle"), err.message, "error");
        }
      },
    });
  };

  const runBulkLinkAction = ({ ids, title, message, confirmText, confirmStyle, execute, formatSuccess, errorPrefix }) => {
    if (ids.length === 0) return;
    openConfirm({
      title,
      message,
      confirmText,
      confirmStyle,
      onConfirm: async () => {
        setIsBulkProcessing(true);
        try {
          const processedCount = await execute();
          setSelectedStudentIds(new Set());
          lastSelectedIdRef.current = null;
          closeConfirm();
          showAlert(t("manageStudents.successTitle"), formatSuccess(processedCount), "success");
        } catch (err) {
          closeConfirm();
          showAlert(
            t("manageStudents.errorTitle"),
            isPermissionDeniedError(err) ? t("manageStudents.permissionDenied") : errorPrefix + (err?.message || ""),
            "error",
          );
        } finally {
          setIsBulkProcessing(false);
          await fetchStudents();
        }
      },
    });
  };

  const handleLink = (student) => {
    if (!teacherId) return;
    runSingleLinkAction({
      student,
      title: t("manageStudents.confirmLinkTitle"),
      message: t("manageStudents.confirmLinkMessage", { name: student.name }),
      confirmText: t("manageStudents.actionLink"),
      confirmStyle: "primary",
      action: () => linkSingleStudent(student.id, teacherId),
      successMessage: t("manageStudents.linkStudentSuccess"),
    });
  };

  const handleBulkLink = () => {
    if (!teacherId) return;
    const validIds = new Set(getLinkableStudentIds(students, schoolId));
    const idsToLink = Array.from(selectedStudentIds).filter((id) => validIds.has(id));
    runBulkLinkAction({
      ids: idsToLink,
      title: t("manageStudents.confirmBulkLinkTitle"),
      message:
        idsToLink.length === 1
          ? t("manageStudents.confirmBulkLinkMessageOne")
          : t("manageStudents.confirmBulkLinkMessage", { count: idsToLink.length }),
      confirmText: t("manageStudents.actionLink"),
      confirmStyle: "primary",
      execute: async () => (await linkStudentsBatch({ teacherId, schoolId, studentIds: idsToLink })).linkedCount,
      formatSuccess: (count) =>
        count === 1 ? t("manageStudents.bulkLinkSuccessOne") : t("manageStudents.bulkLinkSuccess", { count }),
      errorPrefix: t("manageStudents.errorBulkLinkingStudents"),
    });
  };

  const handleUnlink = async (student) => {
    runSingleLinkAction({
      student,
      title: t("manageStudents.confirmUnlinkTitle"),
      message: t("manageStudents.confirmUnlinkMessage", { name: student.name }),
      confirmText: t("manageStudents.actionUnlink"),
      confirmStyle: "danger",
      action: () => unlinkSingleStudent(student.id),
      successMessage: t("manageStudents.unlinkStudentSuccess"),
    });
  };

  const handleBulkUnlink = () => {
    if (!teacherId) return;
    const validIds = new Set(getUnlinkableStudentIds(students, teacherId));
    const idsToUnlink = Array.from(selectedStudentIds).filter((id) => validIds.has(id));
    runBulkLinkAction({
      ids: idsToUnlink,
      title: t("manageStudents.confirmBulkUnlinkTitle"),
      message:
        idsToUnlink.length === 1
          ? t("manageStudents.confirmBulkUnlinkMessageOne")
          : t("manageStudents.confirmBulkUnlinkMessage", { count: idsToUnlink.length }),
      confirmText: t("manageStudents.actionUnlink"),
      confirmStyle: "danger",
      execute: async () => (await unlinkStudentsBatch({ teacherId, studentIds: idsToUnlink })).unlinkedCount,
      formatSuccess: (count) =>
        count === 1 ? t("manageStudents.bulkUnlinkSuccessOne") : t("manageStudents.bulkUnlinkSuccess", { count }),
      errorPrefix: t("manageStudents.errorBulkUnlinkingStudents"),
    });
  };

  const handleApprove = async (studentId) => {
    try {
      await approveStudentAccount(studentId);
      showAlert(t("manageStudents.successTitle"), t("manageStudents.studentApprovedSuccess"), "success");
      await fetchStudents();
    } catch (err) {
      console.error("handleApprove error:", err);
      const message = isPermissionDeniedError(err)
        ? t("manageStudents.permissionDenied")
        : err.message || t("manageStudents.errorApprovingStudent");
      showAlert(t("manageStudents.errorTitle"), message, "error");
    }
  };

  const handleReject = async (studentId) => {
    openConfirm({
      title: t("manageStudents.rejectStudentTitle"),
      message: t("manageStudents.rejectStudentMessage"),
      onConfirm: async () => {
        try {
          await rejectStudentAccount(studentId);
          closeConfirm();
          await fetchStudents();
        } catch (err) {
          closeConfirm();
          const detail = isPermissionDeniedError(err)
            ? t("manageStudents.permissionDenied")
            : err.message;
          showAlert(
            t("manageStudents.errorTitle"),
            t("manageStudents.errorRejectingStudent") + detail,
            "error",
          );
        }
      },
    });
  };

  const handleDelete = async (studentId) => {
    openConfirm({
      title: t("manageStudents.deleteStudentTitle"),
      message: t("manageStudents.deleteStudentMessage"),
      onConfirm: async () => {
        try {
          await deleteStudentAccountRpc(studentId);
          closeConfirm();
          await fetchStudents();
          setShowDetails(false);
        } catch (err) {
          closeConfirm();
          showAlert(
            t("manageStudents.errorTitle"),
            t("manageStudents.errorDeletingStudent") + err.message,
            "error",
          );
        }
      },
    });
  };

  const resetCreateStudentState = () => {
    setNewStudentForm(INITIAL_CREATE_FORM);
    setCreateStudentError("");
    setCreateStudentSuccess(null);
  };

  const closeCreateStudentModal = () => {
    setShowCreateModal(false);
    resetCreateStudentState();
  };

  const handleCreateStudent = async (event) => {
    event.preventDefault();
    setCreateStudentError("");
    setCreateStudentSuccess(null);

    const name = newStudentForm.name.trim();
    const email = newStudentForm.email.trim().toLowerCase();
    const studentId = newStudentForm.studentId.trim();
    const { password, confirmPassword } = newStudentForm;

    if (!name) {
      setCreateStudentError(t("manageStudents.createStudentNameRequired"));
      return;
    }
    if (!email) {
      setCreateStudentError(t("manageStudents.createStudentEmailRequired"));
      return;
    }
    if (!password || password.length < 6) {
      setCreateStudentError(t("manageStudents.createStudentPasswordLength"));
      return;
    }
    if (password !== confirmPassword) {
      setCreateStudentError(t("manageStudents.createStudentPasswordMismatch"));
      return;
    }
    if (!teacherId) return;

    setCreatingStudent(true);
    try {
      await createStudentAccountViaSignup({
        name,
        email,
        studentId,
        password,
        teacherId,
        schoolId,
      });

      setCreateStudentSuccess({ name, email, password });
      await fetchStudents();
    } catch (err) {
      console.error("Error creating student:", err);
      const message =
        err?.code === "EMAIL_EXISTS"
          ? t("manageStudents.createStudentEmailExists")
          : err?.code === "NO_USER_CREATED"
            ? t("manageStudents.createStudentNoUser")
            : err.message || t("manageStudents.createStudentGenericError");
      setCreateStudentError(message);
    } finally {
      setCreatingStudent(false);
    }
  };

  const fetchStudentPerformance = useCallback(
    (studentId) => fetchStudentPerformanceDetails(studentId),
    [],
  );

  const viewStudentDetails = async (student) => {
    setSelectedStudent(student);
    setShowDetails(true);
    setIsEditing(false);
    const performance = await fetchStudentPerformance(student.id);
    setSelectedStudent((prev) =>
      prev && prev.id === student.id ? { ...prev, performance } : prev,
    );
  };

  const handleUpdateStudent = async (event) => {
    event.preventDefault();
    if (!selectedStudent) return;
    setUpdatingStudent(true);

    try {
      await updateStudentAccountRpc({
        targetUserId: selectedStudent.id,
        name: editForm.name,
        studentId: editForm.studentId,
        password: editForm.password || null,
      });

      showAlert(t("manageStudents.successTitle"), t("manageStudents.updateStudentSuccess"), "success");
      setIsEditing(false);
      await fetchStudents();

      setSelectedStudent((prev) =>
        prev
          ? { ...prev, name: editForm.name, student_id: editForm.studentId }
          : prev,
      );
    } catch (err) {
      showAlert(
        t("manageStudents.errorTitle"),
        t("manageStudents.errorUpdatingStudent") + err.message,
        "error",
      );
    } finally {
      setUpdatingStudent(false);
    }
  };

  const handleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const { myStudents, unlinkedStudents, pendingStudents } = useMemo(
    () => splitPendingStudents(students, teacherId, schoolId),
    [students, teacherId, schoolId],
  );

  const filteredStudents = useMemo(
    () =>
      filterAndSortStudents(students, {
        activeTab: filterStatus,
        statusFilter: filterStatus,
        teacherId,
        schoolId,
        searchQuery: searchTerm,
        sortBy: sortColumn,
        sortOrder: sortDirection,
        quizCounts,
      }),
    [students, filterStatus, teacherId, schoolId, searchTerm, sortColumn, sortDirection, quizCounts],
  );

  const validSelectableIds = new Set(
    getSelectableStudentIds(students, filterStatus, teacherId, schoolId),
  );
  const effectiveSelectedStudentIds = pruneSelectedIds(selectedStudentIds, validSelectableIds);
  const visibleSelectableIds = getSelectableStudentIds(
    filteredStudents,
    filterStatus,
    teacherId,
    schoolId,
  );
  const selectionState = getSelectionState(effectiveSelectedStudentIds, visibleSelectableIds);

  const toggleSelectStudent = (studentId, options = {}) => {
    const anchorId = lastSelectedIdRef.current;
    lastSelectedIdRef.current = studentId;
    setSelectedStudentIds((prev) => {
      const pruned = pruneSelectedIds(prev, validSelectableIds);
      return options.shiftKey
        ? toggleStudentRangeSelection(pruned, visibleSelectableIds, anchorId, studentId)
        : toggleStudentSelection(pruned, studentId);
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedStudentIds((prev) =>
      toggleSelectAllVisibleDomain(pruneSelectedIds(prev, validSelectableIds), visibleSelectableIds),
    );
    lastSelectedIdRef.current = null;
  };

  const clearStudentSelection = () => {
    setSelectedStudentIds(new Set());
    lastSelectedIdRef.current = null;
  };

  const exportStudentsCsv = useCallback(
    (filename = "students.csv") => {
      const { headers, rows } = buildStudentExportRows(filteredStudents, quizCounts);
      downloadCsvFile(filename, headers, rows);
    },
    [filteredStudents, quizCounts],
  );

  return {
    students, myStudents, unlinkedStudents, pendingStudents, quizCounts, searchTerm, setSearchTerm,
    filterStatus, setFilterStatus, loading, error,
    selectedStudent, setSelectedStudent, showDetails, setShowDetails,
    alertModal, setAlertModal, confirmModal, setConfirmModal,
    showCreateModal, setShowCreateModal,
    newStudentForm, setNewStudentForm,
    creatingStudent, createStudentError, createStudentSuccess,
    sortColumn, sortDirection, isEditing, setIsEditing,
    editForm, setEditForm, updatingStudent, highlightedIds,
    filteredStudents,
    selectedStudentIds: effectiveSelectedStudentIds, selectionState, isBulkProcessing,
    toggleSelectStudent, toggleSelectAllVisible, clearStudentSelection,
    fetchStudents, handleLink, handleBulkLink, handleUnlink, handleBulkUnlink, handleApprove, handleReject,
    handleDelete, resetCreateStudentState, closeCreateStudentModal,
    handleCreateStudent, fetchStudentPerformance, viewStudentDetails,
    handleUpdateStudent, handleSort, exportStudentsCsv,
  };
}
