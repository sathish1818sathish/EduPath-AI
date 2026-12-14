import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Database,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { downloadStudentAcademicPdf } from '../lib/pdfReport';
import { seedAdminDemoDirectory } from '../lib/demoData';
import type {
  AttendanceRecord,
  CourseRecord,
  DepartmentRecord,
  StudentRecord,
  SubjectRecord,
} from '../types/edupath';

const PAGE_SIZE = 6;

export function StudentManagementPage() {
  const { isAdmin, authReady, studentRecord, userProfile } = useAuth();
  const { toast, confirm } = useToast();

  const [tab, setTab] = useState<'students' | 'catalog' | 'attendance'>('students');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Filters & Pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'name' | 'cgpa' | 'attendance'>('name');
  const [page, setPage] = useState(1);

  // Add/Edit Student Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState({
    studentCode: '',
    name: '',
    email: '',
    phone: '',
    department: 'Computer Science & Engineering',
    course: 'B.Tech Computer Science',
    semester: 6,
    academicYear: '2025-26',
    attendance: 88,
    cgpa: 82,
    skills: 'Python, SQL',
    careerInterests: 'Software Developer',
  });

  // Catalog Forms
  const [newDept, setNewDept] = useState({ name: '', code: '', head: '', totalSeats: 120 });
  const [newCourse, setNewCourse] = useState({ name: '', code: '', departmentName: 'Computer Science & Engineering', durationSemesters: 8 });
  const [newSubject, setNewSubject] = useState({ name: '', code: '', semester: 5, credits: 4, maxMarks: 100 });

  // Attendance Form
  const [attForm, setAttForm] = useState({
    studentId: '',
    subjectName: 'Data Structures & Algorithms',
    date: new Date().toISOString().slice(0, 10),
    status: 'present' as 'present' | 'absent' | 'late',
    semester: 6,
  });

  // Profile Drawer
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      if (isAdmin) {
        const [stuS, depS, couS, subS, attS] = await Promise.all([
          getDocs(query(collection(db, 'students'), limit(100))),
          getDocs(query(collection(db, 'departments'), limit(50))),
          getDocs(query(collection(db, 'courses'), limit(50))),
          getDocs(query(collection(db, 'subjects'), limit(80))),
          getDocs(query(collection(db, 'attendance'), limit(100))),
        ]);
        const stuList = stuS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }));
        setStudents(stuList);
        setDepartments(depS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DepartmentRecord, 'id'>) })));
        setCourses(couS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseRecord, 'id'>) })));
        setSubjects(subS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubjectRecord, 'id'>) })));
        setAttendanceLogs(attS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) })));
        if (stuList.length > 0 && !attForm.studentId) {
          setAttForm((prev) => ({ ...prev, studentId: stuList[0].id }));
        }
      } else if (userProfile?.uid) {
        const [attS, depS, couS] = await Promise.all([
          getDocs(query(collection(db, 'attendance'), where('uid', '==', userProfile.uid), limit(50))),
          getDocs(query(collection(db, 'departments'), limit(30))),
          getDocs(query(collection(db, 'courses'), limit(30))),
        ]);
        setAttendanceLogs(attS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) })));
        setDepartments(depS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DepartmentRecord, 'id'>) })));
        setCourses(couS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseRecord, 'id'>) })));
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    void loadData();
  }, [authReady, isAdmin, userProfile?.uid]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students
      .filter((s) => {
        const matchesSearch =
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q);
        const matchesDept = deptFilter === 'all' || s.department === deptFilter;
        return matchesSearch && matchesDept;
      })
      .sort((a, b) => {
        if (sortBy === 'cgpa') return b.cgpa - a.cgpa;
        if (sortBy === 'attendance') return b.attendance - a.attendance;
        return a.name.localeCompare(b.name);
      });
  }, [students, searchTerm, deptFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAddModal = () => {
    setEditingId(null);
    setFormState({
      studentCode: `EDU-2026-${String(students.length + 1).padStart(3, '0')}`,
      name: '',
      email: '',
      phone: '',
      department: 'Computer Science & Engineering',
      course: 'B.Tech Computer Science',
      semester: 6,
      academicYear: '2025-26',
      attendance: 88,
      cgpa: 82,
      skills: 'Python, SQL',
      careerInterests: 'Software Developer',
    });
    setModalOpen(true);
  };

  const openEditModal = (s: StudentRecord) => {
    setEditingId(s.id);
    setFormState({
      studentCode: s.studentCode,
      name: s.name,
      email: s.email,
      phone: s.phone || '',
      department: s.department,
      course: s.course,
      semester: s.semester,
      academicYear: s.academicYear,
      attendance: s.attendance,
      cgpa: s.cgpa,
      skills: (s.skills || []).join(', '),
      careerInterests: (s.careerInterests || []).join(', '),
    });
    setModalOpen(true);
  };

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      studentCode: formState.studentCode.trim(),
      name: formState.name.trim(),
      email: formState.email.trim(),
      phone: formState.phone.trim(),
      department: formState.department.trim(),
      course: formState.course.trim(),
      semester: Math.round(Number(formState.semester)) || 1,
      academicYear: formState.academicYear.trim(),
      attendance: Number(formState.attendance),
      cgpa: Number(formState.cgpa),
      skills: formState.skills.split(',').map((x) => x.trim()).filter(Boolean),
      careerInterests: formState.careerInterests.split(',').map((x) => x.trim()).filter(Boolean),
      updatedAt: serverTimestamp(),
    };

    try {
      if (editingId) {
        await updateDoc(doc(db, 'students', editingId), payload);
        toast({ title: 'Student updated', description: `${payload.name} record saved.`, type: 'success' });
      } else {
        await addDoc(collection(db, 'students'), {
          ...payload,
          dateOfJoining: new Date().toISOString().slice(0, 10),
          assignmentCompletion: 88,
          studyHoursPerWeek: 18,
          subjectMarks: [
            { subject: 'Core Subject I', code: 'CS301', internalMarks: 25, externalMarks: 55, maxMarks: 100 },
          ],
          isDemo: false,
          createdAt: serverTimestamp(),
        });
        toast({ title: 'Student added', description: `${payload.name} enrolled successfully.`, type: 'success' });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      handleFirestoreError(err, editingId ? OperationType.UPDATE : OperationType.CREATE, 'students');
    }
  };

  const handleDeleteStudent = async (s: StudentRecord) => {
    const ok = await confirm({
      title: 'Delete student record?',
      message: `Are you sure you want to remove ${s.name} (${s.studentCode}) from the institutional directory?`,
      confirmLabel: 'Delete Student',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'students', s.id));
      toast({ title: 'Record removed', description: `${s.name} deleted.`, type: 'info' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `students/${s.id}`);
    }
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    if (!newDept.name || !newDept.code) return;
    try {
      await addDoc(collection(db, 'departments'), {
        name: newDept.name.trim(),
        code: newDept.code.trim().toUpperCase(),
        head: newDept.head.trim(),
        totalSeats: Math.round(Number(newDept.totalSeats)) || 120,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewDept({ name: '', code: '', head: '', totalSeats: 120 });
      toast({ title: 'Department added', type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'departments');
    }
  };

  const handleAddCourse = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCourse.name || !newCourse.code) return;
    try {
      await addDoc(collection(db, 'courses'), {
        name: newCourse.name.trim(),
        code: newCourse.code.trim().toUpperCase(),
        departmentName: newCourse.departmentName,
        durationSemesters: Math.round(Number(newCourse.durationSemesters)) || 8,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewCourse({ name: '', code: '', departmentName: 'Computer Science & Engineering', durationSemesters: 8 });
      toast({ title: 'Course added', type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'courses');
    }
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSubject.name || !newSubject.code) return;
    try {
      await addDoc(collection(db, 'subjects'), {
        name: newSubject.name.trim(),
        code: newSubject.code.trim().toUpperCase(),
        semester: Math.round(Number(newSubject.semester)) || 5,
        credits: Math.round(Number(newSubject.credits)) || 4,
        maxMarks: Math.round(Number(newSubject.maxMarks)) || 100,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewSubject({ name: '', code: '', semester: 5, credits: 4, maxMarks: 100 });
      toast({ title: 'Subject added', type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    }
  };

  const handleLogAttendance = async (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === attForm.studentId);
    if (!stu) {
      toast({ title: 'Select a student', type: 'error' });
      return;
    }
    try {
      await addDoc(collection(db, 'attendance'), {
        studentId: stu.id,
        uid: stu.uid || '',
        studentName: stu.name,
        subjectName: attForm.subjectName,
        date: attForm.date,
        status: attForm.status,
        semester: Math.round(Number(attForm.semester)) || 1,
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Attendance recorded', description: `${stu.name} marked ${attForm.status}.`, type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'attendance');
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await seedAdminDemoDirectory();
      await loadData();
      toast({ title: 'Demo records created', description: '12 students and institutional catalog saved.', type: 'success' });
    } catch (err) {
      toast({ title: 'Seed error', description: err instanceof Error ? err.message : 'Failed', type: 'error' });
    } finally {
      setSeeding(false);
    }
  };

  // --- STUDENT VIEW ---
  if (!isAdmin) {
    return (
      <AppShell
        title="Academic Records & Attendance"
        subtitle="Personal semester marks, attendance logs, and official PDF report exports"
      >
        {!studentRecord ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Loading your personal student academic record...
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {studentRecord.studentCode} · {studentRecord.department} · Semester {studentRecord.semester}
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  {studentRecord.name} — {studentRecord.course}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => downloadStudentAcademicPdf(studentRecord)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                Download Academic Report (PDF)
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 overflow-x-auto">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
                Subject-Wise Examination Marks
              </h3>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2 pr-4 font-medium">Subject</th>
                    <th className="py-2 px-4 font-medium">Code</th>
                    <th className="py-2 px-4 font-medium text-right">Internal</th>
                    <th className="py-2 px-4 font-medium text-right">External</th>
                    <th className="py-2 pl-4 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(studentRecord.subjectMarks || []).map((m, idx) => (
                    <tr key={idx}>
                      <td className="py-3 pr-4 font-medium">{m.subject}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{m.code || '—'}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{m.internalMarks}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{m.externalMarks}</td>
                      <td className="py-3 pl-4 text-right font-mono tabular-nums font-semibold">
                        {m.internalMarks + m.externalMarks}/{m.maxMarks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-3">
                Recent Attendance Logs
              </h3>
              {attendanceLogs.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Overall recorded attendance is <strong className="font-mono">{studentRecord.attendance}%</strong>. Individual daily class logs appear here as faculty record sessions.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {attendanceLogs.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
                      <span>{a.subjectName} · {a.date}</span>
                      <span className="capitalize font-semibold">{a.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </AppShell>
    );
  }

  // --- ADMIN VIEW ---
  return (
    <AppShell
      title="Smart Student Management"
      subtitle="Manage student directory, departments, courses, subjects, attendance, and academic reports"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {[
            { id: 'students', label: `Students (${students.length})` },
            { id: 'catalog', label: 'Departments, Courses & Subjects' },
            { id: 'attendance', label: 'Attendance Register' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'students' | 'catalog' | 'attendance')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {students.length === 0 && !loading && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Seeding...' : 'Seed 12 Demo Students'}
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      {tab === 'students' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by name, ID code, or email..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Departments</option>
              <option>Computer Science & Engineering</option>
              <option>Data Science & AI</option>
              <option>Electronics & Communication</option>
              <option>Mechanical Engineering</option>
              <option>Business & Management Analytics</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'cgpa' | 'attendance')}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="name">Sort by Name</option>
              <option value="cgpa">Sort by Score</option>
              <option value="attendance">Sort by Attendance</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Student</th>
                  <th className="py-2.5 px-4 font-medium">Department / Sem</th>
                  <th className="py-2.5 px-4 font-medium text-right">Attendance</th>
                  <th className="py-2.5 px-4 font-medium text-right">Score</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      {loading ? 'Loading student records...' : 'No student records match your filters.'}
                    </td>
                  </tr>
                ) : (
                  pagedStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          onClick={() => setSelectedStudent(s)}
                          className="text-left hover:text-blue-600"
                        >
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {s.name} {s.isDemo && <span className="text-[11px] font-normal text-slate-400">· Demo</span>}
                          </p>
                          <p className="text-xs text-slate-500 font-mono">{s.studentCode} · {s.email}</p>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <p>{s.department}</p>
                        <p className="text-slate-400">Sem {s.semester} · {s.course}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <span className={s.attendance < 75 ? 'text-rose-600 font-semibold' : ''}>
                          {s.attendance}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {s.cgpa}%
                      </td>
                      <td className="py-3 pl-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => downloadStudentAcademicPdf(s)}
                            title="Download Academic Report"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit Student"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStudent(s)}
                            title="Delete Student"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="pt-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {page} of {totalPages} · {filteredStudents.length} records
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'catalog' && (
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Departments */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Departments ({departments.length})</h3>
            <form onSubmit={handleAddDepartment} className="space-y-2.5">
              <input
                type="text"
                required
                placeholder="Department Name"
                value={newDept.name}
                onChange={(e) => setNewDept((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Code (CSE)"
                  value={newDept.code}
                  onChange={(e) => setNewDept((p) => ({ ...p, code: e.target.value }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="text"
                  placeholder="Head Name"
                  value={newDept.head}
                  onChange={(e) => setNewDept((p) => ({ ...p, head: e.target.value }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <button type="submit" className="w-full py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                Add Department
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {departments.map((d) => (
                <div key={d.id} className="py-2 flex justify-between">
                  <span className="font-medium">{d.name}</span>
                  <span className="font-mono text-slate-500">{d.code}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Courses */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Courses ({courses.length})</h3>
            <form onSubmit={handleAddCourse} className="space-y-2.5">
              <input
                type="text"
                required
                placeholder="Course Title"
                value={newCourse.name}
                onChange={(e) => setNewCourse((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Code (BT-CS)"
                  value={newCourse.code}
                  onChange={(e) => setNewCourse((p) => ({ ...p, code: e.target.value }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  max={16}
                  placeholder="Semesters"
                  value={newCourse.durationSemesters}
                  onChange={(e) => setNewCourse((p) => ({ ...p, durationSemesters: Number(e.target.value) }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <button type="submit" className="w-full py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                Add Course
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {courses.map((c) => (
                <div key={c.id} className="py-2 flex justify-between">
                  <span className="font-medium">{c.name}</span>
                  <span className="font-mono text-slate-500">{c.code}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Subjects */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="font-display text-base font-semibold">Subjects ({subjects.length})</h3>
            <form onSubmit={handleAddSubject} className="space-y-2.5">
              <input
                type="text"
                required
                placeholder="Subject Name"
                value={newSubject.name}
                onChange={(e) => setNewSubject((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Code"
                  value={newSubject.code}
                  onChange={(e) => setNewSubject((p) => ({ ...p, code: e.target.value }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  max={12}
                  placeholder="Sem"
                  value={newSubject.semester}
                  onChange={(e) => setNewSubject((p) => ({ ...p, semester: Number(e.target.value) }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  placeholder="Credits"
                  value={newSubject.credits}
                  onChange={(e) => setNewSubject((p) => ({ ...p, credits: Number(e.target.value) }))}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <button type="submit" className="w-full py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                Add Subject
              </button>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {subjects.map((sub) => (
                <div key={sub.id} className="py-2 flex justify-between">
                  <span className="font-medium">{sub.name}</span>
                  <span className="font-mono text-slate-500">{sub.code} · S{sub.semester}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleLogAttendance}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold">Record Attendance</h3>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Student</label>
              <select
                value={attForm.studentId}
                onChange={(e) => setAttForm((p) => ({ ...p, studentId: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.studentCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subject</label>
              <input
                type="text"
                required
                value={attForm.subjectName}
                onChange={(e) => setAttForm((p) => ({ ...p, subjectName: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={attForm.date}
                  onChange={(e) => setAttForm((p) => ({ ...p, date: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={attForm.status}
                  onChange={(e) =>
                    setAttForm((p) => ({ ...p, status: e.target.value as 'present' | 'absent' | 'late' }))
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late</option>
                </select>
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">
              Save Attendance Entry
            </button>
          </form>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="font-display text-base font-semibold mb-4">Attendance Log History</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {attendanceLogs.length === 0 ? (
                <p className="text-slate-500 text-sm py-6">No attendance entries logged yet.</p>
              ) : (
                attendanceLogs.map((a) => (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{a.studentName}</p>
                      <p className="text-xs text-slate-500">{a.subjectName} · Sem {a.semester}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-xs text-slate-500">{a.date}</p>
                      <p
                        className={`text-xs font-semibold capitalize ${
                          a.status === 'present'
                            ? 'text-emerald-600'
                            : a.status === 'late'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {a.status}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold">
                {editingId ? 'Edit Student Record' : 'Add New Student'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Student ID</label>
                  <input
                    required
                    value={formState.studentCode}
                    onChange={(e) => setFormState((p) => ({ ...p, studentCode: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Full Name</label>
                  <input
                    required
                    value={formState.name}
                    onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={formState.email}
                    onChange={(e) => setFormState((p) => ({ ...p, email: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input
                    value={formState.phone}
                    onChange={(e) => setFormState((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Department</label>
                  <input
                    required
                    value={formState.department}
                    onChange={(e) => setFormState((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Course</label>
                  <input
                    required
                    value={formState.course}
                    onChange={(e) => setFormState((p) => ({ ...p, course: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Semester</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={formState.semester}
                    onChange={(e) => setFormState((p) => ({ ...p, semester: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Attendance %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={formState.attendance}
                    onChange={(e) => setFormState((p) => ({ ...p, attendance: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Score %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={formState.cgpa}
                    onChange={(e) => setFormState((p) => ({ ...p, cgpa: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Skills (comma-separated)</label>
                <input
                  value={formState.skills}
                  onChange={(e) => setFormState((p) => ({ ...p, skills: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">
                  {editingId ? 'Save Changes' : 'Create Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Selected Student Profile Modal */}
      {selectedStudent && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-mono text-blue-600">{selectedStudent.studentCode}</p>
                <h2 className="font-display text-xl font-bold">{selectedStudent.name}</h2>
                <p className="text-xs text-slate-500">{selectedStudent.email}</p>
              </div>
              <button type="button" onClick={() => setSelectedStudent(null)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs border-y border-slate-100 dark:border-slate-800 py-3">
              <div>Department: <strong>{selectedStudent.department}</strong></div>
              <div>Course: <strong>{selectedStudent.course}</strong></div>
              <div>Attendance: <strong className="font-mono">{selectedStudent.attendance}%</strong></div>
              <div>Academic Score: <strong className="font-mono">{selectedStudent.cgpa}%</strong></div>
            </div>
            <div className="text-xs">
              <p className="font-semibold mb-1">Skills</p>
              <p className="text-slate-600 dark:text-slate-300">{(selectedStudent.skills || []).join(' · ') || 'None listed'}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => downloadStudentAcademicPdf(selectedStudent)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                Export PDF Report
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
