import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "../i18n";
import SuperAdminDashboard from "../components/dashboards/SuperAdminDashboard";
import { supabase } from "../supabaseClient";

const mockState = {
  users: [],
  schools: [],
};

vi.mock("../supabaseClient", () => ({
  supabase: {
    from: vi.fn((table) => {
      if (table === "users") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => Promise.resolve({ data: mockState.users, error: null })),
          })),
          delete: vi.fn(() => ({
            eq: vi.fn(() => Promise.resolve({ error: null })),
          })),
        };
      }
      if (table === "schools") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => Promise.resolve({ data: mockState.schools, error: null })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      };
    }),
    rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));

const sampleSchools = [
  { id: "school-1", name: "Alpha Academy", created_at: "2026-01-10T00:00:00Z" },
  { id: "school-2", name: "Beta High", created_at: "2026-01-12T00:00:00Z" },
];

const sampleUsers = [
  {
    id: "admin-1",
    name: "Super Admin",
    email: "admin@school.edu",
    role: "superadmin",
    student_id: null,
    school_id: null,
    teacher_id: null,
    approved: true,
    verified: true,
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "teacher-1",
    name: "Zara Sensei",
    email: "zara@school.edu",
    role: "teacher",
    student_id: null,
    school_id: "school-2",
    teacher_id: null,
    teacher_code: "TCHR01",
    approved: true,
    verified: true,
    created_at: "2026-01-02T00:00:00Z",
  },
  {
    id: "student-1",
    name: "Alice Tanaka",
    email: "alice@school.edu",
    role: "student",
    student_id: "S101",
    school_id: "school-1",
    teacher_id: "teacher-1",
    approved: true,
    verified: true,
    created_at: "2026-01-03T00:00:00Z",
  },
  {
    id: "student-2",
    name: "Bob Sato",
    email: "bob@school.edu",
    role: "student",
    student_id: "S102",
    school_id: null,
    teacher_id: null,
    approved: false,
    verified: true,
    created_at: "2026-01-04T00:00:00Z",
  },
];

describe("SuperAdminDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.schools = [...sampleSchools];
    mockState.users = [...sampleUsers];
  });

  it("loads users and schools and displays accurate summary statistics", async () => {
    render(
      <SuperAdminDashboard
        appState={{ currentUser: { id: "admin-1", role: "superadmin", name: "Super Admin" } }}
        setView={vi.fn()}
        setSelectedTeacherId={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("alice@school.edu")).toBeInTheDocument();
    });

    const table = screen.getByRole("table");
    expect(within(table).getByText("zara@school.edu")).toBeInTheDocument();
    expect(within(table).getByText("bob@school.edu")).toBeInTheDocument();
    expect(within(table).getByText("Alpha Academy")).toBeInTheDocument();
    expect(within(table).getByText("Beta High")).toBeInTheDocument();

    expect(within(screen.getByText("Total Users", { selector: "p" }).parentElement).getByText("4")).toBeInTheDocument();
    expect(within(screen.getByText("Teachers", { selector: "p" }).parentElement).getByText("1")).toBeInTheDocument();
    expect(within(screen.getByText("Students", { selector: "p" }).parentElement).getByText("2")).toBeInTheDocument();
    expect(within(screen.getByText("Admins", { selector: "p" }).parentElement).getByText("1")).toBeInTheDocument();
    expect(within(screen.getByText("Pending", { selector: "p" }).parentElement).getByText("1")).toBeInTheDocument();
  });

  it("filters rendered user rows by search term and role filter", async () => {
    render(
      <SuperAdminDashboard
        appState={{ currentUser: { id: "admin-1", role: "superadmin", name: "Super Admin" } }}
        setView={vi.fn()}
        setSelectedTeacherId={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("alice@school.edu")).toBeInTheDocument();
    });

    const table = screen.getByRole("table");
    const roleSelect = screen.getByDisplayValue("All Roles");
    fireEvent.change(roleSelect, { target: { value: "student" } });

    expect(within(table).getByText("alice@school.edu")).toBeInTheDocument();
    expect(within(table).getByText("bob@school.edu")).toBeInTheDocument();
    expect(within(table).queryByText("zara@school.edu")).not.toBeInTheDocument();
    expect(within(table).queryByText("admin@school.edu")).not.toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText("Search by name or email...");
    fireEvent.change(searchInput, { target: { value: "alice@" } });

    expect(within(table).getByText("alice@school.edu")).toBeInTheDocument();
    expect(within(table).queryByText("bob@school.edu")).not.toBeInTheDocument();
  });

  it("sorts by Name, School, and Teacher headers without crashing on null school_id or teacher_id", async () => {
    render(
      <SuperAdminDashboard
        appState={{ currentUser: { id: "admin-1", role: "superadmin", name: "Super Admin" } }}
        setView={vi.fn()}
        setSelectedTeacherId={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Alice Tanaka")).toBeInTheDocument();
    });

    const getBodyRowNames = () => {
      const table = screen.getByRole("table");
      const rows = within(table).getAllByRole("row").slice(1);
      return rows.map((row) => within(row).getAllByRole("cell")[1].textContent);
    };

    // Sort by Name ascending: Alice Tanaka, Bob Sato, Super Admin, Zara Sensei
    fireEvent.click(screen.getByText("Name"));
    expect(getBodyRowNames()).toEqual([
      "Alice Tanaka",
      "Bob Sato",
      "Super Admin",
      "Zara Sensei",
    ]);

    // Toggle Name descending
    fireEvent.click(screen.getByText("Name"));
    expect(getBodyRowNames()).toEqual([
      "Zara Sensei",
      "Super Admin",
      "Bob Sato",
      "Alice Tanaka",
    ]);

    // Sort by School ascending (with null school_id values resolved to "—")
    const headerRow = within(screen.getByRole("table")).getAllByRole("row")[0];
    fireEvent.click(within(headerRow).getByText("School"));
    const afterSchoolSort = getBodyRowNames();
    expect(afterSchoolSort).toHaveLength(4);
    expect(afterSchoolSort.slice(0, 2)).toEqual(["Alice Tanaka", "Zara Sensei"]);

    // Sort by Teacher ascending (with null teacher_id values resolved to "—")
    fireEvent.click(within(headerRow).getByText("Teacher"));
    const afterTeacherSort = getBodyRowNames();
    expect(afterTeacherSort).toHaveLength(4);
    expect(afterTeacherSort[0]).toBe("Alice Tanaka");
  });

  it("opens delete confirmation modal, calls delete_user_account_admin RPC, and displays schools tab", async () => {
    render(
      <SuperAdminDashboard
        appState={{ currentUser: { id: "admin-1", role: "superadmin", name: "Super Admin" } }}
        setView={vi.fn()}
        setSelectedTeacherId={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Bob Sato")).toBeInTheDocument();
    });

    // Rows start sorted by created_at desc -> Bob Sato is first row
    const deleteButtons = screen.getAllByTitle("Delete User");
    fireEvent.click(deleteButtons[0]);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Delete User")).toBeInTheDocument();
    expect(within(dialog).getByText(/bob@school\.edu/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith("delete_user_account_admin", {
        p_target_user_id: "student-2",
      });
    });

    await waitFor(() => {
      expect(screen.getByText("User account deleted completely.")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    // Switch to Schools tab and verify schools table renders
    fireEvent.click(screen.getByRole("button", { name: /Schools/i }));
    expect(screen.getByText("Manage Schools")).toBeInTheDocument();
    expect(screen.getByText("Alpha Academy")).toBeInTheDocument();
    expect(screen.getByText("Beta High")).toBeInTheDocument();
  });
});
