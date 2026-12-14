# EduPath AI Security Specification

## 1. Data Invariants
1. A user document in `/users/{userId}` can only be created with `uid == request.auth.uid`, and non-admin users cannot assign themselves `role == 'admin'`.
2. Admin privileges require either a verified bootstrapped admin email (`sathish1818sathish@gmail.com` with `email_verified == true`) or a trusted document in `/admins/{uid}`.
3. PII-bearing student records (`/students/{studentId}`, `/attendance/{recordId}`, `/academic_records/{recordId}`) are readable only by the owning student (`resource.data.uid == request.auth.uid`) or an Admin.
4. Personal AI records (`/admission_profiles`, `/resume_analyses`, `/career_recommendations`, `/learning_roadmaps`, `/interview_sessions`, `/notifications`) are strictly scoped to `uid == request.auth.uid` or Admin.
5. Institutional catalog data (`/departments`, `/courses`, `/subjects`, `/platform_settings`) is readable by signed-in users and writable exclusively by Admins.
6. All timestamps (`createdAt`, `updatedAt`) are server-verified via `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Self-Privilege Escalation on Signup**: `POST /users/uid123` with `{ role: "admin" }` by non-admin -> `PERMISSION_DENIED`.
2. **Role Mutation on Profile Update**: `PATCH /users/uid123` changing `role` from `"student"` to `"admin"` -> `PERMISSION_DENIED`.
3. **Spoofed Admin Email without Verification**: User token with `email: "sathish1818sathish@gmail.com", email_verified: false` reading `/students` -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: `POST /admission_profiles/p1` including unexpected `isAdminApproved: true` -> `PERMISSION_DENIED`.
5. **Cross-User Resume Access**: User A reading `/resume_analyses/docOfUserB` -> `PERMISSION_DENIED`.
6. **Cross-User Interview Tampering**: User A updating `/interview_sessions/docOfUserB` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Document ID > 128 chars or containing invalid path characters -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: Creating a document with backdated `createdAt != request.time` -> `PERMISSION_DENIED`.
9. **Immutable Owner Mutation**: Updating `uid` on `/learning_roadmaps/r1` to another user -> `PERMISSION_DENIED`.
10. **Student Modifying Official Marks**: Student creating or editing `/academic_records/rec1` -> `PERMISSION_DENIED`.
11. **Student Modifying Department Catalog**: Student creating `/departments/d1` -> `PERMISSION_DENIED`.
12. **Unauthenticated Collection Scrape**: Unauthenticated `list` on `/students` or `/users` -> `PERMISSION_DENIED`.
