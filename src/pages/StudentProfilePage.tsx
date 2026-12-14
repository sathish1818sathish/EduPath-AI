import { useEffect, useState, type FormEvent } from 'react';
import { Download, Save } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { AppShell } from '../components/AppShell';
import { downloadStudentAcademicPdf } from '../lib/pdfReport';
import defaultAvatarImg from '../assets/images/avatar_student_default_1797138997495.jpg';

export function StudentProfilePage() {
  const { userProfile, studentRecord, updateUserProfileData } = useAuth();
  const { toast } = useToast();

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [phone, setPhone] = useState(studentRecord?.phone || '');
  const [skillsText, setSkillsText] = useState((studentRecord?.skills || []).join(', '));
  const [interestsText, setInterestsText] = useState((studentRecord?.careerInterests || []).join(', '));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (userProfile?.displayName) {
      setDisplayName((prev) => prev || userProfile.displayName);
    }
  }, [userProfile?.displayName]);

  useEffect(() => {
    if (!studentRecord) return;
    setPhone(studentRecord.phone || '');
    setSkillsText((studentRecord.skills || []).join(', '));
    setInterestsText((studentRecord.careerInterests || []).join(', '));
  }, [studentRecord]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      toast({ title: 'Name required', description: 'Please enter your full name.', type: 'error' });
      return;
    }

    setSaving(true);
    try {
      await updateUserProfileData({
        displayName: cleanName.slice(0, 120),
        phone: phone.trim().slice(0, 30),
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40),
        careerInterests: interestsText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20),
      });
      toast({ title: 'Profile updated', description: 'Your academic & career profile has been saved.', type: 'success' });
    } catch (err) {
      toast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to update profile.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Student Profile" subtitle="Manage personal details, technical skills, career interests, and academic transcripts">
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Summary Card */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center gap-4">
            <img
              src={userProfile?.photoURL || defaultAvatarImg}
              alt={userProfile?.displayName || 'Profile avatar'}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
            />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                {userProfile?.displayName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{userProfile?.email}</p>
              <p className="text-xs font-mono text-blue-600 dark:text-blue-400 mt-0.5 capitalize">
                {userProfile?.role} · {studentRecord?.studentCode || 'Admin'}
              </p>
            </div>
          </div>

          {studentRecord && (
            <>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Department</span>
                  <span className="font-medium text-right">{studentRecord.department}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Course</span>
                  <span className="font-medium text-right">{studentRecord.course}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Semester</span>
                  <span className="font-mono tabular-nums font-medium">Sem {studentRecord.semester}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Attendance</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    {studentRecord.attendance}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Overall Score</span>
                  <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {studentRecord.cgpa}%
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => downloadStudentAcademicPdf(studentRecord)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                Download Academic Report (PDF)
              </button>
            </>
          )}
        </div>

        {/* Right Edit Form */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Edit Personal & Career Preferences
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            These details personalize your career recommendations and learning roadmaps.
          </p>

          <form onSubmit={handleSave} className="mt-6 space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98201 00000"
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Technical & Soft Skills (comma-separated)
              </label>
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder="Python, TypeScript, React, SQL, Communication"
                className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Career Interests (comma-separated)
              </label>
              <input
                type="text"
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                placeholder="AI Engineer, Data Scientist, Full-Stack Developer"
                className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Changes...' : 'Save Profile'}
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
