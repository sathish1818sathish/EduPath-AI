import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { StudentRecord, UserProfile, UserRole } from '../types/edupath';

const BOOTSTRAPPED_ADMIN_EMAIL = 'sathish1818sathish@gmail.com';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  studentRecord: StudentRecord | null;
  isAdmin: boolean;
  signInWithGoogle: (intendedRole?: UserRole) => Promise<UserProfile>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  registerStudent: (params: {
    name: string;
    email: string;
    password: string;
    department: string;
    course: string;
    semester: number;
  }) => Promise<UserProfile>;
  sendResetEmail: (email: string) => Promise<void>;
  changeUserPassword: (newPassword: string) => Promise<void>;
  updateUserProfileData: (updates: { displayName?: string; phone?: string; skills?: string[]; careerInterests?: string[] }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [studentRecord, setStudentRecord] = useState<StudentRecord | null>(null);

  const inFlightBootstrapRef = useRef<Map<string, Promise<UserProfile>>>(new Map());

  const loadOrBootstrapProfile = useCallback(async (user: User, preferredRole?: UserRole): Promise<UserProfile> => {
    const existingPromise = inFlightBootstrapRef.current.get(user.uid);
    if (existingPromise) {
      return existingPromise;
    }

    const run = (async (): Promise<UserProfile> => {
      const userRef = doc(db, 'users', user.uid);
      let snap;
      try {
        snap = await getDoc(userRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
      }

      const isVerifiedBootstrappedAdmin =
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;
      const safeEmail = (user.email || `${user.uid.slice(0, 8)}@edupath.local`).slice(0, 200);

      let profile: UserProfile;

      if (snap.exists()) {
        profile = snap.data() as UserProfile;
        if (isVerifiedBootstrappedAdmin && preferredRole === 'admin' && profile.role !== 'admin') {
          try {
            await updateDoc(userRef, {
              role: 'admin',
              updatedAt: serverTimestamp(),
            });
            profile = { ...profile, role: 'admin' };
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
          }
        }
      } else {
        const assignedRole: UserRole =
          isVerifiedBootstrappedAdmin && (preferredRole === 'admin' || !preferredRole)
            ? 'admin'
            : 'student';

        profile = {
          uid: user.uid,
          email: safeEmail,
          displayName: (user.displayName || safeEmail.split('@')[0] || 'EduPath Student').slice(0, 120),
          role: assignedRole,
          photoURL: (user.photoURL || '').slice(0, 2000),
        };

        try {
          await setDoc(userRef, {
            ...profile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
        }
      }

      if (profile.role === 'admin' && isVerifiedBootstrappedAdmin) {
        try {
          const adminRef = doc(db, 'admins', user.uid);
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              uid: user.uid,
              email: (user.email || BOOTSTRAPPED_ADMIN_EMAIL).slice(0, 200),
              createdAt: serverTimestamp(),
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `admins/${user.uid}`);
        }
      }

      // Load linked student profile if any
      try {
        const sq = query(
          collection(db, 'students'),
          where('uid', '==', user.uid),
          limit(1)
        );
        const studentSnap = await getDocs(sq);
        if (!studentSnap.empty) {
          const docItem = studentSnap.docs[0];
          setStudentRecord({ id: docItem.id, ...(docItem.data() as Omit<StudentRecord, 'id'>) });
        } else if (profile.role === 'student') {
          const studentId = `stu_${user.uid.slice(0, 16)}`;
          const initialStudent: Omit<StudentRecord, 'id'> = {
            studentCode: `EDU-${new Date().getFullYear()}-${user.uid.slice(0, 4).toUpperCase()}`,
            uid: user.uid,
            name: (profile.displayName || 'EduPath Student').slice(0, 120),
            email: (profile.email || safeEmail).slice(0, 200),
            phone: '',
            department: 'Computer Science & Engineering',
            course: 'B.Tech Computer Science',
            semester: 6,
            academicYear: '2025-26',
            dateOfJoining: new Date().toISOString().slice(0, 10),
            attendance: 88,
            cgpa: 82.5,
            assignmentCompletion: 90,
            studyHoursPerWeek: 18,
            subjectMarks: [
              { subject: 'Data Structures & Algorithms', code: 'CS301', internalMarks: 26, externalMarks: 58, maxMarks: 100 },
              { subject: 'Database Management Systems', code: 'CS302', internalMarks: 25, externalMarks: 56, maxMarks: 100 },
              { subject: 'Machine Learning Foundations', code: 'AI304', internalMarks: 27, externalMarks: 59, maxMarks: 100 },
            ],
            skills: ['Python', 'TypeScript', 'SQL'],
            careerInterests: ['Software Developer', 'AI Engineer'],
            isDemo: false,
          };
          await setDoc(doc(db, 'students', studentId), {
            ...initialStudent,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setStudentRecord({ id: studentId, ...initialStudent });
        } else {
          setStudentRecord(null);
        }
      } catch {
        setStudentRecord(null);
      }

      setUserProfile(profile);
      return profile;
    })();

    inFlightBootstrapRef.current.set(user.uid, run);
    try {
      return await run;
    } finally {
      inFlightBootstrapRef.current.delete(user.uid);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await loadOrBootstrapProfile(user);
        } catch {
          // Handled via ErrorBoundary or inline fallback
        }
      } else {
        setUserProfile(null);
        setStudentRecord(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadOrBootstrapProfile]);

  const signInWithGoogle = async (intendedRole?: UserRole) => {
    const result = await signInWithPopup(auth, googleProvider);
    return loadOrBootstrapProfile(result.user, intendedRole);
  };

  const loginWithEmail = async (email: string, password: string) => {
    const result = await signInWithEmailAndPassword(auth, email.trim(), password);
    return loadOrBootstrapProfile(result.user);
  };

  const registerStudent = async (params: {
    name: string;
    email: string;
    password: string;
    department: string;
    course: string;
    semester: number;
  }) => {
    const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
    await updateProfile(cred.user, { displayName: params.name.trim() });
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Non-blocking verification email
    }

    const userProfileData: UserProfile = {
      uid: cred.user.uid,
      email: params.email.trim().slice(0, 200),
      displayName: params.name.trim().slice(0, 120),
      role: 'student',
      photoURL: '',
    };

    const runRegistration = (async (): Promise<UserProfile> => {
      try {
        await setDoc(doc(db, 'users', cred.user.uid), {
          ...userProfileData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const studentId = `stu_${cred.user.uid.slice(0, 16)}`;
        const studentData: Omit<StudentRecord, 'id'> = {
          studentCode: `EDU-${new Date().getFullYear()}-${cred.user.uid.slice(0, 4).toUpperCase()}`,
          uid: cred.user.uid,
          name: params.name.trim().slice(0, 120),
          email: params.email.trim().slice(0, 200),
          phone: '',
          department: (params.department || 'Computer Science & Engineering').trim().slice(0, 100),
          course: (params.course || 'B.Tech Computer Science').trim().slice(0, 120),
          semester: Math.min(12, Math.max(1, Math.round(params.semester) || 1)),
          academicYear: '2025-26',
          dateOfJoining: new Date().toISOString().slice(0, 10),
          attendance: 100,
          cgpa: 80,
          assignmentCompletion: 100,
          studyHoursPerWeek: 15,
          subjectMarks: [
            { subject: 'Core Foundations', code: 'CORE101', internalMarks: 25, externalMarks: 55, maxMarks: 100 },
          ],
          skills: [],
          careerInterests: [],
          isDemo: false,
        };
        await setDoc(doc(db, 'students', studentId), {
          ...studentData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setStudentRecord({ id: studentId, ...studentData });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `users/${cred.user.uid}`);
      }

      setUserProfile(userProfileData);
      return userProfileData;
    })();

    inFlightBootstrapRef.current.set(cred.user.uid, runRegistration);
    try {
      return await runRegistration;
    } finally {
      inFlightBootstrapRef.current.delete(cred.user.uid);
    }
  };

  const sendResetEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const changeUserPassword = async (newPassword: string) => {
    if (!auth.currentUser) throw new Error('You must be signed in to update your password.');
    await updatePassword(auth.currentUser, newPassword);
  };

  const updateUserProfileData = async (updates: {
    displayName?: string;
    phone?: string;
    skills?: string[];
    careerInterests?: string[];
  }) => {
    if (!auth.currentUser || !userProfile) return;
    if (updates.displayName) {
      await updateProfile(auth.currentUser, { displayName: updates.displayName });
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          displayName: updates.displayName,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${auth.currentUser.uid}`);
      }
    }

    if (studentRecord) {
      const studentPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.phone !== undefined) studentPatch.phone = updates.phone;
      if (updates.skills !== undefined) studentPatch.skills = updates.skills;
      if (updates.careerInterests !== undefined) studentPatch.careerInterests = updates.careerInterests;
      try {
        await updateDoc(doc(db, 'students', studentRecord.id), studentPatch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `students/${studentRecord.id}`);
      }
    }

    await loadOrBootstrapProfile(auth.currentUser);
  };

  const logout = async () => {
    await signOut(auth);
    setUserProfile(null);
    setStudentRecord(null);
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await loadOrBootstrapProfile(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userProfile,
        studentRecord,
        isAdmin: userProfile?.role === 'admin',
        signInWithGoogle,
        loginWithEmail,
        registerStudent,
        sendResetEmail,
        changeUserPassword,
        updateUserProfileData,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
