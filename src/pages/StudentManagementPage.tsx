import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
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
import { downloadStudentAcademicPdf, exportStudentsCsv } from '../lib/pdfReport';
import { seedAdminDemoDirectory } from '../lib/demoData';
import type {
  AcademicRecord,
  AttendanceRecord,
  CourseRecord,
  DepartmentRecord,
  StudentRecord,
  SubjectMark,
  SubjectRecord,
} from '../types/edupath';

const PAGE_SIZE = 6;

export function StudentManagementPage() {
  const { isAdmin, authReady, studentRecord, userProfile } = useAuth();
  const { toast, confirm } = useToast();

  const [tab, setTab] = useState<'students' | 'marks' | 'catalog' | 'attendance'>('students');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceRecord[]>([]);
  const [academicRecords, setAcademicRecords] = useState<AcademicRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  // Filters & Pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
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
    assignmentCompletion: 90,
    studyHoursPerWeek: 18,
    skills: 'Python, SQL',
    careerInterests: 'Software Developer',
  });

  // Catalog Forms
  const [newDept, setNewDept] = useState({ name: '', code: '', head: '', totalSeats: 120 });
  const [newCourse, setNewCourse] = useState({
    name: '',
    code: '',
    departmentName: 'Computer Science & Engineering',
    durationSemesters: 8,
  });
  const [newSubject, setNewSubject] = useState({
    name: '',
    code: '',
    courseName: 'B.Tech Computer Science',
    semester: 5,
    credits: 4,
    maxMarks: 100,
  });

  // Marks & Academic Records Editor
  const [marksStudentId, setMarksStudentId] = useState('');
  const [marksSemester, setMarksSemester] = useState(6);
  const [marksYear, setMarksYear] = useState('2025-26');
  const [marksRows, setMarksRows] = useState<SubjectMark[]>([
    { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 26, externalMarks: 58, maxMarks: 100 },
  ]);
  const [savingMarks, setSavingMarks] = useState(false);

  // Attendance Form
  const [attForm, setAttForm] = useState({
    studentId: '',
    subjectName: 'Data Structures & Algorithms',
    date: new Date().toISOString().slice(0, 10),
    status: 'present' as 'present' | 'absent' | 'late',
    semester: 6,
  });
  const [attFilterStudent, setAttFilterStudent] = useState('all');

  // Profile Drawer
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      if (isAdmin) {
        const [stuS, depS, couS, subS, attS, acadS] = await Promise.all([
          getDocs(query(collection(db, 'students'), limit(100))),
          getDocs(query(collection(db, 'departments'), limit(50))),
          getDocs(query(collection(db, 'courses'), limit(50))),
          getDocs(query(collection(db, 'subjects'), limit(80))),
          getDocs(query(collection(db, 'attendance'), limit(100))),
          getDocs(query(collection(db, 'academic_records'), limit(100))),
        ]);
        const stuList = stuS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentRecord, 'id'>) }));
        setStudents(stuList);
        setDepartments(depS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DepartmentRecord, 'id'>) })));
        setCourses(couS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseRecord, 'id'>) })));
        setSubjects(subS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubjectRecord, 'id'>) })));
        setAttendanceLogs(attS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) })));
        setAcademicRecords(acadS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicRecord, 'id'>) })));

        if (stuList.length > 0) {
          setAttForm((prev) => (prev.studentId ? prev : { ...prev, studentId: stuList[0].id }));
          if (!marksStudentId) {
            const first = stuList[0];
            setMarksStudentId(first.id);
            setMarksSemester(first.semester);
            setMarksYear(first.academicYear || '2025-26');
            setMarksRows(
              first.subjectMarks?.length
                ? first.subjectMarks
                : [{ subject: 'Core Subject I', code: 'CS301', internalMarks: 24, externalMarks: 55, maxMarks: 100 }]
            );
          }
        }
      } else if (userProfile?.uid) {
        const [attS, acadS, depS, couS] = await Promise.all([
          getDocs(query(collection(db, 'attendance'), where('uid', '==', userProfile.uid), limit(50))),
          getDocs(query(collection(db, 'academic_records'), where('uid', '==', userProfile.uid), limit(20))),
          getDocs(query(collection(db, 'departments'), limit(30))),
          getDocs(query(collection(db, 'courses'), limit(30))),
        ]);
        setAttendanceLogs(attS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) })));
        setAcademicRecords(acadS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicRecord, 'id'>) })));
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

  const departmentOptions = useMemo(() => {
    const names = new Set<string>([
      'Computer Science & Engineering',
      'Data Science & AI',
      'Electronics & Communication',
      'Mechanical Engineering',
      'Business & Management Analytics',
    ]);
    departments.forEach((d) => names.add(d.name));
    students.forEach((s) => {
      if (s.department) names.add(s.department);
    });
    return Array.from(names);
  }, [departments, students]);

  const academicYearOptions = useMemo(() => {
    const years = new Set<string>(['2025-26', '2024-25', '2026-27']);
    students.forEach((s) => {
      if (s.academicYear) years.add(s.academicYear);
    });
    return Array.from(years).sort().reverse();
  }, [students]);

  const semesterOptions = useMemo(() => {
    const sems = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
    students.forEach((s) => sems.add(s.semester));
    return Array.from(sems).sort((a, b) => a - b);
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students
      .filter((s) => {
        const matchesSearch =
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.course.toLowerCase().includes(q);
        const matchesDept = deptFilter === 'all' || s.department === deptFilter;
        const matchesSem = semesterFilter === 'all' || String(s.semester) === semesterFilter;
        const matchesYear = yearFilter === 'all' || s.academicYear === yearFilter;
        return matchesSearch && matchesDept && matchesSem && matchesYear;
      })
      .sort((a, b) => {
        if (sortBy === 'cgpa') return b.cgpa - a.cgpa;
        if (sortBy === 'attendance') return b.attendance - a.attendance;
        return a.name.localeCompare(b.name);
      });
  }, [students, searchTerm, deptFilter, semesterFilter, yearFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAddModal = () => {
    setEditingId(null);
    setFormState({
      studentCode: `EDU-2026-${String(students.length + 1).padStart(3, '0')}`,
      name: '',
      email: '',
      phone: '',
      department: departmentOptions[0] || 'Computer Science & Engineering',
      course: courses[0]?.name || 'B.Tech Computer Science',
      semester: 6,
      academicYear: '2025-26',
      attendance: 88,
      cgpa: 82,
      assignmentCompletion: 90,
      studyHoursPerWeek: 18,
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
      assignmentCompletion: s.assignmentCompletion ?? 88,
      studyHoursPerWeek: s.studyHoursPerWeek ?? 18,
      skills: (s.skills || []).join(', '),
      careerInterests: (s.careerInterests || []).join(', '),
    });
    setModalOpen(true);
  };

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    const sem = Math.min(12, Math.max(1, Math.round(Number(formState.semester)) || 1));
    const att = Math.min(100, Math.max(0, Number(formState.attendance) || 0));
    const cgpa = Math.min(100, Math.max(0, Number(formState.cgpa) || 0));
    const assign = Math.min(100, Math.max(0, Number(formState.assignmentCompletion) || 0));
    const studyHrs = Math.min(168, Math.max(0, Number(formState.studyHoursPerWeek) || 0));

    const payload = {
      studentCode: formState.studentCode.trim().slice(0, 32),
      name: formState.name.trim().slice(0, 120),
      email: formState.email.trim().slice(0, 200),
      phone: formState.phone.trim().slice(0, 30),
      department: formState.department.trim().slice(0, 100),
      course: formState.course.trim().slice(0, 120),
      semester: sem,
      academicYear: formState.academicYear.trim().slice(0, 32),
      attendance: att,
      cgpa,
      assignmentCompletion: assign,
      studyHoursPerWeek: studyHrs,
      skills: formState.skills.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 40),
      careerInterests: formState.careerInterests.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20),
      updatedAt: serverTimestamp(),
    };

    if (
      payload.studentCode.length < 2 ||
      payload.name.length < 1 ||
      payload.email.length < 3 ||
      payload.department.length < 1 ||
      payload.course.length < 1 ||
      payload.academicYear.length < 2
    ) {
      toast({
        title: 'Incomplete student details',
        description: 'Student code (2+ chars), name, valid email, department, course, and academic year are required.',
        type: 'error',
      });
      return;
    }

    try {
      if (editingId) {
        await updateDoc(doc(db, 'students', editingId), payload);
        toast({ title: 'Student updated', description: `${payload.name} record saved.`, type: 'success' });
      } else {
        await addDoc(collection(db, 'students'), {
          ...payload,
          dateOfJoining: new Date().toISOString().slice(0, 10),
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

  const handleSelectMarksStudent = (id: string) => {
    setMarksStudentId(id);
    const stu = students.find((s) => s.id === id);
    if (stu) {
      setMarksSemester(stu.semester);
      setMarksYear(stu.academicYear || '2025-26');
      setMarksRows(
        stu.subjectMarks?.length
          ? stu.subjectMarks
          : [{ subject: 'Core Subject I', code: 'CS301', internalMarks: 25, externalMarks: 55, maxMarks: 100 }]
      );
    }
  };

  const handleSaveMarksRecord = async (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === marksStudentId);
    if (!stu) {
      toast({ title: 'Select a student first', type: 'error' });
      return;
    }
    const cleanRows = marksRows
      .filter((r) => r.subject.trim())
      .map((r) => ({
        subject: r.subject.trim().slice(0, 100),
        code: (r.code || '').trim().slice(0, 20),
        internalMarks: Math.max(0, Number(r.internalMarks) || 0),
        externalMarks: Math.max(0, Number(r.externalMarks) || 0),
        maxMarks: Math.max(10, Number(r.maxMarks) || 100),
      }))
      .slice(0, 20);

    if (cleanRows.length === 0) {
      toast({ title: 'Add at least one subject row', type: 'error' });
      return;
    }

    const totalPct =
      cleanRows.reduce((acc, r) => acc + ((r.internalMarks + r.externalMarks) / r.maxMarks) * 100, 0) /
      cleanRows.length;
    const sgpa = Math.min(100, Math.max(0, Number(totalPct.toFixed(1))));
    const internalAverage = Math.min(
      100,
      Math.max(0, Number((cleanRows.reduce((acc, r) => acc + r.internalMarks, 0) / cleanRows.length).toFixed(1)))
    );
    const safeSemester = Math.min(16, Math.max(1, Math.round(marksSemester) || 1));
    const safeYear = marksYear.trim().slice(0, 32) || '2025-26';

    setSavingMarks(true);
    try {
      const existingAcad = academicRecords.find(
        (r) => r.studentId === stu.id && r.semester === safeSemester && r.academicYear === safeYear
      );

      if (existingAcad) {
        await updateDoc(doc(db, 'academic_records', existingAcad.id), {
          sgpa,
          internalAverage,
          attendance: Math.min(100, Math.max(0, Number(stu.attendance) || 0)),
          assignmentCompletion: Math.min(100, Math.max(0, Number(stu.assignmentCompletion ?? 88))),
          studyHoursPerWeek: Math.min(168, Math.max(0, Number(stu.studyHoursPerWeek ?? 18))),
          subjects: cleanRows,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'academic_records'), {
          studentId: stu.id,
          uid: stu.uid || '',
          studentName: stu.name.slice(0, 120),
          semester: safeSemester,
          academicYear: safeYear,
          sgpa,
          internalAverage,
          attendance: Math.min(100, Math.max(0, Number(stu.attendance) || 0)),
          assignmentCompletion: Math.min(100, Math.max(0, Number(stu.assignmentCompletion ?? 88))),
          studyHoursPerWeek: Math.min(168, Math.max(0, Number(stu.studyHoursPerWeek ?? 18))),
          subjects: cleanRows,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'students', stu.id), {
        subjectMarks: cleanRows,
        cgpa: sgpa,
        updatedAt: serverTimestamp(),
      });

      toast({
        title: 'Marks & academic record saved',
        description: `${stu.name} Sem ${marksSemester} average: ${sgpa}%`,
        type: 'success',
      });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'academic_records');
    } finally {
      setSavingMarks(false);
    }
  };

  const handleDeleteAcademicRecord = async (rec: AcademicRecord) => {
    const ok = await confirm({
      title: 'Delete academic record?',
      message: `Remove Semester ${rec.semester} (${rec.academicYear}) marks record for ${rec.studentName}?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'academic_records', rec.id));
      toast({ title: 'Academic record deleted', type: 'info' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `academic_records/${rec.id}`);
    }
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    const deptName = newDept.name.trim().slice(0, 120);
    const deptCode = newDept.code.trim().toUpperCase().slice(0, 20);
    if (deptName.length < 2 || deptCode.length < 2) {
      toast({ title: 'Department name and code must be at least 2 characters.', type: 'error' });
      return;
    }
    try {
      await addDoc(collection(db, 'departments'), {
        name: deptName,
        code: deptCode,
        head: newDept.head.trim().slice(0, 120),
        totalSeats: Math.min(10000, Math.max(0, Math.round(Number(newDept.totalSeats)) || 120)),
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

  const handleDeleteDepartment = async (dept: DepartmentRecord) => {
    const ok = await confirm({
      title: 'Delete department?',
      message: `Remove ${dept.name} (${dept.code}) from catalog?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'departments', dept.id));
      toast({ title: 'Department removed', type: 'info' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `departments/${dept.id}`);
    }
  };

  const handleAddCourse = async (e: FormEvent) => {
    e.preventDefault();
    const courseName = newCourse.name.trim().slice(0, 150);
    const courseCode = newCourse.code.trim().toUpperCase().slice(0, 24);
    const deptName = newCourse.departmentName.trim().slice(0, 120);
    if (courseName.length < 2 || courseCode.length < 2 || !deptName) {
      toast({ title: 'Course name, code (2+ chars), and department are required.', type: 'error' });
      return;
    }
    try {
      await addDoc(collection(db, 'courses'), {
        name: courseName,
        code: courseCode,
        departmentName: deptName,
        durationSemesters: Math.min(16, Math.max(1, Math.round(Number(newCourse.durationSemesters)) || 8)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewCourse({
        name: '',
        code: '',
        departmentName: departmentOptions[0] || 'Computer Science & Engineering',
        durationSemesters: 8,
      });
      toast({ title: 'Course added', type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'courses');
    }
  };

  const handleDeleteCourse = async (course: CourseRecord) => {
    const ok = await confirm({
      title: 'Delete course?',
      message: `Remove ${course.name} (${course.code}) from catalog?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'courses', course.id));
      toast({ title: 'Course removed', type: 'info' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `courses/${course.id}`);
    }
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    const subName = newSubject.name.trim().slice(0, 150);
    const subCode = newSubject.code.trim().toUpperCase().slice(0, 24);
    if (subName.length < 2 || subCode.length < 2) {
      toast({ title: 'Subject name and code must be at least 2 characters.', type: 'error' });
      return;
    }
    try {
      await addDoc(collection(db, 'subjects'), {
        name: subName,
        code: subCode,
        courseName: newSubject.courseName.trim().slice(0, 150),
        semester: Math.min(16, Math.max(1, Math.round(Number(newSubject.semester)) || 5)),
        credits: Math.min(20, Math.max(1, Math.round(Number(newSubject.credits)) || 4)),
        maxMarks: Math.min(1000, Math.max(10, Math.round(Number(newSubject.maxMarks)) || 100)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewSubject({
        name: '',
        code: '',
        courseName: courses[0]?.name || 'B.Tech Computer Science',
        semester: 5,
        credits: 4,
        maxMarks: 100,
      });
      toast({ title: 'Subject added', type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    }
  };

  const handleDeleteSubject = async (sub: SubjectRecord) => {
    const ok = await confirm({
      title: 'Delete subject?',
      message: `Remove ${sub.name} (${sub.code}) from catalog?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'subjects', sub.id));
      toast({ title: 'Subject removed', type: 'info' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `subjects/${sub.id}`);
    }
  };

  const handleLogAttendance = async (e: FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === attForm.studentId);
    if (!stu) {
      toast({ title: 'Select a student', type: 'error' });
      return;
    }
    const cleanDate = attForm.date.trim().slice(0, 32);
    if (cleanDate.length < 4) {
      toast({ title: 'Enter a valid attendance date', type: 'error' });
      return;
    }
    try {
      await addDoc(collection(db, 'attendance'), {
        studentId: stu.id,
        uid: stu.uid || '',
        studentName: stu.name.slice(0, 120),
        subjectName: attForm.subjectName.trim().slice(0, 120) || 'General Class',
        date: cleanDate,
        status: attForm.status,
        semester: Math.min(16, Math.max(1, Math.round(Number(attForm.semester)) || 1)),
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Attendance recorded', description: `${stu.name} marked ${attForm.status}.`, type: 'success' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'attendance');
    }
  };

  const handleDeleteAttendance = async (rec: AttendanceRecord) => {
    try {
      await deleteDoc(doc(db, 'attendance', rec.id));
      toast({ title: 'Attendance entry removed', type: 'info' });
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `attendance/${rec.id}`);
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

  const filteredAttendanceLogs = useMemo(() => {
    if (attFilterStudent === 'all') return attendanceLogs;
    return attendanceLogs.filter((a) => a.studentId === attFilterStudent);
  }, [attendanceLogs, attFilterStudent]);

  // --- STUDENT VIEW ---
  if (!isAdmin) {
    return (
      <AppShell
        title="Academic Records & Attendance"
        subtitle="Personal profile, semester marks, attendance logs, academic progress, and PDF report export"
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
                  {studentRecord.studentCode} · {studentRecord.department} · Semester {studentRecord.semester} ({studentRecord.academicYear})
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  {studentRecord.name} — {studentRecord.course}
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Edit Profile
                </Link>
                <button
                  type="button"
                  onClick={() => downloadStudentAcademicPdf(studentRecord)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Download Academic Report (PDF)
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-4 gap-4">
              {[
                { label: 'Attendance', value: `${studentRecord.attendance}%`, sub: studentRecord.attendance < 75 ? 'Below 75% threshold' : 'Good standing' },
                { label: 'Overall Score / CGPA', value: `${studentRecord.cgpa}%`, sub: 'Current cumulative standing' },
                { label: 'Assignment Completion', value: `${studentRecord.assignmentCompletion ?? 90}%`, sub: 'Submitted coursework' },
                { label: 'Weekly Study Pace', value: `${studentRecord.studyHoursPerWeek ?? 18} hrs`, sub: 'Self-reported study' },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">{kpi.value}</p>
                  <p className="text-[11px] text-slate-500 mt-1">{kpi.sub}</p>
                </div>
              ))}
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

            {academicRecords.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-3">
                  Semester Academic Records History
                </h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  {academicRecords.map((rec) => (
                    <div key={rec.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>Semester {rec.semester} ({rec.academicYear})</span>
                        <span className="font-mono text-blue-600">{rec.sgpa}% SGPA</span>
                      </div>
                      <p className="text-slate-500 mt-1">
                        Internal Avg: {rec.internalAverage ?? '—'} · Attendance: {rec.attendance ?? studentRecord.attendance}%
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Recent Attendance Logs
                </h3>
                <div className="flex gap-3 text-xs">
                  <Link to="/performance" className="text-blue-600 font-semibold hover:underline">
                    View Forecast →
                  </Link>
                  <Link to="/notifications" className="text-indigo-600 font-semibold hover:underline">
                    Notifications →
                  </Link>
                </div>
              </div>
              {attendanceLogs.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Overall recorded attendance is <strong className="font-mono">{studentRecord.attendance}%</strong>. Individual daily class logs appear here as faculty record sessions.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {attendanceLogs.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-center justify-between text-sm">
                      <span>{a.subjectName} · {a.date} (Sem {a.semester})</span>
                      <span
                        className={`capitalize font-semibold ${
                          a.status === 'present'
                            ? 'text-emerald-600'
                            : a.status === 'late'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {a.status}
                      </span>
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
      subtitle="Manage student directory, departments, courses, subjects, internal/semester marks, attendance, and exports"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {[
            { id: 'students', label: `Students (${students.length})` },
            { id: 'marks', label: 'Marks & Academic Records' },
            { id: 'catalog', label: 'Departments, Courses & Subjects' },
            { id: 'attendance', label: 'Attendance Register' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'students' | 'marks' | 'catalog' | 'attendance')}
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

        <div className="flex flex-wrap items-center gap-2.5">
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
          {filteredStudents.length > 0 && (
            <button
              type="button"
              onClick={() => exportStudentsCsv(filteredStudents)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Export CSV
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
          {/* Search & Multi-Filter Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by name, ID, email, or course..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Departments</option>
              {departmentOptions.map((dep) => (
                <option key={dep} value={dep}>
                  {dep}
                </option>
              ))}
            </select>
            <select
              value={semesterFilter}
              onChange={(e) => {
                setSemesterFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Semesters</option>
              {semesterOptions.map((sem) => (
                <option key={sem} value={String(sem)}>
                  Semester {sem}
                </option>
              ))}
            </select>
            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">All Academic Years</option>
              {academicYearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'cgpa' | 'attendance')}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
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
                        <p className="text-slate-400">Sem {s.semester} ({s.academicYear}) · {s.course}</p>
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
                            onClick={() => {
                              handleSelectMarksStudent(s.id);
                              setTab('marks');
                            }}
                            title="Edit Marks"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          >
                            <Award className="w-4 h-4" />
                          </button>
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

      {tab === 'marks' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveMarksRecord}
            className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold">Internal & Semester Marks Entry</h3>
            </div>

            <div className="grid sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Student</label>
                <select
                  value={marksStudentId}
                  onChange={(e) => handleSelectMarksStudent(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.studentCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Semester</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={marksSemester}
                  onChange={(e) => setMarksSemester(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Academic Year</label>
                <input
                  type="text"
                  value={marksYear}
                  onChange={(e) => setMarksYear(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Subject Marks Breakdown</span>
                <button
                  type="button"
                  onClick={() =>
                    setMarksRows((prev) => [
                      ...prev,
                      { subject: 'New Subject', code: 'CS000', internalMarks: 24, externalMarks: 55, maxMarks: 100 },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Subject Row
                </button>
              </div>
              <div className="grid grid-cols-12 gap-2 text-[11px] font-medium text-slate-500">
                <span className="col-span-5">Subject</span>
                <span className="col-span-2">Code</span>
                <span className="col-span-2">Internal</span>
                <span className="col-span-2">Semester</span>
                <span className="col-span-1" />
              </div>
              {marksRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    required
                    value={row.subject}
                    onChange={(e) =>
                      setMarksRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, subject: e.target.value } : r))
                      )
                    }
                    className="col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    value={row.code || ''}
                    onChange={(e) =>
                      setMarksRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, code: e.target.value } : r))
                      )
                    }
                    className="col-span-2 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={row.internalMarks}
                    onChange={(e) =>
                      setMarksRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, internalMarks: Number(e.target.value) } : r))
                      )
                    }
                    className="col-span-2 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={row.externalMarks}
                    onChange={(e) =>
                      setMarksRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, externalMarks: Number(e.target.value) } : r))
                      )
                    }
                    className="col-span-2 px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setMarksRows((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={savingMarks || students.length === 0}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {savingMarks ? 'Saving Marks...' : 'Save Internal & Semester Marks'}
            </button>
          </form>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <h3 className="font-display text-base font-semibold mb-4">
              Saved Semester Records ({academicRecords.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-[420px] overflow-y-auto">
              {academicRecords.length === 0 ? (
                <p className="text-slate-500 py-6">No semester academic records stored yet.</p>
              ) : (
                academicRecords.map((rec) => (
                  <div key={rec.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{rec.studentName}</p>
                      <p className="text-slate-500">
                        Sem {rec.semester} · {rec.academicYear} · {rec.subjects?.length || 0} subjects
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-blue-600">{rec.sgpa}%</span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAcademicRecord(rec)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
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
                <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{d.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">{d.code}{d.head ? ` · ${d.head}` : ''}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteDepartment(d)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                    title="Delete department"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
              <select
                value={newCourse.departmentName}
                onChange={(e) => setNewCourse((p) => ({ ...p, departmentName: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {departmentOptions.map((dep) => (
                  <option key={dep} value={dep}>{dep}</option>
                ))}
              </select>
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
                <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">{c.code} · {c.durationSemesters} sems</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCourse(c)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                    title="Delete course"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
                <div key={sub.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{sub.name}</p>
                    <p className="font-mono text-[11px] text-slate-500">{sub.code} · S{sub.semester} · {sub.credits} cr</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSubject(sub)}
                    className="p-1 text-slate-400 hover:text-rose-600"
                    title="Delete subject"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
                onChange={(e) => {
                  const stu = students.find((s) => s.id === e.target.value);
                  setAttForm((p) => ({
                    ...p,
                    studentId: e.target.value,
                    semester: stu?.semester || p.semester,
                  }));
                }}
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
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={attForm.date}
                  onChange={(e) => setAttForm((p) => ({ ...p, date: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Sem</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={attForm.semester}
                  onChange={(e) => setAttForm((p) => ({ ...p, semester: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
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
            <button type="submit" className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">
              Save Attendance Entry
            </button>
          </form>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="font-display text-base font-semibold">Attendance Log History</h3>
              <select
                value={attFilterStudent}
                onChange={(e) => setAttFilterStudent(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">All Students</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredAttendanceLogs.length === 0 ? (
                <p className="text-slate-500 text-sm py-6">No attendance entries logged yet.</p>
              ) : (
                filteredAttendanceLogs.map((a) => (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{a.studentName}</p>
                      <p className="text-xs text-slate-500">{a.subjectName} · Sem {a.semester}</p>
                    </div>
                    <div className="flex items-center gap-3">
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
                      <button
                        type="button"
                        onClick={() => void handleDeleteAttendance(a)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                        title="Delete entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
                  <label className="block text-xs font-medium mb-1">Academic Year</label>
                  <input
                    required
                    value={formState.academicYear}
                    onChange={(e) => setFormState((p) => ({ ...p, academicYear: e.target.value }))}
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
              </div>
              <div className="grid grid-cols-3 gap-3">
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
                <div>
                  <label className="block text-xs font-medium mb-1">Assignments %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={formState.assignmentCompletion}
                    onChange={(e) => setFormState((p) => ({ ...p, assignmentCompletion: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Study Hrs/Wk</label>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    value={formState.studyHoursPerWeek}
                    onChange={(e) => setFormState((p) => ({ ...p, studyHoursPerWeek: Number(e.target.value) }))}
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
              <div>
                <label className="block text-xs font-medium mb-1">Career Interests (comma-separated)</label>
                <input
                  value={formState.careerInterests}
                  onChange={(e) => setFormState((p) => ({ ...p, careerInterests: e.target.value }))}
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
          <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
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
              <div>Semester: <strong>{selectedStudent.semester} ({selectedStudent.academicYear})</strong></div>
              <div>Attendance: <strong className="font-mono">{selectedStudent.attendance}%</strong></div>
              <div>Academic Score: <strong className="font-mono">{selectedStudent.cgpa}%</strong></div>
              <div>Assignments: <strong className="font-mono">{selectedStudent.assignmentCompletion ?? '—'}%</strong></div>
            </div>
            {selectedStudent.subjectMarks && selectedStudent.subjectMarks.length > 0 && (
              <div className="text-xs">
                <p className="font-semibold mb-1.5">Subject Marks</p>
                <div className="space-y-1">
                  {selectedStudent.subjectMarks.map((m, i) => (
                    <div key={i} className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>{m.subject}</span>
                      <span className="font-mono">{m.internalMarks} + {m.externalMarks} / {m.maxMarks}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
