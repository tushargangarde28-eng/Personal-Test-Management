import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { LoginPage } from './pages/auth/LoginPage';

import { TeacherDashboardPage } from './pages/teacher/TeacherDashboardPage';
import { CreateTestPage } from './pages/teacher/CreateTestPage';
import { UploadPaperPage } from './pages/teacher/UploadPaperPage';
import { QuestionBankPage } from './pages/teacher/QuestionBankPage';
import { AllTestsPage } from './pages/teacher/AllTestsPage';
import { AssignmentsPage } from './pages/teacher/AssignmentsPage';
import { StudentManagementPage } from './pages/teacher/StudentManagementPage';
import { ResultsEvaluationPage } from './pages/teacher/ResultsEvaluationPage';
import { PerformanceAnalyticsPage } from './pages/teacher/PerformanceAnalyticsPage';
import { TestHistoryPage } from './pages/teacher/TestHistoryPage';
import { ReportsPage } from './pages/teacher/ReportsPage';
import { SettingsPage } from './pages/teacher/SettingsPage';

import { StudentDashboardPage } from './pages/student/StudentDashboardPage';
import { ExamPortalPage } from './pages/student/ExamPortalPage';
import { StudentResultsListPage } from './pages/student/StudentResultsListPage';
import { StudentResultDetailPage } from './pages/student/StudentResultDetailPage';
import { StudentHistoryPage } from './pages/student/StudentHistoryPage';
import { StudentSettingsPage } from './pages/student/StudentSettingsPage';

function RootRedirect() {
  const { session, profile, loading } = useAuth();
  if (loading) return <LoadingSpinner fullScreen label="Loading TestForge..." />;
  if (!session || !profile) return <Navigate to="/login" replace />;
  return <Navigate to={profile.role === 'teacher' ? '/teacher' : '/student'} replace />;
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/login" element={<LoginPage />} />

              {/* Teacher Protected Routes */}
              <Route
                path="/teacher"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <TeacherDashboardPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/create-test"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <CreateTestPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/tests/:testId/edit"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <CreateTestPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/upload-paper"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <UploadPaperPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/question-bank"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <QuestionBankPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/tests"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <AllTestsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/assignments"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <AssignmentsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/students"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <StudentManagementPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/evaluation"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <ResultsEvaluationPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/analytics"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <PerformanceAnalyticsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/history"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <TestHistoryPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/reports"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <ReportsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/teacher/settings"
                element={
                  <ProtectedRoute allowedRole="teacher">
                    <DashboardLayout>
                      <SettingsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              {/* Student Protected Routes */}
              <Route
                path="/student"
                element={
                  <ProtectedRoute allowedRole="student">
                    <DashboardLayout>
                      <StudentDashboardPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student/exam/:assignmentId"
                element={
                  <ProtectedRoute allowedRole="student">
                    <ExamPortalPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student/results"
                element={
                  <ProtectedRoute allowedRole="student">
                    <DashboardLayout>
                      <StudentResultsListPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student/results/:attemptId"
                element={
                  <ProtectedRoute allowedRole="student">
                    <DashboardLayout>
                      <StudentResultDetailPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student/history"
                element={
                  <ProtectedRoute allowedRole="student">
                    <DashboardLayout>
                      <StudentHistoryPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/student/settings"
                element={
                  <ProtectedRoute allowedRole="student">
                    <DashboardLayout>
                      <StudentSettingsPage />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
