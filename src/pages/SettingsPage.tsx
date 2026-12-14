import { useEffect, useState, type FormEvent } from 'react';
import { Database, KeyRound, Moon, Save, Sun } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { seedPersonalDemoWorkspace } from '../lib/demoData';

export function SettingsPage() {
  const { userProfile, isAdmin, changeUserPassword, authReady } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPwd, setUpdatingPwd] = useState(false);

  const [institutionName, setInstitutionName] = useState('EduPath Institute of Technology & Sciences');
  const [academicYear, setAcademicYear] = useState('2025-26');
  const [minAttendanceThreshold, setMinAttendanceThreshold] = useState(75);
  const [savingPlatform, setSavingPlatform] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!authReady || !userProfile) return;
    const loadSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'platform_settings', 'institution'));
        if (snap.exists()) {
          const d = snap.data() as {
            institutionName?: string;
            academicYear?: string;
            minAttendanceThreshold?: number;
          };
          if (d.institutionName) setInstitutionName(d.institutionName);
          if (d.academicYear) setAcademicYear(d.academicYear);
          if (d.minAttendanceThreshold !== undefined) setMinAttendanceThreshold(d.minAttendanceThreshold);
        }
      } catch {
        // ignore if not initialized yet
      }
    };
    void loadSettings();
  }, [authReady, userProfile]);

  const handlePasswordUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast({ title: 'Password too short', description: 'Minimum 6 characters required.', type: 'error' });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: 'Mismatch', description: 'Passwords do not match.', type: 'error' });
      return;
    }
    setUpdatingPwd(true);
    try {
      await changeUserPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      toast({ title: 'Password updated', type: 'success' });
    } catch (err) {
      toast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please re-authenticate and try again.',
        type: 'error',
      });
    } finally {
      setUpdatingPwd(false);
    }
  };

  const handleSavePlatform = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = institutionName.trim().slice(0, 150);
    const cleanYear = academicYear.trim().slice(0, 32);
    const clampedThreshold = Math.min(100, Math.max(0, Number(minAttendanceThreshold) || 0));
    if (!cleanName || cleanYear.length < 2) {
      toast({
        title: 'Invalid settings',
        description: 'Institution name and academic year (at least 2 characters) are required.',
        type: 'error',
      });
      return;
    }
    setSavingPlatform(true);
    try {
      await setDoc(doc(db, 'platform_settings', 'institution'), {
        institutionName: cleanName,
        academicYear: cleanYear,
        minAttendanceThreshold: clampedThreshold,
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Platform settings saved', type: 'success' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platform_settings/institution');
    } finally {
      setSavingPlatform(false);
    }
  };

  const handleLoadPersonalDemo = async () => {
    if (!userProfile?.uid) return;
    setSeeding(true);
    try {
      await seedPersonalDemoWorkspace(userProfile.uid);
      toast({ title: 'Demo samples saved to your account', type: 'success' });
    } catch (err) {
      toast({
        title: 'Error loading demo data',
        description: err instanceof Error ? err.message : 'Failed',
        type: 'error',
      });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AppShell title="Settings" subtitle="Appearance preferences, account security, demo workspace, and platform defaults">
      <div className="max-w-3xl space-y-6">
        {/* Theme */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold">Appearance</h2>
          <p className="text-xs text-slate-500 mt-1">Switch between clean light mode and dark slate mode.</p>
          <div className="mt-4 inline-flex items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold ${
                theme === 'light' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Sun className="w-4 h-4" />
              Light Mode
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold ${
                theme === 'dark' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-500'
              }`}
            >
              <Moon className="w-4 h-4" />
              Dark Mode
            </button>
          </div>
        </div>

        {/* Reset / Update Password */}
        <form
          onSubmit={handlePasswordUpdate}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold">Reset / Update Password</h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Confirm Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={updatingPwd}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            {updatingPwd ? 'Updating...' : 'Update Password'}
          </button>
        </form>

        {/* Demo Data Loader */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold">Sample Demo Data</h2>
            <p className="text-xs text-slate-500 mt-1">
              Populate sample resume analysis, career matches, learning roadmap, and mock interview history in your account.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleLoadPersonalDemo}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4 text-blue-600" />
            {seeding ? 'Loading...' : 'Load Demo Samples'}
          </button>
        </div>

        {/* Admin Platform Settings */}
        {isAdmin && (
          <form
            onSubmit={handleSavePlatform}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold">Institutional Platform Settings (Admin)</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Institution Name</label>
                <input
                  required
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Academic Year</label>
                <input
                  required
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="max-w-xs">
              <label className="block text-xs font-medium mb-1">Minimum Attendance Threshold (%)</label>
              <input
                type="number"
                min={50}
                max={95}
                value={minAttendanceThreshold}
                onChange={(e) => setMinAttendanceThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={savingPlatform}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
            >
              <Save className="w-4 h-4" />
              {savingPlatform ? 'Saving...' : 'Save Platform Settings'}
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
