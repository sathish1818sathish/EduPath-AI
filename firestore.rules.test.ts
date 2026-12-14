/**
 * Adversarial Security Test Suite Specification for EduPath AI Firestore Rules.
 * Covers the Dirty Dozen payloads against Identity, Integrity, and State invariants.
 */

export const dirtyDozenCases = [
  {
    name: '1. Self-Privilege Escalation on Signup',
    collection: 'users/student1',
    operation: 'create',
    auth: { uid: 'student1', email: 's@uni.edu', email_verified: true },
    payload: { uid: 'student1', email: 's@uni.edu', displayName: 'Alex', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Role Mutation on Profile Update',
    collection: 'users/student1',
    operation: 'update',
    auth: { uid: 'student1', email: 's@uni.edu', email_verified: true },
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Spoofed Admin Email without Verification',
    collection: 'students',
    operation: 'list',
    auth: { uid: 'attacker', email: 'sathish1818sathish@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow Ghost Field Injection',
    collection: 'admission_profiles/prof1',
    operation: 'create',
    auth: { uid: 'student1', email: 's@uni.edu', email_verified: true },
    payload: { uid: 'student1', name: 'Alex', qualification: '12th', preferredCourse: 'CS', isAdminApproved: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Cross-User Resume Access',
    collection: 'resume_analyses/resUserB',
    operation: 'get',
    auth: { uid: 'userA', email: 'a@uni.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Cross-User Interview Tampering',
    collection: 'interview_sessions/sessUserB',
    operation: 'update',
    auth: { uid: 'userA', email: 'a@uni.edu', email_verified: true },
    payload: { overallScore: 100 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. ID Poisoning (>128 chars)',
    collection: `learning_roadmaps/${'a'.repeat(150)}`,
    operation: 'create',
    auth: { uid: 'student1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Client Timestamp Forgery',
    collection: 'notifications/n1',
    operation: 'create',
    auth: { uid: 'student1' },
    payload: { uid: 'student1', title: 'Hi', message: 'Test', read: false, createdAt: new Date(2020, 1, 1) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Immutable Owner Mutation',
    collection: 'learning_roadmaps/r1',
    operation: 'update',
    auth: { uid: 'student1' },
    payload: { uid: 'otherUser' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Student Modifying Official Marks',
    collection: 'academic_records/rec1',
    operation: 'create',
    auth: { uid: 'student1' },
    payload: { studentId: 's1', studentName: 'Alex', semester: 4, academicYear: '2026', sgpa: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Student Modifying Department Catalog',
    collection: 'departments/dept1',
    operation: 'create',
    auth: { uid: 'student1' },
    payload: { name: 'Fake Dept', code: 'FD' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Unauthenticated Collection Scrape',
    collection: 'students',
    operation: 'list',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
];
