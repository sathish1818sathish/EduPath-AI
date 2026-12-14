import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './pages/LandingPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { StudentProfilePage } from './pages/StudentProfilePage';
import { AdmissionAssistantPage } from './pages/AdmissionAssistantPage';
import { StudentManagementPage } from './pages/StudentManagementPage';
import { PerformancePredictionPage } from './pages/PerformancePredictionPage';
import { ResumeAnalyzerPage } from './pages/ResumeAnalyzerPage';
import { CareerRecommendationPage } from './pages/CareerRecommendationPage';
import { LearningRoadmapPage } from './pages/LearningRoadmapPage';
import { InterviewPreparationPage } from './pages/InterviewPreparationPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';

function LoadingGate() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="text-center space-y-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading EduPath AI...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { authReady, firebaseUser } = useAuth();
  if (!authReady) return <LoadingGate />;
  if (!firebaseUser) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { authReady, firebaseUser, isAdmin } = useAuth();
  if (!authReady) return <LoadingGate />;
  if (!firebaseUser) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />

                <Route path="/dashboard" element={<ProtectedRoute><StudentDashboardPage /></ProtectedRoute>} />
                <Route path="/admin" element={<AdminRoute><AdminDashboardPage /></AdminRoute>} />
                <Route path="/profile" element={<ProtectedRoute><StudentProfilePage /></ProtectedRoute>} />
                <Route path="/admission" element={<ProtectedRoute><AdmissionAssistantPage /></ProtectedRoute>} />
                <Route path="/students" element={<ProtectedRoute><StudentManagementPage /></ProtectedRoute>} />
                <Route path="/performance" element={<ProtectedRoute><PerformancePredictionPage /></ProtectedRoute>} />
                <Route path="/resume" element={<ProtectedRoute><ResumeAnalyzerPage /></ProtectedRoute>} />
                <Route path="/career" element={<ProtectedRoute><CareerRecommendationPage /></ProtectedRoute>} />
                <Route path="/learning" element={<ProtectedRoute><LearningRoadmapPage /></ProtectedRoute>} />
                <Route path="/interview" element={<ProtectedRoute><InterviewPreparationPage /></ProtectedRoute>} />
                <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
                <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
